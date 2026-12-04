"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { madridMonthKey } from "@/lib/dashboard-banners"
import {
  addDismissedInsight,
  importantTodayStorageKey,
  isInsightDismissed,
  parseDismissedInsights,
  pruneDismissedInsights,
  serializeDismissedInsights,
  type DismissedInsight,
} from "@/lib/important-today-dismiss"
import { useMe } from "@/lib/use-me"

/**
 * Descartes de «Lo importante hoy» en el navegador (localStorage), por usuario.
 * Se leen tras montar para no descuadrar la hidratación. Sin llamadas nuevas a la nube.
 */
export function useDismissedImportantToday<T extends { key: string }>(items: T[]) {
  const { me, loaded } = useMe()
  const userId = me?.userId ?? "local"
  const [entries, setEntries] = useState<DismissedInsight[]>([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!loaded) return
    let stored: DismissedInsight[] = []
    try { stored = parseDismissedInsights(localStorage.getItem(importantTodayStorageKey(userId))) } catch { /* sin almacenamiento local */ }
    const currentMonth = madridMonthKey()
    const pruned = pruneDismissedInsights(stored, currentMonth)
    if (pruned.length !== stored.length) {
      try { localStorage.setItem(importantTodayStorageKey(userId), serializeDismissedInsights(pruned)) } catch { /* no se pudo recortar */ }
    }
    setEntries(pruned)
    setReady(true)
  }, [loaded, userId])

  const dismiss = useCallback((id: string) => {
    const currentMonth = madridMonthKey()
    setEntries((prev) => {
      const next = pruneDismissedInsights(addDismissedInsight(prev, id, currentMonth), currentMonth)
      try { localStorage.setItem(importantTodayStorageKey(userId), serializeDismissedInsights(next)) } catch { /* se mantiene en memoria */ }
      return next
    })
  }, [userId])

  const visible = useMemo(
    () => (ready ? items.filter((item) => !isInsightDismissed(entries, item.key)) : []),
    [ready, items, entries],
  )

  return { visible, dismiss, ready }
}
