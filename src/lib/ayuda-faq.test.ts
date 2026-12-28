import { describe, expect, it } from "vitest"
import { AYUDA_INTRO, AYUDA_QUESTION_COUNT, AYUDA_SECTIONS } from "./ayuda-faq"

const all = [AYUDA_INTRO, ...AYUDA_SECTIONS.flatMap((s) => s.items.map((i) => i.q + "\n" + i.a))].join("\n")

describe("FAQ pública de /ayuda", () => {
  it("tiene 54 preguntas en 11 temas", () => {
    expect(AYUDA_SECTIONS).toHaveLength(11)
    expect(AYUDA_QUESTION_COUNT).toBe(54)
  })

  it("no menciona Black Friday, códigos, reembolsos, IVA ni un nombre personal", () => {
    expect(all).not.toMatch(/black\s*friday/i)
    expect(all).not.toMatch(/c[oó]digos?\s+(?:de\s+descuento|promocional(?:es)?)/i)
    expect(all).not.toMatch(/reembolso/i)
    expect(all).not.toMatch(/desistimiento/i)
    expect(all).not.toMatch(/\bIVA\b/)
    expect(all).not.toMatch(/Moha(?:med)?|\bAmin\b/)
  })
})
