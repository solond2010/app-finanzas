import "server-only"

import { supabaseServer } from "@/lib/supabase-server"
import { getUserPlan, getUserPlanRow, paymentsEnabled } from "@/lib/server/billing"
import { applySaldoDelta } from "@/lib/server/saldo-delta"
import { MCP_TAG, signedAmount, type AddTransactionInput, type AddTransferInput, type McpAccount, type McpCashFlowTx, type McpCategory, type McpPlanContext, type McpTransaction } from "@/lib/mcp/tools"
import { buildTransferPair } from "@/lib/transfer-pair"
import type { ImportCommitResult, ImportPreviewPayload, McpImportStore } from "@/lib/mcp/import-transactions"

function asAccount(row: { id: string; nombre: string; saldo: number | string; currency: string | null }): McpAccount {
  return { id: row.id, nombre: row.nombre, saldo: Number(row.saldo), currency: row.currency }
}

function asCategory(row: { id: string; name: string; kind: string | null }): McpCategory {
  return { id: row.id, name: row.name, kind: row.kind }
}

function asTags(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []
}

function asTransaction(row: {
  id: string
  cuenta_id: string
  monto: number | string
  fecha: string
  tipo: "gasto" | "ingreso"
  categoria: string
  descripcion: string | null
  created_at: string | null
  tags?: unknown
}): McpTransaction {
  const tags = asTags(row.tags)
  return {
    id: row.id,
    cuenta_id: row.cuenta_id,
    monto: Number(row.monto),
    fecha: row.fecha,
    tipo: row.tipo,
    categoria: row.categoria,
    descripcion: row.descripcion ?? "",
    created_at: row.created_at ?? "",
    tags,
    traspaso: tags.includes("traspaso"),
  }
}

function normalizeName(value: string): string {
  return value.trim().toLocaleLowerCase("es")
}

export const supabaseMcpStore: McpImportStore = {
  async listAccounts(userId) {
    const { data, error } = await supabaseServer
      .from("accounts")
      .select("id, nombre, saldo, currency")
      .eq("user_id", userId)
      .order("nombre", { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []).map((row) => asAccount(row as never))
  },

  async listCategories(userId) {
    const { data, error } = await supabaseServer
      .from("categories")
      .select("id, name, kind")
      .eq("user_id", userId)
      .order("name", { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []).map((row) => asCategory(row as never))
  },

  async findAccount(userId, idOrName) {
    const byId = await supabaseServer
      .from("accounts")
      .select("id, nombre, saldo, currency")
      .eq("user_id", userId)
      .eq("id", idOrName)
      .maybeSingle()
    if (byId.error) throw new Error(byId.error.message)
    if (byId.data) return asAccount(byId.data as never)

    const { data, error } = await supabaseServer
      .from("accounts")
      .select("id, nombre, saldo, currency")
      .eq("user_id", userId)
    if (error) throw new Error(error.message)
    const matches = (data ?? []).filter((row) => normalizeName((row as { nombre: string }).nombre) === normalizeName(idOrName))
    return matches.length === 1 ? asAccount(matches[0] as never) : null
  },

  async findCategory(userId, idOrName) {
    const byId = await supabaseServer
      .from("categories")
      .select("id, name, kind")
      .eq("user_id", userId)
      .eq("id", idOrName)
      .maybeSingle()
    if (byId.error) throw new Error(byId.error.message)
    if (byId.data) return asCategory(byId.data as never)

    const { data, error } = await supabaseServer
      .from("categories")
      .select("id, name, kind")
      .eq("user_id", userId)
    if (error) throw new Error(error.message)
    const matches = (data ?? []).filter((row) => normalizeName((row as { name: string }).name) === normalizeName(idOrName))
    return matches.length === 1 ? asCategory(matches[0] as never) : null
  },

  async getPlan(userId) {
    const [plan, row, accounts, funds] = await Promise.all([
      getUserPlan(userId),
      getUserPlanRow(userId),
      supabaseServer.from("accounts").select("id").eq("user_id", userId),
      supabaseServer.from("sinking_funds").select("id").eq("user_id", userId),
    ])
    if (accounts.error) throw new Error(accounts.error.message)
    if (funds.error) throw new Error(funds.error.message)
    const context: McpPlanContext = {
      plan,
      paymentsEnabled: paymentsEnabled(),
      source: row?.source ?? null,
      accountCount: accounts.data?.length ?? 0,
      goalCount: funds.data?.length ?? 0,
    }
    return context
  },

  async insertTransaction(userId, input: AddTransactionInput) {
    const id = crypto.randomUUID()
    const createdAt = new Date().toISOString()
    const { error: insertError } = await supabaseServer.from("transactions").insert({
      id,
      cuenta_id: input.account.id,
      monto: input.monto,
      fecha: input.fecha,
      tipo: input.tipo,
      categoria: input.category.name,
      es_necesidad: false,
      descripcion: input.descripcion,
      tags: [MCP_TAG],
      user_id: userId,
      created_at: createdAt,
    })
    if (insertError) throw new Error(insertError.message)

    const delta = signedAmount(input.tipo, input.monto)
    try {
      await applySaldoDelta(supabaseServer, userId, input.account.id, delta)
    } catch (error) {
      await supabaseServer.from("transactions").delete().eq("user_id", userId).eq("id", id)
      throw new Error(error instanceof Error ? error.message : "No se pudo actualizar el saldo")
    }

    return {
      id,
      cuenta_id: input.account.id,
      monto: input.monto,
      fecha: input.fecha,
      tipo: input.tipo,
      categoria: input.category.name,
      descripcion: input.descripcion,
      created_at: createdAt,
      tags: [MCP_TAG],
      traspaso: false,
    }
  },

  async insertTransfer(userId, input: AddTransferInput) {
    const outgoingId = crypto.randomUUID()
    const incomingId = crypto.randomUUID()
    const pairId = crypto.randomUUID()
    const createdAt = new Date().toISOString()
    const pair = buildTransferPair({
      sourceId: input.origen.id,
      destinationId: input.destino.id,
      sourceAmount: input.monto,
      destinationAmount: input.montoDestino,
      fecha: input.fecha,
      note: input.descripcion,
      sourceName: input.origen.nombre,
      destinationName: input.destino.nombre,
      outgoingId,
      incomingId,
      pairId,
      extraTags: [MCP_TAG],
      createdAt,
      userId,
    })

    const { error: insertError } = await supabaseServer.from("transactions").insert([
      pair.outgoing,
      pair.incoming,
    ])
    if (insertError) throw new Error(insertError.message)

    let originDeltaApplied = false
    try {
      await applySaldoDelta(supabaseServer, userId, input.origen.id, -input.monto)
      originDeltaApplied = true
      await applySaldoDelta(supabaseServer, userId, input.destino.id, input.montoDestino)
    } catch (error) {
      if (originDeltaApplied) {
        await applySaldoDelta(supabaseServer, userId, input.origen.id, input.monto).catch(() => undefined)
      }
      await supabaseServer.from("transactions").delete().eq("user_id", userId).in("id", [outgoingId, incomingId])
      throw new Error(error instanceof Error ? error.message : "No se pudo actualizar el saldo")
    }

    const [origenFresh, destinoFresh] = await Promise.all([
      supabaseServer.from("accounts").select("id, nombre, saldo, currency").eq("user_id", userId).eq("id", input.origen.id).maybeSingle(),
      supabaseServer.from("accounts").select("id, nombre, saldo, currency").eq("user_id", userId).eq("id", input.destino.id).maybeSingle(),
    ])
    if (origenFresh.error) throw new Error(origenFresh.error.message)
    if (destinoFresh.error) throw new Error(destinoFresh.error.message)
    const origenSaldo = origenFresh.data ? Number((origenFresh.data as { saldo: number | string }).saldo) : Math.round((input.origen.saldo - input.monto) * 100) / 100
    const destinoSaldo = destinoFresh.data ? Number((destinoFresh.data as { saldo: number | string }).saldo) : Math.round((input.destino.saldo + input.montoDestino) * 100) / 100

    const outgoing: McpTransaction = {
      id: outgoingId,
      cuenta_id: input.origen.id,
      monto: input.monto,
      fecha: input.fecha,
      tipo: "gasto",
      categoria: pair.outgoing.categoria,
      descripcion: pair.descripcion,
      created_at: createdAt,
      tags: pair.tags,
      traspaso: true,
    }
    const incoming: McpTransaction = {
      id: incomingId,
      cuenta_id: input.destino.id,
      monto: input.montoDestino,
      fecha: input.fecha,
      tipo: "ingreso",
      categoria: pair.incoming.categoria,
      descripcion: pair.descripcion,
      created_at: createdAt,
      tags: pair.tags,
      traspaso: true,
    }
    return {
      origen: { id: input.origen.id, nombre: input.origen.nombre, monto: input.monto, currency: input.origen.currency, saldo: origenSaldo },
      destino: { id: input.destino.id, nombre: input.destino.nombre, monto: input.montoDestino, currency: input.destino.currency, saldo: destinoSaldo },
      fecha: input.fecha,
      descripcion: pair.descripcion,
      transacciones: [outgoing, incoming],
    }
  },

  async getTransaction(userId, id) {
    const { data, error } = await supabaseServer
      .from("transactions")
      .select("id, cuenta_id, monto, fecha, tipo, categoria, descripcion, created_at, tags")
      .eq("user_id", userId)
      .eq("id", id)
      .maybeSingle()
    if (error) throw new Error(error.message)
    return data ? asTransaction(data as never) : null
  },

  async listTransactionsByTag(userId, tag) {
    const { data, error } = await supabaseServer
      .from("transactions")
      .select("id, cuenta_id, monto, fecha, tipo, categoria, descripcion, created_at, tags")
      .eq("user_id", userId)
      .filter("tags", "cs", JSON.stringify([tag]))
      .limit(10)
    if (error) throw new Error(error.message)
    return (data ?? []).map((row) => asTransaction(row as never)).filter((row) => row.tags?.includes(tag))
  },

  async deleteTransactions(userId, ids) {
    if (ids.length === 0) return []
    // Siempre acotado por user_id; el borrado devuelve las filas realmente borradas, así un doble envío no mueve el saldo dos veces.
    const { data, error } = await supabaseServer
      .from("transactions")
      .delete()
      .eq("user_id", userId)
      .in("id", ids)
      .select("*")
    if (error) throw new Error(error.message)
    const removed = (data ?? []) as Array<Record<string, unknown> & { cuenta_id: string; monto: number | string; tipo: string }>
    const applied: Array<{ accountId: string; delta: number }> = []
    try {
      for (const row of removed) {
        const delta = -signedAmount(row.tipo === "ingreso" ? "ingreso" : "gasto", Number(row.monto))
        await applySaldoDelta(supabaseServer, userId, row.cuenta_id, delta)
        applied.push({ accountId: row.cuenta_id, delta })
      }
    } catch (failure) {
      for (const item of applied) await applySaldoDelta(supabaseServer, userId, item.accountId, -item.delta).catch(() => undefined)
      if (removed.length > 0) await supabaseServer.from("transactions").insert(removed)
      throw new Error(failure instanceof Error ? failure.message : "No se pudo actualizar el saldo")
    }
    return removed.map((row) => asTransaction(row as never))
  },

  async listRecentTransactions(userId, limit) {
    const { data, error } = await supabaseServer
      .from("transactions")
      .select("id, cuenta_id, monto, fecha, tipo, categoria, descripcion, created_at, tags")
      .eq("user_id", userId)
      .order("fecha", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit)
    if (error) throw new Error(error.message)
    return (data ?? []).map((row) => asTransaction(row as never))
  },

  async listCashFlowTransactions(userId) {
    const { data, error } = await supabaseServer
      .from("transactions")
      .select("id, cuenta_id, monto, fecha, tipo, categoria, tags")
      .eq("user_id", userId)
    if (error) throw new Error(error.message)
    return (data ?? []).map((row) => {
      const item = row as {
        id: string
        cuenta_id: string
        monto: number | string
        fecha: string
        tipo: string
        categoria?: string | null
        tags?: string[] | null
      }
      const cash: McpCashFlowTx = {
        id: item.id,
        cuenta_id: item.cuenta_id,
        monto: Number(item.monto),
        fecha: item.fecha,
        tipo: item.tipo,
        categoria: item.categoria ?? "",
        tags: Array.isArray(item.tags) ? item.tags : [],
      }
      return cash
    })
  },

async listDuplicateCandidates(userId, fechas) {
    if (fechas.length === 0) return []
    const unique = [...new Set(fechas)]
    const found: Array<{ id: string; cuenta_id: string; monto: number; fecha: string; descripcion: string }> = []
    // Partir el .in("fecha") en bloques para no acercarnos al límite de URL de PostgREST con 500 fechas.
    for (let i = 0; i < unique.length; i += 100) {
      const slice = unique.slice(i, i + 100)
      const { data, error } = await supabaseServer
        .from("transactions")
        .select("id, cuenta_id, monto, fecha, descripcion")
        .eq("user_id", userId)
        .in("fecha", slice)
      if (error) throw new Error(error.message)
      for (const row of data ?? []) {
        const item = row as { id: string; cuenta_id: string; monto: number | string; fecha: string; descripcion: string | null }
        found.push({
          id: item.id,
          cuenta_id: item.cuenta_id,
          monto: Number(item.monto),
          fecha: item.fecha,
          descripcion: item.descripcion ?? "",
        })
      }
    }
    return found
  },

  async countRecentImports(userId, sinceIso) {
    const { count, error } = await supabaseServer
      .from("mcp_import_tokens")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("used_at", sinceIso)
    if (error) throw new Error(error.message)
    return count ?? 0
  },

  async saveImportPreview(row) {
    const { error } = await supabaseServer.from("mcp_import_tokens").insert({
      token_hash: row.tokenHash,
      user_id: row.userId,
      rows_hash: row.rowsHash,
      payload: row.payload,
      import_batch_id: row.importBatchId,
      created_at: row.createdAt,
      expires_at: row.expiresAt,
      used_at: row.usedAt,
      result: row.result,
    })
    if (error) throw new Error(error.message)
  },

  async getImportPreview(tokenHash) {
    const { data, error } = await supabaseServer
      .from("mcp_import_tokens")
      .select("token_hash, user_id, rows_hash, payload, import_batch_id, created_at, expires_at, used_at, result")
      .eq("token_hash", tokenHash)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return null
    const item = data as {
      token_hash: string
      user_id: string
      rows_hash: string
      payload: ImportPreviewPayload
      import_batch_id: string
      created_at: string
      expires_at: string
      used_at: string | null
      result: ImportCommitResult | null
    }
    return {
      tokenHash: item.token_hash,
      userId: item.user_id,
      rowsHash: item.rows_hash,
      payload: item.payload,
      importBatchId: item.import_batch_id,
      createdAt: item.created_at,
      expiresAt: item.expires_at,
      usedAt: item.used_at,
      result: item.result,
    }
  },

  async importFromToken(userId, tokenHash, now = new Date()) {
    const { data, error } = await supabaseServer.rpc("import_mcp_from_token", {
      p_user_id: userId,
      p_token_hash: tokenHash,
      p_now: now.toISOString(),
    })
    if (error) throw new Error(error.message)
    const body = data as {
      ok?: boolean
      status?: number
      error?: string
      imported?: number
      skipped_duplicates?: number
      batch_id?: string
      transactions?: McpTransaction[]
      idempotent?: boolean
    }
    if (!body || body.ok === false) {
      const status = body?.status === 404 ? 404 : 400
      return { ok: false, status, error: body?.error || "No se pudo importar el lote" }
    }
    const transactions = Array.isArray(body.transactions)
      ? body.transactions.map((row) => ({
          id: row.id,
          cuenta_id: row.cuenta_id,
          monto: Number(row.monto),
          fecha: row.fecha,
          tipo: row.tipo,
          categoria: row.categoria,
          descripcion: row.descripcion ?? "",
          created_at: typeof row.created_at === "string" ? row.created_at : now.toISOString(),
        }))
      : []
    return {
      ok: true,
      data: {
        imported: Number(body.imported ?? transactions.length),
        skipped_duplicates: Number(body.skipped_duplicates ?? 0),
        batch_id: String(body.batch_id ?? ""),
        transactions,
        idempotent: Boolean(body.idempotent),
      },
    }
  },
}
