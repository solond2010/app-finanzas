import { describe, expect, it } from "vitest"
import { expenseShareOfMonth, formatExpenseShareLine } from "./expense-share"
import type { Account, Transaction } from "./store"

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

function tx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "tx_1",
    cuenta_id: "acc_1",
    monto: 25,
    fecha: "2026-12-04",
    tipo: "gasto",
    categoria: "Supermercado",
    es_necesidad: true,
    descripcion: "Compra",
    tags: [],
    ...overrides,
  }
}

const accounts = [account()]

describe("expenseShareOfMonth", () => {
  it("calcula el porcentaje sobre los gastos del mismo mes", () => {
    const transactions = [
      tx({ id: "a", monto: 25 }),
      tx({ id: "b", monto: 75, fecha: "2026-12-10" }),
    ]
    expect(expenseShareOfMonth(transactions[0], transactions, accounts)).toBe(25)
  })

  it("no muestra la línea en un ingreso", () => {
    const t = tx({ tipo: "ingreso", monto: 100 })
    expect(expenseShareOfMonth(t, [t], accounts)).toBeNull()
  })

  it("no muestra la línea en un traspaso", () => {
    const t = tx({ tags: ["traspaso"], monto: 50 })
    expect(expenseShareOfMonth(t, [t], accounts)).toBeNull()
  })

  it("no muestra la línea si el total de gastos del mes es 0", () => {
    const t = tx({ monto: 0, tags: ["traspaso"] })
    // un único gasto de 0 no aporta total
    const gastoCero = tx({ monto: 0 })
    expect(expenseShareOfMonth(gastoCero, [gastoCero], accounts)).toBeNull()
  })

  it("ignora gastos de otro mes", () => {
    const t = tx({ id: "a", monto: 40 })
    const other = tx({ id: "b", monto: 60, fecha: "2026-11-04" })
    expect(expenseShareOfMonth(t, [t, other], accounts)).toBe(100)
  })
})

describe("formatExpenseShareLine", () => {
  it("redacta el porcentaje en español", () => {
    expect(formatExpenseShareLine(25)).toBe("Es el 25 % de tus gastos de este mes")
    expect(formatExpenseShareLine(12.54)).toBe("Es el 12,5 % de tus gastos de este mes")
  })
})
