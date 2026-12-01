import { describe, expect, it } from "vitest"
import {
  addTransactionTool,
  addTransferTool,
  applyDeleteInStore,
  applyTransferInStore,
  deleteTransactionTool,
  canCreateAccountForPlan,
  categoryMatchesTipo,
  ledgerSaldo,
  listAccountsTool,
  listCategoriesTool,
  listRecentTransactionsTool,
  parseFecha,
  parseLimit,
  parseMonto,
  parseTipo,
  signedAmount,
  type McpAccount,
  type McpCategory,
  type McpPlanContext,
  type McpStore,
  type McpTransaction,
} from "@/lib/mcp/tools"
import { countsTowardCashFlow } from "@/lib/calculations"
import type { Transaction } from "@/lib/store"

const account: McpAccount = { id: "acc-1", nombre: "Efectivo", saldo: 100, currency: "EUR" }
const comida: McpCategory = { id: "cat-1", name: "Comida", kind: "gasto" }
const nomina: McpCategory = { id: "cat-2", name: "Nómina", kind: "ingreso" }
const general: McpCategory = { id: "cat-3", name: "General", kind: "both" }

function memoryStore(init?: { accounts?: McpAccount[]; categories?: McpCategory[]; transactions?: McpTransaction[]; plan?: McpPlanContext }): McpStore & { transactions: McpTransaction[]; accounts: McpAccount[] } {
  const accounts = (init?.accounts ?? [account]).map((item) => ({ ...item }))
  const categories = (init?.categories ?? [comida, nomina, general]).map((item) => ({ ...item }))
  const transactions = [...(init?.transactions ?? [])]
  const plan: McpPlanContext = init?.plan ?? {
    plan: "free",
    paymentsEnabled: true,
    source: null,
    accountCount: accounts.length,
    goalCount: 0,
  }
  const store: McpStore & { transactions: McpTransaction[]; accounts: McpAccount[] } = {
    accounts,
    transactions,
    async listAccounts() { return accounts },
    async listCategories() { return categories },
    async findAccount(_userId, idOrName) {
      const needle = idOrName.trim().toLocaleLowerCase("es")
      return accounts.find((item) => item.id === idOrName || item.nombre.toLocaleLowerCase("es") === needle) ?? null
    },
    async findCategory(_userId, idOrName) {
      const needle = idOrName.trim().toLocaleLowerCase("es")
      return categories.find((item) => item.id === idOrName || item.name.toLocaleLowerCase("es") === needle) ?? null
    },
    async getPlan() { return { ...plan, accountCount: accounts.length } },
    async getTransaction(_userId, id) { return transactions.find((row) => row.id === id) ?? null },
    async listTransactionsByTag(_userId, tag) { return transactions.filter((row) => row.tags?.includes(tag)) },
    async deleteTransactions(_userId, ids) { return applyDeleteInStore(accounts, transactions, ids) },
    async insertTransfer(_userId, input) {
      return applyTransferInStore(accounts, transactions, input, {
        outgoingId: `tx-${transactions.length + 1}`,
        incomingId: `tx-${transactions.length + 2}`,
        pairId: `pair-${transactions.length + 1}`,
        createdAt: "2026-12-01T02:00:00.000Z",
      })
    },
    async insertTransaction(_userId, input) {
      const created: McpTransaction = {
        id: `tx-${transactions.length + 1}`,
        cuenta_id: input.account.id,
        monto: input.monto,
        fecha: input.fecha,
        tipo: input.tipo,
        categoria: input.category.name,
        descripcion: input.descripcion,
        created_at: "2026-11-25T12:00:00.000Z",
      }
      transactions.push(created)
      const target = accounts.find((item) => item.id === input.account.id)
      if (target) target.saldo += signedAmount(input.tipo, input.monto)
      return created
    },
    async listRecentTransactions(_userId, limit) {
      return [...transactions].reverse().slice(0, limit)
    },
    async listCashFlowTransactions() {
      return transactions.map((row) => ({
        id: row.id,
        cuenta_id: row.cuenta_id,
        monto: row.monto,
        fecha: row.fecha,
        tipo: row.tipo,
        categoria: row.categoria,
        tags: row.tags ?? [],
      }))
    },
  }
  return store
}

describe("validación MCP", () => {
  it("parsea importes con coma y rechaza valores inválidos", () => {
    expect(parseMonto("12,50")).toBe(12.5)
    expect(parseMonto(3.456)).toBe(3.46)
    expect(parseMonto(0)).toBeNull()
    expect(parseMonto(-5)).toBeNull()
    expect(parseMonto("abc")).toBeNull()
    expect(parseMonto(2_000_000)).toBeNull()
  })

  it("exige tipo gasto o ingreso y una fecha ISO", () => {
    expect(parseTipo("gasto")).toBe("gasto")
    expect(parseTipo("traspaso")).toBeNull()
    expect(parseFecha("2026-11-25")).toBe("2026-11-25")
    expect(parseFecha("25/11/2026")).toBeNull()
    expect(parseFecha(undefined, new Date("2026-11-25T23:30:00+01:00"))).toBe("2026-11-25")
    expect(parseLimit(10)).toBe(10)
    expect(parseLimit(0)).toBeNull()
    expect(parseLimit(51)).toBeNull()
  })

  it("firma el saldo igual que el cliente y el trigger SQL", () => {
    expect(signedAmount("gasto", 20)).toBe(-20)
    expect(signedAmount("ingreso", 20)).toBe(20)
    expect(ledgerSaldo([
      { tipo: "ingreso", monto: 100 },
      { tipo: "gasto", monto: 30 },
      { tipo: "traspaso", monto: 10 },
    ])).toBe(60)
  })

  it("comprueba que la categoría corresponda al tipo", () => {
    expect(categoryMatchesTipo(comida, "gasto")).toBe(true)
    expect(categoryMatchesTipo(comida, "ingreso")).toBe(false)
    expect(categoryMatchesTipo(general, "ingreso")).toBe(true)
  })

  it("respeta el tope de cuentas del plan solo al crear cuentas, no al apuntar un movimiento", () => {
    const atCap: McpPlanContext = { plan: "free", paymentsEnabled: true, source: null, accountCount: 3, goalCount: 0 }
    expect(canCreateAccountForPlan(atCap)).toBe(false)
    expect(canCreateAccountForPlan({ ...atCap, accountCount: 2 })).toBe(true)
  })
})

describe("herramientas MCP", () => {
  it("lista cuentas y categorías del usuario", async () => {
    const store = memoryStore()
    const accounts = await listAccountsTool(store, "user-test")
    const categories = await listCategoriesTool(store, "user-test")
    expect(accounts.ok && accounts.data).toEqual([account])
    expect(categories.ok && categories.data.map((item) => item.name)).toEqual(["Comida", "Nómina", "General"])
  })

  it("apunta un gasto, actualiza el saldo y no pisa otros movimientos", async () => {
    const store = memoryStore({
      transactions: [{
        id: "tx-previo",
        cuenta_id: "acc-1",
        monto: 8,
        fecha: "2026-11-20",
        tipo: "gasto",
        categoria: "Comida",
        descripcion: "ya existía",
        created_at: "2026-11-20T10:00:00.000Z",
      }],
    })
    const result = await addTransactionTool(store, "user-test", {
      tipo: "gasto",
      monto: "12,50",
      cuenta: "Efectivo",
      categoria: "comida",
      fecha: "2026-11-25",
      nota: "Café",
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.monto).toBe(12.5)
    expect(result.data.categoria).toBe("Comida")
    expect(result.data.descripcion).toBe("Café")
    expect(store.accounts[0].saldo).toBe(87.5)
    expect(store.transactions.map((item) => item.id)).toEqual(["tx-previo", "tx-2"])
  })

  it("apunta un ingreso por id de cuenta y categoría", async () => {
    const store = memoryStore()
    const result = await addTransactionTool(store, "user-test", {
      tipo: "ingreso",
      monto: 50,
      cuenta_id: "acc-1",
      categoria_id: "cat-2",
    }, new Date("2026-11-25T08:00:00+01:00"))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.tipo).toBe("ingreso")
    expect(result.data.fecha).toBe("2026-11-25")
    expect(store.accounts[0].saldo).toBe(150)
  })

  it("rechaza entradas inválidas sin escribir", async () => {
    const store = memoryStore()
    const badTipo = await addTransactionTool(store, "user-test", { tipo: "traspaso", monto: 10, cuenta: "Efectivo", categoria: "Comida" })
    const badAccount = await addTransactionTool(store, "user-test", { tipo: "gasto", monto: 10, cuenta: "No existe", categoria: "Comida" })
    const badKind = await addTransactionTool(store, "user-test", { tipo: "ingreso", monto: 10, cuenta: "Efectivo", categoria: "Comida" })
    expect(badTipo).toEqual({ ok: false, status: 400, error: "tipo debe ser gasto o ingreso" })
    expect(badAccount).toEqual({ ok: false, status: 400, error: "La cuenta no existe" })
    expect(badKind).toEqual({ ok: false, status: 400, error: "La categoría no corresponde al tipo de movimiento" })
    expect(store.transactions).toHaveLength(0)
    expect(store.accounts[0].saldo).toBe(100)
  })

  it("lista los movimientos recientes con un límite", async () => {
    const store = memoryStore()
    await addTransactionTool(store, "user-test", { tipo: "gasto", monto: 1, cuenta: "Efectivo", categoria: "Comida", fecha: "2026-11-01" })
    await addTransactionTool(store, "user-test", { tipo: "gasto", monto: 2, cuenta: "Efectivo", categoria: "Comida", fecha: "2026-11-02" })
    const listed = await listRecentTransactionsTool(store, "user-test", { limit: 1 })
    expect(listed.ok && listed.data.map((item) => item.monto)).toEqual([2])
    const bad = await listRecentTransactionsTool(store, "user-test", { limit: 99 })
    expect(bad.ok).toBe(false)
  })

  it("permite apuntar un movimiento en un plan gratuito que ya está en el tope de cuentas", async () => {
    const store = memoryStore({
      plan: { plan: "free", paymentsEnabled: true, source: null, accountCount: 3, goalCount: 2 },
    })
    const result = await addTransactionTool(store, "user-test", {
      tipo: "gasto",
      monto: 4,
      cuenta: "Efectivo",
      categoria: "Comida",
      fecha: "2026-11-25",
    })
    expect(result.ok).toBe(true)
  })
})

describe("add_transaction no crea categorías", () => {
  it("rechaza una categoría inexistente y no inserta ninguna fila en categories", async () => {
    const store = memoryStore({
      accounts: [{ id: "acc-1", nombre: "Cuenta", saldo: 10, currency: "EUR" }],
      categories: [{ id: "cat_comida", name: "Comida", kind: "gasto" }],
    })
    const before = (await store.listCategories("user-test")).map((item) => item.id)
    const result = await addTransactionTool(store, "user-test", {
      cuenta: "acc-1",
      tipo: "gasto",
      monto: 1,
      categoria: "NoExiste",
    })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/categoría no existe/i)
    const after = (await store.listCategories("user-test")).map((item) => item.id)
    expect(after).toEqual(before)
    expect(after).toEqual(["cat_comida"])
  })
})

describe("add_transfer", () => {
  const ahorro: McpAccount = { id: "acc-2", nombre: "Ahorro", saldo: 40, currency: "EUR" }
  const usd: McpAccount = { id: "acc-3", nombre: "Dólares", saldo: 20, currency: "USD" }

  it("mueve el saldo entre dos cuentas propias y no cuenta en el resumen de caja", async () => {
    const store = memoryStore({ accounts: [account, ahorro] })
    const result = await addTransferTool(store, "user-test", {
      cuenta_origen: "Efectivo",
      cuenta_destino: "Ahorro",
      monto: "25,50",
      fecha: "2026-12-01",
      nota: "Hucha",
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.descripcion).toBe("Hucha · de Efectivo a Ahorro")
    expect(result.data.origen.monto).toBe(25.5)
    expect(result.data.destino.monto).toBe(25.5)
    expect(result.data.origen.saldo).toBe(74.5)
    expect(result.data.destino.saldo).toBe(65.5)
    expect(result.data.transacciones).toHaveLength(2)
    expect(result.data.transacciones.map((item) => item.tipo)).toEqual(["gasto", "ingreso"])
    expect(result.data.transacciones.every((item) => item.traspaso && item.categoria === "Transferencia")).toBe(true)
    expect(result.data.transacciones[0].tags?.includes("traspaso")).toBe(true)
    expect(result.data.transacciones[0].tags?.some((tag) => tag.startsWith("traspaso:"))).toBe(true)

    const listed = await listRecentTransactionsTool(store, "user-test", { limit: 10 })
    expect(listed.ok).toBe(true)
    if (!listed.ok) return
    expect(listed.data).toHaveLength(2)
    expect(listed.data.every((item) => item.traspaso === true)).toBe(true)

    const asApp = store.transactions.map((row) => ({
      id: row.id,
      cuenta_id: row.cuenta_id,
      monto: row.monto,
      fecha: row.fecha,
      tipo: row.tipo,
      categoria: row.categoria,
      es_necesidad: false,
      descripcion: row.descripcion,
      tags: row.tags ?? [],
    })) as Transaction[]
    expect(asApp.every((row) => !countsTowardCashFlow(row, asApp))).toBe(true)
  })

  it("rechaza cuentas iguales, inexistentes, importe 0 y fecha inválida sin escribir", async () => {
    const store = memoryStore({ accounts: [account, ahorro] })
    const same = await addTransferTool(store, "user-test", { cuenta_origen: "Efectivo", cuenta_destino: "efectivo", monto: 10, fecha: "2026-12-01" })
    const missing = await addTransferTool(store, "user-test", { cuenta_origen: "Efectivo", cuenta_destino: "No existe", monto: 10, fecha: "2026-12-01" })
    const zero = await addTransferTool(store, "user-test", { cuenta_origen: "Efectivo", cuenta_destino: "Ahorro", monto: 0, fecha: "2026-12-01" })
    const badDate = await addTransferTool(store, "user-test", { cuenta_origen: "Efectivo", cuenta_destino: "Ahorro", monto: 10, fecha: "01/12/2026" })
    expect(same).toEqual({ ok: false, status: 400, error: "La cuenta de origen y la de destino deben ser distintas" })
    expect(missing).toEqual({ ok: false, status: 400, error: "La cuenta de destino no existe" })
    expect(zero).toEqual({ ok: false, status: 400, error: "monto debe ser un número mayor que 0" })
    expect(badDate).toEqual({ ok: false, status: 400, error: "fecha debe ser una fecha válida con formato YYYY-MM-DD" })
    expect(store.transactions).toHaveLength(0)
    expect(store.accounts.map((item) => item.saldo)).toEqual([100, 40])
  })

  it("exige monto_destino si las divisas son distintas y lo acepta cuando se indica", async () => {
    const store = memoryStore({ accounts: [account, usd] })
    const missing = await addTransferTool(store, "user-test", { cuenta_origen: "Efectivo", cuenta_destino: "Dólares", monto: 10, fecha: "2026-12-01" })
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.error).toMatch(/monto_destino/)
    expect(store.transactions).toHaveLength(0)
    const ok = await addTransferTool(store, "user-test", {
      cuenta_origen: "acc-1",
      cuenta_destino: "acc-3",
      monto: 10,
      monto_destino: 11.5,
      fecha: "2026-12-01",
    })
    expect(ok.ok).toBe(true)
    if (!ok.ok) return
    expect(ok.data.destino.monto).toBe(11.5)
    expect(store.accounts.find((item) => item.id === "acc-1")?.saldo).toBe(90)
    expect(store.accounts.find((item) => item.id === "acc-3")?.saldo).toBe(31.5)
  })
})

describe("delete_transaction", () => {
  const ahorro: McpAccount = { id: "acc-2", nombre: "Ahorro", saldo: 40, currency: "EUR" }

  it("en dos pasos: sin confirmar solo enseña el movimiento; con confirmar=true borra y devuelve el saldo", async () => {
    const store = memoryStore()
    const added = await addTransactionTool(store, "user-test", { tipo: "gasto", monto: 12.5, cuenta: "Efectivo", categoria: "Comida", fecha: "2026-12-01", nota: "Café" })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    const id = added.data.id
    expect(store.accounts[0].saldo).toBe(87.5)

    for (const args of [{ id }, { id, confirmar: false }]) {
      const preview = await deleteTransactionTool(store, "user-test", args)
      expect(preview.ok).toBe(true)
      if (!preview.ok) return
      expect(preview.data.borrado).toBe(false)
      expect(preview.data.requiere_confirmacion).toBe(true)
      expect(preview.data.movimientos).toEqual([expect.objectContaining({ id, fecha: "2026-12-01", monto: 12.5, cuenta: "Efectivo", nota: "Café", traspaso: false })])
      expect(store.transactions).toHaveLength(1)
      expect(store.accounts[0].saldo).toBe(87.5)
    }

    const done = await deleteTransactionTool(store, "user-test", { id, confirmar: true })
    expect(done.ok).toBe(true)
    if (!done.ok) return
    expect(done.data.borrado).toBe(true)
    expect(done.data.saldos?.[0]).toEqual(expect.objectContaining({ cuenta: "Efectivo", saldo: 100 }))
    expect(store.transactions).toHaveLength(0)
    expect(store.accounts[0].saldo).toBe(100)

    const again = await deleteTransactionTool(store, "user-test", { id, confirmar: true })
    expect(again).toEqual({ ok: false, status: 404, error: "El movimiento no existe" })
    expect(store.accounts[0].saldo).toBe(100)
  })

  it("solo borra movimientos del usuario autenticado", async () => {
    const store = memoryStore()
    const added = await addTransactionTool(store, "dueno", { tipo: "gasto", monto: 5, cuenta: "Efectivo", categoria: "Comida", fecha: "2026-12-01" })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    const scoped: McpStore = {
      ...store,
      getTransaction: async (userId, id) => (userId === "dueno" ? store.getTransaction(userId, id) : null),
    }
    const intruso = await deleteTransactionTool(scoped, "intruso", { id: added.data.id, confirmar: true })
    expect(intruso).toEqual({ ok: false, status: 404, error: "El movimiento no existe" })
    expect(store.transactions).toHaveLength(1)
    expect(store.accounts[0].saldo).toBe(95)
    const propio = await deleteTransactionTool(scoped, "dueno", { id: added.data.id, confirmar: true })
    expect(propio.ok).toBe(true)
    expect(store.accounts[0].saldo).toBe(100)
  })

  it("si es un traspaso, enseña y borra las dos partes y deja bien los dos saldos", async () => {
    const store = memoryStore({ accounts: [account, ahorro] })
    const moved = await addTransferTool(store, "user-test", { cuenta_origen: "Efectivo", cuenta_destino: "Ahorro", monto: 30, fecha: "2026-12-01" })
    expect(moved.ok).toBe(true)
    if (!moved.ok) return
    const [outId, inId] = moved.data.transacciones.map((row) => row.id)
    expect(store.accounts.map((item) => item.saldo)).toEqual([70, 70])

    const preview = await deleteTransactionTool(store, "user-test", { id: inId })
    expect(preview.ok).toBe(true)
    if (!preview.ok) return
    expect(preview.data.traspaso).toBe(true)
    expect(preview.data.movimientos.map((row) => row.id).sort()).toEqual([outId, inId].sort())
    expect(store.transactions).toHaveLength(2)
    expect(store.accounts.map((item) => item.saldo)).toEqual([70, 70])

    const done = await deleteTransactionTool(store, "user-test", { id: outId, confirmar: true })
    expect(done.ok).toBe(true)
    if (!done.ok) return
    expect(done.data.movimientos).toHaveLength(2)
    expect(done.data.saldos?.map((row) => row.saldo).sort((a, b) => a - b)).toEqual([40, 100])
    expect(store.transactions).toHaveLength(0)
    expect(store.accounts.map((item) => item.saldo)).toEqual([100, 40])
  })

  it("rechaza sin borrar: id vacío, confirmar mal formado, saldo inicial/ajuste y traspaso antiguo sin pareja", async () => {
    const base = { cuenta_id: "acc-1", monto: 10, fecha: "2026-12-01", tipo: "ingreso" as const, categoria: "Saldo inicial", descripcion: "", created_at: "2026-12-01T00:00:00.000Z" }
    const store = memoryStore({
      transactions: [
        { ...base, id: "init_acc-1" },
        { ...base, id: "adj_1", categoria: "Ajuste de saldo" },
        { ...base, id: "old-tr", tipo: "gasto", categoria: "Transferencia", tags: ["traspaso"] },
      ],
    })
    expect(await deleteTransactionTool(store, "user-test", {})).toEqual({ ok: false, status: 400, error: "id es obligatorio" })
    expect(await deleteTransactionTool(store, "user-test", { id: "init_acc-1", confirmar: "si" })).toEqual({ ok: false, status: 400, error: "confirmar debe ser true o false" })
    const init = await deleteTransactionTool(store, "user-test", { id: "init_acc-1", confirmar: true })
    const adj = await deleteTransactionTool(store, "user-test", { id: "adj_1", confirmar: true })
    const old = await deleteTransactionTool(store, "user-test", { id: "old-tr", confirmar: true })
    expect(init.ok).toBe(false)
    expect(adj.ok).toBe(false)
    expect(old.ok).toBe(false)
    if (!old.ok) expect(old.status).toBe(409)
    expect(store.transactions).toHaveLength(3)
    expect(store.accounts[0].saldo).toBe(100)
  })
})
