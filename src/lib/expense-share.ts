import type { Account, Transaction } from "./store"
import { getCurrencyByAccount, getMonthTotalsByString, isTransfer, reportingAmount, type CurrencyByAccount } from "./calculations"

/**
 * Qué porcentaje representa un gasto sobre el total de gastos del mismo mes.
 * Solo aplica a gastos reales (no ingresos, no traspasos). Si el total del
 * mes es 0, devuelve null para no mostrar la línea.
 */
export function expenseShareOfMonth(
  transaction: Transaction,
  transactions: readonly Transaction[],
  accounts?: readonly Pick<Account, "id" | "currency">[],
): number | null {
  if (transaction.tipo !== "gasto") return null
  if (isTransfer(transaction)) return null
  const month = transaction.fecha.slice(0, 7)
  if (!month) return null
  const currencies: CurrencyByAccount | undefined = accounts ? getCurrencyByAccount(accounts) : undefined
  const { gastos } = getMonthTotalsByString(transactions as Transaction[], month, currencies)
  if (!(gastos > 0)) return null
  const amount = reportingAmount(transaction, currencies)
  if (!Number.isFinite(amount)) return null
  return (amount / gastos) * 100
}

export function formatExpenseShareLine(percent: number): string {
  const rounded = Math.round(percent * 10) / 10
  const text = rounded.toLocaleString("es-ES", { maximumFractionDigits: rounded % 1 === 0 ? 0 : 1 })
  return `Es el ${text} % de tus gastos de este mes`
}
