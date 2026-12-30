import { getNetWorthAtMonth } from "@/lib/calculations"
import { convertToEur } from "@/lib/currency"
import { hasOwnAccount } from "@/lib/onboarding"
import { isValidGoalAmount } from "@/lib/wealth-goals"
import type { Account, Transaction } from "@/lib/store"

export const GOAL_YEAR = 2027
export const GOAL_SETTING_KEY = "objetivo_anual_2027"

export type AnnualGoal = {
  status: "mostrado" | "omitido" | "guardado"
  target: number | null
  start: number | null
}

export function parseAnnualGoal(raw: string | null | undefined): AnnualGoal | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Partial<AnnualGoal> | null
    if (!v || typeof v !== "object") return null
    if (v.status !== "mostrado" && v.status !== "omitido" && v.status !== "guardado") return null
    const target = typeof v.target === "number" && isValidGoalAmount(v.target) ? v.target : null
    if (v.status === "guardado" && target === null) return null
    return {
      status: v.status,
      target,
      start: typeof v.start === "number" && Number.isFinite(v.start) ? v.start : null,
    }
  } catch {
    return null
  }
}

const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** Mismo total que Cuentas y que los objetivos de patrimonio de Analíticas. */
export function totalAccounts(accounts: Account[]): number {
  return round(accounts.reduce((sum, a) => sum + convertToEur(a.saldo, a.currency), 0))
}

export function hasRecordedMoney(accounts: Account[], transactions: Transaction[]): boolean {
  if (accounts.length === 0) return false
  return hasOwnAccount(accounts) || transactions.some((t) => accounts.some((a) => a.id === t.cuenta_id))
}

export function annualGoalProgress(target: number, current: number | null, today: string) {
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  // Cuenta el mes actual y todos los que quedan hasta diciembre.
  const monthsLeft = year < GOAL_YEAR ? 12 : year > GOAL_YEAR ? 0 : 13 - month
  if (current === null) {
    return { remaining: null, percent: 0, monthsLeft, monthly: null, achieved: false }
  }
  const remaining = round(Math.max(0, target - current))
  const achieved = current >= target
  const percent = achieved ? 100 : Math.max(0, Math.min(100, (current / target) * 100))
  // Redondea hacia arriba a céntimos para que la suma cubra lo que falta.
  const monthly = achieved || monthsLeft === 0 ? 0 : Math.ceil((remaining * 100) / monthsLeft - 1e-7) / 100
  return { remaining, percent, monthsLeft, monthly, achieved }
}

export function annualClosing(accounts: Account[], transactions: Transaction[], today: string): number | null {
  if (today < GOAL_YEAR + "-12-31") return null
  if (!hasRecordedMoney(accounts, transactions)) return null
  return round(getNetWorthAtMonth(accounts, transactions, GOAL_YEAR + "-12"))
}

export function shouldPromptAnnualGoal(input: {
  today: string
  goal: AnnualGoal | null
  hasData: boolean
  free: boolean
  onboardingVisible?: boolean
}): boolean {
  return input.today >= GOAL_YEAR + "-01-01" &&
    input.today <= GOAL_YEAR + "-12-31" &&
    input.goal === null &&
    input.hasData &&
    !input.free &&
    !input.onboardingVisible
}

export function goalMoney(value: number): string {
  const v = round(value) === 0 ? 0 : round(value)
  const formatted = new Intl.NumberFormat("es-ES", {
    useGrouping: "always",
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(v))
  return (v < 0 ? "−" : "") + formatted + "\u00a0€"
}
