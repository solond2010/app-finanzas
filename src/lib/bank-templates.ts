// Plantillas rápidas e identificación del banco para la importación de
// extractos (CSV o Excel). Lógica pura, sin interfaz. La lectura genérica de
// bank-import.ts sigue funcionando igual para cualquier otro banco.
import * as XLSX from "xlsx"
import { parseCsv } from "./csv-import"
import { detectBankDelimiter, guessMapping, parseBankAmount, parseBankDate, tableFromRows, toMovements, type BankTable, type ColumnMapping } from "./bank-import"

export type BankId = "bbva" | "santander" | "caixabank" | "ing" | "revolut" | "traderepublic" | "myinvestor"
/** «auto» = detección automática (genérica + identificación del banco). */
export type TemplateChoice = "auto" | BankId

export const BANK_TEMPLATES: { id: BankId; label: string }[] = [
  { id: "bbva", label: "BBVA" },
  { id: "santander", label: "Santander" },
  { id: "caixabank", label: "CaixaBank" },
  { id: "ing", label: "ING" },
  { id: "revolut", label: "Revolut" },
  { id: "traderepublic", label: "Trade Republic" },
  { id: "myinvestor", label: "MyInvestor" },
]

export function bankLabel(id: BankId | null): string {
  return BANK_TEMPLATES.find((b) => b.id === id)?.label ?? "Otro banco"
}

const norm = (s: string) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim()

type Rows = string[][]

interface BankProfile {
  id: BankId
  /** Palabras que identifican al banco en las filas de título o en el nombre del archivo. */
  names: RegExp
  /** Cabeceras típicas: cada grupo suma puntos si alguna columna coincide. */
  headerGroups: RegExp[]
  /** Preferencias de columnas (si no aparecen, se usa la detección genérica). */
  date?: RegExp[]
  description?: RegExp[]
  amount?: RegExp[]
  debit?: RegExp[]
  credit?: RegExp[]
}

const PROFILES: BankProfile[] = [
  {
    id: "bbva",
    names: /\bbbva\b/,
    headerGroups: [/^f\.? ?valor$/, /^movimiento$/, /^divisa$/, /^disponible$/, /^observaciones$/],
    date: [/^fecha$/, /^f\.? ?valor$/],
    description: [/^concepto$/, /^movimiento$/, /^observaciones$/],
    amount: [/^importe$/],
  },
  {
    id: "santander",
    names: /\bsantander\b/,
    headerGroups: [/^fecha operacion$/, /^fecha valor$/, /^divisa$/],
    date: [/^fecha operacion$/, /^fecha$/, /^fecha valor$/],
    description: [/^concepto$/, /^descripcion$/],
    amount: [/^importe( eur)?$/, /^importe/],
    debit: [/^debe$/],
    credit: [/^haber$/],
  },
  {
    id: "caixabank",
    names: /caixa ?bank|la caixa|\bcaixabank\b/,
    headerGroups: [/^mas datos$/, /^fecha valor$/],
    date: [/^fecha$/, /^fecha operacion$/],
    description: [/^concepto$/, /^movimiento$/],
    amount: [/^importe$/],
    debit: [/^debe$/, /^cargo/],
    credit: [/^haber$/, /^abono/],
  },
  {
    id: "ing",
    names: /\bing\b|ing direct/,
    headerGroups: [/^categoria$/, /^subcategoria$/, /^comentario$/, /^importe \(€\)$|^importe \(eur\)$/],
    date: [/^f\.? ?valor$/, /^fecha$/],
    description: [/^descripcion$/, /^concepto$/],
    amount: [/^importe/],
  },
  {
    id: "revolut",
    names: /\brevolut\b/,
    headerGroups: [/^started date$/, /^completed date$/, /^product$/, /^state$/, /^fee$/],
    date: [/^completed date$/, /^started date$/],
    description: [/^description$/],
    amount: [/^amount$/],
  },
  {
    id: "traderepublic",
    names: /trade ?republic/,
    headerGroups: [/^datetime$/, /^account_type$/, /^asset_class$/, /^counterparty_name$/, /^transaction_id$/, /^mcc_code$/],
    date: [/^date$/, /^datetime$/],
    description: [/^description$/, /^name$/, /^counterparty_name$/],
    amount: [/^amount$/],
  },
  {
    id: "myinvestor",
    names: /my ?investor/,
    headerGroups: [/^fecha de operacion$/, /^fecha de valor$/],
    date: [/^fecha de operacion$/, /^fecha operacion$/, /^fecha$/],
    description: [/^concepto$/, /^descripcion$/],
    amount: [/^importe$/],
  },
]

export interface LoadedStatement {
  table: BankTable
  /** Filas de título anteriores a la cabecera (nombre del banco, titular, periodo…). */
  preamble: string[]
  source: "csv" | "excel"
}

function excelCell(v: unknown): string {
  if (v == null) return ""
  if (v instanceof Date) {
    // cellDates da la fecha en hora local; se usa el día local.
    return `${String(v.getDate()).padStart(2, "0")}/${String(v.getMonth() + 1).padStart(2, "0")}/${v.getFullYear()}`
  }
  if (typeof v === "number") return String(v)
  return String(v).trim()
}

export function isExcelFile(name: string, type = ""): boolean {
  if (/\.(csv|txt)$/i.test(name)) return false
  return /\.(xlsx|xls|xlsm|ods)$/i.test(name) || /spreadsheet|excel/.test(type)
}

/** Lee un Excel (primera hoja con datos) y devuelve la tabla de movimientos. */
export function readExcelStatement(buf: ArrayBuffer): LoadedStatement | null {
  const wb = XLSX.read(buf, { type: "array", cellDates: true })
  for (const name of wb.SheetNames) {
    const sheet = wb.Sheets[name]
    if (!sheet) continue
    const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: "" })
    const rows: Rows = raw.map((r) => (Array.isArray(r) ? r.map(excelCell) : [])).filter((r) => r.some((c) => c !== ""))
    const loaded = statementFromRows(rows, "excel")
    if (loaded) return loaded
  }
  return null
}

export function readCsvStatement(text: string): LoadedStatement | null {
  const delimiter = detectBankDelimiter(text)
  const rows = parseCsv(text, delimiter).map((r) => r.map((c) => c.trim()))
  return statementFromRows(rows, "csv", delimiter)
}

function statementFromRows(rows: Rows, source: "csv" | "excel", delimiter = ","): LoadedStatement | null {
  const table = tableFromRows(rows, delimiter)
  if (!table) return null
  const headerIndex = rows.findIndex((r) => r.length === table.header.length && r.every((c, i) => c === table.header[i]))
  const preamble = headerIndex > 0 ? rows.slice(0, headerIndex).map((r) => r.filter(Boolean).join(" ")) : []
  return { table, preamble, source }
}

function headerIndexOf(rows: Rows, header: string[]): number {
  return rows.findIndex((r) => r.length === header.length && r.every((c, i) => c === header[i]))
}

/** Puntúa cada banco según cabeceras y textos de título. */
export function scoreBanks(table: BankTable, preamble: string[], fileName = ""): Record<BankId, number> {
  const header = table.header.map(norm)
  const title = norm([...preamble, fileName.replace(/[_\-.]/g, " ")].join(" | "))
  const scores = {} as Record<BankId, number>
  for (const p of PROFILES) {
    let score = 0
    for (const g of p.headerGroups) if (header.some((h) => g.test(h))) score += 2
    if (p.names.test(title)) score += 5
    scores[p.id] = score
  }
  // BBVA y Santander comparten «Fecha valor»; se distinguen por el resto.
  if (header.includes("movimiento") && header.some((h) => /^f\.? ?valor$/.test(h))) scores.bbva += 2
  if (header.includes("fecha operacion") && header.includes("fecha valor")) scores.santander += 1
  return scores
}

/** Banco reconocido automáticamente, o null si no hay señales claras (otro banco). */
export function detectBank(table: BankTable, preamble: string[], fileName = ""): BankId | null {
  const scores = scoreBanks(table, preamble, fileName)
  const sorted = (Object.entries(scores) as [BankId, number][]).sort((a, b) => b[1] - a[1])
  const [best, bestScore] = sorted[0]
  const second = sorted[1]?.[1] ?? 0
  if (bestScore < 4 || bestScore === second) return null
  return best
}

const findCol = (header: string[], patterns: RegExp[] | undefined, skip: number[]) => {
  if (!patterns) return -1
  for (const p of patterns) {
    const i = header.findIndex((h, idx) => !skip.includes(idx) && p.test(h))
    if (i >= 0) return i
  }
  return -1
}

/** Aplica las columnas habituales del banco elegido; lo que no encaje se deja a la detección genérica. */
export function mappingForBank(bank: BankId, table: BankTable): ColumnMapping {
  const profile = PROFILES.find((p) => p.id === bank)
  const generic = guessMapping(table.header, table.rows.slice(0, 50))
  if (!profile) return generic
  const header = table.header.map(norm)
  const balance = header.map((h, i) => (/saldo|balance/.test(h) ? i : -1)).filter((i) => i >= 0)
  const date = findCol(header, profile.date, balance)
  const amount = findCol(header, profile.amount, balance)
  const debit = amount >= 0 ? -1 : findCol(header, profile.debit, balance)
  const credit = amount >= 0 ? -1 : findCol(header, profile.credit, balance)
  const description = findCol(header, profile.description, [date, amount, debit, credit, ...balance])
  const mapping: ColumnMapping = {
    ...generic,
    date: date >= 0 ? date : generic.date,
    description: description >= 0 ? description : generic.description,
  }
  if (amount >= 0) { mapping.amount = amount; mapping.debit = -1; mapping.credit = -1 }
  else if (debit >= 0 || credit >= 0) { mapping.amount = -1; mapping.debit = debit; mapping.credit = credit }
  // Trade Republic: el importe no incluye la comisión; se deja tal cual (el usuario puede ajustarlo).
  return mapping
}

export interface StatementResult {
  table: BankTable
  mapping: ColumnMapping
  /** Banco detectado en el archivo (null = otro banco, lectura genérica). */
  detected: BankId | null
  /** Plantilla aplicada (la elegida a mano o la detectada). */
  applied: BankId | null
  movements: number
}

/** Decide qué plantilla usar: la elegida por el usuario o, en automático, la detectada. */
export function resolveStatement(loaded: LoadedStatement, choice: TemplateChoice, fileName = ""): StatementResult {
  const detected = detectBank(loaded.table, loaded.preamble, fileName)
  const applied = choice === "auto" ? detected : choice
  const mapping = applied ? mappingForBank(applied, loaded.table) : loaded.table.mapping
  const movements = toMovements({ ...loaded.table, mapping }).movements.length
  return { table: loaded.table, mapping, detected, applied, movements }
}

/** Texto claro para la cabecera de revisión. */
export function detectionLabel(result: Pick<StatementResult, "detected" | "applied" | "movements">, choice: TemplateChoice): string {
  const n = result.movements
  const listos = `${n} ${n === 1 ? "movimiento listo" : "movimientos listos"}`
  if (choice !== "auto") {
    const base = `Plantilla: ${bankLabel(choice)} · ${listos}`
    return result.detected && result.detected !== choice ? `${base} (el archivo parece de ${bankLabel(result.detected)})` : base
  }
  return result.detected ? `Detectado: ${bankLabel(result.detected)} · ${listos}` : `Otro banco (detección automática) · ${listos}`
}

// Utilidades exportadas solo para pruebas.
export const __test = { norm, headerIndexOf, parseBankAmount, parseBankDate }
