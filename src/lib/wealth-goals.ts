import { upcomingMilestones } from "./wealth-milestones"

/** Objetivo de patrimonio de un usuario (tabla wealth_goals). */
export type WealthGoal = { id: string; amount: number; name: string | null }

export const MAX_WEALTH_GOALS = 100
export const MAX_GOAL_NAME = 40
const MAX_GOAL_AMOUNT = 100_000_000_000

/** Escalera que se guardó una vez como siembra (2.500 € … 2.000.000 €). */
function rangeInclusive(from: number, to: number, step: number): number[] {
  const out: number[] = []
  for (let value = from; value <= to; value += step) out.push(value)
  return out
}

export const LEGACY_SEEDED_WEALTH_GOAL_AMOUNTS: readonly number[] = [
  ...rangeInclusive(2_500, 25_000, 2_500),
  ...rangeInclusive(30_000, 100_000, 5_000),
  ...rangeInclusive(110_000, 250_000, 10_000),
  ...rangeInclusive(275_000, 500_000, 25_000),
  ...rangeInclusive(550_000, 1_000_000, 50_000),
  ...rangeInclusive(1_100_000, 2_000_000, 100_000),
]

const LEGACY_SEEDED_AMOUNT_SET = new Set(LEGACY_SEEDED_WEALTH_GOAL_AMOUNTS)

export function legacySeededWealthGoals(): WealthGoal[] {
  return LEGACY_SEEDED_WEALTH_GOAL_AMOUNTS.map((amount) => ({ id: `obj_${amount}`, amount, name: null }))
}

/** Fila de la siembra antigua: id obj_<importe>, sin nombre e importe de esa escalera. */
export function isLegacySeededGoal(goal: Pick<WealthGoal, "id" | "amount" | "name">): boolean {
  const amount = Math.round(goal.amount * 100) / 100
  if (!LEGACY_SEEDED_AMOUNT_SET.has(amount)) return false
  if (goal.id !== `obj_${Math.round(amount)}`) return false
  return cleanGoalName(goal.name) === null
}

/** Si están las 70 de la siembra, las quita y deja el resto (sugerencias sueltas no se tocan). */
export function excludeLegacySeededStaircase<T extends Pick<WealthGoal, "id" | "amount" | "name">>(goals: T[]): T[] {
  const seededIds = new Set(goals.filter(isLegacySeededGoal).map((goal) => goal.id))
  if (seededIds.size !== LEGACY_SEEDED_WEALTH_GOAL_AMOUNTS.length) return goals
  return goals.filter((goal) => !seededIds.has(goal.id))
}

/** Igual que excludeLegacySeededStaircase, para filas crudas del API. */
export function excludeLegacySeededStaircaseRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  const parsed = parseGoalRows(rows)
  if (excludeLegacySeededStaircase(parsed).length === parsed.length) return rows
  const drop = new Set(parsed.filter(isLegacySeededGoal).map((goal) => goal.id))
  return rows.filter((row) => typeof row.id !== "string" || !drop.has(row.id))
}

export type VisibleProjectionGoals = {
  visible: WealthGoal[]
  upcoming: WealthGoal[]
  lastAchieved: WealthGoal | null
  hiddenCount: number
}

/** En la lista de proyección: la última conseguida (si hay) y las siguientes pendientes. */
export function visibleProjectionGoals(goals: WealthGoal[], netWorth: number, upcomingCount = 3): VisibleProjectionGoals {
  const value = Number.isFinite(netWorth) ? netWorth : 0
  const sorted = sortGoals(goals)
  const achieved = sorted.filter((goal) => goal.amount <= value)
  const pending = sorted.filter((goal) => goal.amount > value)
  const lastAchieved = achieved.length ? achieved[achieved.length - 1]! : null
  const upcoming = pending.slice(0, Math.max(0, Math.floor(upcomingCount)))
  const visible = lastAchieved ? [lastAchieved, ...upcoming] : upcoming
  const visibleIds = new Set(visible.map((goal) => goal.id))
  return {
    visible,
    upcoming,
    lastAchieved,
    hiddenCount: sorted.filter((goal) => !visibleIds.has(goal.id)).length,
  }
}

/** Ordena de menor a mayor importe (y por nombre si empatan). */
export function sortGoals(goals: WealthGoal[]): WealthGoal[] {
  return goals.slice().sort((a, b) => a.amount - b.amount || (a.name ?? "").localeCompare(b.name ?? "", "es"))
}

export function cleanGoalName(name: string | null | undefined): string | null {
  const trimmed = (name ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_GOAL_NAME)
  return trimmed ? trimmed : null
}

export function isValidGoalAmount(amount: number): boolean {
  return Number.isFinite(amount) && amount > 0 && amount <= MAX_GOAL_AMOUNT
}

/** Normaliza filas de Supabase (numeric llega como string) y descarta las inválidas. */
export function parseGoalRows(rows: unknown): WealthGoal[] {
  if (!Array.isArray(rows)) return []
  const goals: WealthGoal[] = []
  for (const row of rows) {
    if (!row || typeof row !== "object") continue
    const r = row as Record<string, unknown>
    const amount = Number(r.amount)
    if (typeof r.id !== "string" || !isValidGoalAmount(amount)) continue
    goals.push({ id: r.id, amount: Math.round(amount * 100) / 100, name: cleanGoalName(typeof r.name === "string" ? r.name : null) })
  }
  return sortGoals(goals)
}

/** Sugerencia para quien aún no tiene objetivos: los 5 siguientes escalones
 * por encima de su patrimonio actual (2.500 €, 5.000 €… o más si ya tiene más). */
export function suggestedGoalAmounts(netWorth: number, count = 5): number[] {
  return upcomingMilestones(Math.max(Number.isFinite(netWorth) ? netWorth : 0, 0), count)
}

export type GoalProgress = {
  /** Siguiente objetivo sin conseguir (null si no hay o están todos conseguidos). */
  next: WealthGoal | null
  /** Importe del último objetivo conseguido (0 si ninguno): punto de partida de la barra. */
  previousAmount: number
  /** 0–100 hacia el siguiente objetivo. */
  progress: number
  remaining: number
  /** Hasta `count` objetivos por conseguir, empezando por el siguiente. */
  upcoming: WealthGoal[]
  /** Recorrido de `trailSize` objetivos empezando por el último conseguido. */
  trail: WealthGoal[]
  achievedCount: number
  allDone: boolean
}

export function goalProgress(goals: WealthGoal[], netWorth: number, count = 3, trailSize = 5): GoalProgress {
  const value = Number.isFinite(netWorth) ? netWorth : 0
  const sorted = sortGoals(goals)
  const achieved = sorted.filter((g) => g.amount <= value)
  const pending = sorted.filter((g) => g.amount > value)
  const next = pending[0] ?? null
  const previousAmount = achieved.length ? achieved[achieved.length - 1].amount : 0
  const range = next ? next.amount - previousAmount : 0
  const progress = next && range > 0 ? Math.max(0, Math.min(((value - previousAmount) / range) * 100, 100)) : next ? 0 : sorted.length ? 100 : 0
  const start = Math.max(0, achieved.length - 1)
  return {
    next,
    previousAmount,
    progress,
    remaining: next ? Math.max(next.amount - value, 0) : 0,
    upcoming: pending.slice(0, count),
    trail: sorted.slice(start, start + trailSize),
    achievedCount: achieved.length,
    allDone: sorted.length > 0 && pending.length === 0,
  }
}

/** Etiqueta corta: nombre si lo tiene; si no, «Objetivo N» o «Siguiente». */
export function goalLabel(goal: WealthGoal, index: number): string {
  return goal.name ?? (index === 0 ? "Siguiente" : `Objetivo ${index + 1}`)
}

/** Lee un importe escrito a la española: «2.500», «2500», «2.500,50», «1500,5 €». */
export function parseEuroInput(text: string): number | null {
  let t = text.replace(/[€\s]/g, "")
  if (!t) return null
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".")
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "")
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  const n = Number(t)
  return isValidGoalAmount(n) ? n : null
}
