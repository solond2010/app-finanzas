"use client"

import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { ChevronDown } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/toast"
import { Sensitive } from "@/components/shared/sensitive"
import { useFinance } from "@/lib/store"
import { Objetivo2027Cierre } from "@/components/goals/objetivo-2027"
import { getCurrencyByAccount } from "@/lib/calculations"
import { useInvestments } from "@/lib/investments"
import { useWealthGoals } from "@/lib/use-wealth-goals"
import { usePrivacy } from "@/lib/privacy"
import { money, signedMoney } from "@/lib/format"
import { cn } from "@/lib/utils"
import { isBlockedShareName } from "@/lib/billing/share-month"
import { createShareYearCanvas, shareMonthBlob, type ShareYearView } from "@/lib/billing/share-month-draw"
import {
  availableSummaryYears, buildYearSummary, currentGoals, hasYearMovements,
  madridDate, parseSummaryYear, seasonalYear, type YearSummary,
} from "@/lib/year-summary"

const percent = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " %"
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const card = "min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5"

function formatDate(date: string) {
  const [y, m, d] = date.split("-")
  return d + "/" + m + "/" + y
}

function shareView(s: YearSummary, hide: boolean): ShareYearView {
  const rate = s.savingsRate === null ? "—" : s.savingsRate + " %"
  const best = s.bestSavingsMonth ? capital(s.bestSavingsMonth.name) : "—"
  const subtitle = [s.since, s.inProgress ? "Año en curso" : null].filter(Boolean).join(" · ") || "Año " + s.year
  return {
    year: s.year,
    subtitle,
    heroLabel: hide ? "Porcentaje de ahorro" : "Ahorro neto",
    heroValue: hide ? rate : money(s.net),
    heroPositive: s.net >= 0,
    metrics: hide
      ? [{ label: "Mejor mes de ahorro", value: best, color: "ink" }]
      : [
          { label: "Total ingresado", value: money(s.income), color: "green" },
          { label: "Total gastado", value: money(s.expenses), color: "gold" },
          { label: "Porcentaje de ahorro", value: rate, color: "ink" },
        ],
    categories: s.topCategories.map((c) => ({
      name: isBlockedShareName(c.name) ? "Otra categoría" : c.name,
      value: hide ? percent(c.pct) : money(c.amount) + " · " + percent(c.pct),
      pct: c.pct,
    })),
  }
}

function YearSummaryContent({ netWorth }: { netWorth: number }) {
  const params = useSearchParams()
  const requested = parseSummaryYear(params.get("resumen"))
  const { state } = useFinance()
  const { positions, contributions } = useInvestments()
  const { goals: wealthGoals } = useWealthGoals()
  const { privacy } = usePrivacy()
  const { toast } = useToast()
  const ref = useRef<HTMLElement>(null)

  const [today] = useState(() => madridDate())
  const currentYear = Number(today.slice(0, 4))
  const [defaultYear] = useState(() => {
    const now = new Date()
    const seasonal = seasonalYear(now)
    return seasonal !== null && hasYearMovements(state.transactions, seasonal) ? seasonal : currentYear
  })
  const [year, setYear] = useState(requested ?? defaultYear)
  const [open, setOpen] = useState(requested !== null)
  const [hideChoice, setHideChoice] = useState<boolean | null>(null)
  const hide = hideChoice ?? privacy
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (requested === null) return
    const timer = window.setTimeout(() => ref.current?.scrollIntoView({ block: "start" }), 100)
    return () => window.clearTimeout(timer)
  }, [requested])

  const years = useMemo(() => {
    const list = new Set(availableSummaryYears(state.transactions, currentYear))
    list.add(year)
    return Array.from(list).sort((a, b) => b - a)
  }, [state.transactions, currentYear, year])

  const summary = useMemo(() => buildYearSummary({
    year,
    transactions: state.transactions,
    currencies: getCurrencyByAccount(state.accounts),
    today,
    positions,
    contributions,
    goals: currentGoals({ wealthGoals, netWorth, sinkingFunds: state.sinkingFunds, accounts: state.accounts }),
  }), [year, state.transactions, state.accounts, state.sinkingFunds, today, positions, contributions, wealthGoals, netWorth])

  const max = Math.max(1, ...summary.months.flatMap((m) => [m.income, m.expenses]))
  const notes = [summary.since, summary.inProgress ? "Año en curso" : null].filter(Boolean)

  async function download() {
    if (busy) return
    setBusy(true)
    try {
      if (document.fonts?.ready) await document.fonts.ready
      const styles = getComputedStyle(document.documentElement)
      const heading = styles.getPropertyValue("--font-display").trim() || '"Bricolage Grotesque"'
      const sans = styles.getPropertyValue("--font-sans").trim() || "Inter"
      const canvas = createShareYearCanvas(shareView(summary, hide), {
        fonts: { heading: heading + ', "Bricolage Grotesque", Inter, sans-serif', sans: sans + ", Inter, sans-serif" },
      })
      const blob = await shareMonthBlob(canvas)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = "garra-resumen-" + year + (hide ? "-sin-importes" : "") + ".png"
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast("Imagen descargada", "success")
    } catch {
      toast("No se pudo descargar el resumen del año. Inténtalo de nuevo.", "error")
    } finally {
      setBusy(false)
    }
  }

  const kpis = [
    { label: "Total ingresado", value: money(summary.income), color: "text-[var(--accent-green)]", sensitive: true },
    { label: "Total gastado", value: money(summary.expenses), color: "text-[var(--accent-amber)]", sensitive: true },
    { label: "Ahorro neto", value: money(summary.net), color: summary.net < 0 ? "text-[var(--accent-red)]" : "text-foreground", sensitive: true },
    { label: "Porcentaje de ahorro", value: summary.savingsRate === null ? "—" : summary.savingsRate + " %", color: "text-foreground", sensitive: false },
  ]

  return (
    <section ref={ref} id="resumen-anual" aria-label="Resumen del año" className="min-w-0 scroll-mt-24 space-y-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="resumen-anual-contenido"
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-muted/40"
      >
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-tight text-foreground">Resumen del año</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Tus ingresos, gastos y ahorro de todo un año</p>
        </div>
        <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-[120ms]", open && "rotate-180")} />
      </button>

      {open && (
        <div id="resumen-anual-contenido" className="min-w-0 space-y-4 rounded-2xl border border-primary/30 p-3 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-xl font-bold tracking-tight text-foreground">Tu año {year}</h3>
              {notes.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{notes.join(" · ")}</p>}
            </div>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              Año
              <select
                aria-label="Año del resumen"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="min-h-11 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground"
              >
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
          </div>

          <Objetivo2027Cierre year={year} hide={hideChoice === true || privacy} />

          {summary.count === 0 ? (
            <div className={cn(card, "py-10 text-center text-sm text-muted-foreground")}>Aún no hay movimientos en este año</div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-year-kpis>
                {kpis.map((k) => (
                  <div key={k.label} className={card}>
                    <p className="text-xs text-muted-foreground">{k.label}</p>
                    <p className={cn("mt-2 break-words text-xl font-bold tracking-tight tabular-nums sm:text-2xl", k.color)}>
                      {k.sensitive ? <Sensitive>{k.value}</Sensitive> : k.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className={card}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-foreground">Ingresos y gastos mes a mes</h3>
                  <div className="flex gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-[var(--chart-2)]" />Ingresos</span>
                    <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-[var(--chart-1)]" />Gastos</span>
                  </div>
                </div>
                <div className="mt-4 flex min-w-0 gap-2">
                  <div className="flex h-48 shrink-0 flex-col justify-between pb-0 text-right text-[10px] text-muted-foreground sm:text-xs" aria-hidden="true">
                    <Sensitive>{money(Math.round(max))}</Sensitive>
                    <Sensitive>{money(Math.round(max / 2))}</Sensitive>
                    <Sensitive>{money(0)}</Sensitive>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="grid h-48 grid-cols-12 items-end gap-0.5 border-b border-border sm:gap-2" role="list" aria-label="Ingresos y gastos de los doce meses">
                      {summary.months.map((m) => {
                        const description = capital(m.name) + ": " + (m.hasData ? "ingresos " + money(m.income) + ", gastos " + money(m.expenses) : "sin movimientos")
                        return (
                          <div key={m.month} role="listitem" aria-label={privacy ? capital(m.name) : description} title={privacy ? capital(m.name) : description} className="flex h-full min-w-0 items-end justify-center gap-px sm:gap-1">
                            {m.hasData ? (
                              <>
                                <div className="w-full max-w-4 rounded-t-sm bg-[var(--chart-2)]" style={{ height: (Math.max(0, m.income) / max) * 100 + "%" }} />
                                <div className="w-full max-w-4 rounded-t-sm bg-[var(--chart-1)]" style={{ height: (Math.max(0, m.expenses) / max) * 100 + "%" }} />
                              </>
                            ) : <div className="mb-1 h-1 w-1 rounded-full bg-muted-foreground/50" />}
                          </div>
                        )
                      })}
                    </div>
                    <div className="mt-2 grid grid-cols-12 gap-0.5 text-center text-[10px] text-muted-foreground sm:gap-2 sm:text-xs">
                      {summary.months.map((m) => (
                        <span key={m.month}>
                          <span className="sm:hidden">{m.label.charAt(0).toUpperCase()}</span>
                          <span className="hidden sm:inline">{m.label}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                {summary.months.some((m) => !m.hasData) && <p className="mt-3 text-xs text-muted-foreground">Los puntos indican meses sin movimientos.</p>}
              </div>

              <div className="grid min-w-0 gap-3 md:grid-cols-2">
                <div className={card}>
                  <h3 className="mb-3 text-base font-semibold text-foreground">Lo más destacado</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="min-w-0 rounded-xl bg-background/60 p-3">
                      <p className="text-xs text-muted-foreground">Mes con más ahorro</p>
                      <p className="mt-1 font-semibold text-foreground">{summary.bestSavingsMonth ? capital(summary.bestSavingsMonth.name) : "—"}</p>
                      {summary.bestSavingsMonth && <Sensitive className="text-sm text-muted-foreground">{signedMoney(summary.bestSavingsMonth.net)}</Sensitive>}
                    </div>
                    <div className="min-w-0 rounded-xl bg-background/60 p-3">
                      <p className="text-xs text-muted-foreground">Mes con más gasto</p>
                      <p className="mt-1 font-semibold text-foreground">{summary.highestExpenseMonth ? capital(summary.highestExpenseMonth.name) : "—"}</p>
                      {summary.highestExpenseMonth && <Sensitive className="text-sm text-muted-foreground">{money(summary.highestExpenseMonth.expenses)}</Sensitive>}
                    </div>
                    <div className="col-span-2 min-w-0 rounded-xl bg-background/60 p-3">
                      <p className="text-xs text-muted-foreground">Gasto más grande del año</p>
                      {summary.largestExpense ? (
                        <>
                          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                            <p className="min-w-0 break-words font-semibold text-foreground">{summary.largestExpense.concept}</p>
                            <Sensitive className="font-semibold text-foreground">{money(summary.largestExpense.amount)}</Sensitive>
                          </div>
                          <p className="mt-1 break-words text-xs text-muted-foreground">{summary.largestExpense.category} · {formatDate(summary.largestExpense.date)}</p>
                        </>
                      ) : <p className="mt-1 text-sm text-muted-foreground">Sin gastos en este año</p>}
                    </div>
                  </div>
                </div>

                <div className={card}>
                  <h3 className="text-base font-semibold text-foreground">Categorías con más gasto</h3>
                  {summary.topCategories.length === 0 && <p className="mt-3 text-sm text-muted-foreground">Sin gastos en este año</p>}
                  <div className="mt-4 space-y-4">
                    {summary.topCategories.map((c) => (
                      <div key={c.name}>
                        <div className="mb-1.5 flex justify-between gap-3 text-sm">
                          <span className="min-w-0 break-words text-foreground">{c.name}</span>
                          <span className="shrink-0 text-muted-foreground"><Sensitive>{money(c.amount)}</Sensitive> · {percent(c.pct)}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: Math.min(100, c.pct) + "%" }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {(summary.investments || summary.goals) && (
            <div className={cn("grid min-w-0 gap-3", summary.investments && summary.goals && "sm:grid-cols-2")}>
              {summary.investments && (
                <div className={card}>
                  <p className="text-xs text-muted-foreground">Aportaciones a inversiones en {year}</p>
                  <p className="mt-1 text-xl font-bold text-foreground"><Sensitive>{money(summary.investments.amount)}</Sensitive></p>
                  <p className="mt-1 text-xs text-muted-foreground">{summary.investments.count} {summary.investments.count === 1 ? "aportación" : "aportaciones"}</p>
                </div>
              )}
              {summary.goals && (
                <div className={card}>
                  <p className="text-xs text-muted-foreground">Metas conseguidas actualmente</p>
                  <p className="mt-1 text-xl font-bold text-foreground">{summary.goals.achieved} de {summary.goals.total}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Según el estado actual de tus metas</p>
                </div>
              )}
            </div>
          )}

          {summary.count > 0 && (
            <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" role="switch" aria-checked={hide} onClick={() => setHideChoice(!hide)} className="flex min-h-11 items-center gap-3 text-left text-sm text-foreground">
                <span className={cn("relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors", hide ? "bg-primary" : "bg-muted-foreground/40")}>
                  <span className={cn("absolute left-0.5 top-0.5 size-5 rounded-full bg-background transition-transform", hide && "translate-x-5")} />
                </span>
                Ocultar cantidades en €
              </button>
              <Button type="button" onClick={() => void download()} disabled={busy} className="min-h-11 w-full rounded-full px-5 sm:w-auto">
                {busy ? "Generando…" : "Descargar tarjeta para compartir"}
              </Button>
            </div>
          )}
          <p className="text-center text-xs text-muted-foreground">No incluye traspasos entre tus cuentas ni ajustes de saldo.</p>
        </div>
      )}
    </section>
  )
}

function YearSummaryWithParams({ netWorth }: { netWorth: number }) {
  const params = useSearchParams()
  const requested = parseSummaryYear(params.get("resumen"))
  return <YearSummaryContent key={requested ?? "default"} netWorth={netWorth} />
}

export function YearSummarySection({ netWorth }: { netWorth: number }) {
  return (
    <Suspense fallback={null}>
      <YearSummaryWithParams netWorth={netWorth} />
    </Suspense>
  )
}
