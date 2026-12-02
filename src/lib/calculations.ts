import type { Account, Transaction, MonthlySummary, NetWorthSnapshot, SinkingFund } from "./store"
import { convertFromEur, convertToEur, type CurrencyCode } from "./currency"
import { parseLocalDate } from "./date-utils"
import { fundAccountIds } from "./sinking-fund"

export { fundAccountIds } from "./sinking-fund"

export type CurrencyByAccount = ReadonlyMap<string, CurrencyCode>

export function getCurrencyByAccount(accounts: readonly Pick<Account, "id" | "currency">[]): CurrencyByAccount {
  return new Map(accounts.map((account) => [account.id, account.currency]))
}

export function reportingAmount(transaction: Transaction, currencies?: CurrencyByAccount) {
  return convertToEur(transaction.monto, currencies?.get(transaction.cuenta_id) ?? "EUR")
}

/**
 * Objetivo efectivo de una cuenta: el que tenga puesto directamente en la
 * cuenta, o si no tiene, la suma de los objetivos de las metas de ahorro
 * vinculadas a ella (cuenta_id). Sin esto, vincular una cuenta a una meta en
 * "Metas de ahorro" no hacía aparecer ninguna barra de progreso en las
 * tarjetas/widgets de esa cuenta, porque son dos campos independientes.
 */
export function accountGoal(account: Account, sinkingFunds: SinkingFund[]): number {
  if (account.objetivo && account.objetivo > 0) return account.objetivo
  return sinkingFunds.filter((f) => f.cuenta_id === account.id).reduce((s, f) => s + f.cantidad_objetivo, 0)
}

// El campo ahorrado_actual guardado en la meta es solo una foto fija del día
// en que se creó/editó — no se actualizaba sola con cada ingreso/gasto/
// traspaso de la cuenta vinculada. Como esa cuenta es obligatoria al crear la
// meta, el saldo real de la cuenta es siempre la fuente de verdad; el campo
// guardado solo sirve de respaldo si la cuenta llegó a borrarse.
function convertAmount(amount: number, from: CurrencyCode, to: CurrencyCode): number {
  if (from === to) return amount
  return convertFromEur(convertToEur(amount, from), to)
}

export function fundCurrentAmount(fund: SinkingFund, accounts: readonly Pick<Account, "id" | "saldo" | "currency">[]): number {
  const ids = fundAccountIds(fund)
  const matched = ids.map((id) => accounts.find((a) => a.id === id)).filter((a): a is Pick<Account, "id" | "saldo" | "currency"> => !!a)
  if (matched.length === 0) return fund.ahorrado_actual
  if (matched.length === 1) return matched[0].saldo
  const primary = accounts.find((a) => a.id === fund.cuenta_id) ?? matched[0]
  const target = primary.currency ?? "EUR"
  return matched.reduce((sum, a) => sum + convertAmount(a.saldo, a.currency ?? "EUR", target), 0)
}

/** Umbral bajo el cual el colchón de emergencia se considera prioridad. */
export const EMERGENCY_LOW_PROGRESS = 0.5

export interface EmergencyCushionStatus {
  name: string
  accountId: string
  current: number
  target: number
  remaining: number
  /** Progreso 0–1 respecto al objetivo. */
  progress: number
  isLow: boolean
  isComplete: boolean
}

/**
 * Resuelve el colchón de emergencia: meta cuyo nombre encaja con
 * Colchón/Emergencia, o en su defecto la cuenta tipo "emergencia" con
 * objetivo (propio o vía metas vinculadas). Devuelve null si no hay nada
 * usable (sin objetivo > 0).
 */
export function getEmergencyCushionStatus(accounts: Account[], sinkingFunds: SinkingFund[]): EmergencyCushionStatus | null {
  const nameRe = /colch[oó]n|emergencia/i
  const byName = sinkingFunds.find((f) => nameRe.test(f.nombre) && f.cantidad_objetivo > 0)
  const emergencyAccountIds = new Set(accounts.filter((a) => a.tipo === "emergencia").map((a) => a.id))
  const byAccount = !byName
    ? sinkingFunds.find((f) => emergencyAccountIds.has(f.cuenta_id) && f.cantidad_objetivo > 0)
    : undefined
  const fund = byName ?? byAccount
  if (fund) {
    const current = fundCurrentAmount(fund, accounts)
    const target = fund.cantidad_objetivo
    const progress = target > 0 ? Math.max(0, current / target) : 1
    return {
      name: fund.nombre,
      accountId: fund.cuenta_id,
      current,
      target,
      remaining: Math.max(0, target - current),
      progress,
      isLow: progress < EMERGENCY_LOW_PROGRESS,
      isComplete: current >= target,
    }
  }

  const acc = accounts.find((a) => a.tipo === "emergencia")
  if (!acc) return null
  const target = accountGoal(acc, sinkingFunds)
  if (target <= 0) return null
  const current = acc.saldo
  const progress = Math.max(0, current / target)
  return {
    name: acc.nombre || "Colchón de Emergencia",
    accountId: acc.id,
    current,
    target,
    remaining: Math.max(0, target - current),
    progress,
    isLow: progress < EMERGENCY_LOW_PROGRESS,
    isComplete: current >= target,
  }
}

/**
 * Importe concreto sugerido para aportar al colchón este mes: mitad del
 * sobrante neto (si hay), o un tramo fijo de 200 €, nunca por encima de lo
 * que falta ni de un techo razonable de 500 €.
 */
export function suggestEmergencyTransfer(remaining: number, monthlyNeto: number): number {
  if (remaining <= 0) return 0
  const fromSurplus = monthlyNeto > 0 ? monthlyNeto * 0.5 : 0
  const raw = fromSurplus > 0 ? fromSurplus : 200
  const capped = Math.min(remaining, raw, 500)
  if (capped < 1) return 0
  if (capped < 50) return Math.round(capped)
  if (capped < 200) return Math.round(capped / 5) * 5
  return Math.round(capped / 10) * 10
}

function getMonthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
}

function parseMonthKey(monthKey: string) {
  const [year, month] = monthKey.split("-").map(Number)
  return new Date(year, month - 1, 1)
}

function getMonthWindow(endMonthKey: string | undefined, count = 6) {
  const end = endMonthKey ? parseMonthKey(endMonthKey) : new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  return Array.from({ length: count }, (_, index) => getMonthKey(new Date(end.getFullYear(), end.getMonth() - (count - 1 - index), 1)))
}

// Comparar por prefijo YYYY-MM evita el bug de `new Date("YYYY-MM-DD")`
// (se interpreta en UTC y en zonas negativas puede caer en el mes anterior).
// El resto de la app ya filtra con `fecha.startsWith(monthKey)`.
function isInMonth(dateString: string, monthKey: string) {
  return dateString.startsWith(monthKey)
}

function isAfterMonth(dateString: string, monthKey: string) {
  return dateString.slice(0, 7) > monthKey
}

function transactionDelta(t: Transaction) {
  return t.tipo === "ingreso" ? t.monto : -t.monto
}

// Una edición manual del saldo crea un `adj_` para dejar constancia y mantener
// coherente la cuenta con su libro. `normalizeFinanceState` también crea un
// `adj_init_` identifica los residuales que normalizeFinanceState genera para
// cuadrar saldos. Los `init_` de versiones anteriores no tenían un ID distinto;
// un saldo inicial real siempre se crea como ingreso, así que un `init_` de tipo
// gasto es un residual legado incluso si Supabase ya le asignó created_at.
export function isSyntheticOpeningBalanceResidual(t: Transaction) {
  return t.id.startsWith("adj_init_") || (t.id.startsWith("init_") && t.categoria === "Saldo inicial" && t.tipo === "gasto")
}

/**
 * True when the ledger contains a synthetic residual used to reconcile a
 * current account balance. It keeps totals consistent, but its original date
 * is unknown, so historical change from the beginning of a range is only an
 * estimate and must not be presented as a verified gain/loss.
 */
export function hasSyntheticOpeningBalanceResidual(transactions: Transaction[]): boolean {
  return transactions.some(isSyntheticOpeningBalanceResidual)
}

function isBalanceReconciliation(t: Transaction) {
  return t.id.startsWith("adj_") || isSyntheticOpeningBalanceResidual(t)
}

function shouldReverseBalanceReconciliation(t: Transaction) {
  // El residual sintético representa una diferencia constante de saldo; nunca
  // se invierte como si hubiera entrado o salido dinero en una fecha concreta.
  if (isSyntheticOpeningBalanceResidual(t)) return false
  // Un ajuste manual real modifica el saldo desde su fecha. Los cálculos ya
  // filtran por si el movimiento es posterior al día consultado; debe revertirse
  // también al consultar cierres mensuales anteriores, aunque no sea hoy.
  return true
}

/** Saldo implícito de la cuenta antes de cualquier movimiento reversible. */
function impliedOriginBalance(account: Account, accountTxs: Transaction[]): number {
  let balance = account.saldo
  for (const t of accountTxs) {
    if (shouldReverseBalanceReconciliation(t)) balance -= transactionDelta(t)
  }
  return balance
}

/**
 * Primera fecha en la que el saldo reconstruido deja de ser un negativo
 * inventado: el origen implícito era < 0, pero el saldo actual no es una
 * deuda (está ≥ 0). Antes de esa fecha el tramo negativo es un artefacto
 * (cuenta aún no abierta o apertura incompleta), no una deuda real.
 * Si el origen ya es no negativo, no hay tramo que recortar.
 */
function firstFundedDateKey(account: Account, accountTxs: Transaction[]): string | null {
  if (account.saldo < -0.005) return null
  let balance = impliedOriginBalance(account, accountTxs)
  // Origen ya positivo: un negativo posterior es un descubierto real, no un
  // artefacto de apertura. Si el origen es 0 (o negativo), los números rojos
  // hasta el primer saldo ≥ 0 son anteriores a la apertura y se recortan.
  if (balance > 0.005) return null
  const events = accountTxs
    .filter((t) => shouldReverseBalanceReconciliation(t))
    .slice()
    .sort((a, b) => a.fecha.slice(0, 10).localeCompare(b.fecha.slice(0, 10)) || a.id.localeCompare(b.id))
  for (const t of events) {
    balance += transactionDelta(t)
    if (balance >= -0.005) return t.fecha.slice(0, 10)
  }
  // El saldo actual ya no es negativo: cualquier histórico < 0 queda recortado.
  return "9999-12-31"
}

function historicalAccountBalance(account: Account, rawBalance: number, dateKey: string, fundedOn: string | null): number {
  if (rawBalance >= -0.005) return rawBalance
  if (account.saldo < -0.005) return rawBalance
  if (fundedOn && dateKey < fundedOn) return 0
  return rawBalance
}

function endOfMonthDateKey(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number)
  const lastDay = new Date(year, month, 0).getDate()
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`
}

// Un traspaso entre cuentas propias se registra como gasto en la cuenta origen
// e ingreso en la destino (para que cuadren los saldos), pero NO es un ingreso
// ni un gasto real, así que se excluye de los totales de reporte. En patrimonio
// ya netea a cero (–50 origen + 50 destino).
export function isTransfer(t: Transaction) {
  return t.tags?.includes("traspaso") ?? false
}

// Saldo inicial (init_) y ajustes al editar cuenta (adj_): existen para que
// account.saldo cuadre con el ledger, no son actividad económica del mes.
export function isBalanceAdjustment(t: Transaction) {
  return t.id.startsWith("init_") || t.id.startsWith("adj_")
}

/**
 * True solo si hay la otra pata del traspaso. Los nuevos traspasos comparten
 * una etiqueta única, lo que permite importes distintos entre monedas; los
 * antiguos se emparejan por fecha, importe y tipo opuesto. Si falta la otra
 * pata, el movimiento cuenta como entrada/salida real del perímetro.
 */
export function hasTransferPair(t: Transaction, all: Transaction[]): boolean {
  if (!isTransfer(t)) return false
  const opposite = t.tipo === "ingreso" ? "gasto" : "ingreso"
  const pairTag = t.tags?.find((tag) => tag.startsWith("traspaso:"))
  return all.some(
    (o) =>
      o.id !== t.id &&
      isTransfer(o) &&
      o.tipo === opposite &&
      o.cuenta_id !== t.cuenta_id &&
      (pairTag
        ? o.tags?.includes(pairTag)
        : o.monto === t.monto && o.fecha === t.fecha)
  )
}

/** Cuenta para totales de cash flow (ingresos/gastos del mes, categorías, etc.). */
export function countsTowardCashFlow(t: Transaction, all: Transaction[] = []): boolean {
  if (isBalanceAdjustment(t)) return false
  if (isTransfer(t) && (all.length === 0 || hasTransferPair(t, all))) return false
  return true
}

export function filterTransactionsByMonth(transactions: Transaction[], monthKey?: string) {
  if (!monthKey) return transactions
  return transactions.filter((t) => isInMonth(t.fecha, monthKey))
}

export function getMonthTotalsByString(transactions: Transaction[], month: string, currencies?: CurrencyByAccount) {
  const monthTxns = filterTransactionsByMonth(transactions, month).filter((t) => countsTowardCashFlow(t, transactions))
  const ingresos = monthTxns.filter((t) => t.tipo === "ingreso").reduce((s, t) => s + reportingAmount(t, currencies), 0)
  const gastos = monthTxns.filter((t) => t.tipo === "gasto").reduce((s, t) => s + reportingAmount(t, currencies), 0)
  return { ingresos, gastos, neto: ingresos - gastos }
}

// neto/ingresos no tiene techo por abajo (gastos puede disparar la ratio), así
// que se acota en -100% para evitar cifras absurdas cuando los ingresos del mes son bajos.
export function getSavingsRate(ingresos: number, neto: number): number {
  if (ingresos <= 0) return 0
  return Math.max(-100, Math.round((neto / ingresos) * 100))
}

// Dinero movido este mes desde otras cuentas hacia cuentas de tipo "inversion"
// (traspasos, no aportes registrados posición a posición). Sirve como proxy de
// "cuánto has invertido este mes" para el informe X-Ray.
export function getMonthlyInvestmentInflow(transactions: Transaction[], accounts: Account[], monthKey: string): number {
  const investAccountIds = new Set(accounts.filter((a) => a.tipo === "inversion").map((a) => a.id))
  const currencies = getCurrencyByAccount(accounts)
  return filterTransactionsByMonth(transactions, monthKey)
    .filter((t) => t.tipo === "ingreso" && isTransfer(t) && investAccountIds.has(t.cuenta_id))
    .reduce((s, t) => s + reportingAmount(t, currencies), 0)
}

export function getNeedsVsWantsForMonth(transactions: Transaction[], monthKey?: string, currencies?: CurrencyByAccount) {
  const monthTransactions = filterTransactionsByMonth(transactions, monthKey).filter((t) => t.tipo === "gasto" && countsTowardCashFlow(t, transactions))
  const necesidades = monthTransactions.filter((t) => t.es_necesidad).reduce((s, t) => s + reportingAmount(t, currencies), 0)
  const deseos = monthTransactions.filter((t) => !t.es_necesidad).reduce((s, t) => s + reportingAmount(t, currencies), 0)
  return { necesidades, deseos }
}

function getNetWorth(accounts: Account[]): number {
  return accounts.reduce((sum, a) => sum + convertToEur(a.saldo, a.currency), 0)
}

// Agrupa las transacciones por cuenta una sola vez (O(n)). Los "historial de
// patrimonio" de abajo llaman a las funciones de más abajo una vez POR MES/DÍA
// del rango visible (hasta 24-30 veces); sin agrupar antes, cada una de esas
// llamadas recorría accounts.map() × transactions.filter() entero — con años
// de histórico eso son cientos de miles de comparaciones en cada render tras
// añadir un solo movimiento. Agrupando antes, cada llamada solo recorre la
// porción de transacciones de cada cuenta, no el histórico completo.
function groupByAccount(transactions: Transaction[]): Map<string, Transaction[]> {
  const map = new Map<string, Transaction[]>()
  for (const t of transactions) {
    const arr = map.get(t.cuenta_id)
    if (arr) arr.push(t)
    else map.set(t.cuenta_id, [t])
  }
  return map
}

function accountsWithDelta(accounts: Account[], txByAccount: Map<string, Transaction[]>, isFuture: (t: Transaction) => boolean, asOfDateKey?: string) {
  return accounts.map((account) => {
    const accountTxs = txByAccount.get(account.id) ?? []
    let balanceDelta = 0
    for (const t of accountTxs) {
      if (shouldReverseBalanceReconciliation(t) && isFuture(t)) balanceDelta += transactionDelta(t)
    }
    let saldo = account.saldo - balanceDelta
    if (asOfDateKey) {
      saldo = historicalAccountBalance(account, saldo, asOfDateKey, firstFundedDateKey(account, accountTxs))
    }
    return { ...account, saldo }
  })
}

export function getAccountsAtMonth(accounts: Account[], transactions: Transaction[], monthKey?: string) {
  if (!monthKey) return accounts
  return accountsWithDelta(accounts, groupByAccount(transactions), (t) => isAfterMonth(t.fecha, monthKey), endOfMonthDateKey(monthKey))
}

export function getNetWorthAtMonth(accounts: Account[], transactions: Transaction[], monthKey?: string) {
  return getNetWorth(getAccountsAtMonth(accounts, transactions, monthKey))
}

// Variantes para llamadores que necesitan getNetWorthAtMonth en un bucle
// (un punto por mes de un rango de hasta 24 meses, como el gráfico de
// evolución del Dashboard): agrupar las transacciones una vez fuera del
// bucle y reutilizar el mapa evita repetir el agrupado O(n) en cada mes.
export function groupTransactionsByAccount(transactions: Transaction[]): Map<string, Transaction[]> {
  return groupByAccount(transactions)
}

export function getNetWorthAtMonthFromGroups(accounts: Account[], txByAccount: Map<string, Transaction[]>, monthKey?: string) {
  if (!monthKey) return getNetWorth(accounts)
  return getNetWorth(accountsWithDelta(accounts, txByAccount, (t) => isAfterMonth(t.fecha, monthKey), endOfMonthDateKey(monthKey)))
}

function toDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

// Igual que isAfterMonth pero a nivel de día: una transacción cuenta como
// "futura" respecto a dateKey solo si es de un día posterior (las del mismo
// día ya forman parte del saldo de cierre de ese día).
function isAfterDate(dateString: string, dateKey: string) {
  // Transaction / position dates are date-only strings (YYYY-MM-DD). Parsing
  // them with `new Date()` treats them as UTC, which shifts the calendar day
  // in local timezones west/east of UTC and incorrectly drops activity on a
  // snapshot day. ISO date keys sort lexicographically in calendar order.
  return dateString.slice(0, 10) > dateKey
}

function getAccountsAtDate(accounts: Account[], txByAccount: Map<string, Transaction[]>, dateKey: string) {
  return accountsWithDelta(accounts, txByAccount, (t) => isAfterDate(t.fecha, dateKey), dateKey)
}

function getNetWorthAtDate(accounts: Account[], txByAccount: Map<string, Transaction[]>, dateKey: string) {
  return getNetWorth(getAccountsAtDate(accounts, txByAccount, dateKey))
}

// Histórico día a día de los últimos `days` días (incluye hoy), para rangos
// cortos donde el detalle mensual esconde subidas/bajadas reales de la
// semana (cuentas nuevas con pocos días de historial, gasto puntual grande...).
//
// Si un día tiene ingresos Y gastos a la vez (típico cuando las transacciones
// son de antes de tener `created_at` real, o cuando simplemente varias cosas
// pasan el mismo día), un único punto de cierre esconde el pico intermedio:
// "cobré esto, luego gasté aquello" se ve como una línea plana. Sin saber el
// orden real, el punto más alto defendible es "todos los ingresos del día
// contados antes que los gastos" — no asume una hora concreta, solo que el
// día tuvo ese máximo alcanzable. Se añade como punto extra antes del cierre.
export function buildNetWorthHistoryDaily(accounts: Account[], transactions: Transaction[], days: number, endDate = new Date()): NetWorthSnapshot[] {
  const currencyByAccount = new Map(accounts.map((a) => [a.id, a.currency]))
  const txByAccount = groupByAccount(transactions)
  // Igual que txByAccount: agrupar por día una vez evita recorrer todas las
  // transacciones en cada una de las `days` iteraciones del bucle de abajo.
  const txByDateKey = new Map<string, Transaction[]>()
  for (const t of transactions) {
    const key = t.fecha.slice(0, 10)
    const arr = txByDateKey.get(key)
    if (arr) arr.push(t)
    else txByDateKey.set(key, [t])
  }
  const points: NetWorthSnapshot[] = []
  for (let i = 0; i < days; i++) {
    const d = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() - (days - 1 - i))
    const dateKey = toDateKey(d)
    const dayLabel = d.toLocaleDateString("es-ES", { day: "2-digit", month: "short" })
    const dayEnd = getNetWorthAtDate(accounts, txByAccount, dateKey)
    // Solo cashflow real: un traspaso es gasto+ingreso el mismo día y NO
    // cambia el patrimonio; sumarlo al pico lo inflaba (p. ej. 6.3k → 12k).
    const todaysTransactions = (txByDateKey.get(dateKey) ?? []).filter((t) => countsTowardCashFlow(t, transactions))
    const outflow = todaysTransactions
      .filter((t) => t.tipo === "gasto")
      .reduce((sum, t) => sum + convertToEur(t.monto, currencyByAccount.get(t.cuenta_id) ?? "EUR"), 0)
    const hasInflow = todaysTransactions.some((t) => t.tipo === "ingreso")
    if (hasInflow && outflow > 0) {
      points.push({ mes: `${dayLabel} · pico`, patrimonio: dayEnd + outflow, date: dateKey })
    }
    points.push({ mes: dayLabel, patrimonio: dayEnd, date: dateKey })
  }
  return points
}

/**
 * Máximo patrimonio observado en un rango (incluye picos intradía reales).
 * Orden: 1) cierres diarios, 2) recorrido por `created_at` si existe,
 * 3) heurística «ingresos antes que gastos» solo con cashflow (sin traspasos).
 * Nunca inventa un pico por encima del cierre + gastos de cashflow del día.
 */
export function findObservedNetWorthPeak(
  accounts: Account[],
  transactions: Transaction[],
  days: number,
  endDate = new Date(),
): { value: number; date: string; label: string } | null {
  if (days <= 0 || accounts.length === 0) return null

  const closes = buildPreciseNetWorthHistory(accounts, transactions, days, endDate)
  let best: { value: number; date: string; label: string } | null = null
  const consider = (value: number, date: string, label: string) => {
    if (!Number.isFinite(value) || !date) return
    const clean = label.replace(" · pico", "")
    if (!best || value > best.value + 0.005) best = { value, date, label: clean }
  }
  for (const p of closes) consider(p.patrimonio, p.date, p.label)

  const txByAccount = groupByAccount(transactions)
  const byDate = new Map<string, Transaction[]>()
  for (const t of transactions) {
    if (isSyntheticOpeningBalanceResidual(t)) continue
    const key = t.fecha.slice(0, 10)
    const arr = byDate.get(key)
    if (arr) arr.push(t)
    else byDate.set(key, [t])
  }
  const currencyByAccount = new Map(accounts.map((a) => [a.id, a.currency]))

  for (const close of closes) {
    const dateKey = close.date
    const dayLabel = close.label
    const dayTx = byDate.get(dateKey) ?? []
    const stamped = dayTx
      .filter((t) => !!t.created_at)
      .slice()
      .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""))
    if (stamped.length > 0) {
      for (const t of stamped) {
        consider(getNetWorthAtMoment(accounts, txByAccount, dateKey, t.created_at ?? ""), dateKey, dayLabel)
      }
      continue
    }
    // Sin hora: pico defendible = cierre + gastos de cashflow (no traspasos).
    const cashflow = dayTx.filter((t) => countsTowardCashFlow(t, transactions))
    const outflow = cashflow
      .filter((t) => t.tipo === "gasto")
      .reduce((sum, t) => sum + convertToEur(t.monto, currencyByAccount.get(t.cuenta_id) ?? "EUR"), 0)
    const hasInflow = cashflow.some((t) => t.tipo === "ingreso")
    if (hasInflow && outflow > 0) consider(close.patrimonio + outflow, dateKey, dayLabel)
  }
  return best
}

// Una transacción es "futura" respecto al instante (dateKey, createdAt) si es
// de un día posterior, o del mismo día pero dada de alta después (empate
// resuelto por `created_at`, no por `fecha`, que no tiene hora).
function isAfterMoment(t: Transaction, dateKey: string, createdAt: string) {
  const tDateKey = t.fecha.slice(0, 10)
  if (tDateKey !== dateKey) return tDateKey > dateKey
  return (t.created_at ?? "") > createdAt
}

function getNetWorthAtMoment(accounts: Account[], txByAccount: Map<string, Transaction[]>, dateKey: string, createdAt: string) {
  return getNetWorth(accountsWithDelta(accounts, txByAccount, (t) => isAfterMoment(t, dateKey, createdAt), dateKey))
}

// Evolución del día en curso, un punto por cada transacción dada de alta hoy
// (ordenadas por `created_at`, no por `fecha`) más un punto de partida con el
// patrimonio de cierre de ayer. Para cuentas muy nuevas, la resolución diaria
// no basta: si todo el movimiento del día pasó en las mismas 24h, un solo
// punto por día esconde igual que antes el pico intermedio.
export function buildNetWorthHistoryToday(accounts: Account[], transactions: Transaction[], today = new Date()): NetWorthSnapshot[] {
  const todayKey = toDateKey(today)
  const yesterdayKey = toDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1))
  const todaysTransactions = transactions
    // Un ajuste manual no es un ingreso/gasto contable, pero sí cambia el
    // patrimonio desde que se guardó. Mostrarlo como punto del gráfico diario
    // permite ver la conciliación sin contaminar los totales de cashflow.
    // Se omiten solo los residuos sintéticos que normalizan estados antiguos.
    .filter((t) => t.fecha.slice(0, 10) === todayKey && !isSyntheticOpeningBalanceResidual(t))
    .slice()
    .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""))

  const txByAccount = groupByAccount(transactions)
  const points: NetWorthSnapshot[] = [{ mes: "Inicio", patrimonio: getNetWorthAtDate(accounts, txByAccount, yesterdayKey), date: yesterdayKey }]
  for (const t of todaysTransactions) {
    const label = t.created_at ? new Date(t.created_at).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "—"
    points.push({ mes: label, patrimonio: getNetWorthAtMoment(accounts, txByAccount, todayKey, t.created_at ?? ""), date: todayKey })
  }
  return points
}

export function getCategoryBreakdown(transactions: Transaction[], monthKey?: string, currencies?: CurrencyByAccount) {
  const gastos = filterTransactionsByMonth(transactions, monthKey).filter((t) => t.tipo === "gasto" && countsTowardCashFlow(t, transactions))

  const breakdown: Record<string, number> = {}
  for (const t of gastos) {
    breakdown[t.categoria] = (breakdown[t.categoria] || 0) + reportingAmount(t, currencies)
  }

  return Object.entries(breakdown)
    .map(([categoria, monto]) => ({ categoria, monto }))
    .sort((a, b) => b.monto - a.monto)
}

export interface CategoryInsight {
  categoria: string
  current: number
  average: number
  deltaPct: number
  deltaAbs: number
  /** Sin gasto ninguno de los 5 meses anteriores: es una categoría nueva, no una subida. */
  isNew: boolean
}

// Umbral mínimo en € para no destacar ruido en categorías de poco gasto
// (ej. "Regalos" pasando de 3€ a 9€ es un 200% pero es irrelevante), y
// variación mínima en % para no destacar fluctuaciones normales mes a mes.
const INSIGHT_MIN_AMOUNT = 20
const INSIGHT_MIN_PCT = 15

/**
 * Compara el gasto por categoría del mes seleccionado contra la media de los
 * 5 meses anteriores (misma ventana de 6 meses que buildMonthlyCashFlow), y
 * devuelve las mayores desviaciones — para la tarjeta "Lo que ha cambiado
 * este mes" de Analíticas.
 */
export function getCategoryInsights(transactions: Transaction[], selectedMonth: string, maxInsights = 3, currencies?: CurrencyByAccount): CategoryInsight[] {
  const window = getMonthWindow(selectedMonth, 6)
  const currentMonth = window[window.length - 1]
  const priorMonths = window.slice(0, -1)

  const currentBreakdown = new Map(getCategoryBreakdown(transactions, currentMonth, currencies).map((c) => [c.categoria, c.monto]))

  const priorTotals = new Map<string, number>()
  for (const m of priorMonths) {
    for (const c of getCategoryBreakdown(transactions, m, currencies)) {
      priorTotals.set(c.categoria, (priorTotals.get(c.categoria) ?? 0) + c.monto)
    }
  }

  const categorias = new Set([...currentBreakdown.keys(), ...priorTotals.keys()])
  const insights: CategoryInsight[] = []
  for (const categoria of categorias) {
    const current = currentBreakdown.get(categoria) ?? 0
    const average = (priorTotals.get(categoria) ?? 0) / (priorMonths.length || 1)
    if (current < INSIGHT_MIN_AMOUNT && average < INSIGHT_MIN_AMOUNT) continue

    const deltaAbs = current - average
    const isNew = average === 0 && current > 0
    const deltaPct = average > 0 ? (deltaAbs / average) * 100 : 100
    if (!isNew && Math.abs(deltaPct) < INSIGHT_MIN_PCT) continue

    insights.push({ categoria, current, average, deltaPct, deltaAbs, isNew })
  }

  return insights.sort((a, b) => Math.abs(b.deltaAbs) - Math.abs(a.deltaAbs)).slice(0, maxInsights)
}

export interface FinancialScoreFactor {
  label: string
  ok: boolean
}

export interface FinancialScoreResult {
  score: number
  tier: { label: string; color: string }
  factors: FinancialScoreFactor[]
}

/**
 * Puntuación financiera (0-100) de la tarjeta "Puntuación financiera" del
 * Dashboard: cuatro factores ponderados. Los dos factores de flujo/crecimiento
 * usan una zona de transición (en vez de un corte seco en 0) para que un único
 * movimiento pequeño no dispare la puntuación de golpe ±20 puntos.
 */
export function getFinancialScore(params: {
  savingsRate: number
  monthlyNeto: number
  netWorthCurrent: number
  netWorthBaseline: number
  hasActiveEmergencyFund: boolean
}): FinancialScoreResult {
  const { savingsRate, monthlyNeto, netWorthCurrent, netWorthBaseline, hasActiveEmergencyFund } = params

  let s = 0
  s += (Math.max(0, Math.min(savingsRate, 30)) / 30) * 40
  s += Math.max(0, Math.min(1, (monthlyNeto + 100) / 200)) * 20
  const growthPct = netWorthBaseline > 0 ? ((netWorthCurrent - netWorthBaseline) / netWorthBaseline) * 100 : netWorthCurrent > 0 ? 100 : 0
  s += Math.max(0, Math.min(1, (growthPct + 2) / 4)) * 20
  if (hasActiveEmergencyFund) s += 20
  const score = Math.round(Math.max(0, Math.min(100, s)))

  const tier =
    score >= 80 ? { label: "Excelente", color: "var(--accent-green)" }
    : score >= 60 ? { label: "Sólido", color: "var(--accent-blue)" }
    : score >= 40 ? { label: "Mejorable", color: "var(--accent-amber)" }
    : { label: "Frágil", color: "var(--accent-red)" }

  const factors: FinancialScoreFactor[] = [
    { label: "Tasa de ahorro ≥ 20%", ok: savingsRate >= 20 },
    { label: "Flujo del mes positivo", ok: monthlyNeto > 0 },
    { label: "Patrimonio en crecimiento", ok: netWorthCurrent > netWorthBaseline },
    { label: "Fondo de emergencia activo", ok: hasActiveEmergencyFund },
  ]

  return { score, tier, factors }
}

export function calculateMonthlySaving(amountTarget: number, current: number, deadline: string): number {
  const now = new Date()
  const end = new Date(deadline)
  const monthsLeft = (end.getFullYear() - now.getFullYear()) * 12 + (end.getMonth() - now.getMonth())
  if (monthsLeft <= 0) return 0
  return Math.round((amountTarget - current) / monthsLeft)
}

// Etiqueta corta de mes para ejes de gráficos ("jul 26").
function formatMonth(d: Date) {
  return d.toLocaleDateString("es-ES", { month: "short", year: "2-digit" })
}

export function buildMonthlySummariesUpTo(transactions: Transaction[], endMonthKey?: string, monthCount = 6, currencies?: CurrencyByAccount): MonthlySummary[] {
  return getMonthWindow(endMonthKey, monthCount).map((month) => {
    const { ingresos, gastos } = getMonthTotalsByString(transactions, month, currencies)
    return { mes: formatMonth(parseMonthKey(month)), ingresos, gastos }
  })
}

export function buildMonthlyCashFlow(transactions: Transaction[], endMonthKey?: string, monthCount = 6, currencies?: CurrencyByAccount): { mes: string; ingresos: number; gastos: number; neto: number }[] {
  return getMonthWindow(endMonthKey, monthCount).map((month) => {
    const { ingresos, gastos, neto } = getMonthTotalsByString(transactions, month, currencies)
    return { mes: formatMonth(parseMonthKey(month)), ingresos, gastos, neto }
  })
}

export function buildNetWorthHistory(transactions: Transaction[], accounts: Account[], endMonthKey?: string, monthCount = 6): NetWorthSnapshot[] {
  // Agrupar una vez fuera del bucle: getNetWorthAtMonth por sí sola ya agrupa
  // internamente, pero llamada hasta 24 veces (una por mes de la ventana)
  // repetiría el agrupado 24 veces sobre el mismo array si no se reutiliza.
  const txByAccount = groupByAccount(transactions)
  return getMonthWindow(endMonthKey, monthCount).map((month) => ({
    mes: formatMonth(parseMonthKey(month)),
    patrimonio: getNetWorth(accountsWithDelta(accounts, txByAccount, (t) => isAfterMonth(t.fecha, month), endOfMonthDateKey(month))),
  }))
}

export type RecurringFrequency = "semanal" | "mensual" | "anual"

// Cadencia guardada como tag: "recurrente" a secas (dato histórico, antes de
// que existieran más cadencias) siempre significa mensual; "recurrente:X"
// guarda la cadencia explícita. Mantenerlo así evita una migración de datos.
export function isRecurringTransaction(t: Transaction) {
  return t.tags?.some((tag) => tag === "recurrente" || tag.startsWith("recurrente:")) ?? false
}

export function recurringFrequency(t: Transaction): RecurringFrequency {
  const tag = t.tags?.find((tag) => tag.startsWith("recurrente:"))
  const freq = tag?.split(":")[1]
  return freq === "semanal" || freq === "anual" ? freq : "mensual"
}

export function recurringTag(freq: RecurringFrequency): string {
  return freq === "mensual" ? "recurrente" : `recurrente:${freq}`
}

function addFrequency(date: Date, freq: RecurringFrequency, monthlyDay = date.getDate()): Date {
  const next = new Date(date)
  if (freq === "semanal") next.setDate(next.getDate() + 7)
  else if (freq === "anual") next.setFullYear(next.getFullYear() + 1)
  else {
    // setMonth conserva el día y desborda al mes siguiente (31 ene + 1 mes
    // acababa en marzo). Para vencimientos mensuales, limitar al último día
    // disponible evita saltarse febrero y meses de 30 días.
    next.setDate(1)
    next.setMonth(next.getMonth() + 1)
    const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
    next.setDate(Math.min(monthlyDay, lastDay))
  }
  return next
}

export interface UpcomingRecurring {
  key: string
  sourceTransactionId: string
  cuenta_id: string
  categoria: string
  descripcion: string
  monto: number
  tipo: "ingreso" | "gasto"
  es_necesidad: boolean
  tags: string[]
  frequency: RecurringFrequency
  nextDate: string
  /** Fecha de la última ocurrencia registrada (YYYY-MM-DD). Vacío si aún no hay ninguna. */
  lastDate: string
  overdueDays: number
}

/** True si la última ocurrencia es del mes civil de `today`. */
export function isRecurringPaidThisMonth(lastDate: string, today = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lastDate)) return false
  return lastDate.slice(0, 7) === `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`
}

/**
 * En «Próximos 30 días», una recurrencia mensual/anual ya registrada este mes
 * se muestra como pagada (al final), aunque el siguiente vencimiento caiga
 * todavía dentro de la ventana. Las semanales siguen en pendientes si tienen
 * otra cuota en esa ventana.
 */
export function showRecurringAsPaidThisMonth(
  item: Pick<UpcomingRecurring, "lastDate" | "frequency" | "nextDate">,
  todayKey: string,
  endKey: string,
  today = new Date(),
): boolean {
  if (!isRecurringPaidThisMonth(item.lastDate, today)) return false
  if (item.frequency === "semanal" && item.nextDate >= todayKey && item.nextDate <= endKey) return false
  return true
}

// Una transacción recurrente se agrupa con las demás de la misma cuenta+
// categoría+descripción+tipo; la más reciente del grupo marca el ritmo y su
// cadencia (semanal/mensual/anual, ver recurringFrequency) determina cuándo
// toca el próximo vencimiento.
export function getUpcomingRecurring(transactions: Transaction[]): UpcomingRecurring[] {
  const groups = new Map<string, Transaction[]>()
  for (const t of transactions) {
    if (!isRecurringTransaction(t) || isTransfer(t)) continue
    const key = `${t.cuenta_id}|${t.categoria}|${t.descripcion}|${t.tipo}`
    const arr = groups.get(key)
    if (arr) arr.push(t)
    else groups.set(key, [t])
  }

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const out: UpcomingRecurring[] = []
  for (const [key, txns] of groups) {
    const last = txns.reduce((a, b) => (a.fecha > b.fecha ? a : b))
    const frequency = recurringFrequency(last)
    const monthlyDayTag = last.tags?.find((tag) => /^recurrente-dia:\d{1,2}$/.test(tag))
    const monthlyDay = monthlyDayTag ? Number(monthlyDayTag.split(":")[1]) : parseLocalDate(last.fecha).getDate()
    const next = addFrequency(parseLocalDate(last.fecha), frequency, Math.min(Math.max(monthlyDay, 1), 31))
    const overdueDays = Math.round((today.getTime() - next.getTime()) / 86400000)
out.push({
      key,
      sourceTransactionId: last.id,
      cuenta_id: last.cuenta_id,
      categoria: last.categoria,
      descripcion: last.descripcion,
      monto: last.monto,
      tipo: last.tipo,
      es_necesidad: last.es_necesidad,
      // Propagar el día contractual al siguiente registro para que una
      // mensualidad el día 31 no se convierta permanentemente en día 28.
      tags: frequency === "mensual" && !monthlyDayTag
        ? [...last.tags, `recurrente-dia:${monthlyDay}`]
        : last.tags,
      frequency,
      nextDate: toDateKey(next),
      lastDate: last.fecha,
      overdueDays,
    })
  }

  return out
}

// ============================================================
// CÁLCULO PRECISO DEL HISTORIAL DE PATRIMONIO
// Reconstruye el patrimonio diario desde saldos manuales y movimientos.

export interface PreciseNetWorthPoint {
  date: string        // YYYY-MM-DD
  label: string       // Etiqueta para gráfico
  patrimonio: number  // €
  breakdown: {
    cash: number              // Cuentas que no son de inversión
    investedCash: number      // Saldos manuales de cuentas de inversión
    portfolioValue: number    // Se mantiene en 0 por compatibilidad con gráficas antiguas
  }
}

/**
 * Calcula el patrimonio neto a partir del saldo manual de cada cuenta y su
 * historial de movimientos, sin precios ni valoraciones externas.
 * @param accounts Cuentas actuales
 * @param transactions Todas las transacciones
 * @param days Número de días hacia atrás desde endDate
 * @param endDate Fecha final (por defecto hoy)
 * @returns Array de puntos diarios con patrimonio preciso
 */
export function buildPreciseNetWorthHistory(
  accounts: Account[],
  transactions: Transaction[],
  days: number,
  endDate = new Date()
): PreciseNetWorthPoint[] {
  const txByAccount = groupByAccount(transactions)
  const fundedOnByAccount = new Map(accounts.map((account) => [account.id, firstFundedDateKey(account, txByAccount.get(account.id) ?? [])]))
  const points: PreciseNetWorthPoint[] = []

  for (let i = 0; i < days; i++) {
    const d = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() - (days - 1 - i))
    const dateKey = toDateKey(d)
    const label = d.toLocaleDateString("es-ES", { day: "2-digit", month: "short" })

    let cash = 0
    let investedCash = 0
    for (const account of accounts) {
      const accountTxs = txByAccount.get(account.id) ?? []
      let balance = account.saldo
      for (const t of accountTxs) {
        if (shouldReverseBalanceReconciliation(t) && isAfterDate(t.fecha, dateKey)) balance -= transactionDelta(t)
      }
      balance = historicalAccountBalance(account, balance, dateKey, fundedOnByAccount.get(account.id) ?? null)
      if (account.tipo === "inversion") investedCash += convertToEur(balance, account.currency)
      else cash += convertToEur(balance, account.currency)
    }
    const portfolioValue = 0
    const patrimonio = cash + investedCash + portfolioValue
    points.push({
      date: dateKey,
      label,
      patrimonio,
      breakdown: { cash, investedCash, portfolioValue }
    })
  }
  return points
}

/**
 * Versión mensual: devuelve un punto por mes (cierre de mes)
 */
export function buildPreciseNetWorthHistoryMonthly(
  accounts: Account[],
  transactions: Transaction[],
  months: number,
  endMonthKey?: string
): PreciseNetWorthPoint[] {
  const end = endMonthKey ? parseMonthKey(endMonthKey) : new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  const points: PreciseNetWorthPoint[] = []
  
  for (let i = 0; i < months; i++) {
    const d = new Date(end.getFullYear(), end.getMonth() - (months - 1 - i), 1)
    const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0)
    const monthKey = getMonthKey(d)
    
    // Usar la versión diaria para el último día del mes
    const daily = buildPreciseNetWorthHistory(accounts, transactions, 1, monthEnd)
    const point = daily[0]
    
    points.push({
      ...point,
      label: d.toLocaleDateString("es-ES", { month: "short", year: "2-digit" }),
      date: monthKey
    })
  }
  
  return points
}

// ============================================================
// CONTROL PATRIMONIO MENSUAL (día 5)
// ============================================================
// Réplica del Google Sheet "Control Patrimonio Mensual": un snapshot el día 5
// de cada mes, con variación neta (€) y crecimiento (%) respecto al mes
// anterior. Se deriva del historial diario de saldos registrados de cuentas;
// no incluye valor de mercado de posiciones ni requiere capturas manuales.

export interface PatrimonioMensualRow {
  /** YYYY-MM-DD del snapshot (normalmente el día 5; "hoy" si es provisional). */
  date: string
  /** Etiqueta tipo hoja: DD/MM/YYYY */
  mensualidad: string
  /** Etiqueta corta para ejes de gráfico ("sep 26"). */
  label: string
  patrimonio: number
  /** Δ€ vs el snapshot anterior (0 en el primero). */
  variacion: number
  /** Crecimiento % vs el snapshot anterior (null en el primero). */
  crecimiento: number | null
  /** true si el mes en curso aún no ha llegado al día 5 y usamos "hoy". */
  provisional: boolean
}

function formatMensualidad(d: Date) {
  const dd = String(d.getDate()).padStart(2, "0")
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  return `${dd}/${mm}/${d.getFullYear()}`
}

function parseDateKeyLocal(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number)
  return new Date(y, m - 1, d)
}

/**
 * Extrae la serie mensual (día `dayOfMonth`, por defecto 5) a partir de un
 * historial diario ya calculado (`buildPreciseNetWorthHistory` / fullHistory).
 * Si el mes en curso aún no ha llegado al día 5, añade un punto provisional
 * con el valor de hoy.
 */
export function extractMonthlyPatrimonioControl(
  dailyPoints: Array<{ date: string; patrimonio: number }>,
  opts?: { dayOfMonth?: number; asOf?: Date; maxMonths?: number }
): PatrimonioMensualRow[] {
  if (dailyPoints.length === 0) return []

  const dayOfMonth = opts?.dayOfMonth ?? 5
  const asOf = opts?.asOf ?? new Date()
  const maxMonths = opts?.maxMonths ?? 48
  const asOfKey = toDateKey(asOf)

  const byDate = new Map<string, number>()
  for (const p of dailyPoints) byDate.set(p.date, p.patrimonio)

  const firstKey = dailyPoints[0].date
  const firstDate = parseDateKeyLocal(firstKey)

  const rows: PatrimonioMensualRow[] = []
  let y = firstDate.getFullYear()
  let m = firstDate.getMonth()
  const endY = asOf.getFullYear()
  const endM = asOf.getMonth()

  while (y < endY || (y === endY && m <= endM)) {
    if (rows.length >= maxMonths) break

    const isCurrentMonth = y === asOf.getFullYear() && m === asOf.getMonth()
    let snapDate: Date
    let provisional = false

    if (isCurrentMonth && asOf.getDate() < dayOfMonth) {
      snapDate = new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate())
      provisional = true
    } else {
      snapDate = new Date(y, m, dayOfMonth)
      if (toDateKey(snapDate) < firstKey) {
        m += 1
        if (m > 11) { m = 0; y += 1 }
        continue
      }
      if (toDateKey(snapDate) > asOfKey) break
    }

    const key = toDateKey(snapDate)
    let patrimonio = byDate.get(key)
    if (patrimonio === undefined) {
      for (let i = dailyPoints.length - 1; i >= 0; i--) {
        if (dailyPoints[i].date <= key) {
          patrimonio = dailyPoints[i].patrimonio
          break
        }
      }
    }
    if (patrimonio === undefined) {
      m += 1
      if (m > 11) { m = 0; y += 1 }
      continue
    }

    const prev = rows.at(-1)
    const variacion = prev ? patrimonio - prev.patrimonio : 0
    const crecimiento =
      prev && prev.patrimonio !== 0
        ? ((patrimonio - prev.patrimonio) / Math.abs(prev.patrimonio)) * 100
        : null

    rows.push({
      date: key,
      mensualidad: formatMensualidad(snapDate),
      label: snapDate.toLocaleDateString("es-ES", { month: "short", year: "2-digit" }),
      patrimonio,
      variacion,
      crecimiento,
      provisional,
    })

    m += 1
    if (m > 11) { m = 0; y += 1 }
  }

  return rows
}

/**
 * Construye el control patrimonio mensual desde cero usando saldos manuales y
 * movimientos. Fuente: reconstrucción diaria precisa muestreada el
 * día 5 de cada mes.
 */
export function buildMonthlyPatrimonioControl(
  accounts: Account[],
  transactions: Transaction[],
  opts?: { dayOfMonth?: number; asOf?: Date; maxMonths?: number }
): PatrimonioMensualRow[] {
  if (accounts.length === 0) return []

  const asOf = opts?.asOf ?? new Date()
  const dayOfMonth = opts?.dayOfMonth ?? 5

  let start: Date
  if (transactions.length > 0) {
    start = parseLocalDate(transactions.reduce((oldest, t) => t.fecha < oldest ? t.fecha : oldest, transactions[0].fecha))
  } else {
    // Sin transacciones: un único punto con el patrimonio de hoy.
    start = new Date(asOf.getFullYear(), asOf.getMonth(), Math.min(dayOfMonth, asOf.getDate()))
  }

  // Empezar el día 1 del mes de la primera actividad para cubrir el primer día 5.
  const rangeStart = new Date(start.getFullYear(), start.getMonth(), 1)
  const totalDays = Math.max(1, Math.ceil((asOf.getTime() - rangeStart.getTime()) / 86400000) + 1)
  const daily = buildPreciseNetWorthHistory(
    accounts,
    transactions,
    Math.min(totalDays, 2000),
    asOf
  )

  return extractMonthlyPatrimonioControl(daily, { ...opts, asOf, dayOfMonth })
}

/** KPIs del strip superior del control patrimonio mensual. */
export function getPatrimonioMensualKpis(rows: PatrimonioMensualRow[]) {
  if (rows.length === 0) {
    return {
      actual: 0,
      deltaEur: 0,
      deltaPct: null as number | null,
      vsPrimeroEur: 0,
      vsPrimeroPct: null as number | null,
      primero: null as PatrimonioMensualRow | null,
      ultimo: null as PatrimonioMensualRow | null,
    }
  }
  const primero = rows[0]
  const ultimo = rows[rows.length - 1]
  const anterior = rows.length > 1 ? rows[rows.length - 2] : null
  const deltaEur = anterior ? ultimo.patrimonio - anterior.patrimonio : 0
  const deltaPct =
    anterior && anterior.patrimonio !== 0
      ? ((ultimo.patrimonio - anterior.patrimonio) / Math.abs(anterior.patrimonio)) * 100
      : null
  const vsPrimeroEur = ultimo.patrimonio - primero.patrimonio
  const vsPrimeroPct =
    primero.patrimonio !== 0
      ? ((ultimo.patrimonio - primero.patrimonio) / Math.abs(primero.patrimonio)) * 100
      : null

  return { actual: ultimo.patrimonio, deltaEur, deltaPct, vsPrimeroEur, vsPrimeroPct, primero, ultimo }
}

// ============================================================
// GASTOS FIJOS vs VARIABLES (sección «Gastos fijos» de la Agenda)
// Fijos: recurrencias activas pasadas a su equivalente mensual. Variables:
// media de los gastos de los 3 últimos meses completos que no son
// recurrentes, traspasos ni saldos iniciales.
export function fixedVsVariable(
  transactions: Transaction[],
  recurring: Pick<UpcomingRecurring, "monto" | "tipo" | "frequency" | "cuenta_id">[],
  toEur: (amount: number, cuentaId: string) => number,
  today = new Date(),
): { fixedExpenses: number; fixedIncome: number; variableExpenses: number } {
  const factor = (f: RecurringFrequency) => (f === "semanal" ? 52 / 12 : f === "anual" ? 1 / 12 : 1)
  let fixedExpenses = 0
  let fixedIncome = 0
  for (const r of recurring) {
    const monthly = toEur(r.monto, r.cuenta_id) * factor(r.frequency)
    if (r.tipo === "gasto") fixedExpenses += monthly
    else fixedIncome += monthly
  }
  const start = new Date(today.getFullYear(), today.getMonth() - 3, 1)
  const end = new Date(today.getFullYear(), today.getMonth(), 1)
  const startKey = toDateKey(start)
  const endKey = toDateKey(end)
  let variable = 0
  for (const t of transactions) {
    if (t.tipo !== "gasto" || t.fecha < startKey || t.fecha >= endKey) continue
    if (isTransfer(t) || isRecurringTransaction(t) || t.categoria === "Saldo inicial") continue
    variable += toEur(t.monto, t.cuenta_id)
  }
  const round = (n: number) => Math.round(n * 100) / 100
  return { fixedExpenses: round(fixedExpenses), fixedIncome: round(fixedIncome), variableExpenses: round(variable / 3) }
}
