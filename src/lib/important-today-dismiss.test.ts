import { describe, expect, it } from "vitest"
import {
  addDismissedInsight,
  importantTodayItemKey,
  importantTodayStorageKey,
  isInsightDismissed,
  monthKeyMinus,
  parseDismissedInsights,
  pruneDismissedInsights,
  serializeDismissedInsights,
} from "./important-today-dismiss"

describe("importantTodayItemKey", () => {
  it("distingue un gasto fijo por su id y la fecha de vencimiento", () => {
    const a = importantTodayItemKey("fijo", { id: "tx_luz", date: "2026-12-15" })
    const same = importantTodayItemKey("fijo", { id: "tx_luz", date: "2026-12-15" })
    const later = importantTodayItemKey("fijo", { id: "tx_luz", date: "2027-01-15" })
    const other = importantTodayItemKey("fijo", { id: "tx_agua", date: "2026-12-15" })
    expect(a).toBe(same)
    expect(a).not.toBe(later)
    expect(a).not.toBe(other)
  })

  it("distingue un aviso de gasto disparado o de presupuesto por categoría y mes", () => {
    const unusual = importantTodayItemKey("dispara", { variant: "unusual", category: "Supermercado", month: "2026-12" })
    const same = importantTodayItemKey("dispara", { variant: "unusual", category: "Supermercado", month: "2026-12" })
    const otherCat = importantTodayItemKey("dispara", { variant: "unusual", category: "Restaurantes", month: "2026-12" })
    const nextMonth = importantTodayItemKey("dispara", { variant: "unusual", category: "Supermercado", month: "2027-01" })
    const budget = importantTodayItemKey("dispara", { variant: "budget", category: "Supermercado", month: "2026-12" })
    expect(unusual).toBe(same)
    expect(unusual).not.toBe(otherCat)
    expect(unusual).not.toBe(nextMonth)
    expect(unusual).not.toBe(budget)
  })
})

describe("importantTodayStorageKey", () => {
  it("acota la clave al usuario, y usa local si no hay identificador", () => {
    expect(importantTodayStorageKey("user-123")).toBe("garra:important-today-dismissed:user-123")
    expect(importantTodayStorageKey("")).toBe("garra:important-today-dismissed:local")
  })
})

describe("parse y prune de descartes", () => {
  it("ignora JSON roto o filas sin forma", () => {
    expect(parseDismissedInsights(null)).toEqual([])
    expect(parseDismissedInsights("no-es-json")).toEqual([])
    expect(parseDismissedInsights('[{"id":"fijo:a:2026-12-01"},{"id":"ok","month":"2026-12"}]')).toEqual([{ id: "ok", month: "2026-12" }])
  })

  it("un aviso descartado no vuelve; uno distinto sí aparece", () => {
    const entries = addDismissedInsight([], "fijo:tx_luz:2026-12-15", "2026-12")
    expect(isInsightDismissed(entries, "fijo:tx_luz:2026-12-15")).toBe(true)
    expect(isInsightDismissed(entries, "fijo:tx_luz:2027-01-15")).toBe(false)
  })

  it("limpia descartes de hace más de un mes y recorta el exceso", () => {
    const entries = [
      { id: "old", month: "2026-10" },
      { id: "prev", month: "2026-11" },
      { id: "now", month: "2026-12" },
    ]
    expect(pruneDismissedInsights(entries, "2026-12").map((e) => e.id)).toEqual(["prev", "now"])
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `k${i}`, month: "2026-12" }))
    expect(pruneDismissedInsights(many, "2026-12")).toHaveLength(50)
  })

  it("monthKeyMinus cruza el año", () => {
    expect(monthKeyMinus("2027-01", 1)).toBe("2026-12")
  })

  it("serializa y vuelve a leer lo mismo", () => {
    const entries = [{ id: "fijo:a:2026-12-01", month: "2026-12" }]
    expect(parseDismissedInsights(serializeDismissedInsights(entries))).toEqual(entries)
  })
})
