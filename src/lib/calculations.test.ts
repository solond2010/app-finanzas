import { describe, it, expect } from "vitest"
import type { Account, SinkingFund, Transaction } from "./store"
import {
  isTransfer,
  hasTransferPair,
  countsTowardCashFlow,
  getSavingsRate,
  getMonthTotalsByString,
  getAccountsAtMonth,
  getNetWorthAtMonth,
  getCategoryBreakdown,
  getUpcomingRecurring,
  isRecurringPaidThisMonth,
  showRecurringAsPaidThisMonth,
  calculateMonthlySaving,
  accountGoal,
  fundCurrentAmount,
  getCategoryInsights,
  getFinancialScore,
  getEmergencyCushionStatus,
  suggestEmergencyTransfer,
  extractMonthlyPatrimonioControl,
  buildMonthlyPatrimonioControl,
  getPatrimonioMensualKpis,
  buildPreciseNetWorthHistory,
  buildPreciseNetWorthHistoryMonthly,
  buildNetWorthHistoryToday,
  buildNetWorthHistoryDaily,
  findObservedNetWorthPeak,
  hasSyntheticOpeningBalanceResidual,
} from "./calculations"
import { getNetWorthChartDomain } from "./chart-scale"

function account(overrides: Partial<Account> = {}): Account {
  return {
    id: "acc_1",
    nombre: "Cuenta",
    tipo: "ahorro",
    banco: "",
    saldo: 1000,
    currency: "EUR",
    objetivo: null,
    limite_mensual: null,
    color: "#000",
    ...overrides,
  }
}

function fund(overrides: Partial<SinkingFund> = {}): SinkingFund {
  return {
    id: "fund_1",
    nombre: "Meta",
    cantidad_objetivo: 500,
    fecha_limite: "2027-01-01",
    ahorrado_actual: 100,
    cuenta_id: "acc_1",
    ...overrides,
  }
}

function tx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "tx_1",
    cuenta_id: "acc_1",
    monto: 100,
    fecha: "2026-06-15",
    tipo: "gasto",
    categoria: "Otros",
    es_necesidad: true,
    descripcion: "",
    tags: [],
    ...overrides,
  }
}

describe("isTransfer", () => {
  it("solo es traspaso si tiene el tag 'traspaso'", () => {
    expect(isTransfer(tx({ tags: ["traspaso"] }))).toBe(true)
    expect(isTransfer(tx({ tags: [] }))).toBe(false)
    expect(isTransfer(tx({ tags: undefined as unknown as string[] }))).toBe(false)
  })
})

describe("getSavingsRate", () => {
  it("se acota en -100% cuando el gasto dispara la ratio con ingresos bajos", () => {
    // Caso real que motivó el fix: ingresos de 10€ y un neto de -750€.
    expect(getSavingsRate(10, -750)).toBe(-100)
  })

  it("devuelve 0 si no hay ingresos (evita división por cero)", () => {
    expect(getSavingsRate(0, -50)).toBe(0)
  })

  it("calcula el % normal dentro de rango", () => {
    expect(getSavingsRate(1000, 200)).toBe(20)
  })
})

describe("getMonthTotalsByString", () => {
  it("excluye traspasos emparejados de ingresos y gastos", () => {
    const txns = [
      tx({ tipo: "ingreso", monto: 1000, fecha: "2026-06-01" }),
      tx({ tipo: "gasto", monto: 300, fecha: "2026-06-02" }),
      tx({ id: "xf_in", cuenta_id: "acc_2", tipo: "ingreso", monto: 50, fecha: "2026-06-03", tags: ["traspaso"] }),
      tx({ id: "xf_out", tipo: "gasto", monto: 50, fecha: "2026-06-03", tags: ["traspaso"] }),
      tx({ tipo: "gasto", monto: 999, fecha: "2026-05-15" }), // otro mes, no cuenta
    ]
    expect(getMonthTotalsByString(txns, "2026-06")).toEqual({ ingresos: 1000, gastos: 300, neto: 700 })
  })

  it("empareja un traspaso con importes distintos mediante su identificador", () => {
    const txns = [
      tx({ id: "fx-out", tipo: "gasto", monto: 100, cuenta_id: "eur", tags: ["traspaso", "traspaso:fx-1"] }),
      tx({ id: "fx-in", tipo: "ingreso", monto: 92, cuenta_id: "usd", tags: ["traspaso", "traspaso:fx-1"] }),
    ]
    expect(hasTransferPair(txns[0], txns)).toBe(true)
    expect(hasTransferPair(txns[1], txns)).toBe(true)
    expect(txns.every((item) => !countsTowardCashFlow(item, txns))).toBe(true)
  })

  it("cuenta como ingreso un traspaso huérfano (sin pata en otra cuenta)", () => {
    // Caso real: se borró la cuenta "Efectivo" y quedó solo el ingreso etiquetado traspaso.
    const txns = [
      tx({ tipo: "ingreso", monto: 472, fecha: "2026-09-10" }),
      tx({ id: "orphan", tipo: "ingreso", monto: 900, fecha: "2026-09-23", tags: ["traspaso"], descripcion: "Traspaso ← Efectivo" }),
    ]
    expect(hasTransferPair(txns[1], txns)).toBe(false)
    expect(countsTowardCashFlow(txns[1], txns)).toBe(true)
    expect(getMonthTotalsByString(txns, "2026-09")).toEqual({ ingresos: 1372, gastos: 0, neto: 1372 })
  })

  it("excluye init_/adj_ aunque el caller no los haya filtrado", () => {
    const txns = [
      tx({ tipo: "ingreso", monto: 100, fecha: "2026-09-01" }),
      tx({ id: "init_acc_1", tipo: "ingreso", monto: 500, fecha: "2026-09-01", categoria: "Saldo inicial" }),
      tx({ id: "adj_xyz", tipo: "ingreso", monto: -40, fecha: "2026-09-02", categoria: "Ajuste de saldo" }),
    ]
    expect(getMonthTotalsByString(txns, "2026-09")).toEqual({ ingresos: 100, gastos: 0, neto: 100 })
  })
})

describe("getAccountsAtMonth / getNetWorthAtMonth (reconstrucción de saldo)", () => {
  it("resta correctamente un ingreso posterior al mes consultado", () => {
    const accounts = [account({ saldo: 500 })]
    const txns = [tx({ tipo: "ingreso", monto: 200, fecha: "2026-06-10" })]
    // El saldo actual (500) ya incluye ese ingreso de junio; en mayo debía ser 300.
    const atMay = getAccountsAtMonth(accounts, txns, "2026-05")
    expect(atMay[0].saldo).toBe(300)
  })

  it("suma correctamente un gasto posterior al mes consultado (se deshace)", () => {
    const accounts = [account({ saldo: 100 })]
    const txns = [tx({ tipo: "gasto", monto: 40, fecha: "2026-06-10" })]
    // El saldo actual (100) ya refleja ese gasto; antes de junio debía ser 140.
    const atMay = getAccountsAtMonth(accounts, txns, "2026-05")
    expect(atMay[0].saldo).toBe(140)
  })

  it("reconstruye el saldo anterior a una corrección manual", () => {
    // Reproduce UPDATE_ACCOUNT: delta negativo guardado como tipo "ingreso".
    const accounts = [account({ saldo: 460 })]
    const txns = [tx({ id: "adj_1", tipo: "ingreso", monto: -40, fecha: "2026-06-10" })]
    expect(getNetWorthAtMonth(accounts, txns, "2026-05")).toBe(500)
  })
})

describe("getCategoryBreakdown", () => {
  it("agrupa por categoría, suma montos y ordena de mayor a menor", () => {
    const txns = [
      tx({ categoria: "Comida", monto: 50 }),
      tx({ categoria: "Ocio", monto: 200 }),
      tx({ categoria: "Comida", monto: 30 }),
      tx({ tipo: "ingreso", categoria: "Comida", monto: 999 }), // no cuenta, es ingreso
    ]
    expect(getCategoryBreakdown(txns, "2026-06")).toEqual([
      { categoria: "Ocio", monto: 200 },
      { categoria: "Comida", monto: 80 },
    ])
  })
})

describe("getUpcomingRecurring", () => {
  it("calcula el próximo vencimiento a un mes de la última ocurrencia", () => {
    const txns = [tx({ tags: ["recurrente"], categoria: "Alquiler", descripcion: "Piso", monto: 700, fecha: "2026-05-01" })]
    const [item] = getUpcomingRecurring(txns)
    expect(item.nextDate).toBe("2026-06-01")
  })

  it("usa solo la ocurrencia más reciente del grupo para calcular el próximo vencimiento", () => {
    const txns = [
      tx({ id: "a", tags: ["recurrente"], categoria: "Alquiler", descripcion: "Piso", fecha: "2026-04-01" }),
      tx({ id: "b", tags: ["recurrente"], categoria: "Alquiler", descripcion: "Piso", fecha: "2026-05-01" }),
    ]
    expect(getUpcomingRecurring(txns)).toHaveLength(1)
    expect(getUpcomingRecurring(txns)[0].nextDate).toBe("2026-06-01")
  })

  it("ignora traspasos y transacciones sin el tag recurrente", () => {
    const txns = [tx({ tags: ["traspaso", "recurrente"] }), tx({ tags: [] })]
    expect(getUpcomingRecurring(txns)).toHaveLength(0)
  })

  it("respeta la cadencia semanal/anual guardada en el tag recurrente:X", () => {
    const semanal = getUpcomingRecurring([tx({ tags: ["recurrente:semanal"], categoria: "Gym", fecha: "2026-06-01" })])[0]
    expect(semanal.frequency).toBe("semanal")
    expect(semanal.nextDate).toBe("2026-06-08")

    const anual = getUpcomingRecurring([tx({ tags: ["recurrente:anual"], categoria: "Seguro", fecha: "2026-06-01" })])[0]
    expect(anual.frequency).toBe("anual")
    expect(anual.nextDate).toBe("2027-06-01")
  })

  it("el tag 'recurrente' a secas sigue siendo mensual (compatibilidad con datos antiguos)", () => {
    const item = getUpcomingRecurring([tx({ tags: ["recurrente"], fecha: "2026-06-01" })])[0]
    expect(item.frequency).toBe("mensual")
  })

  it("mantiene los vencimientos de fin de mes sin saltarse febrero", () => {
    const febrero = getUpcomingRecurring([tx({ tags: ["recurrente"], fecha: "2026-01-31" })])[0]
    expect(febrero.nextDate).toBe("2026-02-28")

    const marzo = getUpcomingRecurring([tx({ tags: ["recurrente"], fecha: "2026-03-31" })])[0]
    expect(marzo.nextDate).toBe("2026-04-30")
  })

  it("conserva el día original después de febrero al registrar un vencimiento de fin de mes", () => {
    const febreroRegistrado = getUpcomingRecurring([tx({ tags: ["recurrente", "recurrente-dia:31"], fecha: "2026-02-28" })])[0]
    expect(febreroRegistrado.nextDate).toBe("2026-03-31")
  })

  it("expone la fecha de la última ocurrencia", () => {
    const item = getUpcomingRecurring([tx({ tags: ["recurrente"], fecha: "2026-05-01" })])[0]
    expect(item.lastDate).toBe("2026-05-01")
  })

  it("marca como pagado este mes un gasto mensual ya registrado, aunque el siguiente caiga en la ventana de 30 días", () => {
    const today = new Date(2026, 10, 12) // 12 nov 2026
    expect(isRecurringPaidThisMonth("2026-11-01", today)).toBe(true)
    expect(isRecurringPaidThisMonth("2026-10-01", today)).toBe(false)
    expect(showRecurringAsPaidThisMonth({ lastDate: "2026-11-01", frequency: "mensual", nextDate: "2026-12-01" }, "2026-11-12", "2026-12-12", today)).toBe(true)
    expect(showRecurringAsPaidThisMonth({ lastDate: "2026-11-10", frequency: "semanal", nextDate: "2026-11-17" }, "2026-11-12", "2026-12-12", today)).toBe(false)
  })
})

describe("calculateMonthlySaving", () => {
  it("devuelve 0 si el plazo ya venció", () => {
    expect(calculateMonthlySaving(1000, 0, "2020-01-01")).toBe(0)
  })
})

describe("accountGoal", () => {
  it("usa el objetivo propio de la cuenta si lo tiene", () => {
    expect(accountGoal(account({ objetivo: 300 }), [])).toBe(300)
  })

  it("si la cuenta no tiene objetivo propio, suma el de las metas vinculadas", () => {
    const funds = [fund({ cantidad_objetivo: 500, cuenta_id: "acc_1" })]
    expect(accountGoal(account({ objetivo: null }), funds)).toBe(500)
  })

  it("ignora metas vinculadas a otra cuenta", () => {
    const funds = [fund({ cantidad_objetivo: 500, cuenta_id: "acc_2" })]
    expect(accountGoal(account({ objetivo: null }), funds)).toBe(0)
  })

  it("el objetivo propio de la cuenta tiene prioridad sobre las metas vinculadas", () => {
    const funds = [fund({ cantidad_objetivo: 500, cuenta_id: "acc_1" })]
    expect(accountGoal(account({ objetivo: 300 }), funds)).toBe(300)
  })
})

describe("fundCurrentAmount", () => {
  it("usa el saldo real de la cuenta vinculada, no el ahorrado_actual guardado", () => {
    const accounts = [account({ id: "acc_1", saldo: 750 })]
    expect(fundCurrentAmount(fund({ cuenta_id: "acc_1", ahorrado_actual: 100 }), accounts)).toBe(750)
  })

  it("recurre a ahorrado_actual si la cuenta vinculada ya no existe", () => {
    expect(fundCurrentAmount(fund({ cuenta_id: "acc_borrada", ahorrado_actual: 250 }), [])).toBe(250)
  })

  it("sin lista de cuentas, sigue usando solo cuenta_id (metas actuales)", () => {
    const accounts = [account({ id: "acc_1", saldo: 400 }), account({ id: "acc_2", saldo: 800 })]
    expect(fundCurrentAmount(fund({ cuenta_id: "acc_1", ahorrado_actual: 10 }), accounts)).toBe(400)
  })

  it("si hay varias cuentas, suma sus saldos en la moneda de la cuenta principal", () => {
    const accounts = [account({ id: "acc_1", saldo: 400 }), account({ id: "acc_2", saldo: 150 })]
    expect(fundCurrentAmount(fund({ cuenta_id: "acc_1", cuenta_ids: ["acc_1", "acc_2"] }), accounts)).toBe(550)
  })

  it("convierte saldos de otra moneda a la de la cuenta principal", () => {
    const accounts = [account({ id: "acc_1", saldo: 100, currency: "EUR" }), account({ id: "acc_2", saldo: 110, currency: "USD" })]
    const sum = fundCurrentAmount(fund({ cuenta_id: "acc_1", cuenta_ids: ["acc_1", "acc_2"] }), accounts)
    // 110 USD → EUR vía convertToEur; no se asume un tipo fijo en el test.
    expect(sum).toBeGreaterThan(100)
    expect(Number.isFinite(sum)).toBe(true)
  })
})

describe("getCategoryInsights", () => {
  const months = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"]

  it("detecta una subida significativa frente a la media de los 5 meses anteriores", () => {
    const txns = [
      ...months.map((m, i) => tx({ id: `r${i}`, categoria: "Restaurantes", monto: 120, fecha: `${m}-15` })),
      tx({ id: "r-jun", categoria: "Restaurantes", monto: 174, fecha: "2026-06-15" }),
    ]
    const [insight] = getCategoryInsights(txns, "2026-06", 1)
    expect(insight.categoria).toBe("Restaurantes")
    expect(insight.average).toBe(120)
    expect(insight.current).toBe(174)
    expect(insight.deltaPct).toBeCloseTo(45, 0)
    expect(insight.isNew).toBe(false)
  })

  it("detecta una bajada significativa", () => {
    const txns = [
      ...months.map((m, i) => tx({ id: `t${i}`, categoria: "Transporte", monto: 100, fecha: `${m}-10` })),
      tx({ id: "t-jun", categoria: "Transporte", monto: 80, fecha: "2026-06-10" }),
    ]
    const [insight] = getCategoryInsights(txns, "2026-06", 1)
    expect(insight.categoria).toBe("Transporte")
    expect(insight.deltaPct).toBeCloseTo(-20, 0)
  })

  it("ignora categorías con importes pequeños (ruido)", () => {
    const txns = [
      ...months.map((m, i) => tx({ id: `g${i}`, categoria: "Regalos", monto: 5, fecha: `${m}-05` })),
      tx({ id: "g-jun", categoria: "Regalos", monto: 9, fecha: "2026-06-05" }),
    ]
    expect(getCategoryInsights(txns, "2026-06")).toHaveLength(0)
  })

  it("marca isNew cuando no hubo gasto en los 5 meses anteriores", () => {
    const txns = [tx({ id: "v-jun", categoria: "Viajes", monto: 200, fecha: "2026-06-20" })]
    const [insight] = getCategoryInsights(txns, "2026-06", 1)
    expect(insight.categoria).toBe("Viajes")
    expect(insight.average).toBe(0)
    expect(insight.isNew).toBe(true)
  })

  it("ordena por mayor desviación absoluta y respeta maxInsights", () => {
    const txns = [
      ...months.map((m, i) => tx({ id: `a${i}`, categoria: "Ocio", monto: 50, fecha: `${m}-01` })),
      tx({ id: "a-jun", categoria: "Ocio", monto: 100, fecha: "2026-06-01" }), // +50 abs
      ...months.map((m, i) => tx({ id: `b${i}`, categoria: "Salud", monto: 200, fecha: `${m}-02` })),
      tx({ id: "b-jun", categoria: "Salud", monto: 400, fecha: "2026-06-02" }), // +200 abs
    ]
    const insights = getCategoryInsights(txns, "2026-06", 1)
    expect(insights).toHaveLength(1)
    expect(insights[0].categoria).toBe("Salud")
  })
})

describe("getFinancialScore", () => {
  it("puntúa 100 y Excelente cuando se cumplen los 4 factores", () => {
    const result = getFinancialScore({
      savingsRate: 35,
      monthlyNeto: 150,
      netWorthCurrent: 1020,
      netWorthBaseline: 1000,
      hasActiveEmergencyFund: true,
    })
    expect(result.score).toBe(100)
    expect(result.tier.label).toBe("Excelente")
    expect(result.factors).toEqual([
      { label: "Tasa de ahorro ≥ 20%", ok: true },
      { label: "Flujo del mes positivo", ok: true },
      { label: "Patrimonio en crecimiento", ok: true },
      { label: "Fondo de emergencia activo", ok: true },
    ])
  })

  it("puntúa 0 y Frágil cuando no se cumple ningún factor", () => {
    const result = getFinancialScore({
      savingsRate: 0,
      monthlyNeto: -150,
      netWorthCurrent: 980,
      netWorthBaseline: 1000,
      hasActiveEmergencyFund: false,
    })
    expect(result.score).toBe(0)
    expect(result.tier.label).toBe("Frágil")
    expect(result.factors.every((f) => !f.ok)).toBe(true)
  })

  it("usa una zona de transición en vez de un corte seco en 0 para flujo y crecimiento", () => {
    const result = getFinancialScore({
      savingsRate: 15,
      monthlyNeto: 0,
      netWorthCurrent: 1000,
      netWorthBaseline: 1000,
      hasActiveEmergencyFund: false,
    })
    // savingsRate 15/30*40=20, neto en el centro de su zona = 10, crecimiento en el centro de su zona = 10
    expect(result.score).toBe(40)
    expect(result.tier.label).toBe("Mejorable")
  })

  it("da el máximo de puntos de crecimiento si el patrimonio de referencia era 0 o negativo y el actual es positivo", () => {
    const result = getFinancialScore({
      savingsRate: 0,
      monthlyNeto: -150,
      netWorthCurrent: 500,
      netWorthBaseline: 0,
      hasActiveEmergencyFund: false,
    })
    expect(result.factors[2]).toEqual({ label: "Patrimonio en crecimiento", ok: true })
  })
})

describe("extractMonthlyPatrimonioControl / buildMonthlyPatrimonioControl", () => {
  it("calcula variación y crecimiento como en el sheet (3200 → 4300 = +1100 / 34.38%)", () => {
    const daily = [
      { date: "2026-09-05", patrimonio: 3200 },
      { date: "2026-09-06", patrimonio: 3250 },
      { date: "2026-10-05", patrimonio: 4300 },
      { date: "2026-10-06", patrimonio: 4300 },
    ]
    const rows = extractMonthlyPatrimonioControl(daily, {
      dayOfMonth: 5,
      asOf: new Date(2026, 9, 6), // 6 oct 2026
    })
    expect(rows).toHaveLength(2)
    expect(rows[0].mensualidad).toBe("05/09/2026")
    expect(rows[0].patrimonio).toBe(3200)
    expect(rows[0].variacion).toBe(0)
    expect(rows[0].crecimiento).toBeNull()

    expect(rows[1].mensualidad).toBe("05/10/2026")
    expect(rows[1].patrimonio).toBe(4300)
    expect(rows[1].variacion).toBe(1100)
    expect(rows[1].crecimiento).not.toBeNull()
    expect(Number(rows[1].crecimiento!.toFixed(2))).toBe(34.38)
  })

  it("marca provisional el mes en curso si aún no llegó el día 5", () => {
    const daily = [
      { date: "2026-08-05", patrimonio: 3000 },
      { date: "2026-09-02", patrimonio: 3100 },
    ]
    const rows = extractMonthlyPatrimonioControl(daily, {
      dayOfMonth: 5,
      asOf: new Date(2026, 8, 2), // 2 sep 2026
    })
    expect(rows.length).toBeGreaterThanOrEqual(2)
    const last = rows[rows.length - 1]
    expect(last.provisional).toBe(true)
    expect(last.mensualidad).toBe("02/09/2026")
    expect(last.patrimonio).toBe(3100)
  })

  it("getPatrimonioMensualKpis resume actual, Δ mes y vs primero", () => {
    const rows = extractMonthlyPatrimonioControl(
      [
        { date: "2026-09-05", patrimonio: 3200 },
        { date: "2026-10-05", patrimonio: 4300 },
      ],
      { asOf: new Date(2026, 9, 5) }
    )
    const kpis = getPatrimonioMensualKpis(rows)
    expect(kpis.actual).toBe(4300)
    expect(kpis.deltaEur).toBe(1100)
    expect(Number(kpis.deltaPct!.toFixed(2))).toBe(34.38)
    expect(kpis.vsPrimeroEur).toBe(1100)
  })

  it("buildMonthlyPatrimonioControl reconstruye desde cuentas y txs (sin posiciones)", () => {
    const accounts = [account({ id: "acc_1", saldo: 4300 })]
    const txns = [
      tx({ id: "init_1", tipo: "ingreso", monto: 3200, fecha: "2026-09-01", cuenta_id: "acc_1" }),
      tx({ id: "tx_up", tipo: "ingreso", monto: 1100, fecha: "2026-09-20", cuenta_id: "acc_1" }),
    ]
    // Saldo actual 4300 = init 3200 + 1100. El día 5/09 solo había llegado el init
    // (si init es 01/09). Tras rebobinar txs posteriores al 05/09, patrimonio = 3200.
    const rows = buildMonthlyPatrimonioControl(accounts, txns, {
      dayOfMonth: 5,
      asOf: new Date(2026, 9, 5),
    })
    expect(rows.length).toBeGreaterThanOrEqual(2)
    const sep = rows.find((r) => r.mensualidad === "05/09/2026")
    const oct = rows.find((r) => r.mensualidad === "05/10/2026")
    expect(sep?.patrimonio).toBe(3200)
    expect(oct?.patrimonio).toBe(4300)
    expect(oct?.variacion).toBe(1100)
  })

  it("incluye movimientos del propio día en el snapshot de cierre", () => {
    const accounts = [account({ id: "acc_1", saldo: 1100 })]
    const txns = [
      tx({ id: "init_1", tipo: "ingreso", monto: 1000, fecha: "2026-09-01", cuenta_id: "acc_1" }),
      tx({ id: "same_day", tipo: "ingreso", monto: 100, fecha: "2026-09-05", cuenta_id: "acc_1" }),
    ]
    const rows = buildMonthlyPatrimonioControl(accounts, txns, {
      dayOfMonth: 5,
      asOf: new Date(2026, 8, 5),
    })
    const sep = rows.find((r) => r.mensualidad === "05/09/2026")
    expect(sep?.patrimonio).toBe(1100)
  })
})


describe("getEmergencyCushionStatus", () => {
  it("detecta meta Colchón y marca isLow bajo el 50%", () => {
    const accounts = [account({ id: "e1", tipo: "emergencia", saldo: 1000 })]
    const funds = [fund({ id: "f1", nombre: "Colchón de Emergencia", cantidad_objetivo: 6000, ahorrado_actual: 0, cuenta_id: "e1" })]
    const status = getEmergencyCushionStatus(accounts, funds)
    expect(status?.isLow).toBe(true)
    expect(status?.remaining).toBe(5000)
    expect(status?.name).toMatch(/Colchón/i)
  })

  it("devuelve null si no hay objetivo usable", () => {
    const accounts = [account({ id: "e1", tipo: "emergencia", saldo: 100, objetivo: null })]
    expect(getEmergencyCushionStatus(accounts, [])).toBeNull()
  })
})

describe("suggestEmergencyTransfer", () => {
  it("usa la mitad del sobrante con techo 500", () => {
    expect(suggestEmergencyTransfer(10000, 800)).toBe(400)
    expect(suggestEmergencyTransfer(10000, 2000)).toBe(500)
  })

  it("cae a 200 € si no hay sobrante", () => {
    expect(suggestEmergencyTransfer(5000, 0)).toBe(200)
    expect(suggestEmergencyTransfer(100, -50)).toBe(100)
  })
})

describe("buildPreciseNetWorthHistory", () => {
  it("identifica residuales de apertura como línea base histórica no verificable", () => {
    expect(hasSyntheticOpeningBalanceResidual([tx({ id: "adj_init_acc_1" })])).toBe(true)
    expect(hasSyntheticOpeningBalanceResidual([tx({ id: "init_acc_1", tipo: "gasto", categoria: "Saldo inicial" })])).toBe(true)
    expect(hasSyntheticOpeningBalanceResidual([tx({ id: "init_acc_1", tipo: "ingreso", categoria: "Saldo inicial" })])).toBe(false)
    expect(hasSyntheticOpeningBalanceResidual([tx({ id: "adj_real", categoria: "Ajuste de saldo" })])).toBe(false)
  })

  it("reconstruye el saldo manual y refleja una bajada entre ayer y hoy", () => {
    const investmentAccount = account({ id: "inv_1", tipo: "inversion", saldo: 1000 })
    const transactions = [
      tx({ id: "deposit", tipo: "ingreso", monto: 20, fecha: "2026-10-06", cuenta_id: "inv_1" }),
    ]
    const rows = buildPreciseNetWorthHistory([investmentAccount], transactions, 2, new Date(2026, 9, 6))
    expect(rows[0].date).toBe("2026-10-05")
    expect(rows[1].date).toBe("2026-10-06")
    expect(rows[0].patrimonio).toBe(980)
    expect(rows[1].patrimonio).toBe(1000)
  })

  it("conserva el saldo anterior a la corrección y la aplica desde su fecha", () => {
    // El saldo actual ya incluye la corrección de -500 registrada el día 5.
    const currentAccount = account({ saldo: 500 })
    const correction = tx({ id: "adj_balance", tipo: "ingreso", monto: -500, fecha: "2026-10-05" })
    const rows = buildPreciseNetWorthHistory([currentAccount], [correction], 3, new Date(2026, 9, 6))
    expect(rows.map((row) => row.patrimonio)).toEqual([1000, 500, 500])
  })

  it("revierte una corrección posterior al consultar un cierre mensual anterior", () => {
    const currentAccount = account({ saldo: 500 })
    const correction = tx({ id: "adj_balance", tipo: "ingreso", monto: -500, fecha: "2026-10-05" })
    const rows = buildPreciseNetWorthHistoryMonthly([currentAccount], [correction], 1, "2026-09")
    expect(rows[0].patrimonio).toBe(1000)
  })

  it("no trata el residual sintético init_ como una variación histórica", () => {
    const currentAccount = account({ saldo: 1000 })
    const residual = tx({
      id: "init_acc_1",
      tipo: "gasto",
      monto: 2001,
      fecha: "2026-09-29",
      categoria: "Saldo inicial",
      descripcion: "Saldo inicial de Cuenta",
      // Un residual antiguo puede haberse sincronizado y recibir created_at.
      created_at: "2026-10-01T12:00:00.000Z",
    })
    const rows = buildPreciseNetWorthHistory([currentAccount], [residual], 4, new Date(2026, 9, 1))
    expect(rows.map((row) => row.patrimonio)).toEqual([1000, 1000, 1000, 1000])
  })

  it("reconoce los nuevos residuales sintéticos incluso después de sincronizarlos", () => {
    const currentAccount = account({ saldo: 1000 })
    const residual = tx({
      id: "adj_init_acc_1",
      tipo: "gasto",
      monto: 2001,
      fecha: "2026-09-29",
      categoria: "Saldo inicial",
      created_at: "2026-10-01T12:00:00.000Z",
    })
    const rows = buildPreciseNetWorthHistory([currentAccount], [residual], 4, new Date(2026, 9, 1))
    expect(rows.map((row) => row.patrimonio)).toEqual([1000, 1000, 1000, 1000])
  })

  it("mantiene el saldo inicial real de una cuenta creada", () => {
    const currentAccount = account({ saldo: 1000 })
    const openingBalance = tx({
      id: "init_acc_1",
      tipo: "ingreso",
      monto: 500,
      fecha: "2026-10-05",
      categoria: "Saldo inicial",
      created_at: "2026-10-05T12:00:00.000Z",
    })
    const rows = buildPreciseNetWorthHistory([currentAccount], [openingBalance], 3, new Date(2026, 9, 6))
    expect(rows.map((row) => row.patrimonio)).toEqual([500, 1000, 1000])
  })

  it("conserva el saldo de ayer al conciliar una cuenta hoy", () => {
    const today = new Date()
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`
    const currentAccount = account({ saldo: 97 })
    const transactions = [
      tx({ id: "expense_today", tipo: "gasto", monto: 20, fecha: todayKey }),
      tx({ id: "adj_today", tipo: "ingreso", monto: -3, fecha: todayKey }),
    ]
    const rows = buildPreciseNetWorthHistory([currentAccount], transactions, 2, today)
    expect(rows[0].patrimonio).toBe(120)
    expect(rows[1].patrimonio).toBe(97)
  })

  it("no inventa un patrimonio negativo antes de la apertura de la cuenta", () => {
    // Gasto de 83,95 € fechado en diciembre, antes de un saldo inicial de
    // 1.500 € en marzo. El origen implícito es 0; dic–feb no deben salir a
    // -83,95 €. Tras la apertura se mantiene el saldo real.
    const currentAccount = account({ saldo: 1416.05 })
    const transactions = [
      tx({ id: "gasto_previo", tipo: "gasto", monto: 83.95, fecha: "2025-12-15" }),
      tx({
        id: "init_acc_1",
        tipo: "ingreso",
        monto: 1500,
        fecha: "2026-03-01",
        categoria: "Saldo inicial",
        created_at: "2026-03-01T12:00:00.000Z",
      }),
    ]
    const rows = buildPreciseNetWorthHistoryMonthly([currentAccount], transactions, 12, "2026-11")
    const byDate = Object.fromEntries(rows.map((row) => [row.date, row.patrimonio]))
    expect(byDate["2025-12"]).toBe(0)
    expect(byDate["2026-02"]).toBe(0)
    expect(byDate["2026-03"]).toBe(1416.05)
    expect(byDate["2026-11"]).toBe(1416.05)
    expect(Math.min(...rows.map((row) => row.patrimonio))).toBe(0)
  })

  it("los saldos de apertura incompletos no generan un inicio negativo", () => {
    // Residual sintético no reversible + un gasto anterior al primer ingreso:
    // el origen implícito queda en -83,95 € y no debe aparecer como Inicio.
    const currentAccount = account({ saldo: 5000 })
    const transactions = [
      tx({
        id: "adj_init_acc_1",
        tipo: "gasto",
        monto: 83.95,
        fecha: "2025-09-29",
        categoria: "Saldo inicial",
      }),
      tx({ id: "gasto_dic", tipo: "gasto", monto: 100, fecha: "2025-12-10" }),
      tx({ id: "ingreso", tipo: "ingreso", monto: 5183.95, fecha: "2026-01-15" }),
    ]
    const rows = buildPreciseNetWorthHistoryMonthly([currentAccount], transactions, 12, "2026-11")
    const byDate = Object.fromEntries(rows.map((row) => [row.date, row.patrimonio]))
    expect(byDate["2025-12"]).toBe(0)
    expect(byDate["2026-01"]).toBe(5000)
    expect(byDate["2026-11"]).toBe(5000)
    expect(Math.min(...rows.map((row) => row.patrimonio))).toBe(0)
  })

  it("respeta un patrimonio negativo real cuando la cuenta está en números rojos", () => {
    const debtAccount = account({ saldo: -500 })
    const rows = buildPreciseNetWorthHistory([debtAccount], [], 3, new Date(2026, 9, 6))
    expect(rows.map((row) => row.patrimonio)).toEqual([-500, -500, -500])
  })
})

describe("buildNetWorthHistoryDaily", () => {
  it("no usa una corrección de saldo como ingreso para inventar un máximo intradía", () => {
    const currentAccount = account({ saldo: 90 })
    const transactions = [
      tx({ id: "expense", tipo: "gasto", monto: 10, fecha: "2026-10-06" }),
      tx({ id: "adj_balance", tipo: "ingreso", monto: -10, fecha: "2026-10-06" }),
    ]
    const rows = buildNetWorthHistoryDaily([currentAccount], transactions, 1, new Date(2026, 9, 6))
    expect(rows.map((row) => row.patrimonio)).toEqual([90])
  })

  it("no usa el residual sintético init_ para inventar un máximo intradía", () => {
    const currentAccount = account({ saldo: 90 })
    const transactions = [
      tx({ id: "expense", tipo: "gasto", monto: 10, fecha: "2026-10-06" }),
      tx({ id: "adj_init_acc_1", tipo: "ingreso", monto: 10, fecha: "2026-10-06", categoria: "Saldo inicial" }),
    ]
    const rows = buildNetWorthHistoryDaily([currentAccount], transactions, 1, new Date(2026, 9, 6))
    expect(rows.map((row) => row.patrimonio)).toEqual([90])
  })
})


describe("findObservedNetWorthPeak", () => {
  it("el pico intradía (ingreso y luego gasto el mismo día) supera el cierre", () => {
    // Cierre 6306 = 6456 − 150. Sin created_at: heurística cierre + gastos.
    const currentAccount = account({ saldo: 6306 })
    const transactions = [
      tx({ id: "in", tipo: "ingreso", monto: 200, fecha: "2026-11-05" }),
      tx({ id: "out", tipo: "gasto", monto: 150, fecha: "2026-11-05" }),
    ]
    const peak = findObservedNetWorthPeak([currentAccount], transactions, 1, new Date(2026, 10, 5))
    expect(peak?.value).toBe(6456)
    expect(peak?.date).toBe("2026-11-05")
  })

  it("con created_at usa el orden real del día", () => {
    const currentAccount = account({ saldo: 900 })
    const transactions = [
      tx({ id: "in", tipo: "ingreso", monto: 200, fecha: "2026-11-05", created_at: "2026-11-05T09:00:00.000Z" }),
      tx({ id: "out", tipo: "gasto", monto: 100, fecha: "2026-11-05", created_at: "2026-11-05T18:00:00.000Z" }),
    ]
    // Inicio 800 → +200 = 1000 → −100 = 900. Pico = 1000.
    const peak = findObservedNetWorthPeak([currentAccount], transactions, 1, new Date(2026, 10, 5))
    expect(peak?.value).toBe(1000)
  })

  it("un traspaso el mismo día NO infla el pico a cierre+importe", () => {
    const a = account({ id: "a1", saldo: 6306 })
    const b = account({ id: "a2", saldo: 0, tipo: "ahorro" })
    const tid = "xfer1"
    const transactions = [
      tx({ id: "g1", tipo: "gasto", monto: 5789.27, fecha: "2026-10-22", cuenta_id: "a1", categoria: "Transferencia", tags: ["traspaso", `traspaso:${tid}`] }),
      tx({ id: "i1", tipo: "ingreso", monto: 5789.27, fecha: "2026-10-22", cuenta_id: "a2", categoria: "Transferencia", tags: ["traspaso", `traspaso:${tid}`] }),
    ]
    const peak = findObservedNetWorthPeak([a, b], transactions, 1, new Date(2026, 9, 22))
    // Patrimonio neto = 6306; el bug sumaba el traspaso → ~12095.
    expect(peak?.value).toBe(6306)
  })
})

describe("buildNetWorthHistoryToday", () => {
  it("muestra movimientos y ajustes intradía sin contar los ajustes como cashflow", () => {
    const currentAccount = account({ saldo: 910 })
    const transactions = [
      tx({ id: "expense", tipo: "gasto", monto: 100, fecha: "2026-10-26", created_at: "2026-10-26T09:00:00.000Z" }),
      tx({ id: "income", tipo: "ingreso", monto: 25, fecha: "2026-10-26", created_at: "2026-10-26T10:00:00.000Z" }),
      tx({ id: "adj_balance", tipo: "ingreso", monto: -15, fecha: "2026-10-26", categoria: "Ajuste de saldo", created_at: "2026-10-26T11:00:00.000Z" }),
    ]

    const rows = buildNetWorthHistoryToday([currentAccount], transactions, new Date(2026, 9, 26))

    expect(rows.map((row) => row.patrimonio)).toEqual([1000, 900, 925, 910])
    expect(countsTowardCashFlow(transactions[2], transactions)).toBe(false)
    expect(getMonthTotalsByString(transactions, "2026-10")).toEqual({ ingresos: 25, gastos: 100, neto: -75 })
  })
})

describe("getNetWorthChartDomain", () => {
  it("mantiene las variaciones en escala lineal y no amplifica una caída pequeña", () => {
    const moveFraction = (drop: number) => {
      const { min, max } = getNetWorthChartDomain([5000, 5000 - drop])
      return drop / (max - min)
    }
    const small = moveFraction(20)
    const medium = moveFraction(100)
    const large = moveFraction(500)
    expect(medium / small).toBeCloseTo(5)
    expect(large / medium).toBeCloseTo(5)
    expect(large).toBeLessThan(0.5)
  })
})

describe("fixedVsVariable", () => {
  it("separa fijos (equivalente mensual) de variables (media 3 meses)", async () => {
    const { fixedVsVariable } = await import("./calculations")
    const tx = (fecha: string, monto: number, tags: string[] = []) => ({ id: fecha + monto, cuenta_id: "c", monto, fecha, tipo: "gasto" as const, categoria: "X", es_necesidad: false, descripcion: "", tags })
    const res = fixedVsVariable(
      [tx("2026-08-10", 90), tx("2026-09-10", 60), tx("2026-10-01", 850, ["recurrente"]), tx("2026-10-12", 150), tx("2026-11-02", 999)],
      [{ monto: 850, tipo: "gasto", frequency: "mensual", cuenta_id: "c" }, { monto: 120, tipo: "gasto", frequency: "anual", cuenta_id: "c" }, { monto: 2000, tipo: "ingreso", frequency: "mensual", cuenta_id: "c" }],
      (n) => n,
      new Date(2026, 10, 3),
    )
    expect(res).toEqual({ fixedExpenses: 860, fixedIncome: 2000, variableExpenses: 100 })
  })
})
