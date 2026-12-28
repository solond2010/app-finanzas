import type { Budget, Category, Transaction } from "@/lib/store"
import { countsTowardCashFlow, reportingAmount, type CurrencyByAccount } from "@/lib/calculations"

/** Presupuestos por categoría que permite el plan Gratis en un mismo mes. */
export const FREE_MAX_BUDGETS = 3

/** Desde este % del tope la barra pasa a ámbar (aviso). */
export const BUDGET_WARNING_PCT = 80

export type BudgetLevel = "ok" | "warning" | "over"

/** Verde por debajo del 80 %, ámbar del 80 % al 100 %, rojo por encima del 100 %. */
export function budgetLevel(spent: number, limit: number): BudgetLevel {
  if (!(limit > 0)) return "ok"
  const pct = (spent / limit) * 100
  if (pct > 100) return "over"
  if (pct >= BUDGET_WARNING_PCT) return "warning"
  return "ok"
}

/** Porcentaje real usado, sin cortar en 100 (puede ser 120 %). */
export function budgetPct(spent: number, limit: number): number {
  return limit > 0 ? (spent / limit) * 100 : 0
}

export interface BudgetProgressRow {
  id: string
  category_id: string
  categoryName: string
  categoryColor: string
  amount: number
  spent: number
  remaining: number
  pct: number
  level: BudgetLevel
}

/** Gasto del mes por nombre de categoría, sin traspasos entre cuentas propias ni ajustes de saldo. */
export function spentByCategoryForMonth(
  transactions: Transaction[],
  month: string,
  currencyByAccount?: CurrencyByAccount,
): Map<string, number> {
  const map = new Map<string, number>()
  for (const t of transactions) {
    if (t.tipo !== "gasto" || !t.fecha.startsWith(month) || !countsTowardCashFlow(t, transactions)) continue
    map.set(t.categoria, (map.get(t.categoria) ?? 0) + reportingAmount(t, currencyByAccount))
  }
  return map
}

export function buildBudgetProgress(
  budgets: Budget[],
  categories: Category[],
  transactions: Transaction[],
  month: string,
  currencyByAccount?: CurrencyByAccount,
): BudgetProgressRow[] {
  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const spent = spentByCategoryForMonth(transactions, month, currencyByAccount)
  return budgets
    .filter((b) => b.month === month && b.amount > 0)
    .map((b) => {
      const category = categoryById.get(b.category_id)
      const used = spent.get(category?.name ?? "") ?? 0
      return {
        id: b.id,
        category_id: b.category_id,
        categoryName: category?.name ?? "Sin categoría",
        categoryColor: category?.color ?? "var(--muted-foreground)",
        amount: b.amount,
        spent: used,
        remaining: b.amount - used,
        pct: budgetPct(used, b.amount),
        level: budgetLevel(used, b.amount),
      }
    })
    .sort((a, b) => b.pct - a.pct)
}

/** Mes anterior a AAAA-MM (enero → diciembre del año anterior). */
export function previousMonthKey(month: string): string {
  const [y, m] = month.split("-").map(Number)
  const d = new Date(y, (m ?? 1) - 2, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

/** ¿El plan limita los presupuestos? Solo con los pagos activos y en plan Gratis. */
export function budgetsLimited(plan: { enabled: boolean; pro: boolean; loading?: boolean }): boolean {
  return plan.enabled && !plan.pro && !plan.loading
}

export function activeBudgetsForMonth(budgets: Budget[], month: string): Budget[] {
  return budgets.filter((b) => b.month === month && b.amount > 0)
}

/**
 * Cuántos presupuestos nuevos (categorías sin tope este mes) puede añadir
 * todavía el usuario. null = sin límite.
 */
export function remainingNewBudgets(budgets: Budget[], month: string, limited: boolean): number | null {
  if (!limited) return null
  return Math.max(0, FREE_MAX_BUDGETS - activeBudgetsForMonth(budgets, month).length)
}

export interface BudgetDraftChange {
  category_id: string
  /** Importe escrito; 0 o vacío = quitar el tope. */
  amount: number
}

export interface BudgetSavePlan {
  add: { category_id: string; amount: number; month: string }[]
  update: Budget[]
  remove: string[]
  /** Categorías nuevas que no se guardan porque el plan Gratis ya tiene 3. */
  blocked: string[]
}

/**
 * Decide qué crear, cambiar o quitar al guardar la ventana de presupuestos.
 * Con límite Gratis: editar o quitar los que ya existen siempre se permite;
 * solo se bloquean los nuevos que pasarían de 3 en ese mes.
 */
export function planBudgetSave(
  budgets: Budget[],
  month: string,
  changes: BudgetDraftChange[],
  limited: boolean,
): BudgetSavePlan {
  const plan: BudgetSavePlan = { add: [], update: [], remove: [], blocked: [] }
  const current = new Map(budgets.filter((b) => b.month === month).map((b) => [b.category_id, b]))
  let count = activeBudgetsForMonth(budgets, month).length

  // Primero las bajas y los cambios, para que liberar un hueco permita añadir otro.
  const adds: BudgetDraftChange[] = []
  for (const change of changes) {
    const existing = current.get(change.category_id)
    const value = Number.isFinite(change.amount) && change.amount > 0 ? change.amount : 0
    if (value <= 0) {
      if (existing) {
        plan.remove.push(existing.id)
        if (existing.amount > 0) count -= 1
      }
      continue
    }
    if (existing) {
      if (existing.amount !== value) plan.update.push({ ...existing, amount: value })
      if (!(existing.amount > 0)) count += 1
      continue
    }
    adds.push({ category_id: change.category_id, amount: value })
  }
  for (const add of adds) {
    if (limited && count >= FREE_MAX_BUDGETS) {
      plan.blocked.push(add.category_id)
      continue
    }
    plan.add.push({ category_id: add.category_id, amount: add.amount, month })
    count += 1
  }
  return plan
}

export interface RepeatPlan {
  add: { category_id: string; amount: number; month: string }[]
  /** Topes del mes anterior que no se copian por el límite Gratis. */
  skipped: number
}

/**
 * Topes del mes anterior que faltan en el mes actual. Nunca pisa un tope que
 * ya exista este mes ni borra nada. Con límite Gratis copia solo hasta 3.
 */
export function planRepeatPreviousMonth(budgets: Budget[], month: string, limited: boolean): RepeatPlan {
  const prev = previousMonthKey(month)
  const currentIds = new Set(activeBudgetsForMonth(budgets, month).map((b) => b.category_id))
  let count = currentIds.size
  const result: RepeatPlan = { add: [], skipped: 0 }
  const candidates = activeBudgetsForMonth(budgets, prev)
    .filter((b) => !currentIds.has(b.category_id))
    .sort((a, b) => b.amount - a.amount || a.category_id.localeCompare(b.category_id))
  for (const b of candidates) {
    if (limited && count >= FREE_MAX_BUDGETS) {
      result.skipped += 1
      continue
    }
    result.add.push({ category_id: b.category_id, amount: b.amount, month })
    count += 1
  }
  return result
}

/** ¿Hay algo que repetir del mes anterior (o algo que se saltaría por el límite)? */
export function canRepeatPreviousMonth(budgets: Budget[], month: string): boolean {
  const prev = previousMonthKey(month)
  const currentIds = new Set(activeBudgetsForMonth(budgets, month).map((b) => b.category_id))
  return activeBudgetsForMonth(budgets, prev).some((b) => !currentIds.has(b.category_id))
}
