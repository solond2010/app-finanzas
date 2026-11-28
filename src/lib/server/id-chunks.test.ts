import { describe, expect, it } from "vitest"
import { chunk, forEachIdChunk, ID_CHUNK } from "./id-chunks"
import { groupRowsByColumns } from "./saldo-write"

describe("ids por trozos (dirección acotada)", () => {
  it("parte en trozos de 100 y la dirección de cada consulta queda en ~4 KB", () => {
    const ids = Array.from({ length: 10_000 }, () => crypto.randomUUID())
    const parts = chunk(ids)
    expect(parts.length).toBe(100)
    for (const p of parts) {
      const url = `https://x.supabase.co/rest/v1/transactions?select=id%2Ccuenta_id%2Cmonto%2Ctipo&user_id=eq.${crypto.randomUUID()}&id=in.%28${p.map(encodeURIComponent).join("%2C")}%29`
      expect(url.length).toBeLessThan(5_000)
    }
    expect(parts.flat()).toEqual(ids)
    expect(ID_CHUNK).toBe(100)
  })
  it("junta resultados y para en el primer error", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `t${i}`)
    let calls = 0
    const ok = await forEachIdChunk<{ id: string }>(ids, async (p) => { calls++; return { data: p.map((id) => ({ id })), error: null } })
    expect(ok.data.length).toBe(250); expect(calls).toBe(3)
    calls = 0
    const ko = await forEachIdChunk<{ id: string }>(ids, async (p) => { calls++; return calls === 2 ? { data: null, error: { message: "x" } } : { data: p.map((id) => ({ id })), error: null } })
    expect(ko.error?.message).toBe("x"); expect(calls).toBe(2)
  })
})

describe("groupRowsByColumns", () => {
  it("separa cuentas con y sin saldo (causa del error 400 del 27-nov)", () => {
    const groups = groupRowsByColumns([
      { id: "a", nombre: "Existente", interest_tae: 2 },
      { id: "b", nombre: "Nueva", interest_tae: null, saldo: 0 },
      { id: "c", nombre: "Otra existente", interest_tae: null },
    ])
    expect(groups.map((g) => g.map((r) => r.id))).toEqual([["a", "c"], ["b"]])
  })
  it("separa movimientos con y sin tienda", () => {
    const groups = groupRowsByColumns([{ id: "1", tienda: "X" }, { id: "2" }, { id: "3", tienda: "" }])
    expect(groups.map((g) => g.map((r) => r.id))).toEqual([["1", "3"], ["2"]])
  })
})
