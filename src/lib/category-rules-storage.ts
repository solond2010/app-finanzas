// Persistencia de las reglas automáticas. Solo escribe cuando el usuario
// cambia una regla: leer, iniciar sesión o bajar de plan nunca modifica nada.
import { loadRules, parseRules, RULES_SETTING_KEY, serializeRules, type CategoryRule } from "./category-rules"

export type RulesSession =
  | { mode: "cloud"; userId: string }
  | { mode: "local" }

export interface RulesSnapshot {
  rules: CategoryRule[]
  loaded: boolean
  error: string
  readFailed: boolean
}

export interface RulesStorageDeps {
  session: () => Promise<RulesSession>
  get: (key: string) => Promise<string | null | undefined>
  set: (key: string, value: string) => Promise<boolean>
  readLocal: () => CategoryRule[]
  writeLocal: (rules: CategoryRule[]) => void
  readCache?: (userId: string) => CategoryRule[]
  writeCache?: (userId: string, rules: CategoryRule[]) => void
  /** Comprueba que la cuenta del navegador no ha cambiado antes de escribir. */
  sameUser?: (userId: string) => boolean
}

export type RulesChange = CategoryRule[] | ((prev: CategoryRule[]) => CategoryRule[])

export const EMPTY_RULES_SNAPSHOT: RulesSnapshot = { rules: [], loaded: false, error: "", readFailed: false }

export function createRulesStorage(deps: RulesStorageDeps) {
  let snapshot: RulesSnapshot = EMPTY_RULES_SNAPSHOT
  let confirmed: CategoryRule[] = []
  let session: RulesSession | null = null
  let writable = true
  let pending = 0
  let version = 0
  let generation = 0
  let queue: Promise<void> = Promise.resolve()
  let initial: Promise<void> | null = null
  const listeners = new Set<() => void>()

  const emit = (next: Partial<RulesSnapshot>) => {
    snapshot = { ...snapshot, ...next }
    listeners.forEach((l) => l())
  }

  const refresh = async () => {
    if (pending > 0) return
    const current = ++version
    let who: RulesSession
    try { who = await deps.session() } catch { who = { mode: "local" } }
    if (current !== version) return

    const changedUser = session !== null && (session.mode !== who.mode || (session.mode === "cloud" && who.mode === "cloud" && session.userId !== who.userId))
    session = who
    if (changedUser) {
      confirmed = []
      emit({ rules: [], loaded: false, error: "", readFailed: false })
    }

    if (who.mode === "local") {
      let local: CategoryRule[] = []
      try { local = deps.readLocal() } catch { local = [] }
      confirmed = local
      emit({ rules: local, loaded: true, error: "", readFailed: false })
      return
    }

    let remote: string | null | undefined
    try { remote = await deps.get(RULES_SETTING_KEY) } catch { remote = undefined }
    if (current !== version || pending > 0) return
    if (remote === undefined) {
      let cached = changedUser ? [] : confirmed
      if (!snapshot.loaded || changedUser) {
        try { cached = deps.readCache?.(who.userId) ?? [] } catch { cached = [] }
      }
      confirmed = cached
      emit({ rules: cached, loaded: true, readFailed: true, error: "No se pudieron cargar tus reglas guardadas. Inténtalo de nuevo." })
      return
    }
    confirmed = parseRules(remote)
    try { deps.writeCache?.(who.userId, confirmed) } catch { /* la copia local es opcional */ }
    emit({ rules: confirmed, loaded: true, readFailed: false, error: "" })
  }

  const update = (change: RulesChange, canWrite = true): Promise<boolean> => {
    if (!canWrite || !writable || !snapshot.loaded || !session || snapshot.readFailed) return Promise.resolve(false)
    const next = typeof change === "function" ? change(snapshot.rules) : change
    if (next === snapshot.rules) return Promise.resolve(true)
    const who = session

    if (who.mode === "local") {
      version++
      confirmed = next
      try { deps.writeLocal(next) } catch { /* sigue en memoria */ }
      emit({ rules: next, error: "" })
      return Promise.resolve(true)
    }

    version++
    pending++
    emit({ rules: next, error: "" })
    const mine = generation
    const value = serializeRules(next)
    const result = queue.then(async () => {
      try {
        if (mine !== generation) return false
        if (!writable) {
          generation++
          emit({ rules: confirmed, error: "" })
          return false
        }
        if (deps.sameUser && !deps.sameUser(who.userId)) throw new Error("La cuenta ha cambiado")
        const ok = await deps.set(RULES_SETTING_KEY, value)
        if (!ok) throw new Error("No se pudo guardar")
        confirmed = next
        try { deps.writeCache?.(who.userId, next) } catch { /* la copia local es opcional */ }
        return true
      } catch {
        generation++
        emit({ rules: confirmed, error: "No se pudo guardar el cambio. Tus reglas anteriores siguen guardadas." })
        return false
      } finally {
        pending--
      }
    })
    queue = result.then(() => undefined, () => undefined)
    return result
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    init: () => {
      if (!initial) initial = refresh()
      return initial
    },
    refresh,
    update,
    /** Al bajar a Gratis solo se impiden cambios nuevos; lo guardado se conserva. */
    setWritable: (allowed: boolean) => {
      writable = allowed
    },
    isLocal: () => session?.mode === "local",
  }
}

export type RulesStorage = ReturnType<typeof createRulesStorage>

export function readLocalRules(demo: boolean): CategoryRule[] {
  return loadRules(demo)
}
