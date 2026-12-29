import { describe, expect, it, vi } from "vitest"
import { DEMO_RULES, moveRule, parseRules, RULES_SETTING_KEY, serializeRules, type CategoryRule } from "./category-rules"
import { createRulesStorage, type RulesSession } from "./category-rules-storage"

const sample: CategoryRule[] = DEMO_RULES.map((r) => ({ ...r }))

function setup(initial: string | null = null, mode: RulesSession = { mode: "cloud", userId: "usuario-a" }) {
  const cloud = new Map<string, string>()
  if (initial !== null) cloud.set(`usuario-a:${RULES_SETTING_KEY}`, initial)
  let session = mode
  let local: CategoryRule[] = []
  const deps = {
    session: vi.fn(async () => session),
    get: vi.fn(async (key: string): Promise<string | null | undefined> => {
      const user = session.mode === "cloud" ? session.userId : ""
      return cloud.get(`${user}:${key}`) ?? null
    }),
    set: vi.fn(async (key: string, value: string) => {
      const user = session.mode === "cloud" ? session.userId : ""
      cloud.set(`${user}:${key}`, value)
      return true
    }),
    readLocal: vi.fn(() => local),
    writeLocal: vi.fn((rules: CategoryRule[]) => { local = rules }),
  }
  return {
    cloud, deps, store: createRulesStorage(deps),
    setSession: (s: RulesSession) => { session = s },
    stored: () => cloud.get(`usuario-a:${RULES_SETTING_KEY}`),
  }
}

describe("guardado de category_rules en settings", () => {
  it("convierte las reglas a texto y las recupera en el mismo orden", () => {
    const raw = serializeRules(sample)
    expect(JSON.parse(raw)).toEqual(sample)
    expect(parseRules(raw)).toEqual(sample)
    expect(RULES_SETTING_KEY).toBe("category_rules")
  })

  it.each([null, undefined, "", "   ", "{dañado", "null", "42", "\"texto\"", "{}", "[null, 1, {}]"])("si el contenido está vacío o dañado (%s), devuelve una lista vacía sin sobrescribir", async (raw) => {
    const t = setup(raw ?? null)
    t.deps.get.mockResolvedValueOnce(raw)
    await t.store.init()
    expect(t.store.getSnapshot().rules).toEqual([])
    expect(t.store.getSnapshot().loaded).toBe(true)
    expect(t.deps.set).not.toHaveBeenCalled()
  })

  it("guarda al crear, editar, desactivar, reordenar y borrar", async () => {
    const t = setup()
    await t.store.init()
    expect(t.deps.set).not.toHaveBeenCalled()

    expect(await t.store.update(sample)).toBe(true)
    expect(t.deps.set).toHaveBeenLastCalledWith("category_rules", serializeRules(sample))

    await t.store.update((prev) => prev.map((r, i) => i === 0 ? { ...r, contains: "LIDL" } : r))
    expect(parseRules(t.stored())[0].contains).toBe("LIDL")

    await t.store.update((prev) => prev.map((r, i) => i === 0 ? { ...r, enabled: false } : r))
    expect(parseRules(t.stored())[0].enabled).toBe(false)

    await t.store.update((prev) => moveRule(prev, prev[1].id, -1))
    expect(parseRules(t.stored())[0].contains).toBe("NETFLIX")

    await t.store.update((prev) => prev.filter((r) => r.contains !== "NETFLIX"))
    expect(parseRules(t.stored()).map((r) => r.contains)).not.toContain("NETFLIX")
    expect(t.deps.writeLocal).not.toHaveBeenCalled()
  })

  it("carga en otro dispositivo las mismas reglas, separadas por usuario", async () => {
    const t = setup(serializeRules(sample))
    const otherDevice = createRulesStorage(t.deps)
    await otherDevice.init()
    expect(otherDevice.getSnapshot().rules).toEqual(sample)

    t.setSession({ mode: "cloud", userId: "usuario-b" })
    await otherDevice.refresh()
    expect(otherDevice.getSnapshot().rules).toEqual([])
    expect(t.stored()).toBe(serializeRules(sample))
  })

  it("en demo o sin sesión usa solo el almacenamiento local", async () => {
    const t = setup(serializeRules(sample), { mode: "local" })
    await t.store.init()
    expect(t.store.getSnapshot().rules).toEqual([])
    await t.store.update([sample[0]])
    expect(t.deps.writeLocal).toHaveBeenCalledWith([sample[0]])
    await t.store.refresh()
    expect(t.store.getSnapshot().rules).toEqual([sample[0]])
    expect(t.deps.get).not.toHaveBeenCalled()
    expect(t.deps.set).not.toHaveBeenCalled()
  })

  it("al bajar de Pro a Gratis conserva las reglas y no las sobrescribe", async () => {
    const t = setup(serializeRules(sample))
    await t.store.init()
    t.store.setWritable(false)
    await t.store.refresh()
    expect(await t.store.update([])).toBe(false)
    expect(await t.store.update([sample[0]], false)).toBe(false)
    expect(t.deps.set).not.toHaveBeenCalled()
    expect(t.stored()).toBe(serializeRules(sample))
    expect(t.store.getSnapshot().rules).toEqual(sample)

    const freeOnNewDevice = createRulesStorage(t.deps)
    freeOnNewDevice.setWritable(false)
    await freeOnNewDevice.init()
    expect(freeOnNewDevice.getSnapshot().rules).toEqual(sample)
    expect(t.deps.set).not.toHaveBeenCalled()

    t.store.setWritable(true)
    expect(await t.store.update(sample.slice(1))).toBe(true)
  })

  it("si no puede leer la nube, no permite sobrescribirla y permite reintentar", async () => {
    const t = setup(serializeRules(sample))
    t.deps.get.mockResolvedValueOnce(undefined)
    await t.store.init()
    expect(t.store.getSnapshot().readFailed).toBe(true)
    expect(await t.store.update([])).toBe(false)
    expect(t.deps.set).not.toHaveBeenCalled()
    await t.store.refresh()
    expect(t.store.getSnapshot().rules).toEqual(sample)
    expect(t.store.getSnapshot().readFailed).toBe(false)
  })

  it("si falla el guardado, recupera las reglas anteriores", async () => {
    const t = setup(serializeRules(sample))
    await t.store.init()
    t.deps.set.mockResolvedValueOnce(false)
    const first = t.store.update([])
    const second = t.store.update([sample[0]])
    expect(await first).toBe(false)
    expect(await second).toBe(false)
    expect(t.store.getSnapshot().rules).toEqual(sample)
    expect(t.store.getSnapshot().error).toMatch(/No se pudo guardar/)
    expect(t.stored()).toBe(serializeRules(sample))
  })

  it("guarda en orden los cambios rápidos", async () => {
    const t = setup()
    await t.store.init()
    await Promise.all([t.store.update([sample[0]]), t.store.update((prev) => [...prev, sample[1]])])
    expect(parseRules(t.stored())).toEqual(sample.slice(0, 2))
  })

  it("sobrevive a fallos del almacenamiento local", async () => {
    const t = setup(null, { mode: "local" })
    t.deps.readLocal.mockImplementation(() => { throw new Error("sin acceso") })
    t.deps.writeLocal.mockImplementation(() => { throw new Error("sin acceso") })
    await t.store.init()
    expect(t.store.getSnapshot().rules).toEqual([])
    expect(await t.store.update([sample[0]])).toBe(true)
    expect(t.store.getSnapshot().rules).toEqual([sample[0]])
  })
})
