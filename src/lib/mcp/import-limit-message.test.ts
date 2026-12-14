import { describe, expect, it } from "vitest"
import { createGarraMcpHandler } from "@/lib/mcp/handler"
import { generateMcpToken, hashMcpToken } from "@/lib/mcp/token"
import {
  importRowLimitError,
  type McpImportPreviewRecord,
  type McpImportStore,
} from "@/lib/mcp/import-transactions"
import {
  applyDeleteInStore,
  applyTransferInStore,
  signedAmount,
  type McpAccount,
  type McpCategory,
  type McpPlanContext,
  type McpTransaction,
} from "@/lib/mcp/tools"

const account: McpAccount = { id: "acc-1", nombre: "Efectivo", saldo: 100, currency: "EUR" }
const otherAccount: McpAccount = { id: "acc-2", nombre: "Banco", saldo: 50, currency: "EUR" }
const comida: McpCategory = { id: "cat-1", name: "Comida", kind: "gasto" }
const nomina: McpCategory = { id: "cat-2", name: "Nómina", kind: "ingreso" }
const ambas: McpCategory = { id: "cat-3", name: "Otros", kind: "both" }
const USER = "00000000-0000-4000-8000-000000000001"

function memoryImportStore(init?: {
  accounts?: McpAccount[]
  categories?: McpCategory[]
  transactions?: Array<McpTransaction & { tags?: string[] }>
  plan?: McpPlanContext
}): McpImportStore & { accounts: McpAccount[]; transactions: Array<McpTransaction & { tags?: string[] }>; previews: McpImportPreviewRecord[] } {
  const accounts = (init?.accounts ?? [account, otherAccount]).map((item) => ({ ...item }))
  const categories = (init?.categories ?? [comida, nomina, ambas]).map((item) => ({ ...item }))
  const transactions = [...(init?.transactions ?? [])]
  const previews: McpImportPreviewRecord[] = []
  const plan: McpPlanContext = init?.plan ?? {
    plan: "pro",
    paymentsEnabled: true,
    source: null,
    accountCount: accounts.length,
    goalCount: 0,
  }
  const store: McpImportStore & { accounts: McpAccount[]; transactions: Array<McpTransaction & { tags?: string[] }>; previews: McpImportPreviewRecord[] } = {
    accounts,
    transactions,
    previews,
    async listAccounts() { return accounts.map((item) => ({ ...item })) },
    async listCategories() { return categories.map((item) => ({ ...item })) },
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
        createdAt: "2026-11-28T12:00:00.000Z",
      })
    },
    async insertTransaction(_userId, input) {
      const created: McpTransaction & { tags?: string[] } = {
        id: `tx-${transactions.length + 1}`,
        cuenta_id: input.account.id,
        monto: input.monto,
        fecha: input.fecha,
        tipo: input.tipo,
        categoria: input.category.name,
        descripcion: input.descripcion,
        created_at: "2026-11-28T12:00:00.000Z",
        tags: ["mcp"],
      }
      transactions.push(created)
      const target = accounts.find((item) => item.id === input.account.id)
      if (target) target.saldo = Math.round((target.saldo + signedAmount(input.tipo, input.monto)) * 100) / 100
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
    async listDuplicateCandidates(_userId, fechas) {
      const set = new Set(fechas)
      return transactions
        .filter((row) => set.has(row.fecha))
        .map((row) => ({
          id: row.id,
          cuenta_id: row.cuenta_id,
          monto: row.monto,
          fecha: row.fecha,
          descripcion: row.descripcion,
        }))
    },
    async countRecentImports(_userId, sinceIso) {
      return previews.filter((row) => row.usedAt && row.usedAt >= sinceIso).length
    },
    async saveImportPreview(row) {
      previews.push({ ...row, payload: { ...row.payload, rows: [...row.payload.rows] } })
    },
    async getImportPreview(tokenHash) {
      const row = previews.find((item) => item.tokenHash === tokenHash)
      return row ? { ...row } : null
    },
    async importFromToken(userId, tokenHash, now = new Date()) {
      const row = previews.find((item) => item.tokenHash === tokenHash)
      if (!row || row.userId !== userId) return { ok: false, status: 404, error: "import_token no es válido" }
      if (row.usedAt && row.result) return { ok: true, data: { ...row.result, idempotent: true } }
      if (new Date(row.expiresAt).getTime() <= now.getTime()) {
        return { ok: false, status: 400, error: "import_token ha caducado" }
      }
      const created: McpTransaction[] = []
      for (const item of row.payload.rows) {
        const createdAt = now.toISOString()
        const tx: McpTransaction & { tags?: string[] } = {
          id: `imp-${transactions.length + 1}`,
          cuenta_id: item.cuenta_id,
          monto: item.monto,
          fecha: item.fecha,
          tipo: item.tipo,
          categoria: item.categoria,
          descripcion: item.descripcion,
          created_at: createdAt,
          tags: ["mcp", `import:${row.importBatchId}`],
        }
        transactions.push(tx)
        created.push(tx)
        const target = accounts.find((acc) => acc.id === item.cuenta_id)
        if (target) target.saldo = Math.round((target.saldo + signedAmount(item.tipo, item.monto)) * 100) / 100
      }
      const result = {
        imported: created.length,
        skipped_duplicates: row.payload.skipped_duplicates,
        batch_id: row.importBatchId,
        transactions: created,
      }
      row.usedAt = now.toISOString()
      row.result = result
      return { ok: true, data: { ...result, idempotent: false } }
    },
  }
  return store
}


async function parseMcpResponse(response: Response): Promise<Record<string, unknown>> {
  const type = response.headers.get("content-type") ?? ""
  const body = await response.text()
  if (type.includes("text/event-stream")) {
    const lines = body.split("\n").filter((line) => line.startsWith("data:"))
    const last = lines.at(-1)?.slice(5).trim()
    if (!last) throw new Error("SSE vacío")
    return JSON.parse(last) as Record<string, unknown>
  }
  return JSON.parse(body) as Record<string, unknown>
}

describe("mensaje 501 por el endpoint MCP", () => {
  it("devuelve el mensaje completo de límite de filas", async () => {
    const token = generateMcpToken()
    const store = memoryImportStore()
    const handler = createGarraMcpHandler(store, async (value) => {
      if (hashMcpToken(value) !== hashMcpToken(token)) return null
      return { userId: USER }
    })
    const rows = Array.from({ length: 501 }, () => ({
      date: "2026-11-20",
      amount: 1,
      account: "Efectivo",
      category: "Comida",
      type: "gasto",
    }))
    const response = await handler(new Request("http://garra.test/api/mcp", {
      method: "POST",
      headers: {
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "preview_import_transactions", arguments: { rows } },
      }),
    }))
    const raw = await response.clone().text()
    const body = await parseMcpResponse(response)
    const text = JSON.stringify(body)
    expect(response.status).toBe(200)
    expect(raw).toContain(importRowLimitError())
    expect(raw).toContain("No se ha importado nada")
    expect(raw).toContain("Qué puedes hacer")
    expect(raw).not.toContain("500Si")
  })
})
