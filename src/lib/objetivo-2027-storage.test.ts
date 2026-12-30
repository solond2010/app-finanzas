import { describe, expect, it } from "vitest"
import { createGoalStorage, goalCacheKey, type GoalSession } from "./objetivo-2027-storage"

function setup() {
  const env = {
    user: "u1",
    cloud: new Map<string, string>(),
    local: new Map<string, string>(),
    failRead: false,
    failWrite: false,
    writes: 0,
  }
  const session = (): GoalSession => ({ mode: "cloud", userId: env.user })
  const store = createGoalStorage({
    session: async () => session(),
    get: async () => env.failRead ? undefined : env.cloud.get(env.user) ?? null,
    set: async (_key, value) => {
      if (env.failWrite) return false
      env.writes++
      env.cloud.set(env.user, value)
      return true
    },
    readLocal: (key) => env.local.get(key) ?? null,
    writeLocal: (key, value) => { env.local.set(key, value) },
    sameUser: (id) => id === env.user,
  })
  store.setAllowed(true)
  return { env, store }
}

describe("guardado del objetivo 2027", () => {
  it("marca la ventana como mostrada y no la repite", async () => {
    const { env, store } = setup()
    await store.refresh()
    expect(await store.change({ kind: "mostrar", start: 6000 })).toBe(true)
    expect(JSON.parse(env.cloud.get("u1")!).status).toBe("mostrado")
    expect(await store.change({ kind: "mostrar", start: 6000 })).toBe(false)
    await store.change({ kind: "omitir", start: 6000 })
    expect(JSON.parse(env.cloud.get("u1")!).status).toBe("omitido")
    expect(env.local.has(goalCacheKey({ mode: "cloud", userId: "u1" }))).toBe(true)
  })

  it("relee antes de mostrar si otro dispositivo ya la mostró", async () => {
    const { env, store } = setup()
    await store.refresh()
    env.cloud.set("u1", JSON.stringify({ status: "mostrado", target: null, start: 6000 }))
    expect(await store.change({ kind: "mostrar", start: 6000 })).toBe(false)
    expect(env.writes).toBe(0)
  })

  it("no escribe si falla la lectura o el contenido está dañado", async () => {
    for (const mode of ["fallo", "dañado"]) {
      const { env, store } = setup()
      const raw = mode === "dañado" ? "{roto" : JSON.stringify({ status: "guardado", target: 15000, start: 6000 })
      env.cloud.set("u1", raw)
      env.failRead = mode === "fallo"
      await store.refresh()
      expect(store.getSnapshot().blocked).not.toBe("")
      expect(await store.change({ kind: "guardar", target: 20000, start: 0 })).toBe(false)
      expect(env.cloud.get("u1")).toBe(raw)
      expect(env.writes).toBe(0)
    }
  })

  it("bloquea el guardado si la lectura falla después de cargar", async () => {
    const { env, store } = setup()
    await store.refresh()
    env.failRead = true
    expect(await store.change({ kind: "mostrar", start: 6000 })).toBe(false)
    expect(env.writes).toBe(0)
  })

  it("conserva el objetivo al pasar a Gratis y separa usuarios", async () => {
    const { env, store } = setup()
    await store.refresh()
    expect(await store.change({ kind: "guardar", target: 15000, start: 6000 })).toBe(true)
    const saved = env.cloud.get("u1")
    store.setAllowed(false)
    expect(await store.change({ kind: "guardar", target: 20000, start: 0 })).toBe(false)
    expect(env.cloud.get("u1")).toBe(saved)

    env.user = "u2"
    env.failRead = true
    store.setAllowed(true)
    await store.refresh()
    expect(store.getSnapshot().goal).toBeNull()

    env.user = "u1"
    env.failRead = false
    await store.refresh()
    expect(store.getSnapshot().goal?.target).toBe(15000)
  })

  it("al omitir no borra un objetivo guardado desde otro dispositivo", async () => {
    const { env, store } = setup()
    await store.refresh()
    await store.change({ kind: "mostrar", start: 6000 })
    env.cloud.set("u1", JSON.stringify({ status: "guardado", target: 15000, start: 6000 }))
    await store.change({ kind: "omitir", start: 6000 })
    expect(store.getSnapshot().goal?.target).toBe(15000)
  })

  it("no da por mostrada la ventana si falla el guardado", async () => {
    const { env, store } = setup()
    await store.refresh()
    env.failWrite = true
    expect(await store.change({ kind: "mostrar", start: 6000 })).toBe(false)
    expect(store.getSnapshot().goal).toBeNull()
  })
})
