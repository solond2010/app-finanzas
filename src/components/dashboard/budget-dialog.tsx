"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useFinance, type Transaction } from "@/lib/store"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useToast } from "@/components/ui/toast"
import { formatMonth } from "@/lib/format"
import { formatMoney } from "@/lib/currency"
import { Sensitive } from "@/components/shared/sensitive"
import { type CurrencyByAccount } from "@/lib/calculations"
import { CategoryIcon } from "@/components/icons/category-icon"
import { Repeat } from "@/components/icons"
import { PaywallDialog } from "@/components/billing/paywall-preview"
import {
  activeBudgetsForMonth,
  canRepeatPreviousMonth,
  FREE_MAX_BUDGETS,
  planBudgetSave,
  previousMonthKey,
  spentByCategoryForMonth,
} from "@/lib/budgets"

interface BudgetDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  selectedMonth: string
  /** Si se abre desde el lápiz de una categoría, esa fila queda enfocada. */
  focusCategoryId?: string | null
  transactions?: Transaction[]
  currencyByAccount?: CurrencyByAccount
  /** Plan Gratis con los pagos activos: hasta 3 presupuestos nuevos al mes. */
  limited?: boolean
}

function parseAmount(raw: string | undefined): number {
  const text = (raw ?? "").trim().replace(",", ".")
  if (text === "") return 0
  const value = Number(text)
  return Number.isFinite(value) ? value : 0
}

export function BudgetDialog({ open, onOpenChange, selectedMonth, focusCategoryId, transactions, currencyByAccount, limited = false }: BudgetDialogProps) {
  const { state, dispatch } = useFinance()
  const { toast } = useToast()
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [paywall, setPaywall] = useState(false)
  const focusRef = useRef<HTMLInputElement | null>(null)

  const monthLabel = useMemo(() => {
    const [y, m] = selectedMonth.split("-").map(Number)
    return formatMonth(new Date(y, (m ?? 1) - 1, 1))
  }, [selectedMonth])

  const previousLabel = useMemo(() => {
    const [y, m] = previousMonthKey(selectedMonth).split("-").map(Number)
    return formatMonth(new Date(y, (m ?? 1) - 1, 1))
  }, [selectedMonth])

  // Precarga los importes existentes del mes al abrir el diálogo.
  useEffect(() => {
    if (!open) return
    queueMicrotask(() => {
      const next: Record<string, string> = {}
      for (const b of state.budgets) {
        if (b.month === selectedMonth) next[b.category_id] = String(b.amount)
      }
      setAmounts(next)
    })
  }, [open, selectedMonth, state.budgets])

  useEffect(() => {
    if (!open || !focusCategoryId) return
    const t = window.setTimeout(() => {
      focusRef.current?.focus()
      focusRef.current?.select()
    }, 80)
    return () => window.clearTimeout(t)
  }, [open, focusCategoryId])

  // Solo categorías donde puede haber gasto. «Transferencia» se oculta: los
  // traspasos entre cuentas propias no cuentan como gasto.
  const sortedCategories = useMemo(() => {
    const list = state.categories
      .filter((c) => (!c.kind || c.kind === "gasto" || c.kind === "both") && c.name !== "Transferencia")
      .sort((a, b) => a.name.localeCompare(b.name, "es"))
    // Las categorías que ya tienen tope van primero, para editarlas rápido.
    const has = (id: string) => state.budgets.some((b) => b.category_id === id && b.month === selectedMonth && b.amount > 0)
    return [...list.filter((c) => has(c.id)), ...list.filter((c) => !has(c.id))]
  }, [state.categories, state.budgets, selectedMonth])

  const spentByCategory = useMemo(
    () => spentByCategoryForMonth(transactions ?? state.transactions, selectedMonth, currencyByAccount),
    [transactions, state.transactions, selectedMonth, currencyByAccount],
  )

  const existingIds = useMemo(
    () => new Set(activeBudgetsForMonth(state.budgets, selectedMonth).map((b) => b.category_id)),
    [state.budgets, selectedMonth],
  )

  // Cuántos topes quedarían este mes con lo escrito ahora (para avisar antes de guardar).
  const draftCount = useMemo(() => {
    let n = 0
    for (const cat of state.categories) if (parseAmount(amounts[cat.id]) > 0) n += 1
    return n
  }, [amounts, state.categories])

  const showRepeat = canRepeatPreviousMonth(state.budgets, selectedMonth)

  const repeatPrevious = () => {
    const prev = previousMonthKey(selectedMonth)
    setAmounts((current) => {
      const next = { ...current }
      // Rellena solo las categorías vacías: nunca pisa lo que ya has escrito.
      const candidates = activeBudgetsForMonth(state.budgets, prev)
      let count = state.categories.filter((c) => parseAmount(next[c.id]) > 0).length
      let skipped = 0
      for (const b of [...candidates].sort((a, b) => b.amount - a.amount)) {
        if (parseAmount(next[b.category_id]) > 0) continue
        if (limited && count >= FREE_MAX_BUDGETS) { skipped += 1; continue }
        next[b.category_id] = String(b.amount)
        count += 1
      }
      if (skipped > 0) setPaywall(true)
      return next
    })
  }

  const handleSave = () => {
    const changes = state.categories.map((cat) => ({ category_id: cat.id, amount: parseAmount(amounts[cat.id]) }))
    const plan = planBudgetSave(state.budgets, selectedMonth, changes, limited)
    for (const id of plan.remove) dispatch({ type: "DELETE_BUDGET", payload: id })
    for (const b of plan.update) dispatch({ type: "UPDATE_BUDGET", payload: b })
    for (const b of plan.add) dispatch({ type: "ADD_BUDGET", payload: b })
    if (plan.blocked.length > 0) {
      onOpenChange(false)
      setPaywall(true)
      return
    }
    toast("Presupuestos actualizados", "success")
    onOpenChange(false)
  }

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Presupuestos de <span>{monthLabel}</span></DialogTitle>
        </DialogHeader>

        <p className="text-sm text-muted-foreground">Escribe cuánto quieres gastar como máximo en cada categoría. Déjalo vacío o en 0 para quitar el tope.</p>

        {limited && (
          <p className="text-xs text-muted-foreground" data-testid="presupuestos-limite-gratis">
            Plan gratuito: hasta {FREE_MAX_BUDGETS} presupuestos al mes ({draftCount} en uso). Más presupuestos, <span className="font-semibold text-foreground">solo en Pro</span>.
          </p>
        )}

        {showRepeat && (
          <button
            type="button"
            onClick={repeatPrevious}
            className="inline-flex w-fit items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/70 active:scale-95"
          >
            <Repeat className="h-3.5 w-3.5" />
            Repetir los topes de {previousLabel}
          </button>
        )}

        <div className="-mx-1 max-h-[55svh] space-y-2 overflow-y-auto px-1 py-1">
          {sortedCategories.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No hay categorías. Crea alguna en Configuración.</p>
          ) : (
            sortedCategories.map((cat) => {
              const spent = spentByCategory.get(cat.name) ?? 0
              const focused = focusCategoryId === cat.id
              const isExisting = existingIds.has(cat.id)
              return (
                <div key={cat.id} className="flex items-center gap-3 rounded-2xl bg-muted/40 px-3 py-2">
                  <CategoryIcon name={cat.name} color={cat.color} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{cat.name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">Llevas <Sensitive>{formatMoney(spent, "EUR")}</Sensitive> este mes</p>
                  </div>
                  <div className="relative w-28 shrink-0">
                    <Input
                      ref={focused ? focusRef : undefined}
                      type="text"
                      inputMode="decimal"
                      aria-label={`Tope mensual de ${cat.name}`}
                      value={amounts[cat.id] ?? ""}
                      onChange={(e) => setAmounts((prev) => ({ ...prev, [cat.id]: e.target.value }))}
                      placeholder="Sin tope"
                      data-existing={isExisting ? "1" : "0"}
                      className="pr-7 text-right tabular-nums placeholder:text-xs"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">€</span>
                  </div>
                </div>
              )
            })
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button type="button" size="sm" onClick={handleSave}>Guardar</Button>
        </div>
      </DialogContent>
    </Dialog>
    <PaywallDialog
      open={paywall}
      onOpenChange={setPaywall}
      title="Solo en Pro"
      description={`En el plan gratuito puedes tener hasta ${FREE_MAX_BUDGETS} presupuestos por categoría al mes. Los que ya tienes no se tocan.`}
    />
    </>
  )
}
