// Reglas automáticas de categoría (función Pro). Lógica pura.
// Con sesión se guardan en la tabla `settings` (clave «category_rules», una
// fila por usuario). En la demo o sin sesión se guardan solo en este navegador.

export type RuleKind = "cualquiera" | "gasto" | "ingreso"

export interface CategoryRule {
  id: string
  /** Texto que debe contener el concepto (sin distinguir mayúsculas ni tildes). */
  contains: string
  category: string
  kind: RuleKind
  enabled: boolean
}

export const RULES_STORAGE_KEY = "garra_reglas_categoria_local"
export const RULES_SETTING_KEY = "category_rules"
export const RULES_EVENT = "garra-reglas-categoria-cambio"

export const normalizeText = (s: string) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim()

export function ruleMatches(rule: CategoryRule, descripcion: string, tipo: "gasto" | "ingreso"): boolean {
  if (!rule.enabled) return false
  const needle = normalizeText(rule.contains)
  if (!needle) return false
  if (rule.kind !== "cualquiera" && rule.kind !== tipo) return false
  return normalizeText(descripcion).includes(needle)
}

/** Primera regla activa que coincide, en el orden de la lista (las de arriba mandan). */
export function findRule(rules: CategoryRule[], descripcion: string, tipo: "gasto" | "ingreso"): CategoryRule | null {
  return rules.find((r) => ruleMatches(r, descripcion, tipo)) ?? null
}

export interface RuleApplication {
  row: number
  category: string
  ruleId: string
}

/** Categorías por regla para una lista de movimientos importados. */
export function applyRulesToMovements(
  rules: CategoryRule[],
  movements: { row: number; descripcion: string; tipo: "gasto" | "ingreso" }[],
  validCategories?: { name: string; kind?: string | null }[],
): Map<number, RuleApplication> {
  const out = new Map<number, RuleApplication>()
  if (!rules.length) return out
  for (const m of movements) {
    const rule = findRule(rules, m.descripcion, m.tipo)
    if (!rule) continue
    if (validCategories && !categoryFits(validCategories, rule.category, m.tipo)) continue
    out.set(m.row, { row: m.row, category: rule.category, ruleId: rule.id })
  }
  return out
}

export function categoryFits(categories: { name: string; kind?: string | null }[], name: string, tipo: "gasto" | "ingreso"): boolean {
  const c = categories.find((x) => x.name === name)
  return Boolean(c && (!c.kind || c.kind === "both" || c.kind === tipo))
}

/**
 * Nuevo movimiento: sugiere la categoría de la regla solo si el usuario no ha
 * elegido una a mano. Si la había puesto una regla y el concepto ya no
 * coincide, se quita la sugerencia.
 */
export function suggestForNewMovement(
  rules: CategoryRule[],
  descripcion: string,
  tipo: "gasto" | "ingreso",
  current: { category: string; chosenByUser: boolean; appliedRuleId: string | null },
  categories: { name: string; kind?: string | null }[],
): { category: string; appliedRuleId: string | null } {
  if (current.chosenByUser) return { category: current.category, appliedRuleId: null }
  const rule = findRule(rules, descripcion, tipo)
  if (rule && categoryFits(categories, rule.category, tipo)) return { category: rule.category, appliedRuleId: rule.id }
  if (current.appliedRuleId) return { category: "", appliedRuleId: null }
  return { category: current.category, appliedRuleId: null }
}

export function validateRule(input: { contains: string; category: string }, existing: CategoryRule[], editingId?: string): string | null {
  if (!normalizeText(input.contains)) return "Escribe el texto que debe contener el concepto."
  if (!input.category) return "Elige una categoría."
  const dup = existing.find((r) => r.id !== editingId && normalizeText(r.contains) === normalizeText(input.contains) && r.category === input.category)
  if (dup) return "Ya tienes una regla igual."
  return null
}

export function moveRule(rules: CategoryRule[], id: string, direction: -1 | 1): CategoryRule[] {
  const i = rules.findIndex((r) => r.id === id)
  const j = i + direction
  if (i < 0 || j < 0 || j >= rules.length) return rules
  const next = [...rules]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

export function serializeRules(rules: CategoryRule[]): string {
  return JSON.stringify(rules.map((r) => ({ id: r.id, contains: r.contains, category: r.category, kind: r.kind, enabled: r.enabled })))
}

export function parseRules(raw: string | null | undefined): CategoryRule[] {
  if (!raw || typeof raw !== "string") return []
  try {
    const data = JSON.parse(raw)
    if (!Array.isArray(data)) return []
    return data
      .filter((r) => r && typeof r.id === "string" && typeof r.contains === "string" && typeof r.category === "string")
      .map((r) => ({
        id: r.id,
        contains: r.contains,
        category: r.category,
        kind: r.kind === "gasto" || r.kind === "ingreso" ? r.kind : "cualquiera",
        enabled: r.enabled !== false,
      }))
  } catch {
    return []
  }
}

/** Reglas de ejemplo solo para la demo (datos ficticios). */
export const DEMO_RULES: CategoryRule[] = [
  { id: "demo_regla_mercadona", contains: "MERCADONA", category: "Supermercado", kind: "gasto", enabled: true },
  { id: "demo_regla_netflix", contains: "NETFLIX", category: "Suscripciones", kind: "gasto", enabled: true },
  { id: "demo_regla_uber", contains: "UBER", category: "Transporte", kind: "gasto", enabled: true },
  { id: "demo_regla_nomina", contains: "NOMINA", category: "Salario", kind: "ingreso", enabled: true },
  { id: "demo_regla_cafeteria", contains: "CAFETERIA", category: "Café", kind: "gasto", enabled: false },
]

export function loadRules(demo: boolean): CategoryRule[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(RULES_STORAGE_KEY)
    if (raw === null && demo) return DEMO_RULES
    return parseRules(raw)
  } catch {
    return demo ? DEMO_RULES : []
  }
}

export function saveRules(rules: CategoryRule[]): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify(rules))
    window.dispatchEvent(new Event(RULES_EVENT))
  } catch { /* sin almacenamiento: las reglas siguen en memoria mientras dure la página */ }
}
