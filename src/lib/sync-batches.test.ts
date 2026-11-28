import { describe, expect, it } from "vitest"
import { changedRows, fingerprint, markBatchSaved, planBatches, runBatches, SYNC_BATCH_SIZE, type TxBatch, type TxRow } from "./sync-batches"

const rows = (n: number, prefix = "t"): TxRow[] => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, monto: i + 1, tipo: "gasto" }))
const noWait = async () => {}

describe("planBatches", () => {
  for (const n of [0, 1, 199, 200, 201, 500, 1_700, 10_000, 20_000]) {
    it(`${n} movimientos → tandas de como mucho ${SYNC_BATCH_SIZE}, sin perder ni repetir`, () => {
      const input = rows(n)
      const batches = planBatches(input, [])
      expect(batches.length).toBe(Math.ceil(n / SYNC_BATCH_SIZE))
      expect(batches.every((b) => b.rows.length > 0 && b.rows.length <= SYNC_BATCH_SIZE)).toBe(true)
      const flat = batches.flatMap((b) => b.rows.map((r) => r.id))
      expect(flat).toEqual(input.map((r) => r.id))
      // Cuerpo de cada petición muy por debajo del límite de 4,5 MB de Vercel.
      for (const b of batches) expect(JSON.stringify({ rows: b.rows }).length).toBeLessThan(200_000)
    })
  }
  it("los borrados también van por tandas", () => {
    const del = Array.from({ length: 450 }, (_, i) => `d${i}`)
    const batches = planBatches(rows(10), del)
    expect(batches.map((b) => [b.rows.length, b.deleteIds.length])).toEqual([[10, 0], [0, 200], [0, 200], [0, 50]])
  })
})

describe("changedRows (solo lo nuevo o cambiado)", () => {
  it("no reenvía lo que el servidor ya tiene igual", () => {
    const all = rows(500)
    const synced = new Map(all.slice(0, 480).map((r) => [r.id, fingerprint(r)]))
    const modified = { ...all[3], monto: 999 }
    const current = [...all.slice(0, 3), modified, ...all.slice(4)]
    expect(changedRows(current, synced).map((r) => r.id)).toEqual(["t3", ...all.slice(480).map((r) => r.id)])
  })
})

describe("runBatches", () => {
  it("reintenta una tanda que falla una vez y sigue", async () => {
    const sent: number[] = []
    let failed = false
    await runBatches(planBatches(rows(500), []), {
      wait: noWait,
      send: async (_b, i) => { if (i === 1 && !failed) { failed = true; throw new Error("red") } sent.push(i) },
    })
    expect(sent).toEqual([0, 1, 2])
  })

  it("si una tanda falla del todo: para, lo confirmado queda marcado y el resto pendiente; al reintentar no se repite nada", async () => {
    const all = rows(1_000)
    const synced = new Map<string, string>()
    const server = new Map<string, TxRow>()
    let sends = 0
    const send = (failAt: number | null) => async (b: TxBatch, i: number) => {
      sends++
      if (i === failAt) throw new Error("caído")
      for (const r of b.rows) server.set(r.id, r)
    }
    const progress: [number, number][] = []
    await expect(runBatches(planBatches(changedRows(all, synced), []), {
      wait: noWait, send: send(2), onBatchSaved: (b) => markBatchSaved(synced, b), onProgress: (d, t) => progress.push([d, t]),
    })).rejects.toThrow("caído")
    expect(server.size).toBe(400)
    expect(synced.size).toBe(400)
    expect(progress).toEqual([[0, 1000], [200, 1000], [400, 1000]])
    expect(sends).toBe(2 + 3) // 2 bien + 3 intentos de la tercera

    sends = 0
    const pending = changedRows(all, synced)
    expect(pending.length).toBe(600)
    await runBatches(planBatches(pending, []), { wait: noWait, send: send(null), onBatchSaved: (b) => markBatchSaved(synced, b) })
    expect(sends).toBe(3)
    expect(server.size).toBe(1000)
    expect(changedRows(all, synced).length).toBe(0)
  })

  it("0 movimientos: no hace ninguna petición", async () => {
    let sends = 0
    await runBatches(planBatches([], []), { send: async () => { sends++ } })
    expect(sends).toBe(0)
  })

  it("tras borrar, el id deja de contar como guardado", () => {
    const synced = new Map([["a", "x"], ["b", "y"]])
    markBatchSaved(synced, { rows: [], deleteIds: ["a"] })
    expect([...synced.keys()]).toEqual(["b"])
  })
})
