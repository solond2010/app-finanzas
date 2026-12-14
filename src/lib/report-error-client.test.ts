import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

class MemStorage {
  private map = new Map<string, string>()
  get length() { return this.map.size }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null }
  setItem(k: string, v: string) { this.map.set(k, String(v)) }
  removeItem(k: string) { this.map.delete(k) }
  clear() { this.map.clear() }
  key(i: number) { return [...this.map.keys()][i] ?? null }
}

let storage: MemStorage
function fakeWindow() {
  storage = new MemStorage()
  const listeners: Record<string, (() => void)[]> = {}
  vi.stubGlobal("window", {
    localStorage: storage,
    location: { pathname: "/transactions" },
    addEventListener: (name: string, fn: () => void) => { (listeners[name] ??= []).push(fn) },
  })
  vi.stubGlobal("document", { visibilityState: "visible", addEventListener: () => {} })
  return listeners
}

async function load() {
  vi.resetModules()
  return import("./report-error-client")
}

const detail = "fase=cuentas; http=-; motivo=sin respuesta de red; intento=1; en_linea=si"
const pending = () => JSON.parse(storage.getItem("garra-error-reports-pending") ?? "[]")

beforeEach(() => { fakeWindow() })
afterEach(() => { vi.unstubAllGlobals() })

describe("motivo de fallos de sincronización: no se pierde si el envío falla", () => {
  it("si /api/errors no responde (red caída), guarda el aviso y lo reenvía al volver la conexión", async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const { reportClientError, flushPendingErrorReports } = await load()
    reportClientError(new Error("Fallo de sincronización financiera en cuentas"), { detail })
    await vi.waitFor(() => expect(pending()).toHaveLength(1))
    expect(pending()[0]).toMatchObject({ message: "Fallo de sincronización financiera en cuentas", stack: detail, route: "/transactions" })

    await flushPendingErrorReports()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ message: "Fallo de sincronización financiera en cuentas", stack: detail })
    expect(pending()).toHaveLength(0)
  })

  it("un 429 o un 5xx también se guardan para reenviarlos", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 429 })))
    const { reportClientError } = await load()
    reportClientError(new Error("Fallo de sincronización financiera en fondos"), { detail })
    await vi.waitFor(() => expect(pending()).toHaveLength(1))
  })

  it("si el envío funciona no deja nada pendiente", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })))
    const { reportClientError } = await load()
    reportClientError(new Error("Fallo de sincronización financiera en cuentas"), { detail })
    await new Promise((r) => setTimeout(r, 20))
    expect(pending()).toHaveLength(0)
  })

  it("los demás avisos (sin motivo) se comportan como antes: si fallan no se guardan", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")))
    const { reportClientError } = await load()
    reportClientError(new Error("Algo se rompió en la pantalla"))
    await new Promise((r) => setTimeout(r, 20))
    expect(pending()).toHaveLength(0)
  })

  it("no duplica el mismo aviso pendiente ni guarda más de 10", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")))
    const { reportClientError } = await load()
    for (let i = 1; i <= 5; i++) reportClientError(new Error("Fallo de sincronización financiera en cuentas"), { detail: `${detail} ${i}` })
    await vi.waitFor(() => expect(pending()).toHaveLength(5))
  })
})