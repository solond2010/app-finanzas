import { GOAL_SETTING_KEY, parseAnnualGoal, type AnnualGoal } from "./objetivo-2027"

export type GoalSession =
  | { mode: "cloud"; userId: string; isAdmin?: boolean }
  | { mode: "demo" }

export type GoalSnapshot = {
  owner: string | null
  goal: AnnualGoal | null
  loaded: boolean
  blocked: "" | "lectura" | "dañado"
  error: string
  editor: "inicio" | "editar" | null
}

export const EMPTY_GOAL_SNAPSHOT: GoalSnapshot = {
  owner: null, goal: null, loaded: false, blocked: "", error: "", editor: null,
}

export type ReadGoal =
  | { ok: true; goal: AnnualGoal | null }
  | { ok: false; reason: "lectura" | "dañado" }

export function decodeAnnualGoal(raw: string | null | undefined): ReadGoal {
  if (raw === undefined) return { ok: false, reason: "lectura" }
  if (raw === null) return { ok: true, goal: null }
  const goal = parseAnnualGoal(raw)
  return goal ? { ok: true, goal } : { ok: false, reason: "dañado" }
}

export interface GoalStorageDeps {
  session: () => Promise<GoalSession>
  get: (key: string) => Promise<string | null | undefined>
  set: (key: string, value: string) => Promise<boolean>
  readLocal: (key: string) => string | null
  writeLocal: (key: string, value: string) => void
  sameUser: (userId: string) => boolean
}

export const goalCacheKey = (session: GoalSession) =>
  session.mode === "demo" ? "garra_demo_" + GOAL_SETTING_KEY : "garra_" + GOAL_SETTING_KEY + "_" + session.userId

const ownerOf = (s: GoalSession) => s.mode === "demo" ? "demo" : s.userId

export type GoalChange =
  | { kind: "mostrar"; start: number | null }
  | { kind: "omitir"; start: number | null }
  | { kind: "guardar"; target: number; start: number | null };

export function createGoalStorage(deps: GoalStorageDeps) {
  let snapshot = EMPTY_GOAL_SNAPSHOT
  let allowed = false
  let queue: Promise<unknown> = Promise.resolve()
  const listeners = new Set<() => void>()

  const emit = (next: Partial<GoalSnapshot>) => {
    snapshot = { ...snapshot, ...next }
    listeners.forEach((l) => l())
  }

  const cache = (session: GoalSession, goal: AnnualGoal | null) => {
    if (session.mode === "demo" || goal === null) return
    try { deps.writeLocal(goalCacheKey(session), JSON.stringify(goal)) } catch { /* la copia local es opcional */ }
  }

  const read = async (): Promise<{ session: GoalSession | null; result: ReadGoal }> => {
    let session: GoalSession | null = null
    try {
      session = await deps.session()
      if (session.mode === "cloud" && !deps.sameUser(session.userId)) throw new Error("La cuenta ha cambiado")
      const owner = ownerOf(session)
      if (snapshot.owner !== null && snapshot.owner !== owner) {
        emit({ ...EMPTY_GOAL_SNAPSHOT })
      }
      const raw = session.mode === "demo"
        ? deps.readLocal(goalCacheKey(session))
        : await deps.get(GOAL_SETTING_KEY)
      if (session.mode === "cloud" && !deps.sameUser(session.userId)) throw new Error("La cuenta ha cambiado")
      const result = decodeAnnualGoal(raw)
      if (!result.ok) {
        let cached: AnnualGoal | null = null
        if (session.mode === "cloud") {
          try { cached = parseAnnualGoal(deps.readLocal(goalCacheKey(session))) } catch { /* sin copia */ }
        }
        emit({ owner, loaded: true, blocked: result.reason, goal: result.reason === "lectura" ? (snapshot.goal ?? cached) : null })
        return { session, result }
      }
      cache(session, result.goal)
      emit({ owner, loaded: true, blocked: "", goal: result.goal })
      return { session, result }
    } catch {
      let cached: AnnualGoal | null = null
      if (session?.mode === "cloud") {
        try { cached = parseAnnualGoal(deps.readLocal(goalCacheKey(session))) } catch { /* sin copia */ }
      }
      emit({ owner: session ? ownerOf(session) : null, loaded: true, blocked: "lectura", goal: cached })
      return { session, result: { ok: false, reason: "lectura" } }
    }
  }

  const serial = <T,>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn)
    queue = run.catch(() => undefined)
    return run
  }

  const refresh = () => serial(async () => {
    if (!allowed) return
    await read()
  })

  const change = (input: GoalChange): Promise<boolean> => serial(async () => {
    if (!allowed || !snapshot.loaded || snapshot.blocked) return false
    const expectedOwner = snapshot.owner
    const { session, result } = await read()
    if (!allowed || !session || !result.ok || ownerOf(session) !== expectedOwner) {
      emit({ error: "No se pudo comprobar tu objetivo guardado. No se ha cambiado nada." })
      return false
    }
    const prev = result.goal

    if (input.kind === "mostrar") {
      if (prev !== null) return false
      // La copia de este usuario evita repetirla si este dispositivo ya la mostró.
      try {
        if (parseAnnualGoal(deps.readLocal(goalCacheKey(session)))) return false
      } catch { /* la lectura remota es la principal */ }
    }
    if (input.kind === "omitir" && prev?.target != null) {
      emit({ error: "" })
      return true
    }

    const next: AnnualGoal = input.kind === "guardar"
      ? { status: "guardado", target: input.target, start: prev?.start ?? input.start }
      : input.kind === "omitir"
        ? { status: "omitido", target: null, start: prev?.start ?? input.start }
        : { status: "mostrado", target: null, start: input.start }

    try {
      const value = JSON.stringify(next)
      if (session.mode === "demo") {
        deps.writeLocal(goalCacheKey(session), value)
      } else {
        if (!deps.sameUser(session.userId)) throw new Error("La cuenta ha cambiado")
        if (!await deps.set(GOAL_SETTING_KEY, value)) throw new Error("No se pudo guardar")
        cache(session, next)
      }
      emit({ goal: next, error: "" })
      return true
    } catch {
      emit({ error: "No se pudo guardar el objetivo. Inténtalo de nuevo." })
      return false
    }
  })

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    refresh,
    change,
    setAllowed: (value: boolean) => {
      allowed = value
      if (!value && snapshot.editor) emit({ editor: null })
    },
    setEditor: (editor: GoalSnapshot["editor"]) => emit({ editor, ...(editor ? { error: "" } : {}) }),
  }
}

export type GoalStorage = ReturnType<typeof createGoalStorage>
