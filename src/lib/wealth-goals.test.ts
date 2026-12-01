import { describe, expect, it } from "vitest"
import {
  goalProgress,
  parseGoalRows,
  suggestedGoalAmounts,
  cleanGoalName,
  type WealthGoal,
  legacySeededWealthGoals,
  excludeLegacySeededStaircase,
  excludeLegacySeededStaircaseRows,
  visibleProjectionGoals,
  parseEuroInput,
} from "./wealth-goals"
import { upcomingMilestones, milestoneStepFor } from "./wealth-milestones"

// Escalera fija anterior (la que se guarda a Moha en la migración).
function ladder(): WealthGoal[] {
  return legacySeededWealthGoals()
}

describe("goalProgress", () => {
  it("con la escalera guardada da lo mismo que los hitos fijos de antes", () => {
    for (const value of [0, 1200, 2500, 7499, 24999, 25000, 61234.5, 99999, 180000, 420000, 999999, 1000000, 1750000]) {
      const p = goalProgress(ladder(), value)
      expect(p.upcoming.map((g) => g.amount)).toEqual(upcomingMilestones(value, 3))
      const step = milestoneStepFor(Math.max(value, 0))
      const oldPrevious = Math.max(upcomingMilestones(value, 1)[0] - step, 0)
      const oldProgress = Math.max(0, Math.min(((value - oldPrevious) / step) * 100, 100))
      expect(p.previousAmount).toBe(oldPrevious)
      expect(p.progress).toBeCloseTo(oldProgress, 6)
    }
  })

  it("sin objetivos no hay siguiente ni progreso", () => {
    const p = goalProgress([], 5000)
    expect(p.next).toBeNull()
    expect(p.upcoming).toEqual([])
    expect(p.allDone).toBe(false)
  })

  it("objetivos propios desordenados y todos conseguidos", () => {
    const goals = [{ id: "b", amount: 10000, name: "Coche" }, { id: "a", amount: 3000, name: null }]
    expect(goalProgress(goals, 4000).next?.name).toBe("Coche")
    expect(goalProgress(goals, 4000).progress).toBeCloseTo(((4000 - 3000) / 7000) * 100)
    const done = goalProgress(goals, 20000)
    expect(done.allDone).toBe(true)
    expect(done.next).toBeNull()
    expect(done.trail.map((g) => g.id)).toEqual(["b"])
  })
})

describe("parseGoalRows / cleanGoalName / suggestedGoalAmounts", () => {
  it("convierte numeric en número, descarta filas malas y ordena", () => {
    expect(parseGoalRows([{ id: "x", amount: "5000.00", name: "  Piso  " }, { id: "y", amount: -1 }, { id: 3, amount: 1 }, { id: "z", amount: 1000, name: "" }]))
      .toEqual([{ id: "z", amount: 1000, name: null }, { id: "x", amount: 5000, name: "Piso" }])
  })
  it("recorta nombres largos", () => {
    expect(cleanGoalName("a".repeat(60))).toHaveLength(40)
  })
  it("sugiere los siguientes escalones según el patrimonio", () => {
    expect(suggestedGoalAmounts(0)).toEqual([2500, 5000, 7500, 10000, 12500])
    expect(suggestedGoalAmounts(26000, 2)).toEqual([30000, 35000])
  })
})

describe("parseEuroInput", () => {
  it("entiende importes escritos a la española", () => {
    expect(parseEuroInput("2.500")).toBe(2500)
    expect(parseEuroInput("2500")).toBe(2500)
    expect(parseEuroInput("2.500,50 €")).toBe(2500.5)
    expect(parseEuroInput("1500,5")).toBe(1500.5)
    expect(parseEuroInput("1.000.000")).toBe(1000000)
    expect(parseEuroInput("2.5")).toBe(2.5)
    expect(parseEuroInput("0")).toBeNull()
    expect(parseEuroInput("abc")).toBeNull()
    expect(parseEuroInput("")).toBeNull()
  })
})

describe("excludeLegacySeededStaircase", () => {
  it("quita las 70 de la siembra y deja una meta propia", () => {
    const own = { id: "mía", amount: 8000, name: "Viaje" }
    expect(excludeLegacySeededStaircase([...ladder(), own])).toEqual([own])
  })

  it("no toca las 5 sugerencias ni una meta suelta con id de escalón", () => {
    const suggested = suggestedGoalAmounts(5981.86, 5).map((amount) => ({ id: `obj_${amount}`, amount, name: null }))
    expect(suggested).toHaveLength(5)
    expect(excludeLegacySeededStaircase(suggested)).toEqual(suggested)
    const single = [{ id: "obj_2500", amount: 2500, name: null }]
    expect(excludeLegacySeededStaircase(single)).toEqual(single)
  })

  it("no quita la escalera si las 70 tienen nombre", () => {
    const named = ladder().map((goal) => ({ ...goal, name: "Meta" }))
    expect(excludeLegacySeededStaircase(named)).toEqual(named)
  })

  it("en filas crudas del API también descarta la siembra completa", () => {
    const rows = ladder().map((goal) => ({ id: goal.id, amount: `${goal.amount}.00`, name: null }))
    expect(excludeLegacySeededStaircaseRows(rows)).toEqual([])
    expect(excludeLegacySeededStaircaseRows(rows.slice(0, 5))).toHaveLength(5)
  })
})

describe("visibleProjectionGoals", () => {
  it("enseña la última conseguida y las 3 siguientes, y cuenta el resto", () => {
    const view = visibleProjectionGoals(ladder(), 5981.86, 3)
    expect(view.lastAchieved?.amount).toBe(5000)
    expect(view.upcoming.map((goal) => goal.amount)).toEqual([7500, 10000, 12500])
    expect(view.visible.map((goal) => goal.amount)).toEqual([5000, 7500, 10000, 12500])
    expect(view.hiddenCount).toBe(66)
  })

  it("sin metas conseguidas enseña solo las 3 próximas", () => {
    const goals = suggestedGoalAmounts(0, 5).map((amount) => ({ id: `obj_${amount}`, amount, name: null }))
    const view = visibleProjectionGoals(goals, 0, 3)
    expect(view.lastAchieved).toBeNull()
    expect(view.visible.map((goal) => goal.amount)).toEqual([2500, 5000, 7500])
    expect(view.hiddenCount).toBe(2)
  })

  it("si no hay metas, la lista queda vacía", () => {
    const view = visibleProjectionGoals([], 5981.86)
    expect(view.visible).toEqual([])
    expect(view.hiddenCount).toBe(0)
  })
})
