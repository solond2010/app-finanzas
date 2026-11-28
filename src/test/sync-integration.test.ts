// Pruebas contra el proyecto de PRUEBAS de Supabase (nunca producción), con un
// usuario inventado y datos inventados. Se ejecutan solo a mano:
//   INTEGRATION=1 TEST_SUPABASE_URL=… TEST_SUPABASE_ANON_KEY=… TEST_USER_PASSWORD=… npx vitest run src/test/sync-integration.test.ts
import { appendFileSync } from "node:fs"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { beforeAll, describe, expect, it, vi } from "vitest"
import { changedRows, markBatchSaved, planBatches, runBatches, type TxBatch, type TxRow } from "@/lib/sync-batches"

const URL_ = process.env.TEST_SUPABASE_URL ?? ""
const RUN = process.env.INTEGRATION === "1" && !!URL_ && !URL_.includes("owehvuzuqmewcnyxkzbf")
const USER = "5e5e0001-0000-4000-8000-000000000001"
const log = (line: string) => appendFileSync(process.env.REPORT_OUT ?? "/tmp/sync-integration.txt", `${line}\n`)

const state = vi.hoisted(() => ({ db: null as unknown as SupabaseClient }))
vi.mock("@/lib/server/request-context", () => ({
  getDataContext: async () => ({ db: state.db, userId: "5e5e0001-0000-4000-8000-000000000001", email: null }),
  unauthorizedResponse: () => new Response("{}", { status: 401 }),
}))

type Route = typeof import("@/app/api/data/[table]/route")
let route: Route
const params = (table: string) => ({ params: Promise.resolve({ table }) })
async function post(table: string, body: unknown) {
  const res = await route.POST(new Request(`http://test/api/data/${table}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), params(table))
  return { status: res.status, body: await res.json() as { ok?: boolean; error?: string } }
}
async function sendBatch(batch: TxBatch) {
  const r = await post("transactions", { rows: batch.rows, delete_ids: batch.deleteIds })
  if (r.status !== 200) throw new Error(r.body.error ?? `HTTP ${r.status}`)
}
const ACC = "acc_sync_principal"
function tx(i: number, extra: Record<string, unknown> = {}): TxRow {
  const ingreso = i % 7 === 0
  return { id: `${crypto.randomUUID()}`, cuenta_id: ACC, monto: Math.round(((i * 37) % 9000) + 1) / 100, fecha: `20${25 + (i % 2)}-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`, tipo: ingreso ? "ingreso" : "gasto", categoria: ingreso ? "Salario" : "Supermercado", es_necesidad: false, descripcion: `Movimiento inventado ${i}`, tags: [], ...extra }
}
const signed = (rows: TxRow[]) => Math.round(rows.reduce((s, r) => s + (r.tipo === "ingreso" ? 1 : -1) * Number(r.monto), 0) * 100) / 100

async function countTx() {
  const { count, error } = await state.db.from("transactions").select("id", { count: "exact", head: true }).eq("user_id", USER)
  if (error) throw new Error(error.message)
  return count ?? 0
}
async function saldo(id = ACC) {
  const { data, error } = await state.db.from("accounts").select("saldo").eq("user_id", USER).eq("id", id).single()
  if (error) throw new Error(error.message)
  return Number(data.saldo)
}
async function wipe() {
  // Solo filas del usuario inventado de pruebas.
  for (let i = 0; i < 100; i++) {
    const { data } = await state.db.from("transactions").select("id").eq("user_id", USER).limit(100)
    if (!data?.length) break
    await state.db.from("transactions").delete().eq("user_id", USER).in("id", data.map((r) => r.id))
  }
  await state.db.from("accounts").delete().eq("user_id", USER)
}
async function freshAccount() {
  await wipe()
  const r = await post("accounts", { rows: [{ id: ACC, nombre: "Cuenta de prueba", tipo: "corriente", banco: "", saldo: 0, currency: "EUR", objetivo: null, limite_mensual: null, color: "#3b82f6" }] })
  expect(r.status).toBe(200)
}
async function syncAll(rows: TxRow[], synced = new Map<string, string>()) {
  const t = performance.now()
  const batches = planBatches(changedRows(rows, synced), [])
  await runBatches(batches, { send: sendBatch, onBatchSaved: (b) => markBatchSaved(synced, b), wait: async () => {} })
  return { ms: performance.now() - t, batches: batches.length, synced }
}

describe.skipIf(!RUN)("sincronización contra Supabase de PRUEBAS", () => {
  beforeAll(async () => {
    state.db = createClient(URL_, process.env.TEST_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
    const { error } = await state.db.auth.signInWithPassword({ email: "prueba-sync-1@example.invalid", password: process.env.TEST_USER_PASSWORD! })
    if (error) throw new Error(error.message)
    process.env.SUPABASE_URL = URL_
    process.env.SUPABASE_ANON_KEY = process.env.TEST_SUPABASE_ANON_KEY
    route = await import("@/app/api/data/[table]/route")
    log(`\n=== ${new Date().toISOString()} ===`)
  }, 60_000)

  it("REPRODUCE fallo 1 (cuentas): un upsert con cuentas con y sin saldo falla; la ruta arreglada lo guarda", async () => {
    await freshAccount()
    const mixed = [
      { id: ACC, nombre: "Cuenta de prueba", tipo: "corriente", banco: "", currency: "EUR", objetivo: null, limite_mensual: null, color: "#3b82f6", logo_url: null, interest_tae: 2.5, interest_frequency: "monthly", interest_start_date: "2026-01-01", interest_last_payment_date: null, interest_balance_cap: 10000, user_id: USER },
      { id: "acc_sync_nueva", nombre: "Remunerada nueva", tipo: "ahorro", banco: "", currency: "EUR", objetivo: null, limite_mensual: null, color: "#3b82f6", logo_url: null, interest_tae: 3, interest_frequency: "daily", interest_start_date: "2026-11-01", interest_last_payment_date: null, interest_balance_cap: null, user_id: USER, saldo: 0 },
    ]
    const old = await state.db.from("accounts").upsert(mixed)
    log(`fallo1 antes: ${old.error?.message ?? "sin error"}`)
    expect(old.error?.message).toMatch(/null value in column "saldo"/)
    // Saldo previo de la cuenta existente: lo sube un movimiento.
    await sendBatch({ rows: [tx(1, { tipo: "ingreso", monto: 123.45 })], deleteIds: [] })
    expect(await saldo()).toBe(123.45)
    // La app manda el saldo de todas las cuentas; la ruta lo quita a las existentes.
    const r = await post("accounts", { rows: mixed.map(({ user_id: _u, ...row }) => ({ ...row, saldo: 999999 })), preserve_existing_saldo: true })
    log(`fallo1 después: HTTP ${r.status} ${r.body.error ?? "ok"}`)
    expect(r.status).toBe(200)
    expect(await saldo()).toBe(123.45) // el saldo existente NO se pisa
    expect(await saldo("acc_sync_nueva")).toBe(0) // la nueva entra con 0
    const { data } = await state.db.from("accounts").select("id, interest_tae, interest_frequency, interest_balance_cap").eq("user_id", USER).order("id")
    expect(data).toEqual([
      { id: "acc_sync_nueva", interest_tae: 3, interest_frequency: "daily", interest_balance_cap: null },
      { id: ACC, interest_tae: 2.5, interest_frequency: "monthly", interest_balance_cap: 10000 },
    ])
  }, 120_000)

  it("REPRODUCE fallo 2 (dirección larga): buscar todos los ids en una sola consulta, ¿desde cuántos falla?", async () => {
    for (const n of [100, 200, 229, 250, 300, 400, 1_000, 1_700, 2_000, 10_000]) {
      const ids = Array.from({ length: n }, () => crypto.randomUUID())
      const t = performance.now()
      const r = await state.db.from("transactions").select("id, cuenta_id, monto, tipo").eq("user_id", USER).in("id", ids)
      const urlLen = 140 + ids.reduce((s, id) => s + encodeURIComponent(id).length + 3, 0)
      log(`fallo2 antes: ${n} ids, dirección ≈${(urlLen / 1024).toFixed(1)} KB → ${r.error ? `ERROR ${r.status} ${String(r.error.message).slice(0, 60)}` : "ok"} (${Math.round(performance.now() - t)} ms)`)
      if (n >= 1_700) expect(r.error).not.toBeNull()
    }
  }, 120_000)

  for (const n of [0, 1, 199, 200, 201, 500]) {
    it(`guardar ${n} movimientos por tandas: llegan todos y el saldo cuadra`, async () => {
      await freshAccount()
      const rows = Array.from({ length: n }, (_, i) => tx(i))
      const r = await syncAll(rows)
      expect(await countTx()).toBe(n)
      expect(await saldo()).toBe(signed(rows))
      log(`tandas ${n}: ${r.batches} peticiones, ${(r.ms / 1000).toFixed(1)} s, recuento y saldo OK`)
    }, 300_000)
  }

  it("caso parecido a la clienta: 1.700 movimientos, con un cambio y un borrado después", async () => {
    await freshAccount()
    const rows = Array.from({ length: 1_700 }, (_, i) => tx(i, i % 3 === 0 ? { tienda: "Tienda inventada" } : {}))
    const first = await syncAll(rows)
    expect(await countTx()).toBe(1_700)
    expect(await saldo()).toBe(signed(rows))
    // La ruta ANTIGUA habría fallado aquí: un solo POST con los 1.700 ids en la dirección.
    // Un navegador con la versión antigua de la app (un solo POST con todo) también funciona ya:
    const oldClient = await post("transactions", { rows })
    expect(oldClient.status).toBe(200)
    expect(await saldo()).toBe(signed(rows)) // reenviar lo mismo no mueve el saldo
    // Cambio de un movimiento y alta de uno nuevo: solo se envían esos 2.
    const edited = rows.map((r, i) => (i === 10 ? { ...r, monto: Number(r.monto) + 5 } : r))
    const added = [...edited, tx(5_000)]
    const second = await syncAll(added, first.synced)
    expect(second.batches).toBe(1)
    expect(await countTx()).toBe(1_701)
    expect(await saldo()).toBe(signed(added))
    // Borrar 250 (en dos tandas de solo borrados).
    const gone = added.slice(0, 250).map((r) => r.id)
    await runBatches(planBatches([], gone), { send: sendBatch, wait: async () => {} })
    expect(await countTx()).toBe(1_451)
    expect(await saldo()).toBe(signed(added.slice(250)))
    log(`clienta 1.700: ${first.batches} tandas en ${(first.ms / 1000).toFixed(1)} s; cliente antiguo (1 POST) OK; editar+alta = ${second.batches} tanda; borrar 250 OK; saldo cuadra`)
  }, 600_000)

  it("una tanda falla a mitad: no se pierde nada, no se duplica y el saldo no se cuenta dos veces", async () => {
    await freshAccount()
    const rows = Array.from({ length: 1_000 }, (_, i) => tx(i))
    const synced = new Map<string, string>()
    await expect(runBatches(planBatches(rows, []), {
      wait: async () => {},
      onBatchSaved: (b) => markBatchSaved(synced, b),
      send: async (b, i) => { if (i === 2) throw new Error("Fallo simulado de red"); await sendBatch(b) },
    })).rejects.toThrow("Fallo simulado")
    expect(await countTx()).toBe(400)
    expect(await saldo()).toBe(signed(rows.slice(0, 400)))
    // Reintento: solo lo pendiente.
    const retry = await syncAll(rows, synced)
    expect(retry.batches).toBe(3)
    expect(await countTx()).toBe(1_000)
    expect(await saldo()).toBe(signed(rows))
    // Idempotencia: reenviarlo TODO otra vez no cambia nada.
    await syncAll(rows)
    expect(await countTx()).toBe(1_000)
    expect(await saldo()).toBe(signed(rows))
    log(`fallo a mitad: 400 guardados, reintento de 3 tandas, total 1.000; reenvío completo sin duplicar; saldo OK`)
  }, 300_000)

  it("10.000 movimientos por tandas", async () => {
    await freshAccount()
    const rows = Array.from({ length: 10_000 }, (_, i) => tx(i))
    const oldBody = JSON.stringify({ rows }).length
    const r = await syncAll(rows)
    expect(await countTx()).toBe(10_000)
    expect(await saldo()).toBe(signed(rows))
    const big = Array.from({ length: 20_000 }, (_, i) => tx(i))
    log(`10.000: ${r.batches} tandas en ${(r.ms / 1000).toFixed(1)} s; recuento y saldo OK. Cuerpo de UNA petición antigua: 10k = ${(oldBody / 1048576).toFixed(2)} MB, 20k = ${(JSON.stringify({ rows: big }).length / 1048576).toFixed(2)} MB (límite Vercel 4,5 MB); tanda nueva ≈ ${(JSON.stringify({ rows: rows.slice(0, 200) }).length / 1024).toFixed(0)} KB`)
    await wipe()
  }, 900_000)
})
