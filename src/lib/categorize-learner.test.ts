import { describe, expect, it } from "vitest"
import { CategoryLearner, suggestCategoriesInChunks, suggestCategory } from "./categorize-import"
import { suggestCategory as legacySuggest } from "@/test/legacy-categorize-import"
import { FAKE_CATEGORIES, fakeHistory, fakeMovements, resetSeed } from "@/test/bench-data"

describe("sugerir categorías: misma respuesta que antes, más rápido", () => {
  it("coincide con la versión anterior en 3.000 casos (incluidos textos raros)", () => {
    resetSeed(7)
    const history = [
      ...fakeHistory(1_500),
      { descripcion: "123 45", categoria: "Ocio", tipo: "gasto" as const },
      { descripcion: "ab", categoria: "Hogar", tipo: "gasto" as const },
      { descripcion: "MERCADONA", categoria: "Compras", tipo: "gasto" as const },
      { descripcion: "Café Ñandú", categoria: "Restaurantes", tipo: "gasto" as const },
      { descripcion: "   ", categoria: "Ocio", tipo: "gasto" as const },
      { descripcion: "Algo", categoria: "Otros gastos", tipo: "gasto" as const },
    ]
    const movs = [...fakeMovements(3_000), { row: -1, descripcion: "99", tipo: "gasto" as const }, { row: -2, descripcion: "cafe nandu centro", tipo: "gasto" as const }, { row: -3, descripcion: "", tipo: "gasto" as const }, { row: -4, descripcion: "mercadonas", tipo: "gasto" as const }, { row: -5, descripcion: "ab", tipo: "gasto" as const }]
    const learner = new CategoryLearner(history)
    let learned = 0
    for (const m of movs) {
      const a = suggestCategory(m.descripcion, m.tipo, learner, FAKE_CATEGORIES)
      const b = legacySuggest(m.descripcion, m.tipo, history, FAKE_CATEGORIES)
      expect(a).toEqual(b)
      if (a.source === "learned") learned++
    }
    expect(learned).toBeGreaterThan(100)
  }, 30_000)

  it("10.000 filas con 10.000 de historial en pocos segundos, cediendo el control y avisando del progreso", async () => {
    resetSeed()
    const history = fakeHistory(10_000)
    const movs = fakeMovements(10_000)
    const progress: number[] = []
    let yields = 0
    const t = performance.now()
    const out = await suggestCategoriesInChunks(movs, history, FAKE_CATEGORIES, { onProgress: (d) => progress.push(d), yieldToBrowser: async () => { yields++ } })
    const ms = performance.now() - t
    expect(out?.size).toBe(10_000)
    expect(yields).toBe(19)
    expect(progress.at(-1)).toBe(10_000)
    expect(ms).toBeLessThan(15_000)
  }, 60_000)

  it("se puede cancelar a mitad", async () => {
    const signal = { aborted: false }
    const out = await suggestCategoriesInChunks(fakeMovements(2_000), fakeHistory(100), FAKE_CATEGORIES, { signal, chunkSize: 500, yieldToBrowser: async () => { signal.aborted = true } })
    expect(out).toBeNull()
  })
})
