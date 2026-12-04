import { madridMonthKey } from "./dashboard-banners"

export const IMPORTANT_TODAY_DISMISS_PREFIX = "garra:important-today-dismissed:"
const MAX_ENTRIES = 50

export type DismissedInsight = { id: string; month: string }

/** Clave de localStorage, acotada al usuario para no mezclar cuentas en el mismo aparato. */
export function importantTodayStorageKey(userId: string): string {
  return `${IMPORTANT_TODAY_DISMISS_PREFIX}${userId || "local"}`
}

/** Identificador estable de un aviso: el mismo no vuelve; uno distinto sí aparece. */
export function importantTodayItemKey(
  kind: "fijo" | "dispara",
  parts: { id?: string; date?: string; variant?: "unusual" | "budget"; category?: string; month?: string },
): string {
  if (kind === "fijo") return `fijo:${parts.id ?? ""}:${parts.date ?? ""}`
  return `dispara:${parts.variant ?? ""}:${parts.category ?? ""}:${parts.month ?? ""}`
}

export function parseDismissedInsights(raw: string | null | undefined): DismissedInsight[] {
  if (!raw) return []
  try {
    const data = JSON.parse(raw) as unknown
    if (!Array.isArray(data)) return []
    const out: DismissedInsight[] = []
    for (const row of data) {
      if (!row || typeof row !== "object") continue
      const id = typeof (row as DismissedInsight).id === "string" ? (row as DismissedInsight).id.trim() : ""
      const month = typeof (row as DismissedInsight).month === "string" ? (row as DismissedInsight).month.trim().slice(0, 7) : ""
      if (!id || !/^\d{4}-\d{2}$/.test(month)) continue
      out.push({ id, month })
    }
    return out
  } catch {
    return []
  }
}

export function serializeDismissedInsights(entries: DismissedInsight[]): string {
  return JSON.stringify(entries)
}

/** Mes YYYY-MM menos `months` meses. */
export function monthKeyMinus(month: string, months: number): string {
  const [year, mon] = month.split("-").map(Number)
  const d = new Date(year, mon - 1 - months, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

/**
 * Quita descartes de hace más de un mes (se conservan el mes actual y el anterior)
 * y recorta el exceso para que la lista no crezca sin límite.
 */
export function pruneDismissedInsights(entries: DismissedInsight[], currentMonth = madridMonthKey(), max = MAX_ENTRIES): DismissedInsight[] {
  const keepFrom = monthKeyMinus(currentMonth, 1)
  const kept = entries.filter((e) => e.month >= keepFrom)
  if (kept.length <= max) return kept
  return kept
    .slice()
    .sort((a, b) => a.month.localeCompare(b.month) || a.id.localeCompare(b.id))
    .slice(kept.length - max)
}

export function isInsightDismissed(entries: DismissedInsight[], id: string): boolean {
  return entries.some((e) => e.id === id)
}

export function addDismissedInsight(entries: DismissedInsight[], id: string, currentMonth = madridMonthKey()): DismissedInsight[] {
  const without = entries.filter((e) => e.id !== id)
  return [...without, { id, month: currentMonth }]
}
