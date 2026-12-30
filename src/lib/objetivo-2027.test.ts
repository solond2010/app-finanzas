import { describe, expect, it } from "vitest"
import type { Account, Transaction } from "@/lib/store"
import { annualClosing, annualGoalProgress, hasRecordedMoney, parseAnnualGoal, shouldPromptAnnualGoal, totalAccounts } from "./objetivo-2027"
import { parseEuroInput } from "./wealth-goals"

const account = (saldo: number, id = "a", banco = "BBVA") => ({ id, nombre: "Cuenta", tipo: "gastos", banco, saldo, currency: "EUR" }) as Account
const tx = (fecha: string, tipo: "ingreso" | "gasto", monto: number, id = fecha + monto) => ({ id, cuenta_id: "a", fecha, tipo, monto, categoria: "Otros", descripcion: "" }) as Transaction

describe("Objetivo 2027", () => {
  it("mide el total actual respecto al objetivo y reparte lo que falta entre los meses restantes", () => {
    expect(annualGoalProgress(15000, 9000, "2027-07-01")).toEqual({ remaining: 6000, percent: 60, monthsLeft: 6, monthly: 1000, achieved: false })
    expect(annualGoalProgress(15000, 6000, "2027-01-01").monthly).toBe(750)
    expect(annualGoalProgress(15000, 14000, "2027-12-31").monthly).toBe(1000)
  })

  it("limita la barra y no divide entre cero", () => {
    expect(annualGoalProgress(15000, 16200, "2027-12-31")).toMatchObject({ percent: 100, remaining: 0, monthly: 0, achieved: true })
    expect(annualGoalProgress(15000, -3000, "2027-07-01")).toMatchObject({ percent: 0, remaining: 18000, monthly: 3000 })
    expect(annualGoalProgress(15000, null, "2027-07-01")).toMatchObject({ percent: 0, remaining: null, monthly: null })
    expect(annualGoalProgress(15000, 9000, "2028-01-01")).toMatchObject({ monthsLeft: 0, monthly: 0 })
    const p = annualGoalProgress(100, 0, "2027-10-01")
    expect((p.monthly ?? 0) * 3).toBeGreaterThanOrEqual(100)
  })

  it("distingue no tener datos de tener cero o estar en negativo", () => {
    expect(hasRecordedMoney([], [])).toBe(false)
    expect(hasRecordedMoney([account(0, "acc_principal", "")], [])).toBe(false)
    expect(hasRecordedMoney([account(0)], [])).toBe(true)
    expect(hasRecordedMoney([account(-200)], [])).toBe(true)
    expect(totalAccounts([account(7000), account(-1000, "b")])).toBe(6000)
  })

  it("reconstruye el cierre del 31/12 sin contar movimientos de 2028", () => {
    const accounts = [account(17000)]
    const transactions = [tx("2027-01-01", "ingreso", 16200), tx("2028-01-02", "ingreso", 1000), tx("2028-01-03", "gasto", 200)]
    expect(annualClosing(accounts, transactions, "2027-12-30")).toBeNull()
    expect(annualClosing(accounts, transactions, "2028-01-05")).toBe(16200)
    expect(annualClosing([account(16200)], transactions.slice(0, 1), "2027-12-31")).toBe(16200)
    expect(annualClosing([], [], "2028-01-05")).toBeNull()
  })

  it("aparece solo una vez durante 2027 y solo a Pro con datos", () => {
    const base = { today: "2027-01-01", goal: null, hasData: true, free: false }
    expect(shouldPromptAnnualGoal(base)).toBe(true)
    expect(shouldPromptAnnualGoal({ ...base, today: "2026-12-31" })).toBe(false)
    expect(shouldPromptAnnualGoal({ ...base, today: "2028-01-01" })).toBe(false)
    expect(shouldPromptAnnualGoal({ ...base, goal: { status: "omitido", target: null, start: 6000 } })).toBe(false)
    expect(shouldPromptAnnualGoal({ ...base, goal: { status: "mostrado", target: null, start: 6000 } })).toBe(false)
    expect(shouldPromptAnnualGoal({ ...base, free: true })).toBe(false)
    expect(shouldPromptAnnualGoal({ ...base, hasData: false })).toBe(false)
    expect(shouldPromptAnnualGoal({ ...base, onboardingVisible: true })).toBe(false)
  })

  it("valida lo guardado y los importes escritos", () => {
    expect(parseAnnualGoal("{")).toBeNull()
    expect(parseAnnualGoal(JSON.stringify({ status: "guardado", target: -1 }))).toBeNull()
    expect(parseAnnualGoal(JSON.stringify({ status: "guardado", target: 15000, start: 6000 }))).toEqual({ status: "guardado", target: 15000, start: 6000 })
    expect(parseEuroInput("15.000")).toBe(15000)
    expect(parseEuroInput("0")).toBeNull()
    expect(parseEuroInput("-5")).toBeNull()
  })
})
