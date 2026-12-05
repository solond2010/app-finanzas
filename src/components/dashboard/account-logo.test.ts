import { describe, expect, it } from "vitest"
import { isCustomBank, matchBank, bankSlug } from "@/components/dashboard/account-logo"

describe("isCustomBank", () => {
  it("el vacío no cuenta como Otro", () => {
    expect(isCustomBank("")).toBe(false)
    expect(isCustomBank("   ")).toBe(false)
    expect(isCustomBank(null)).toBe(false)
    expect(isCustomBank(undefined)).toBe(false)
  })

  it("un banco de la lista no es personalizado", () => {
    expect(isCustomBank("BBVA")).toBe(false)
    expect(isCustomBank("ING")).toBe(false)
    expect(isCustomBank("Openbank")).toBe(false)
    expect(isCustomBank("Interactive Brokers")).toBe(false)
  })

  it("un nombre que no está en la lista sí es personalizado", () => {
    expect(isCustomBank("Caja rural de prueba")).toBe(true)
    expect(isCustomBank("Mi banco")).toBe(true)
  })
})

describe("matchBank", () => {
  it("distingue bancos con nombres parecidos", () => {
    expect(matchBank("ING")?.match).toBe("ing")
    expect(matchBank("imagin")?.match).toBe("imagin")
    expect(matchBank("Openbank")?.match).toBe("openbank")
    expect(matchBank("Bankinter")?.match).toBe("bankinter")
  })

  it("el slug no cambia entre mayúsculas y acentos", () => {
    expect(bankSlug("CaixaBank")).toBe(bankSlug("caixabank"))
    expect(bankSlug("Sabadell")).toBe("sabadell")
  })
})
