import { NextResponse } from "next/server"
import { selectAllRows } from "@/lib/supabase-server"
import { getDataContext, unauthorizedResponse } from "@/lib/server/request-context"
import { withUserId } from "@/lib/user-scope"
import { canHaveAccounts, canHaveGoals, FREE_MAX_ACCOUNTS, FREE_MAX_GOALS, isPaid } from "@/lib/billing/plans"
import { getUserPlan, paymentsEnabled } from "@/lib/server/billing"
import { upsertIgnoringUnknownColumns } from "@/lib/upsert-unknown-columns"
import { prepareCategoryRowsForUpsert } from "@/lib/category-color"
import { classifyTransactionWrites, type ExistingTransaction } from "@/lib/server/saldo-delta"
import { accountsForSaldoSafeUpsert, applyComputedSaldoDeltas, netSaldoDeltasFromWrites, groupRowsByColumns, toLedgerTx } from "@/lib/server/saldo-write"
import { chunk, forEachIdChunk } from "@/lib/server/id-chunks"
import { excludeLegacySeededStaircaseRows } from "@/lib/wealth-goals"

// Únicas tablas a las que esta ruta puede dar acceso — evita que un valor de
// [table] arbitrario llegue a supabase.from(). El navegador ya no tiene la
// clave de Supabase (ver supabase-server.ts), así que esta ruta es el único
// punto por el que pasa cualquier lectura/escritura de estas tablas.
const ALLOWED_TABLES = new Set([
  "accounts",
  "transactions",
  "sinking_funds",
  "categories",
  "budgets",
  "watchlist",
  "investments",
  "investment_contributions",
  "wealth_goals",
  "assets",
  "asset_values",
  "debts",
])

function checkTable(table: string) {
  return ALLOWED_TABLES.has(table)
}

// Escrituras de inversiones, watchlist y metas: solo Pro cuando los pagos están activos.
// GET sigue abierto para la vista previa desenfocada. Nunca se borran filas.
const PRO_WRITE_TABLES = new Set(["investments", "watchlist", "investment_contributions", "wealth_goals"])

async function rejectFreeProWrite(table: string, userId: string) {
  if (!PRO_WRITE_TABLES.has(table) || !paymentsEnabled()) return null
  const plan = await getUserPlan(userId).catch(() => "pro" as const)
  if (isPaid(plan)) return null
  return NextResponse.json({ error: "Esto es de Garra Pro. Tus datos no se borran; pásate a Pro para usarlo.", code: "plan_limit" }, { status: 402 })
}

export async function GET(request: Request, { params }: { params: Promise<{ table: string }> }) {
  const { table } = await params
  if (!checkTable(table)) return NextResponse.json({ error: "Tabla no permitida" }, { status: 400 })
  const ctx = await getDataContext()
  if (!ctx) return unauthorizedResponse()

  const fields = new URL(request.url).searchParams.get("fields") ?? "*"
  if (fields !== "*") return NextResponse.json({ error: "Solo se permite leer el conjunto completo de columnas" }, { status: 400 })
  try {
    const data = await selectAllRows(table, ctx)
    return NextResponse.json({ data }, { headers: { "Cache-Control": "private, no-store, max-age=0" } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudieron leer los datos" }, { status: 500 })
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ table: string }> }) {
  const { table } = await params
  if (!checkTable(table)) return NextResponse.json({ error: "Tabla no permitida" }, { status: 400 })
  const ctx = await getDataContext()
  if (!ctx) return unauthorizedResponse()

  const denied = await rejectFreeProWrite(table, ctx.userId)
  if (denied) return denied

  let body: unknown
  try { body = await request.json() } catch { return NextResponse.json({ error: "El cuerpo JSON no es válido" }, { status: 400 }) }
  const payload = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null
  const rows = payload?.rows
  if (!Array.isArray(rows)) return NextResponse.json({ error: "rows debe ser un array" }, { status: 400 })
  // Una tanda de solo borrados de movimientos llega con rows vacío y delete_ids.
  const hasTxDeletes = table === "transactions" && Array.isArray(payload?.delete_ids) && payload.delete_ids.length > 0
  if (rows.length === 0 && !hasTxDeletes) return NextResponse.json({ ok: true })
  if (!rows.every((row) => !!row && typeof row === "object" && !Array.isArray(row))) return NextResponse.json({ error: "Cada fila debe ser un objeto" }, { status: 400 })

  // Plan gratis (solo con los pagos activados): máximo de cuentas.
  if (table === "accounts" && paymentsEnabled()) {
    const plan = await getUserPlan(ctx.userId).catch(() => "pro" as const)
    if (plan === "free") {
      const { data: existing } = await ctx.db.from("accounts").select("id").eq("user_id", ctx.userId)
      const ids = new Set((existing ?? []).map((r: { id: string }) => r.id))
      for (const row of rows as Record<string, unknown>[]) if (typeof row.id === "string") ids.add(row.id)
      if (!canHaveAccounts(plan, true, ids.size)) return NextResponse.json({ error: `El plan gratis permite hasta ${FREE_MAX_ACCOUNTS} cuentas. Pásate a Pro para tener más.`, code: "plan_limit" }, { status: 402 })
    }
  }

  // Plan gratis: hasta 2 metas de ahorro. Las que ya existen se pueden
  // actualizar; no se ocultan ni se borran.
  if (table === "sinking_funds" && paymentsEnabled()) {
    const plan = await getUserPlan(ctx.userId).catch(() => "pro" as const)
    if (plan === "free") {
      const { data: existing } = await ctx.db.from("sinking_funds").select("id").eq("user_id", ctx.userId)
      const ids = new Set((existing ?? []).map((r: { id: string }) => r.id))
      for (const row of rows as Record<string, unknown>[]) if (typeof row.id === "string") ids.add(row.id)
      if (!canHaveGoals(plan, true, ids.size)) return NextResponse.json({ error: `El plan gratis permite hasta ${FREE_MAX_GOALS} metas de ahorro. Pásate a Pro para tener más.`, code: "plan_limit" }, { status: 402 })
    }
  }

  let outgoingRows = rows as Record<string, unknown>[]
  // El saldo de una cuenta que ya existe no lo manda el cliente (ni un
  // dispositivo desactualizado). Una cuenta nueva entra con saldo 0; el
  // movimiento de apertura, si lo hay, lo sube por delta en el servidor.
  if (table === "accounts") {
    const { data: existing, error: existingError } = await ctx.db.from("accounts").select("id").eq("user_id", ctx.userId)
    if (existingError) return NextResponse.json({ error: existingError.message }, { status: 500 })
    outgoingRows = accountsForSaldoSafeUpsert(
      outgoingRows,
      new Set((existing ?? []).map((row: { id: string }) => row.id)),
    )
  }

  const deleteIds = table === "transactions" && Array.isArray(payload?.delete_ids)
    ? payload.delete_ids.filter((id: unknown): id is string => typeof id === "string" && id.length > 0 && id.length <= 200)
    : []

  if (table === "transactions") {
    const writeIds = outgoingRows.map((row) => row.id).filter((id): id is string => typeof id === "string")
    const lookupIds = [...new Set([...writeIds, ...deleteIds])]
    const existingById = new Map<string, ExistingTransaction>()
    if (lookupIds.length) {
      // Por trozos: con todos los ids en una sola dirección, ≈1.600 movimientos ya superaban el límite (error 520).
      const { data: existing, error: existingError } = await forEachIdChunk<ExistingTransaction>(lookupIds, (part) =>
        ctx.db.from("transactions").select("id, cuenta_id, monto, tipo").eq("user_id", ctx.userId).in("id", part))
      if (existingError) return NextResponse.json({ error: existingError.message }, { status: 500 })
      for (const row of existing) existingById.set(row.id, row)
    }
    // Un upsert por cada conjunto de columnas (p. ej. filas con y sin «tienda»):
    // mezcladas, Supabase rellenaba con null y Postgres rechazaba la tanda entera.
    // Si falla un grupo después de otro ya escrito, el saldo se ajusta solo por
    // lo escrito y se responde con error para que el navegador reintente.
    const writtenRows: Record<string, unknown>[] = []
    let writeError: { message: string } | null = null
    for (const group of groupRowsByColumns(outgoingRows)) {
      const { error } = await upsertIgnoringUnknownColumns(
        (rowsToWrite) => ctx.db.from(table).upsert(rowsToWrite),
        withUserId(group, ctx.userId),
      )
      if (error) { writeError = error; break }
      writtenRows.push(...group)
    }
    if (writeError && writtenRows.length === 0) return NextResponse.json({ error: writeError.message }, { status: 500 })
    const happened = classifyTransactionWrites(
      writtenRows.filter((row): row is Record<string, unknown> & { id: string } => typeof row.id === "string"),
      [...existingById.values()],
    )
    const actuallyDeleted: string[] = []
    let deleteError: { message: string } | null = null
    if (deleteIds.length && !writeError) {
      const deletable = deleteIds.filter((id) => existingById.has(id))
      if (deletable.length) {
        // Por trozos de ids. Si falla un trozo después de otro que sí se borró,
        // lo ya borrado se descuenta del saldo igualmente (abajo) y se responde
        // con error para que el navegador reintente el resto: nada queda a medias.
        for (const part of chunk(deletable)) {
          const { error } = await ctx.db.from("transactions").delete().eq("user_id", ctx.userId).in("id", part)
          if (error) { deleteError = error; break }
          actuallyDeleted.push(...part)
        }
        if (deleteError && actuallyDeleted.length === 0) {
          if (happened.inserted.length) await forEachIdChunk(happened.inserted, (part) => ctx.db.from("transactions").delete().eq("user_id", ctx.userId).in("id", part))
          if (happened.updated.length) {
            const restore = happened.updated.map((id) => existingById.get(id)).filter((row): row is ExistingTransaction => !!row)
            if (restore.length) await ctx.db.from("transactions").upsert(withUserId(restore as unknown as Record<string, unknown>[], ctx.userId))
          }
          return NextResponse.json({ error: deleteError.message }, { status: 500 })
        }
      }
    }
    const existingLedger = [...existingById.values()].map((row) => ({
      id: row.id,
      cuenta_id: row.cuenta_id,
      monto: Number(row.monto),
      tipo: row.tipo,
    }))
    const incomingLedger = writtenRows
      .filter((row): row is Record<string, unknown> & { id: string } => typeof row.id === "string")
      .map(toLedgerTx)
      .filter((row): row is NonNullable<typeof row> => row !== null)
    const computedDeltas = netSaldoDeltasFromWrites({ incoming: incomingLedger, existing: existingLedger, deletedIds: actuallyDeleted })
    try {
      if (computedDeltas.length) {
        await applyComputedSaldoDeltas(ctx.db, ctx.userId, computedDeltas)
      }
    } catch (error) {
      if (happened.inserted.length) await forEachIdChunk(happened.inserted, (part) => ctx.db.from("transactions").delete().eq("user_id", ctx.userId).in("id", part))
      if (happened.updated.length) {
        const restore = happened.updated.map((id) => existingById.get(id)).filter((row): row is ExistingTransaction => !!row)
        if (restore.length) await ctx.db.from("transactions").upsert(withUserId(restore as unknown as Record<string, unknown>[], ctx.userId))
      }
      if (actuallyDeleted.length) {
        const restoreDeleted = actuallyDeleted.map((id) => existingById.get(id)).filter((row): row is ExistingTransaction => !!row)
        if (restoreDeleted.length) await ctx.db.from("transactions").upsert(withUserId(restoreDeleted as unknown as Record<string, unknown>[], ctx.userId))
      }
      return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo actualizar el saldo" }, { status: 500 })
    }
    const partialError = writeError ?? deleteError
    if (partialError) return NextResponse.json({ error: partialError.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  if (table === "categories") {
    const { data: existing, error: existingError } = await ctx.db.from("categories").select("id").eq("user_id", ctx.userId)
    if (existingError) return NextResponse.json({ error: existingError.message }, { status: 500 })
    outgoingRows = prepareCategoryRowsForUpsert(
      outgoingRows,
      new Set((existing ?? []).map((row: { id: string }) => row.id)),
    )
  }

  if (table === "accounts") {
    // Las cuentas que ya existen van SIN saldo y las nuevas CON saldo 0. Si se
    // mandan juntas en un solo upsert, Supabase rellena el saldo que falta con
    // null y Postgres rechaza toda la tanda («null value in column saldo»):
    // desde el 27-nov eso bloqueaba el guardado de quien creaba una 2.ª cuenta.
    // Por eso van en upserts separados, cada uno con sus propias columnas.
    for (const group of groupRowsByColumns(outgoingRows)) {
      const { error } = await upsertIgnoringUnknownColumns(
        (rowsToWrite) => ctx.db.from(table).upsert(rowsToWrite),
        withUserId(group, ctx.userId),
      )
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json({ ok: true })
  }

  if (table === "wealth_goals") {
    outgoingRows = excludeLegacySeededStaircaseRows(outgoingRows)
    if (outgoingRows.length === 0) return NextResponse.json({ ok: true })
  }

  // user_id lo pone SIEMPRE el servidor: el navegador no puede escribir a
  // nombre de otro usuario (y RLS lo rechazaría igualmente).
  // Si el cliente envía una columna que aún no existe en producción (p. ej.
  // interest_* antes de aplicar la migración), se reintenta sin esa columna
  // para no bloquear el resto del guardado (movimientos, etc.).
  const { error } = await upsertIgnoringUnknownColumns(
    (rowsToWrite) => ctx.db.from(table).upsert(rowsToWrite),
    withUserId(outgoingRows, ctx.userId),
  )
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}


async function deleteTransactionsWithSaldo(
  ctx: NonNullable<Awaited<ReturnType<typeof getDataContext>>>,
  ids: string[],
) {
  const { data: existing, error: existingError } = await forEachIdChunk<ExistingTransaction>(ids, (part) => ctx.db
    .from("transactions")
    .select("id, cuenta_id, monto, tipo")
    .eq("user_id", ctx.userId)
    .in("id", part))
  if (existingError) return NextResponse.json({ error: existingError.message }, { status: 500 })
  const rows = existing
  if (!rows.length) return NextResponse.json({ ok: true })
  const existingLedger = rows.map((row) => ({
    id: row.id,
    cuenta_id: row.cuenta_id,
    monto: Number(row.monto),
    tipo: row.tipo,
  }))
  const computedDeltas = netSaldoDeltasFromWrites({
    incoming: [],
    existing: existingLedger,
    deletedIds: rows.map((row) => row.id),
  })
  const { error: deleteError } = await forEachIdChunk(rows.map((row) => row.id), (part) => ctx.db
    .from("transactions")
    .delete()
    .eq("user_id", ctx.userId)
    .in("id", part))
  if (deleteError) return NextResponse.json({ error: deleteError.message }, { status: 500 })
  try {
    const accountIds = [...new Set(computedDeltas.map((d) => d.accountId))]
    const { data: accounts } = accountIds.length
      ? await forEachIdChunk<{ id: string }>(accountIds, (part) => ctx.db.from("accounts").select("id").eq("user_id", ctx.userId).in("id", part))
      : { data: [] }
    const existingAccounts = new Set((accounts ?? []).map((row: { id: string }) => row.id))
    await applyComputedSaldoDeltas(
      ctx.db,
      ctx.userId,
      computedDeltas.filter((delta) => existingAccounts.has(delta.accountId)),
    )
  } catch (error) {
    await ctx.db.from("transactions").upsert(withUserId(rows as unknown as Record<string, unknown>[], ctx.userId))
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo actualizar el saldo" }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request, { params }: { params: Promise<{ table: string }> }) {
  const { table } = await params
  if (!checkTable(table)) return NextResponse.json({ error: "Tabla no permitida" }, { status: 400 })
  const ctx = await getDataContext()
  if (!ctx) return unauthorizedResponse()

  const denied = await rejectFreeProWrite(table, ctx.userId)
  if (denied) return denied

  let body: Record<string, unknown>
  try {
    const parsed: unknown = await request.json()
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return NextResponse.json({ error: "El cuerpo JSON no es válido" }, { status: 400 })
    body = parsed as Record<string, unknown>
  } catch { return NextResponse.json({ error: "El cuerpo JSON no es válido" }, { status: 400 }) }
  if (Array.isArray(body.ids)) {
    if (body.ids.length === 0) return NextResponse.json({ ok: true })
    if (body.ids.length > 10_000 || !body.ids.every((id: unknown) => typeof id === "string" && id.length <= 200)) return NextResponse.json({ error: "Lista de identificadores no válida" }, { status: 400 })
    if (table === "transactions") {
      return deleteTransactionsWithSaldo(ctx, body.ids)
    }
    const { error } = await forEachIdChunk(body.ids as string[], (part) => ctx.db.from(table).delete().eq("user_id", ctx.userId).in("id", part))
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }
  const allowedDeleteColumns = table === "watchlist" ? ["symbol"] : ["id"]
  if (typeof body.column === "string" && allowedDeleteColumns.includes(body.column) && typeof body.value === "string" && body.value.length <= 200) {
    const column: string = body.column
    const value: string = body.value
    const { error } = await ctx.db.from(table).delete().eq("user_id", ctx.userId).eq(column, value)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }
  return NextResponse.json({ error: "Falta ids o column/value" }, { status: 400 })
}
