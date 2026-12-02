import type { SinkingFund } from "./store"

/** Cuentas que alimentan una meta: cuenta_ids si hay varias; si no, la cuenta_id de siempre. */
export function fundAccountIds(fund: Pick<SinkingFund, "cuenta_id" | "cuenta_ids">): string[] {
  const extras = (fund.cuenta_ids ?? []).filter((id) => typeof id === "string" && id.length > 0)
  if (extras.length > 0) return [...new Set(extras)]
  return fund.cuenta_id ? [fund.cuenta_id] : []
}

/**
 * Qué queda de una meta al borrar una cuenta.
 * Si era la única (o no tenía lista), se elimina — igual que hasta ahora.
 * Si formaba parte de varias, se quita de la lista y la meta sigue.
 */
export function sinkingFundAfterRemovingAccount(fund: SinkingFund, deletedId: string): SinkingFund | null {
  const ids = fundAccountIds(fund)
  if (!ids.includes(deletedId)) return fund
  const remaining = ids.filter((id) => id !== deletedId)
  if (remaining.length === 0) return null
  return {
    ...fund,
    cuenta_id: fund.cuenta_id === deletedId ? remaining[0] : fund.cuenta_id,
    cuenta_ids: remaining.length > 1 ? remaining : [],
  }
}
