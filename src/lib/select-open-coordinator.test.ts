import { describe, expect, it } from "vitest"
import { closeAllSelects, closeOtherSelects, openSelectCount, registerOpenSelect } from "./select-open-coordinator"

describe("select-open-coordinator", () => {
  it("al abrir uno, cierra los demás", () => {
    const closed: string[] = []
    const a = () => { closed.push("a") }
    const b = () => { closed.push("b") }
    const offA = registerOpenSelect(a)
    const offB = registerOpenSelect(b)
    closeOtherSelects(b)
    expect(closed).toEqual(["a"])
    offA()
    offB()
    expect(openSelectCount()).toBe(0)
  })

  it("Escape cierra todos los abiertos", () => {
    const closed: string[] = []
    const a = () => { closed.push("a") }
    const b = () => { closed.push("b") }
    const offA = registerOpenSelect(a)
    const offB = registerOpenSelect(b)
    closeAllSelects()
    expect(closed.sort()).toEqual(["a", "b"])
    offA()
    offB()
  })
})
