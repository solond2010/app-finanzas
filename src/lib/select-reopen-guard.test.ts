import { describe, expect, it } from "vitest"
import { SELECT_REOPEN_GUARD_MS, shouldIgnoreSelectReopen } from "./select-reopen-guard"

describe("shouldIgnoreSelectReopen", () => {
  it("no bloquea si aún no se ha elegido nada", () => {
    expect(shouldIgnoreSelectReopen(0, 1_000)).toBe(false)
  })

  it("bloquea un reopen inmediato tras elegir (clic fantasma táctil)", () => {
    const selectedAt = 10_000
    expect(shouldIgnoreSelectReopen(selectedAt, selectedAt)).toBe(true)
    expect(shouldIgnoreSelectReopen(selectedAt, selectedAt + SELECT_REOPEN_GUARD_MS - 1)).toBe(true)
  })

  it("permite volver a abrir cuando ya ha pasado la ventana", () => {
    const selectedAt = 10_000
    expect(shouldIgnoreSelectReopen(selectedAt, selectedAt + SELECT_REOPEN_GUARD_MS)).toBe(false)
    expect(shouldIgnoreSelectReopen(selectedAt, selectedAt + SELECT_REOPEN_GUARD_MS + 1)).toBe(false)
  })
})
