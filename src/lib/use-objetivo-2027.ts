"use client"

import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { useDemo } from "./demo/context"
import { isDemoActive } from "./demo/runtime"
import { useFinance } from "./store"
import { madridDate } from "./year-summary"
import { settingsSet } from "./db-client"
import { USER_ID_COOKIE } from "./auth-mode"
import { readCookie } from "./local-owner"
import { parseOnboardingStatus, shouldShowOnboarding, ONBOARDING_SETTING_KEY } from "./onboarding"
import { usePlan } from "./billing/use-plan"
import { createGoalStorage, EMPTY_GOAL_SNAPSHOT, type GoalChange, type GoalSession, type GoalStorage } from "./objetivo-2027-storage"
import { GOAL_YEAR, annualClosing, hasRecordedMoney, totalAccounts } from "./objetivo-2027"

function currentUserCookie(): string | null {
  try { return readCookie(document.cookie, USER_ID_COOKIE) } catch { return null }
}

async function detectSession(demo: boolean): Promise<GoalSession> {
  if (demo || isDemoActive()) return { mode: "demo" }
  const res = await fetch("/api/auth/me", { cache: "no-store" })
  if (!res.ok) throw new Error("No se pudo comprobar la sesión")
  const me = await res.json() as { mode?: string; userId?: string; isAdmin?: boolean } | null
  if (me && me.mode !== "demo" && typeof me.userId === "string" && me.userId) {
    return { mode: "cloud", userId: me.userId, isAdmin: Boolean(me.isAdmin) }
  }
  throw new Error("No se pudo comprobar la sesión")
}

/** Una respuesta incompleta se trata como fallo de lectura, nunca como un ajuste vacío. */
export async function readGoalSetting(key: string): Promise<string | null | undefined> {
  try {
    const res = await fetch("/api/settings/" + encodeURIComponent(key), { cache: "no-store" })
    if (!res.ok) return undefined
    const body = await res.json() as { value?: unknown } | null
    if (!body || !Object.prototype.hasOwnProperty.call(body, "value")) return undefined
    if (body.value === null || typeof body.value === "string") return body.value
    return undefined
  } catch {
    return undefined
  }
}

let realStore: GoalStorage | null = null
let demoStore: GoalStorage | null = null

function getStore(demo: boolean): GoalStorage {
  const existing = demo ? demoStore : realStore
  if (existing) return existing
  const store = createGoalStorage({
    session: () => detectSession(demo),
    get: readGoalSetting,
    set: settingsSet,
    readLocal: (key) => {
      return window.localStorage.getItem(key)
    },
    writeLocal: (key, value) => {
      window.localStorage.setItem(key, value)
    },
    sameUser: (id) => {
      const current = currentUserCookie()
      return !current || current === id
    },
  })
  if (demo) demoStore = store
  else realStore = store

  let last = 0
  const refresh = () => {
    if (document.visibilityState !== "visible" || Date.now() - last < 1000) return
    last = Date.now()
    void store.refresh()
  }
  window.addEventListener("focus", refresh)
  window.addEventListener("online", () => { void store.refresh() })
  return store
}

const noop = () => () => {}
const server = () => EMPTY_GOAL_SNAPSHOT

export function useAnnualGoalAccess(): boolean {
  const plan = usePlan()
  return !plan.loading && (!plan.enabled || plan.entitlements.advancedAnalytics)
}

export function useAnnualGoal() {
  const demo = useDemo()
  const plan = usePlan()
  const access = !plan.loading && (!plan.enabled || plan.entitlements.advancedAnalytics)
  const { state, loading } = useFinance()
  const store = typeof window === "undefined" ? null : getStore(demo)
  const snapshot = useSyncExternalStore(store ? store.subscribe : noop, store ? store.getSnapshot : server, server)
  const [today, setToday] = useState(() => typeof window === "undefined" ? "" : madridDate())

  useEffect(() => {
    const update = () => setToday(madridDate())
    update()
    const timer = window.setInterval(update, 60_000)
    document.addEventListener("visibilitychange", update)
    window.addEventListener("focus", update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", update)
      window.removeEventListener("focus", update)
    }
  }, [])

  const active = today >= GOAL_YEAR + "-01-01"
  const enabled = access && active

  useEffect(() => {
    if (!store || plan.loading) return
    if (!enabled) {
      store.setAllowed(false)
      return
    }
    store.setAllowed(true)
    void store.refresh()
  }, [store, enabled, plan.loading])

  const data = useMemo(() => {
    const recorded = hasRecordedMoney(state.accounts, state.transactions)
    return {
      money: recorded ? totalAccounts(state.accounts) : null,
      closing: recorded && today ? annualClosing(state.accounts, state.transactions, today) : null,
      transactions: state.transactions.length,
    }
  }, [state.accounts, state.transactions, today])

  let sameUser = true
  if (!demo && typeof window !== "undefined" && snapshot.owner) {
    const cookie = currentUserCookie()
    if (cookie && cookie !== snapshot.owner) sameUser = false
  }

  const visible = enabled && sameUser
  return {
    ...snapshot,
    goal: visible ? snapshot.goal : null,
    editor: visible ? snapshot.editor : null,
    today,
    money: data.money,
    closing: data.closing,
    transactions: data.transactions,
    loading,
    demo,
    ready: visible && snapshot.loaded,
    store,
  }
}

export async function changeAnnualGoal(store: GoalStorage | null, change: GoalChange): Promise<boolean> {
  if (!store) return false
  if (change.kind === "mostrar" && typeof navigator !== "undefined" && navigator.locks) {
    return await navigator.locks.request("garra-objetivo-2027", () => store.change(change))
  }
  return store.change(change)
}

/** true si la guía de inicio sigue pendiente o no se puede comprobar. */
export async function annualGoalWaitsForOnboarding(transactions: number): Promise<boolean> {
  try {
    const session = await detectSession(false)
    if (session.mode !== "cloud") return true
    if (session.isAdmin) return false
    let local = null
    try { local = parseOnboardingStatus(localStorage.getItem("garra-onboarding:" + session.userId)) } catch { /* sin copia */ }
    if (local === "dismissed" || local === "done") return false
    const remote = await readGoalSetting(ONBOARDING_SETTING_KEY)
    if (remote === undefined) return true
    const status = parseOnboardingStatus(remote) ?? local
    return shouldShowOnboarding({ isAdmin: false, status, transactionCount: transactions })
  } catch {
    return true
  }
}
