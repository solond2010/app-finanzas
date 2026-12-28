import { describe, expect, it } from "vitest"
import type { Budget, Category, Transaction } from "@/lib/store"
import {
  budgetLevel,
  budgetPct,
  budgetsLimited,
  buildBudgetProgress,
  canRepeatPreviousMonth,
  FREE_MAX_BUDGETS,
  planBudgetSave,
  planRepeatPreviousMonth,
  previousMonthKey,
  spentByCategoryForMonth,
} from "@/lib/budgets"

const budget = (id: string, category_id: string, amount: number, month: string): Budget => ({ id, category_id, amount, month })

let seq = 0
const tx = (fecha: string, monto: number, categoria: string, tipo: "gasto" | "ingreso" = "gasto", extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${++seq}`,
  cuenta_id: "c1",
  monto,
  fecha,
  tipo,
  categoria,
  descripcion: "",
  es_necesidad: false,
  tags: [],
  ...extra,
} as Transaction)

describe("umbrales de la barra de presupuesto", () => {
  it("verde por debajo del 80 %", () => {
    expect(budgetLevel(245, 400)).toBe("ok")
    expect(budgetLevel(79.99, 100)).toBe("ok")
  })
  it("ámbar del 80 % al 100 % (incluido el 100 %)", () => {
    expect(budgetLevel(80, 100)).toBe("warning")
    expect(budgetLevel(175, 200)).toBe("warning")
    expect(budgetLevel(100, 100)).toBe("warning")
  })
  it("rojo por encima del 100 %, con el porcentaje real", () => {
    expect(budgetLevel(120, 100)).toBe("over")
    expect(budgetPct(120, 100)).toBe(120)
    expect(Math.round(budgetPct(175, 200))).toBe(88)
  })
  it("un tope de 0 no rompe el cálculo", () => {
    expect(budgetLevel(10, 0)).toBe("ok")
    expect(budgetPct(10, 0)).toBe(0)
  })
})

describe("traspasos y ajustes fuera del gasto", () => {
  const categories: Category[] = [{ id: "sup", name: "Supermercado", color: "#000" } as Category]
  const txs: Transaction[] = [
    tx("2026-12-03", 100, "Supermercado"),
    tx("2026-12-05", 45, "Supermercado"),
    tx("2026-12-06", 300, "Supermercado", "gasto", { tags: ["traspaso", "traspaso:p1"] }),
    tx("2026-12-06", 300, "Supermercado", "ingreso", { cuenta_id: "c2", tags: ["traspaso", "traspaso:p1"] }),
    tx("2026-12-07", 50, "Supermercado", "gasto", { id: "adj_1" }),
    tx("2026-11-07", 999, "Supermercado"),
    tx("2026-12-08", 20, "Supermercado", "ingreso"),
  ]
  it("no suma traspasos entre cuentas propias, ajustes, ingresos ni otros meses", () => {
    expect(spentByCategoryForMonth(txs, "2026-12").get("Supermercado")).toBe(145)
  })
  it("la barra usa ese gasto", () => {
    const [row] = buildBudgetProgress([budget("b1", "sup", 400, "2026-12")], categories, txs, "2026-12")
    expect(row.spent).toBe(145)
    expect(row.remaining).toBe(255)
    expect(row.level).toBe("ok")
  })
})

describe("límite Gratis 3 frente a Pro ilimitado", () => {
  const month = "2026-12"
  const three = [budget("b1", "a", 100, month), budget("b2", "b", 100, month), budget("b3", "c", 100, month)]

  it("solo limita en Gratis con los pagos activos", () => {
    expect(FREE_MAX_BUDGETS).toBe(3)
    expect(budgetsLimited({ enabled: true, pro: false })).toBe(true)
    expect(budgetsLimited({ enabled: true, pro: true })).toBe(false)
    expect(budgetsLimited({ enabled: false, pro: false })).toBe(false)
    expect(budgetsLimited({ enabled: true, pro: false, loading: true })).toBe(false)
  })

  it("Gratis: el cuarto presupuesto nuevo no se guarda", () => {
    const plan = planBudgetSave(three, month, [{ category_id: "d", amount: 50 }], true)
    expect(plan.add).toEqual([])
    expect(plan.blocked).toEqual(["d"])
  })

  it("Pro: presupuestos ilimitados", () => {
    const plan = planBudgetSave(three, month, [{ category_id: "d", amount: 50 }, { category_id: "e", amount: 60 }], false)
    expect(plan.add).toHaveLength(2)
    expect(plan.blocked).toEqual([])
  })

  it("Gratis que baja de Pro con más de 3: puede editar y quitar, sin borrar nada", () => {
    const five = [...three, budget("b4", "d", 100, month), budget("b5", "e", 100, month)]
    const edit = planBudgetSave(five, month, [{ category_id: "d", amount: 150 }], true)
    expect(edit.update).toEqual([{ ...five[3], amount: 150 }])
    expect(edit.remove).toEqual([])
    const remove = planBudgetSave(five, month, [{ category_id: "e", amount: 0 }], true)
    expect(remove.remove).toEqual(["b5"])
    // Con 4 sigue sin poder añadir uno nuevo.
    expect(planBudgetSave(five, month, [{ category_id: "f", amount: 10 }], true).blocked).toEqual(["f"])
  })

  it("Gratis: quitar uno libera hueco para otro en el mismo guardado", () => {
    const plan = planBudgetSave(three, month, [{ category_id: "a", amount: 0 }, { category_id: "d", amount: 40 }], true)
    expect(plan.remove).toEqual(["b1"])
    expect(plan.add).toEqual([{ category_id: "d", amount: 40, month }])
  })

  it("el límite es por mes: otro mes no cuenta", () => {
    const other = [...three.map((b) => ({ ...b, month: "2026-11" }))]
    expect(planBudgetSave(other, month, [{ category_id: "a", amount: 10 }], true).add).toHaveLength(1)
  })
})

describe("repetir los topes del mes anterior", () => {
  it("calcula el mes anterior, también en enero", () => {
    expect(previousMonthKey("2026-12")).toBe("2026-11")
    expect(previousMonthKey("2027-01")).toBe("2026-12")
  })

  it("copia al mes actual los topes del mes anterior que faltan, sin pisar los existentes", () => {
    const budgets = [
      budget("p1", "a", 100, "2026-11"),
      budget("p2", "b", 200, "2026-11"),
      budget("c1", "a", 150, "2026-12"),
    ]
    expect(canRepeatPreviousMonth(budgets, "2026-12")).toBe(true)
    const plan = planRepeatPreviousMonth(budgets, "2026-12", false)
    expect(plan.add).toEqual([{ category_id: "b", amount: 200, month: "2026-12" }])
    expect(plan.skipped).toBe(0)
  })

  it("no ofrece repetir si no hay nada que copiar", () => {
    const budgets = [budget("p1", "a", 100, "2026-11"), budget("c1", "a", 100, "2026-12")]
    expect(canRepeatPreviousMonth(budgets, "2026-12")).toBe(false)
    expect(canRepeatPreviousMonth([], "2026-12")).toBe(false)
  })

  it("Gratis: copia como mucho hasta 3 y avisa del resto, sin borrar nada", () => {
    const budgets = [
      budget("p1", "a", 400, "2026-11"),
      budget("p2", "b", 300, "2026-11"),
      budget("p3", "c", 200, "2026-11"),
      budget("p4", "d", 100, "2026-11"),
      budget("c1", "z", 50, "2026-12"),
    ]
    const plan = planRepeatPreviousMonth(budgets, "2026-12", true)
    expect(plan.add.map((b) => b.category_id)).toEqual(["a", "b"])
    expect(plan.skipped).toBe(2)
    const pro = planRepeatPreviousMonth(budgets, "2026-12", false)
    expect(pro.add).toHaveLength(4)
  })
})
