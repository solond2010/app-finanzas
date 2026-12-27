import { describe, expect, it } from "vitest"
import type { Transaction } from "@/lib/store"
import type { Position } from "@/lib/investments"
import { toEur } from "@/lib/portfolio"
import { availableSummaryYears, buildYearSummary, currentGoals, hasYearMovements, parseSummaryYear, seasonalYear } from "./year-summary"

let seq = 0
function tx(fecha: string, monto: number, tipo: "ingreso" | "gasto", categoria = tipo === "ingreso" ? "Salario" : "Ocio", extra: Partial<Transaction> = {}): Transaction {
  return { id: "t" + ++seq, cuenta_id: "a", monto, fecha, tipo, categoria, es_necesidad: false, descripcion: "", tags: [], ...extra }
}

describe("resumen del año", () => {
  it("calcula totales, destacados y doce meses excluyendo traspasos entre años y ajustes", () => {
    const all = [
      tx("2026-01-05", 2000, "ingreso"),
      tx("2026-01-10", 700, "gasto", "Vivienda", { descripcion: "Alquiler" }),
      tx("2026-02-05", 3000, "ingreso"),
      tx("2026-02-10", 300, "gasto", "Supermercado"),
      tx("2026-03-10", 500, "gasto", "Transporte"),
      tx("2026-03-11", 100, "gasto", "Ocio"),
      tx("2026-12-31", 9000, "gasto", "Transferencia", { cuenta_id: "a", tags: ["traspaso", "traspaso:x"] }),
      tx("2027-01-01", 9000, "ingreso", "Transferencia", { cuenta_id: "b", tags: ["traspaso", "traspaso:x"] }),
      tx("2026-04-01", 8000, "ingreso", "Saldo inicial", { id: "init_a" }),
      tx("2026-05-01", 6000, "gasto", "Ajuste", { id: "adj_a" }),
      tx("2025-12-01", 50, "gasto"),
    ]
    const copy = JSON.stringify(all)
    const s = buildYearSummary({ year: 2026, transactions: all, today: "2026-12-27" })
    expect(s.income).toBe(5000)
    expect(s.expenses).toBe(1600)
    expect(s.net).toBe(3400)
    expect(s.savingsRate).toBe(68)
    expect(s.count).toBe(6)
    expect(s.bestSavingsMonth?.name).toBe("febrero")
    expect(s.highestExpenseMonth?.name).toBe("enero")
    expect(s.topCategories.map((c) => c.name)).toEqual(["Vivienda", "Transporte", "Supermercado"])
    expect(s.topCategories[0].pct).toBeCloseTo(43.75)
    expect(s.largestExpense).toEqual({ concept: "Alquiler", category: "Vivienda", date: "2026-01-10", amount: 700 })
    expect(s.months).toHaveLength(12)
    expect(s.months[3].hasData).toBe(false)
    expect(s.months[11].hasData).toBe(false)
    expect(s.since).toBeNull()
    expect(s.inProgress).toBe(true)
    expect(JSON.stringify(all)).toBe(copy)
    expect(hasYearMovements(all, 2027)).toBe(false)
    expect(availableSummaryYears(all, 2026)).toEqual([2026, 2025])
  })

  it("indica desde cuándo hay datos y no elige meses vacíos como mejor mes", () => {
    const s = buildYearSummary({ year: 2026, transactions: [tx("2026-10-02", 80, "gasto", "Ocio"), tx("2026-11-02", 120, "gasto", "")], today: "2027-02-01" })
    expect(s.since).toBe("Datos desde octubre de 2026")
    expect(s.savingsRate).toBeNull()
    expect(s.net).toBe(-200)
    expect(s.bestSavingsMonth?.name).toBe("octubre")
    expect(s.highestExpenseMonth?.name).toBe("noviembre")
    expect(s.largestExpense?.concept).toBe("Sin categoría")
    expect(s.inProgress).toBe(false)
  })

  it("devuelve un resumen vacío sin movimientos", () => {
    const s = buildYearSummary({ year: 2026, transactions: [], today: "2026-12-31" })
    expect(s.count).toBe(0)
    expect(s.savingsRate).toBeNull()
    expect(s.bestSavingsMonth).toBeNull()
    expect(s.highestExpenseMonth).toBeNull()
    expect(s.largestExpense).toBeNull()
    expect(s.topCategories).toEqual([])
    expect(s.investments).toBeNull()
    expect(s.goals).toBeNull()
    expect(s.inProgress).toBe(false)
  })

  it("convierte movimientos y aportaciones a euros y respeta las inversiones previas", () => {
    const base: Position = { id: "p1", kind: "stock", symbol: "DEMO", name: "Demo", date: "2026-02-01", units: 2, buyPrice: 100, currency: "USD" }
    const positions: Position[] = [
      base,
      { ...base, id: "p2", date: "2026-03-01" },
      { ...base, id: "p3", date: "2026-04-01" },
    ]
    const contributions = [
      { id: "c1", positionId: "p1", amount: 100, date: "2026-02-01" },
      { id: "c2", positionId: "p1", amount: 500, date: "2025-02-01" },
      { id: "c3", positionId: "p3", amount: 0, date: "2026-04-01" },
    ]
    const s = buildYearSummary({
      year: 2026, transactions: [tx("2026-01-01", 100, "ingreso")],
      currencies: new Map([["a", "USD"]]), positions, contributions, today: "2026-12-27",
    })
    expect(s.income).toBeCloseTo(toEur(100, "USD"), 1)
    expect(s.investments?.amount).toBeCloseTo(toEur(100, "USD") + toEur(200, "USD"), 1)
    expect(s.investments?.count).toBe(2)
    expect(s.goals).toBeNull()

    const goals = currentGoals({
      wealthGoals: [{ id: "g1", amount: 1000, name: null }, { id: "g2", amount: 5000, name: null }],
      netWorth: 2000,
      sinkingFunds: [{ id: "f1", nombre: "Viaje", cantidad_objetivo: 300, fecha_limite: "2026-12-01", ahorrado_actual: 300, cuenta_id: "missing" }],
    })
    expect(goals).toEqual({ total: 3, achieved: 2 })
    const onlyGoals = buildYearSummary({ year: 2026, transactions: [], goals, today: "2026-12-27" })
    expect(onlyGoals.investments).toBeNull()
    expect(onlyGoals.goals).toEqual(goals)
  })

  it("muestra el aviso solo del 15 de diciembre al 31 de enero en Madrid", () => {
    expect(seasonalYear(new Date("2026-12-14T22:59:00Z"))).toBeNull()
    expect(seasonalYear(new Date("2026-12-14T23:00:00Z"))).toBe(2026)
    expect(seasonalYear(new Date("2026-12-31T22:59:00Z"))).toBe(2026)
    expect(seasonalYear(new Date("2026-12-31T23:00:00Z"))).toBe(2026)
    expect(seasonalYear(new Date("2027-01-31T22:59:00Z"))).toBe(2026)
    expect(seasonalYear(new Date("2027-01-31T23:00:00Z"))).toBeNull()
    expect(seasonalYear(new Date("2026-06-01T12:00:00Z"))).toBeNull()
    expect(parseSummaryYear("2025")).toBe(2025)
    expect(parseSummaryYear("abc")).toBeNull()
    expect(parseSummaryYear("2025x")).toBeNull()
  })
})
