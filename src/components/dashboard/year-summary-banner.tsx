"use client"

import { useMemo, useSyncExternalStore } from "react"
import Link from "next/link"
import { usePlan } from "@/lib/billing/use-plan"
import type { Transaction } from "@/lib/store"
import { hasYearMovements, seasonalYear } from "@/lib/year-summary"

const storageKey = (year: number) => "garra-resumen-anual-cerrado-" + year
const listeners = new Set<() => void>()
const dismissedInMemory = new Set<number>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener("storage", listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", listener)
  }
}

function snapshot(): number | null {
  const year = seasonalYear(new Date())
  if (year === null || dismissedInMemory.has(year)) return null
  try {
    if (window.localStorage.getItem(storageKey(year)) === "1") return null
  } catch { /* almacenamiento no disponible */ }
  return year
}

export function YearSummaryBanner({ transactions }: { transactions: Transaction[] }) {
  const plan = usePlan()
  const year = useSyncExternalStore(subscribe, snapshot, () => null)
  const hasData = useMemo(() => year !== null && hasYearMovements(transactions, year), [transactions, year])
  const allowed = !plan.loading && (!plan.enabled || plan.entitlements.advancedAnalytics)
  if (!allowed || year === null || !hasData) return null

  function dismiss() {
    if (year === null) return
    dismissedInMemory.add(year)
    try { window.localStorage.setItem(storageKey(year), "1") } catch { /* almacenamiento no disponible */ }
    listeners.forEach((listener) => listener())
  }

  return (
    <section aria-label="Aviso del resumen del año" className="flex min-w-0 items-center gap-2 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3">
      <p className="min-w-0 flex-1 text-sm font-semibold text-foreground sm:text-base">Tu resumen de {year} está listo</p>
      <Link href={"/analytics?resumen=" + year} className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">
        Ver <span aria-hidden="true" className="ml-1">→</span>
      </Link>
      <button type="button" onClick={dismiss} aria-label="Cerrar aviso del resumen del año" className="flex size-11 shrink-0 items-center justify-center rounded-full text-xl text-muted-foreground hover:bg-muted">
        <span aria-hidden="true">×</span>
      </button>
    </section>
  )
}
