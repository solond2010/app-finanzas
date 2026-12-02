import { describe, expect, it } from "vitest"
import { fundAccountIds, sinkingFundAfterRemovingAccount } from "./sinking-fund"
import type { SinkingFund } from "./store"

const fund = (o: Partial<SinkingFund> = {}): SinkingFund => ({
  id: "sf1",
  nombre: "Meta",
  cantidad_objetivo: 1000,
  fecha_limite: "2027-01-01",
  ahorrado_actual: 100,
  cuenta_id: "acc1",
  ...o,
})

describe("fundAccountIds", () => {
  it("usa solo cuenta_id si no hay lista (metas actuales)", () => {
    expect(fundAccountIds(fund())).toEqual(["acc1"])
  })

  it("usa cuenta_ids cuando hay varias", () => {
    expect(fundAccountIds(fund({ cuenta_id: "acc1", cuenta_ids: ["acc1", "acc2"] }))).toEqual(["acc1", "acc2"])
  })

  it("si la lista está vacía, sigue con cuenta_id", () => {
    expect(fundAccountIds(fund({ cuenta_ids: [] }))).toEqual(["acc1"])
  })
})

describe("sinkingFundAfterRemovingAccount", () => {
  it("elimina la meta si solo tenía esa cuenta", () => {
    expect(sinkingFundAfterRemovingAccount(fund(), "acc1")).toBeNull()
  })

  it("no toca una meta de otra cuenta", () => {
    const f = fund()
    expect(sinkingFundAfterRemovingAccount(f, "acc99")).toBe(f)
  })

  it("si había varias, quita la cuenta y deja la meta", () => {
    const next = sinkingFundAfterRemovingAccount(fund({ cuenta_id: "acc1", cuenta_ids: ["acc1", "acc2", "acc3"] }), "acc2")
    expect(next?.cuenta_id).toBe("acc1")
    expect(next?.cuenta_ids).toEqual(["acc1", "acc3"])
  })

  it("si se borra la cuenta principal y quedan otras, pasa el principal a la siguiente", () => {
    const next = sinkingFundAfterRemovingAccount(fund({ cuenta_id: "acc1", cuenta_ids: ["acc1", "acc2"] }), "acc1")
    expect(next?.cuenta_id).toBe("acc2")
    expect(next?.cuenta_ids).toEqual([])
  })
})
