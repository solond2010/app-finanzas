import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanSyncReason, describeSyncFailure } from "./sync-failure-reason"
import { DbRequestError, dbDeleteIn, dbUpsert } from "./db-client"
import { isIgnorableClientError } from "./error-report"

describe("motivo del fallo de sincronización", () => {
  it("resume fase, código HTTP, motivo, intento y conexión", () => {
    const cause = new DbRequestError("canceling statement due to statement timeout", 500)
    const error = Object.assign(new Error("Falló la sincronización en movimientos"), { cause })
    const out = describeSyncFailure(error, { step: "movimientos", attempt: 2, online: true })
    expect(out).toBe("fase=movimientos; http=500; motivo=canceling statement due to statement timeout; intento=2; en_linea=si")
  })

  it("no guarda ids, valores de columnas, emails, importes ni números largos", () => {
    const raw = 'duplicate key value violates unique constraint "transactions_pkey" Key (id)=(3f2b8f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b) already exists; ana@correo.es pagó 1.525,25 € IBAN ES9121000418450200051332'
    const out = cleanSyncReason(raw)
    expect(out).not.toMatch(/3f2b8f0e/)
    expect(out).not.toMatch(/ana@correo/)
    expect(out).not.toMatch(/1\.525/)
    expect(out).not.toMatch(/9121000418450200051332/)
    expect(out).not.toMatch(/transactions_pkey/)
    expect(out).toContain("duplicate key value violates unique constraint")
  })

  it("recorta motivos largos", () => {
    expect(cleanSyncReason("x ".repeat(500)).length).toBeLessThanOrEqual(160)
  })

  it("un fallo de red no guarda el texto crudo (el registro lo descartaría como ruido)", () => {
    const error = Object.assign(new Error("Falló la sincronización en cuentas"), { cause: new TypeError("Failed to fetch") })
    const out = describeSyncFailure(error, { step: "cuentas", attempt: 1, online: true })
    expect(out).toContain("motivo=sin respuesta de red")
    expect(out).toContain("http=-")
    expect(isIgnorableClientError(out)).toBe(false)
  })

  it("sin conexión y sin detalle", () => {
    const out = describeSyncFailure(new Error(""), { step: null, attempt: 0, online: false })
    expect(out).toBe("fase=desconocida; http=-; motivo=sin respuesta de red; intento=1; en_linea=no")
    const online = describeSyncFailure(new Error(""), { step: null, attempt: 3, online: true })
    expect(online).toContain("motivo=sin detalle")
    expect(online).toContain("intento=3")
  })
})

describe("el cliente de datos conserva el código HTTP", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("dbUpsert y dbDeleteIn lanzan DbRequestError con el status y el mismo mensaje de siempre", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "fallo del servidor" }), { status: 502 })))
    await expect(dbUpsert("accounts", [{ id: "a" }])).rejects.toMatchObject({ message: "fallo del servidor", status: 502 })
    await expect(dbDeleteIn("budgets", ["b"])).rejects.toMatchObject({ message: "fallo del servidor", status: 502 })
    await expect(dbUpsert("accounts", [{ id: "a" }])).rejects.toBeInstanceOf(DbRequestError)
  })

  it("sin cuerpo JSON usa el mensaje por defecto", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 520 })))
    await expect(dbUpsert("accounts", [{ id: "a" }])).rejects.toMatchObject({ message: "Fallo al guardar en accounts", status: 520 })
  })
})
