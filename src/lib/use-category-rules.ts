"use client"

import { useCallback, useEffect, useSyncExternalStore } from "react"
import { parseRules, RULES_SETTING_KEY, RULES_STORAGE_KEY, saveRules } from "./category-rules"
import { createRulesStorage, EMPTY_RULES_SNAPSHOT, readLocalRules, type RulesChange, type RulesSession, type RulesStorage } from "./category-rules-storage"
import { useDemo } from "./demo/context"
import { isDemoActive } from "./demo/runtime"
import { settingsGet, settingsSet } from "./db-client"
import { USER_ID_COOKIE } from "./auth-mode"
import { readCookie } from "./local-owner"

const cacheKey = (userId: string) => `garra_${RULES_SETTING_KEY}_${userId}`

function cookieUser(): string | null {
  try { return readCookie(document.cookie, USER_ID_COOKIE) } catch { return null }
}

async function detectSession(demo: boolean): Promise<RulesSession> {
  if (demo || isDemoActive()) return { mode: "local" }
  const known = cookieUser()
  try {
    const res = await fetch("/api/auth/me", { cache: "no-store" })
    if (res.status === 401 || res.status === 403) return { mode: "local" }
    if (!res.ok) throw new Error("No se pudo comprobar la sesión")
    const me = await res.json() as { mode?: string; userId?: string } | null
    if (me && me.mode !== "demo" && typeof me.userId === "string" && me.userId) return { mode: "cloud", userId: me.userId }
    return { mode: "local" }
  } catch {
    // Sin conexión: si este navegador tiene una cuenta iniciada, se usa su
    // copia local y no se mezcla con las reglas de quien no tiene sesión.
    return known ? { mode: "cloud", userId: known } : { mode: "local" }
  }
}

let cloudStore: RulesStorage | null = null
let demoStore: RulesStorage | null = null

function getStore(demo: boolean): RulesStorage {
  const existing = demo ? demoStore : cloudStore
  if (existing) return existing
  let memory: ReturnType<typeof readLocalRules> | null = null
  const store = createRulesStorage({
    session: () => detectSession(demo),
    get: settingsGet,
    set: settingsSet,
    readLocal: () => {
      try {
        window.localStorage.getItem(RULES_STORAGE_KEY)
      } catch {
        if (memory) return memory
      }
      return readLocalRules(demo)
    },
    writeLocal: (rules) => { memory = rules; saveRules(rules) },
    readCache: (userId) => {
      try { return parseRules(window.localStorage.getItem(cacheKey(userId))) } catch { return [] }
    },
    writeCache: (userId, rules) => {
      try { window.localStorage.setItem(cacheKey(userId), JSON.stringify(rules)) } catch { /* opcional */ }
    },
    sameUser: (userId) => {
      const current = cookieUser()
      return !current || current === userId
    },
  })
  if (demo) demoStore = store
  else cloudStore = store

  let lastRefresh = Date.now()
  const refresh = () => {
    if (document.visibilityState !== "visible" || Date.now() - lastRefresh < 1000) return
    lastRefresh = Date.now()
    void store.refresh()
  }
  window.addEventListener("focus", refresh)
  window.addEventListener("online", () => { void store.refresh() })
  window.addEventListener("storage", (e) => { if (store.isLocal() && (e.key === RULES_STORAGE_KEY || e.key === null)) void store.refresh() })
  return store
}

const noopSubscribe = () => () => {}
const serverSnapshot = () => EMPTY_RULES_SNAPSHOT

/** Reglas compartidas por todas las pantallas. Con sesión se sincronizan con la nube. */
export function useCategoryRules(permission?: boolean) {
  const demo = useDemo()
  const store = typeof window === "undefined" ? null : getStore(demo)
  const snapshot = useSyncExternalStore(store ? store.subscribe : noopSubscribe, store ? store.getSnapshot : serverSnapshot, serverSnapshot)

  useEffect(() => {
    if (store) void store.init()
  }, [store])

  useEffect(() => {
    if (store && permission !== undefined) store.setWritable(permission)
  }, [store, permission])

  const update = useCallback((next: RulesChange, canWrite = true) => {
    if (!store) return Promise.resolve(false)
    return store.update(next, canWrite && permission !== false)
  }, [store, permission])

  const retry = useCallback(() => { if (store) void store.refresh() }, [store])

  return { rules: snapshot.rules, update, loaded: snapshot.loaded, error: snapshot.error, readFailed: snapshot.readFailed, retry }
}

/** Carga las reglas una vez al entrar en la app. */
export function CategoryRulesLoader() {
  useCategoryRules()
  return null
}
