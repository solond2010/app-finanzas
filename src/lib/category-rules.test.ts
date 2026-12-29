import { describe, expect, it } from "vitest"
import { applyRulesToMovements, findRule, moveRule, parseRules, suggestForNewMovement, validateRule, type CategoryRule } from "./category-rules"

const rules: CategoryRule[] = [
  { id: "1", contains: "MERCADONA", category: "Supermercado", kind: "gasto", enabled: true },
  { id: "2", contains: "NETFLIX", category: "Suscripciones", kind: "gasto", enabled: true },
  { id: "3", contains: "UBER", category: "Transporte", kind: "gasto", enabled: true },
  { id: "4", contains: "NOMINA", category: "Salario", kind: "ingreso", enabled: true },
  { id: "5", contains: "CAFETERIA", category: "Café", kind: "gasto", enabled: false },
]
const categories = [
  { name: "Supermercado", kind: "gasto" }, { name: "Suscripciones", kind: "gasto" }, { name: "Transporte", kind: "gasto" },
  { name: "Salario", kind: "ingreso" }, { name: "Café", kind: "gasto" }, { name: "Otros", kind: "both" },
]

describe("motor de reglas", () => {
  it("coincide sin distinguir mayúsculas ni tildes", () => {
    expect(findRule(rules, "mercadona valencia", "gasto")?.category).toBe("Supermercado")
    expect(findRule(rules, "Nómina ACME", "ingreso")?.category).toBe("Salario")
    expect(findRule([{ ...rules[0], contains: "té verde" }], "CAFETERIA LA PLAZA", "gasto")).toBeNull()
    expect(findRule([{ ...rules[0], contains: "cafetería" }], "CAFETERIA LA PLAZA", "gasto")?.id).toBe("1")
  })

  it("respeta el tipo (gasto/ingreso/cualquiera)", () => {
    expect(findRule(rules, "NOMINA", "gasto")).toBeNull()
    expect(findRule([{ ...rules[3], kind: "cualquiera" }], "NOMINA", "gasto")?.category).toBe("Salario")
  })

  it("ignora reglas desactivadas", () => {
    expect(findRule(rules, "CAFETERIA LA PLAZA", "gasto")).toBeNull()
    expect(findRule(rules.map((r) => ({ ...r, enabled: true })), "CAFETERIA LA PLAZA", "gasto")?.category).toBe("Café")
  })

  it("orden y prioridad: manda la primera regla de la lista", () => {
    const both: CategoryRule[] = [
      { id: "a", contains: "UBER EATS", category: "Restaurantes", kind: "gasto", enabled: true },
      { id: "b", contains: "UBER", category: "Transporte", kind: "gasto", enabled: true },
    ]
    expect(findRule(both, "UBER EATS MADRID", "gasto")?.category).toBe("Restaurantes")
    expect(findRule(moveRule(both, "b", -1), "UBER EATS MADRID", "gasto")?.category).toBe("Transporte")
    expect(findRule(moveRule(both, "a", 1), "UBER EATS MADRID", "gasto")?.category).toBe("Transporte")
    expect(moveRule(both, "a", -1)).toBe(both)
  })

  it("importación: pre-rellena la categoría de los movimientos que coinciden", () => {
    const movs = [
      { row: 0, descripcion: "MERCADONA AV. DEL PUERTO", tipo: "gasto" as const },
      { row: 1, descripcion: "NETFLIX.COM", tipo: "gasto" as const },
      { row: 2, descripcion: "AMAZON EU", tipo: "gasto" as const },
      { row: 3, descripcion: "NOMINA ACME SL", tipo: "ingreso" as const },
    ]
    const applied = applyRulesToMovements(rules, movs, categories)
    expect([...applied.values()].map((a) => [a.row, a.category])).toEqual([[0, "Supermercado"], [1, "Suscripciones"], [3, "Salario"]])
  })

  it("importación: no aplica una regla cuya categoría no existe o no es del tipo", () => {
    const applied = applyRulesToMovements([{ id: "x", contains: "AMAZON", category: "Borrada", kind: "cualquiera", enabled: true }], [{ row: 0, descripcion: "AMAZON", tipo: "gasto" }], categories)
    expect(applied.size).toBe(0)
  })

  it("nuevo movimiento: sugiere si el usuario no eligió categoría a mano", () => {
    expect(suggestForNewMovement(rules, "Compra en Mercadona", "gasto", { category: "", chosenByUser: false, appliedRuleId: null }, categories)).toEqual({ category: "Supermercado", appliedRuleId: "1" })
  })

  it("nuevo movimiento: respeta la categoría elegida a mano", () => {
    expect(suggestForNewMovement(rules, "Compra en Mercadona", "gasto", { category: "Hogar", chosenByUser: true, appliedRuleId: null }, categories)).toEqual({ category: "Hogar", appliedRuleId: null })
  })

  it("nuevo movimiento: quita la sugerencia si el concepto deja de coincidir", () => {
    expect(suggestForNewMovement(rules, "Farmacia", "gasto", { category: "Supermercado", chosenByUser: false, appliedRuleId: "1" }, categories)).toEqual({ category: "", appliedRuleId: null })
  })

  it("validación y lectura segura de lo guardado", () => {
    expect(validateRule({ contains: "  ", category: "Otros" }, rules)).toMatch(/texto/)
    expect(validateRule({ contains: "mercadona", category: "Supermercado" }, rules)).toMatch(/igual/)
    expect(validateRule({ contains: "mercadona", category: "Supermercado" }, rules, "1")).toBeNull()
    expect(parseRules("no es json")).toEqual([])
    expect(parseRules(JSON.stringify([{ id: "1", contains: "X", category: "Otros", kind: "raro" }]))).toEqual([{ id: "1", contains: "X", category: "Otros", kind: "cualquiera", enabled: true }])
  })
})
