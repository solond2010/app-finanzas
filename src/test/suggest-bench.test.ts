import { appendFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { suggestCategoriesInChunks } from "@/lib/categorize-import"
import { suggestCategory as legacySuggest } from "./legacy-categorize-import"
import { FAKE_CATEGORIES, fakeHistory, fakeMovements, resetSeed } from "./bench-data"

// BENCH=1 npx vitest run src/test/suggest-bench.test.ts   (LEGACY=1 mide también la versión anterior: tarda minutos)
const RUN = process.env.BENCH === "1"
const out = (line: string) => appendFileSync(process.env.BENCH_OUT ?? "/tmp/bench.txt", `${line}\n`)
describe.skipIf(!RUN)("benchmark sugerir categorías", () => {
  for (const [h, n] of [[10_000, 10_000], [10_000, 20_000], [20_000, 20_000]] as const) {
    it(`historial ${h} / filas ${n}`, async () => {
      resetSeed()
      const history = fakeHistory(h)
      const movs = fakeMovements(n)
      let longestBlock = 0
      let last = performance.now()
      const t = performance.now()
      await suggestCategoriesInChunks(movs, history, FAKE_CATEGORIES, {
        yieldToBrowser: async () => { const now = performance.now(); longestBlock = Math.max(longestBlock, now - last); last = now },
      })
      longestBlock = Math.max(longestBlock, performance.now() - last)
      const ms = performance.now() - t
      out(`DESPUES h=${h} n=${n} total=${(ms / 1000).toFixed(2)}s bloqueo_max=${longestBlock.toFixed(0)}ms`)
      if (process.env.LEGACY === "1") {
        const t0 = performance.now()
        for (const m of movs) legacySuggest(m.descripcion, m.tipo, history, FAKE_CATEGORIES)
        out(`ANTES h=${h} n=${n} total=${((performance.now() - t0) / 1000).toFixed(2)}s (todo seguido, pantalla congelada)`)
      }
      expect(ms).toBeGreaterThan(0)
    }, 900_000)
  }
})
