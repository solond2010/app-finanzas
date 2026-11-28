// Categorización automática al importar extractos: primero lo que el usuario
// ya usó para un concepto parecido; si no, reglas por palabras clave.
// El resultado es una sugerencia: la UI siempre deja cambiarla.

import { prepareDescription, similarPrepared, type PreparedDescription } from "@/lib/bank-import"

export type CategoryKind = "ingreso" | "gasto" | "both"
export type NamedCategory = { name: string; kind?: CategoryKind }
export type PastMovement = { descripcion: string; categoria: string; tipo: "ingreso" | "gasto" }
export type SuggestionSource = "learned" | "suggested" | "none"
export type CategorySuggestion = { category: string; source: SuggestionSource }

const GENERIC = new Set(["otros", "otros gastos", "otros ingresos", "saldo inicial", "ajuste de saldo", "transferencia"])

const RULES: { category: string; kind: "ingreso" | "gasto"; keywords: string[] }[] = [
  { category: "Supermercado", kind: "gasto", keywords: ["mercadona", "carrefour", "aldi", "lidl", "dia ", "el corte ingles alimentacion", "consum", "eroski", "alcampo", "hipercor", "ahorramas", "mas y mas"] },
  { category: "Restaurantes", kind: "gasto", keywords: ["mcdonald", "burger king", "kfc", "starbucks", "telepizza", "dominos", "just eat", "glovo", "uber eats", "restaurante", "cafeteria", "cafeter"] },
  { category: "Coche", kind: "gasto", keywords: ["repsol", "cepsa", "shell", " galp", "petronor", "bp ", "area de servicio", "estacion de servicio"] },
  { category: "Suministros", kind: "gasto", keywords: ["endesa", "iberdrola", "naturgy", "gas natural", "holaluz", "repsol luz"] },
  { category: "Hogar", kind: "gasto", keywords: ["ikea", "leroy merlin", "bauhaus", "bricomart"] },
  { category: "Internet", kind: "gasto", keywords: ["movistar", "vodafone", "orange", "yoigo", "jazztel", "masmovil", "digi "] },
  { category: "Móvil", kind: "gasto", keywords: ["movistar movil", "pepephone", "simyo"] },
  { category: "Suscripciones", kind: "gasto", keywords: ["netflix", "spotify", "amazon prime", "prime video", "disney+", "disney plus", "hbo", "max.com", "apple.com/bill", "youtube premium", "icloud"] },
  { category: "Ropa", kind: "gasto", keywords: ["zara", "mango", "h&m", "hm.com", "primark", "nike", "adidas", "zalando", "pull&bear", "bershka"] },
  { category: "Transporte", kind: "gasto", keywords: ["renfe", "metro ", "emt ", "cabify", "uber trip", "bolt.eu", "billete", "abono transporte"] },
  { category: "Salud", kind: "gasto", keywords: ["farmacia", "clinica", "hospital", "medico"] },
  { category: "Salario", kind: "ingreso", keywords: ["nomina", "payroll", "salario", "paga extra"] },
  { category: "Transferencia", kind: "gasto", keywords: ["bizum"] },
  { category: "Transferencia", kind: "ingreso", keywords: ["bizum"] },
]

function norm(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}

function available(name: string, names: Set<string>, aliases: Record<string, string>): string | null {
  if (names.has(name)) return name
  const alias = aliases[name]
  return alias && names.has(alias) ? alias : null
}

type LearnGroup = { order: number; tipo: "ingreso" | "gasto"; cat: string; desc: PreparedDescription; count: number }

/**
 * Índice del historial para «aprender» categorías rápido. Antes se comparaba
 * cada fila importada con TODO el historial, normalizando textos en cada
 * comparación (10.000 × 10.000 ≈ 94 s con la pantalla congelada). Ahora:
 * - el historial se agrupa por (tipo, descripción normalizada, categoría),
 * - se buscan candidatos por palabras y trigramas en vez de recorrerlo todo,
 * - y el resultado de cada descripción se recuerda.
 * Da exactamente el mismo resultado que la versión anterior (ver tests).
 */
export class CategoryLearner {
  private groups: LearnGroup[] = []
  private byTipo = { ingreso: [] as number[], gasto: [] as number[] }
  private wordIndex = new Map<string, number[]>()
  private triIndex = new Map<string, number[]>()
  private rareTriIndex = new Map<string, number[]>()
  private alwaysSimilar: number[] = []
  private shortNorm: number[] = []
  private totals = { ingreso: [] as [string, number][], gasto: [] as [string, number][] }
  private cache = new Map<string, string | null>()

  constructor(history: PastMovement[]) {
    const byKey = new Map<string, number>()
    for (const row of history) {
      const cat = row.categoria.trim()
      if (!cat || GENERIC.has(cat.toLowerCase()) || !row.descripcion.trim()) continue
      const desc = prepareDescription(row.descripcion)
      const key = `${row.tipo}\u0000${desc.n}\u0000${cat}`
      const existing = byKey.get(key)
      if (existing !== undefined) { this.groups[existing].count++; continue }
      byKey.set(key, this.groups.length)
      this.groups.push({ order: this.groups.length, tipo: row.tipo, cat, desc, count: 1 })
    }
    const triFreq = new Map<string, number>()
    for (const g of this.groups) {
      this.byTipo[g.tipo].push(g.order)
      if (!g.desc.n || !g.desc.w.size) this.alwaysSimilar.push(g.order)
      for (const w of g.desc.w) push(this.wordIndex, w, g.order)
      if (g.desc.n.length < 3) this.shortNorm.push(g.order)
      for (const t of trigrams(g.desc.n)) { push(this.triIndex, t, g.order); triFreq.set(t, (triFreq.get(t) ?? 0) + 1) }
    }
    // Cada grupo se indexa también por su trigrama más raro: si la descripción
    // del grupo está DENTRO de la consultada, ese trigrama aparece en la consulta.
    for (const g of this.groups) {
      let best: string | null = null
      for (const t of trigrams(g.desc.n)) if (best === null || (triFreq.get(t) ?? 0) < (triFreq.get(best) ?? 0)) best = t
      if (best !== null) push(this.rareTriIndex, best, g.order)
    }
    for (const tipo of ["ingreso", "gasto"] as const) {
      const counts = new Map<string, number>()
      for (const i of this.byTipo[tipo]) counts.set(this.groups[i].cat, (counts.get(this.groups[i].cat) ?? 0) + this.groups[i].count)
      this.totals[tipo] = [...counts.entries()]
    }
  }

  /** Categoría más usada en movimientos parecidos (o null). */
  learned(description: string, tipo: "ingreso" | "gasto"): string | null {
    if (!description.trim()) return null
    const q = prepareDescription(description)
    const cacheKey = `${tipo}\u0000${q.n}`
    const hit = this.cache.get(cacheKey)
    if (hit !== undefined) return hit
    let entries: Iterable<[string, number]>
    if (!q.n || !q.w.size) {
      // Una descripción sin palabras útiles se parece a todo el historial.
      entries = this.totals[tipo]
    } else {
      const candidates = new Set<number>(this.alwaysSimilar)
      for (const w of q.w) for (const i of this.wordIndex.get(w) ?? []) candidates.add(i)
      for (const i of this.shortNorm) candidates.add(i)
      const qTris = [...trigrams(q.n)]
      if (q.n.length < 3) {
        for (const i of this.byTipo[tipo]) candidates.add(i)
      } else {
        // Grupos que contienen la consulta: todos tienen su trigrama menos frecuente.
        let rarest: number[] | null = null
        for (const t of qTris) { const list = this.triIndex.get(t) ?? []; if (rarest === null || list.length < rarest.length) rarest = list }
        for (const i of rarest ?? []) candidates.add(i)
      }
      // Grupos contenidos en la consulta: su trigrama más raro está en la consulta.
      for (const t of qTris) for (const i of this.rareTriIndex.get(t) ?? []) candidates.add(i)
      const counts = new Map<string, number>()
      for (const i of [...candidates].sort((a, b) => a - b)) {
        const g = this.groups[i]
        if (g.tipo !== tipo || !similarPrepared(q, g.desc)) continue
        counts.set(g.cat, (counts.get(g.cat) ?? 0) + g.count)
      }
      entries = counts.entries()
    }
    let best: string | null = null
    let n = 0
    for (const [cat, c] of entries) {
      if (c > n) { best = cat; n = c }
    }
    this.cache.set(cacheKey, best)
    return best
  }
}

function push(map: Map<string, number[]>, key: string, value: number) {
  const list = map.get(key)
  if (list) { if (list[list.length - 1] !== value) list.push(value) } else map.set(key, [value])
}

function* trigrams(s: string): Generator<string> {
  for (let i = 0; i + 3 <= s.length; i++) yield s.slice(i, i + 3)
}

function pickKeyword(description: string, tipo: "ingreso" | "gasto"): string | null {
  const hay = ` ${norm(description)} `
  for (const rule of RULES) {
    if (rule.kind !== tipo) continue
    if (rule.keywords.some((k) => hay.includes(norm(k)))) return rule.category
  }
  return null
}

/** Propone una categoría. `names` son las del usuario; si no está la regla, se busca un alias (p. ej. Suministros → Hogar). */
export function suggestCategory(
  description: string,
  tipo: "ingreso" | "gasto",
  history: PastMovement[] | CategoryLearner,
  categories: NamedCategory[],
): CategorySuggestion {
  const byKind = categories.filter((c) => !c.kind || c.kind === "both" || c.kind === tipo)
  const kindNames = new Set(byKind.map((c) => c.name))
  const aliases: Record<string, string> = {}
  if (!kindNames.has("Suministros") && kindNames.has("Hogar")) aliases.Suministros = "Hogar"
  if (!kindNames.has("Salario") && kindNames.has("Otros ingresos")) aliases.Salario = "Otros ingresos"
  if (!kindNames.has("Internet") && kindNames.has("Suministros")) aliases.Internet = "Suministros"
  if (!kindNames.has("Móvil") && kindNames.has("Suministros")) aliases.Móvil = "Suministros"

  const learner = history instanceof CategoryLearner ? history : new CategoryLearner(history)
  const learned = learner.learned(description, tipo)
  if (learned && kindNames.has(learned)) return { category: learned, source: "learned" }

  const keyword = pickKeyword(description, tipo)
  if (keyword) {
    const name = available(keyword, kindNames, aliases)
    if (name) return { category: name, source: "suggested" }
  }

  const fallback = tipo === "ingreso"
    ? (kindNames.has("Otros ingresos") ? "Otros ingresos" : kindNames.has("Otros") ? "Otros" : [...kindNames][0] ?? "")
    : (kindNames.has("Otros gastos") ? "Otros gastos" : kindNames.has("Otros") ? "Otros" : [...kindNames][0] ?? "")
  return { category: fallback, source: "none" }
}

/**
 * Sugiere categorías para muchas filas sin congelar la pantalla: trabaja por
 * trozos y cede el control al navegador entre trozo y trozo, avisando del
 * progreso. Si `signal` se cancela (p. ej. cambia el archivo), se detiene.
 */
export async function suggestCategoriesInChunks<T extends { row: number; descripcion: string; tipo: "ingreso" | "gasto" }>(
  movements: T[],
  history: PastMovement[],
  categories: NamedCategory[],
  opts: { chunkSize?: number; onProgress?: (done: number, total: number) => void; signal?: { aborted: boolean }; yieldToBrowser?: () => Promise<void> } = {},
): Promise<Map<number, CategorySuggestion> | null> {
  const chunkSize = opts.chunkSize ?? 500
  const yieldToBrowser = opts.yieldToBrowser ?? (() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
  const learner = new CategoryLearner(history)
  const out = new Map<number, CategorySuggestion>()
  opts.onProgress?.(0, movements.length)
  for (let i = 0; i < movements.length; i += chunkSize) {
    if (opts.signal?.aborted) return null
    for (const m of movements.slice(i, i + chunkSize)) out.set(m.row, suggestCategory(m.descripcion, m.tipo, learner, categories))
    opts.onProgress?.(Math.min(i + chunkSize, movements.length), movements.length)
    if (i + chunkSize < movements.length) await yieldToBrowser()
  }
  return opts.signal?.aborted ? null : out
}
