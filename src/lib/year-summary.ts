import { countsTowardCashFlow, fundCurrentAmount, reportingAmount, type CurrencyByAccount } from "@/lib/calculations"
import { toEur } from "@/lib/portfolio"
import type { Contribution, Position } from "@/lib/investments"
import type { Account, SinkingFund, Transaction } from "@/lib/store"
import type { WealthGoal } from "@/lib/wealth-goals"

export const YEAR_MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
export const YEAR_MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export function madridDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ""
  return get("year") + "-" + get("month") + "-" + get("day")
}

/** Año del aviso estacional: del 15 de diciembre al 31 de enero, hora de Madrid. */
export function seasonalYear(now: Date = new Date()): number | null {
  const [year, month, day] = madridDate(now).split("-").map(Number)
  if (month === 12 && day >= 15) return year
  if (month === 1) return year - 1
  return null
}

export function parseSummaryYear(value: string | null | undefined): number | null {
  if (!value || !/^\d{4}$/.test(value)) return null
  const year = Number(value)
  return year >= 1900 && year <= 9999 ? year : null
}

function dateParts(fecha: string | undefined | null): { year: number; month: number } | null {
  if (!fecha) return null
  const m = /^(\d{4})-(\d{2})/.exec(fecha)
  if (!m) return null
  const month = Number(m[2])
  if (month < 1 || month > 12) return null
  return { year: Number(m[1]), month: month - 1 }
}

export type YearMonth = {
  month: number
  label: string
  name: string
  income: number
  expenses: number
  net: number
  hasData: boolean
}

export type YearSummaryInput = {
  year: number
  transactions: Transaction[]
  currencies?: CurrencyByAccount
  today?: string
  positions?: Position[]
  contributions?: Contribution[]
  goals?: { total: number; achieved: number }
}

export function availableSummaryYears(transactions: Transaction[], currentYear: number): number[] {
  const years = new Set<number>([currentYear])
  for (const t of transactions) {
    const d = dateParts(t.fecha)
    if (d && countsTowardCashFlow(t, transactions)) years.add(d.year)
  }
  return Array.from(years).sort((a, b) => b - a)
}

export function hasYearMovements(transactions: Transaction[], year: number): boolean {
  return transactions.some((t) => dateParts(t.fecha)?.year === year && (t.tipo === "ingreso" || t.tipo === "gasto") && countsTowardCashFlow(t, transactions))
}

export function currentGoals(input: {
  wealthGoals: WealthGoal[]
  netWorth: number
  sinkingFunds?: SinkingFund[]
  accounts?: Account[]
}): { total: number; achieved: number } {
  let total = 0
  let achieved = 0
  for (const g of input.wealthGoals) {
    total++
    if (input.netWorth >= g.amount) achieved++
  }
  for (const f of input.sinkingFunds ?? []) {
    if (!(f.cantidad_objetivo > 0)) continue
    total++
    if (fundCurrentAmount(f, input.accounts ?? []) >= f.cantidad_objetivo) achieved++
  }
  return { total, achieved }
}

export function buildYearSummary(input: YearSummaryInput) {
  const { year, transactions, currencies } = input
  const today = input.today ?? madridDate()
  const currentYear = Number(today.slice(0, 4))
  const months: YearMonth[] = YEAR_MONTHS.map((name, month) => ({
    month, label: YEAR_MONTHS_SHORT[month], name, income: 0, expenses: 0, net: 0, hasData: false,
  }))
  const categories = new Map<string, number>()
  let count = 0
  let firstEarlierYear = false
  let largestExpense: { concept: string; category: string; date: string; amount: number } | null = null

  for (const t of transactions) {
    const d = dateParts(t.fecha)
    if (!d) continue
    if (d.year !== year) {
      if (d.year < year && !firstEarlierYear && (t.tipo === "ingreso" || t.tipo === "gasto") && countsTowardCashFlow(t, transactions)) firstEarlierYear = true
      continue
    }
    if (t.tipo !== "ingreso" && t.tipo !== "gasto") continue
    // Se pasa la lista completa para emparejar traspasos entre años distintos.
    if (!countsTowardCashFlow(t, transactions)) continue
    const amount = reportingAmount(t, currencies)
    const m = months[d.month]
    m.hasData = true
    count++
    if (t.tipo === "ingreso") {
      m.income += amount
    } else {
      m.expenses += amount
      const category = t.categoria?.trim() || "Sin categoría"
      categories.set(category, (categories.get(category) ?? 0) + amount)
      if (amount > 0 && (!largestExpense || amount > largestExpense.amount)) {
        largestExpense = { concept: t.descripcion?.trim() || category, category, date: t.fecha.slice(0, 10), amount }
      }
    }
  }

  for (const m of months) {
    m.income = round(m.income)
    m.expenses = round(m.expenses)
    m.net = round(m.income - m.expenses)
  }
  const income = round(months.reduce((s, m) => s + m.income, 0))
  const expenses = round(months.reduce((s, m) => s + m.expenses, 0))
  const net = round(income - expenses)
  const savingsRate = income > 0 ? Math.round((net / income) * 100) : null

  let bestSavingsMonth: YearMonth | null = null
  let highestExpenseMonth: YearMonth | null = null
  for (const m of months) {
    if (m.hasData && (!bestSavingsMonth || m.net > bestSavingsMonth.net)) bestSavingsMonth = m
    if (m.expenses > 0 && (!highestExpenseMonth || m.expenses > highestExpenseMonth.expenses)) highestExpenseMonth = m
  }

  const topCategories = Array.from(categories.entries())
    .filter(([, amount]) => amount > 0)
    .map(([name, amount]) => ({ name, amount: round(amount), pct: expenses > 0 ? (amount / expenses) * 100 : 0 }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, "es"))
    .slice(0, 3)

  const first = months.find((m) => m.hasData)
  const since = first && first.month > 0 && !firstEarlierYear ? "Datos desde " + first.name + " de " + year : null
  const inProgress = year === currentYear && today < year + "-12-31"

  const positions = input.positions ?? []
  const contributions = input.contributions ?? []
  const byId = new Map(positions.map((p) => [p.id, p]))
  const withContribs = new Set(contributions.map((c) => c.positionId))
  let invested = 0
  let contributionCount = 0
  const addInvestment = (date: string, amount: number, currency: string) => {
    if (dateParts(date)?.year !== year) return
    const eur = toEur(amount, currency)
    if (!Number.isFinite(eur) || eur === 0) return
    invested += eur
    contributionCount++
  }
  for (const c of contributions) {
    const p = byId.get(c.positionId)
    if (p) addInvestment(c.date, c.amount, p.currency)
  }
  for (const p of positions) {
    if (!withContribs.has(p.id)) addInvestment(p.date, p.units * p.buyPrice, p.currency)
  }

  const investments = positions.length > 0 ? { amount: round(invested), count: contributionCount } : null
  const goals = input.goals && input.goals.total > 0 ? input.goals : null

  return {
    year, count, income, expenses, net, savingsRate, months,
    bestSavingsMonth, highestExpenseMonth, topCategories,
    largestExpense: largestExpense as { concept: string; category: string; date: string; amount: number } | null,
    since, inProgress, investments, goals,
  }
}

export type YearSummary = ReturnType<typeof buildYearSummary>
