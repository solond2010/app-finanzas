"use client"

import { useMemo, useState } from "react"
import { SlidersHorizontal, Plus, AlertTriangle, Pencil, Repeat } from "@/components/icons"
import { Sensitive } from "@/components/shared/sensitive"
import { formatMoney } from "@/lib/currency"
import { useFinance, type Budget, type Transaction, type Category } from "@/lib/store"
import { useToast } from "@/components/ui/toast"
import { usePlan, isProAccess } from "@/lib/billing/use-plan"
import { PaywallDialog } from "@/components/billing/paywall-preview"
import { buildBudgetProgress, budgetsLimited, canRepeatPreviousMonth, planRepeatPreviousMonth, previousMonthKey, FREE_MAX_BUDGETS, type BudgetLevel as Level } from "@/lib/budgets"
import { type CurrencyByAccount } from "@/lib/calculations"
import { BudgetDialog } from "@/components/dashboard/budget-dialog"
import { EmptyState } from "@/components/shared/empty-state"
import { cn } from "@/lib/utils"
import { CategoryIcon } from "@/components/icons/category-icon"
import { formatMonth } from "@/lib/format"

interface MonthlyBudgetProps {
  budgets: Budget[]
  transactions: Transaction[]
  categories: Category[]
  selectedMonth: string
  currencyByAccount: CurrencyByAccount
}

const CARD = "rounded-[14px] border border-border bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_6px_18px_-10px_rgba(0,0,0,0.08)] sm:p-6"

const BAR: Record<Level, string> = {
  ok: "bg-[var(--accent-green)]",
  warning: "bg-[var(--accent-amber)]",
  over: "bg-[var(--accent-red)]",
}
const TEXT: Record<Level, string> = {
  ok: "text-[var(--accent-green)]",
  warning: "text-[var(--accent-amber)]",
  over: "text-[var(--accent-red)]",
}
const PILL: Record<Level, string> = {
  ok: "bg-[var(--accent-green)]/10 text-[var(--accent-green)]",
  warning: "bg-[var(--accent-amber)]/12 text-[var(--accent-amber)]",
  over: "bg-[var(--accent-red)]/10 text-[var(--accent-red)]",
}

export function MonthlyBudget({ budgets, transactions, categories, selectedMonth, currencyByAccount }: MonthlyBudgetProps) {
  const [open, setOpen] = useState(false)
  const [focusCategory, setFocusCategory] = useState<string | null>(null)

  const openDialog = (categoryId: string | null = null) => {
    setFocusCategory(categoryId)
    setOpen(true)
  }

  const monthLabel = useMemo(() => {
    const [y, m] = selectedMonth.split("-").map(Number)
    return formatMonth(new Date(y, (m ?? 1) - 1, 1))
  }, [selectedMonth])

  const { dispatch } = useFinance()
  const { toast } = useToast()
  const plan = usePlan()
  const limited = budgetsLimited({ enabled: plan.enabled, pro: isProAccess(plan), loading: plan.loading })
  const [paywall, setPaywall] = useState(false)

  const budgetProgress = useMemo(
    () => buildBudgetProgress(budgets, categories, transactions, selectedMonth, currencyByAccount),
    [budgets, categories, transactions, selectedMonth, currencyByAccount],
  )

  const showRepeat = useMemo(() => canRepeatPreviousMonth(budgets, selectedMonth), [budgets, selectedMonth])
  const previousLabel = useMemo(() => {
    const [y, m] = previousMonthKey(selectedMonth).split("-").map(Number)
    return formatMonth(new Date(y, (m ?? 1) - 1, 1))
  }, [selectedMonth])

  const repeatPrevious = () => {
    const repeat = planRepeatPreviousMonth(budgets, selectedMonth, limited)
    for (const b of repeat.add) dispatch({ type: "ADD_BUDGET", payload: b })
    if (repeat.add.length > 0) toast(repeat.add.length === 1 ? "1 tope copiado del mes anterior" : `${repeat.add.length} topes copiados del mes anterior`, "success")
    if (repeat.skipped > 0) setPaywall(true)
  }

  const overCount = budgetProgress.filter((b) => b.level === "over").length
  const warningCount = budgetProgress.filter((b) => b.level === "warning").length
  const totalLimit = budgetProgress.reduce((s, b) => s + b.amount, 0)
  const totalSpent = budgetProgress.reduce((s, b) => s + b.spent, 0)
  const totalRemaining = totalLimit - totalSpent

  return (
    <div className={CARD} data-testid="presupuestos-mes">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-foreground">Presupuestos del mes</p>
            {(overCount > 0 || warningCount > 0) && (
              <span className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                overCount > 0 ? PILL.over : PILL.warning
              )}>
                <AlertTriangle className="h-3 w-3" />
                {overCount > 0
                  ? `${overCount} superado${overCount > 1 ? "s" : ""}`
                  : `${warningCount} cerca del tope`}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{monthLabel}</p>
        </div>
        <button
          onClick={() => openDialog(null)}
          aria-label="Gestionar presupuestos"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground active:scale-95"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Gestionar
        </button>
      </div>

      {budgetProgress.length === 0 ? (
        <EmptyState
          className="py-8"
          icon={SlidersHorizontal}
          title="Pon un tope a tus gastos"
          description="Elige una categoría y cuánto quieres gastar como máximo al mes. La barra te avisa cuando te acercas."
          action={{ label: "Crear presupuesto", icon: Plus, onClick: () => openDialog(null) }}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
            {budgetProgress.map((b) => {
              const pctLabel = Math.round(b.pct)
              return (
                <div key={b.id} className="min-w-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                      <CategoryIcon name={b.categoryName} color={b.categoryColor} />
                      <span className="truncate">{b.categoryName}</span>
                      {b.level !== "ok" && <AlertTriangle className={cn("h-3 w-3 shrink-0", TEXT[b.level])} />}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className="font-semibold tabular-nums text-foreground">
                        <Sensitive>{formatMoney(b.spent, "EUR")}</Sensitive>{" "}
                        <span className="font-normal text-muted-foreground">de <Sensitive>{formatMoney(b.amount, "EUR")}</Sensitive></span>
                      </span>
                      <button
                        type="button"
                        onClick={() => openDialog(b.category_id)}
                        aria-label={`Editar tope de ${b.categoryName}`}
                        title="Editar tope"
                        className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    </span>
                  </div>
                  <div
                    className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.min(pctLabel, 100)}
                    aria-label={`${b.categoryName}: ${pctLabel} % del tope`}
                  >
                    <div className={cn("h-full rounded-full transition-all duration-[120ms]", BAR[b.level])} style={{ width: `${Math.max(Math.min(b.pct, 100), 2)}%` }} />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={cn("font-medium", b.level === "ok" ? "text-muted-foreground" : TEXT[b.level])}>
                      {b.remaining >= 0 ? (
                        <>Te quedan <Sensitive>{formatMoney(b.remaining, "EUR")}</Sensitive></>
                      ) : (
                        <>Te has pasado <Sensitive>{formatMoney(-b.remaining, "EUR")}</Sensitive></>
                      )}
                    </span>
                    <span className={cn("rounded-full px-1.5 py-0.5 font-semibold tabular-nums", PILL[b.level])}>{pctLabel} %</span>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border/60 pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground" aria-label="Leyenda de colores">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[var(--accent-green)]" />Menos del 80 %</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[var(--accent-amber)]" />Del 80 % al 100 %</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[var(--accent-red)]" />Más del 100 %</span>
            </div>
            <span className="ml-auto whitespace-nowrap text-muted-foreground">
              {totalRemaining >= 0 ? "Te quedan en total " : "Te has pasado en total "}
              <Sensitive className={cn("font-semibold tabular-nums", totalRemaining >= 0 ? "text-[var(--accent-green)]" : "text-[var(--accent-red)]")}>
                {formatMoney(Math.abs(totalRemaining), "EUR")}
              </Sensitive>{" "}
              de <Sensitive>{formatMoney(totalLimit, "EUR")}</Sensitive>
            </span>
          </div>
        </>
      )}

      {showRepeat && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/35 px-3 py-2">
          <p className="min-w-0 text-xs text-muted-foreground">
            {budgetProgress.length === 0 ? `Tenías topes en ${previousLabel}.` : `Hay topes de ${previousLabel} que aún no están en este mes.`}
          </p>
          <button
            type="button"
            onClick={repeatPrevious}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/70 active:scale-95"
          >
            <Repeat className="h-3.5 w-3.5" />
            Repetir los topes del mes anterior
          </button>
        </div>
      )}

      <PaywallDialog
        open={paywall}
        onOpenChange={setPaywall}
        title="Solo en Pro"
        description={`En el plan gratuito puedes tener hasta ${FREE_MAX_BUDGETS} presupuestos por categoría al mes. Los que ya tienes no se tocan.`}
      />

      <BudgetDialog open={open} onOpenChange={setOpen} selectedMonth={selectedMonth} focusCategoryId={focusCategory} transactions={transactions} currencyByAccount={currencyByAccount} limited={limited} />
    </div>
  )
}
