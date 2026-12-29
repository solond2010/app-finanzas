import { describe, expect, it } from "vitest"
import * as XLSX from "xlsx"
import { toMovements } from "./bank-import"
import { bankLabel, detectBank, detectionLabel, readCsvStatement, readExcelStatement, resolveStatement, type BankId } from "./bank-templates"

type Sample = { file: string; text: string; expected: [string, string, number, string][] }

const SAMPLES: Record<BankId, Sample> = {
  bbva: {
    file: "movimientos.csv",
    text: `Últimos movimientos;;;;
Titular: Ana López;;;;
F.Valor;Fecha;Concepto;Movimiento;Importe;Divisa;Disponible
02/10/2026;02/10/2026;MERCADONA VALENCIA;Pago con tarjeta;-45,30;EUR;1.954,70
28/10/2026;28/10/2026;NOMINA ACME SL;Abono de nómina;2.350,00;EUR;4.304,70`,
    expected: [["2026-10-02", "MERCADONA VALENCIA", 45.3, "gasto"], ["2026-10-28", "NOMINA ACME SL", 2350, "ingreso"]],
  },
  santander: {
    file: "movimientos.csv",
    text: `Fecha Operación;Fecha Valor;Concepto;Importe;Divisa;Saldo
03/10/2026;03/10/2026;COMPRA NETFLIX.COM;-12,99;EUR;1.000,00
05/10/2026;05/10/2026;TRANSFERENCIA DE ANA;250,00;EUR;1.250,00`,
    expected: [["2026-10-03", "COMPRA NETFLIX.COM", 12.99, "gasto"], ["2026-10-05", "TRANSFERENCIA DE ANA", 250, "ingreso"]],
  },
  caixabank: {
    file: "movimientos.xls",
    text: `Movimientos de la cuenta;;;
CaixaBank;;;
Fecha;Concepto;Importe;Saldo
04/10/2026;UBER *TRIP;-8,45;500,00
06/10/2026;BIZUM RECIBIDO;20,00;520,00`,
    expected: [["2026-10-04", "UBER *TRIP", 8.45, "gasto"], ["2026-10-06", "BIZUM RECIBIDO", 20, "ingreso"]],
  },
  ing: {
    file: "movimientos.csv",
    text: `F. VALOR,CATEGORÍA,SUBCATEGORÍA,DESCRIPCIÓN,COMENTARIO,IMPORTE (€),SALDO (€)
"05/10/2026","Compras","Supermercado","Pago en LIDL","","-23,10","1.200,00"
"06/10/2026","Ingresos","Bizum","Bizum de Juan","","15,00","1.215,00"`,
    expected: [["2026-10-05", "Pago en LIDL", 23.1, "gasto"], ["2026-10-06", "Bizum de Juan", 15, "ingreso"]],
  },
  revolut: {
    file: "account-statement.csv",
    text: `Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance
CARD_PAYMENT,Current,2026-10-08 10:12:00,2026-10-09 08:00:00,Spotify,-11.99,0.00,EUR,COMPLETED,500.01
TOPUP,Current,2026-10-10 09:00:00,2026-10-10 09:00:01,Top-up by *1234,1000.00,0.00,EUR,COMPLETED,1500.01`,
    expected: [["2026-10-09", "Spotify", 11.99, "gasto"], ["2026-10-10", "Top-up by *1234", 1000, "ingreso"]],
  },
  traderepublic: {
    file: "exportacion.csv",
    text: `datetime,date,account_type,category,type,asset_class,name,symbol,shares,price,amount,fee,tax,currency,description,transaction_id,counterparty_name
2026-10-07T10:00:00,2026-10-07,DEFAULT,CASH,CARD_TRANSACTION,,REWE,,,,-23.40,,,EUR,REWE SAGT DANKE,abc,REWE
2026-10-08T10:00:00,2026-10-08,DEFAULT,CASH,TRANSFER_INBOUND,,,,,,500.00,,,EUR,Incoming transfer,def,Empresa SL`,
    expected: [["2026-10-07", "REWE SAGT DANKE", 23.4, "gasto"], ["2026-10-08", "Incoming transfer", 500, "ingreso"]],
  },
  myinvestor: {
    file: "MyInvestor_movimientos.csv",
    text: `Fecha de operación;Fecha de valor;Concepto;Importe;Saldo
09/10/2026;09/10/2026;SUSCRIPCION FONDO INDEXADO;-200,00;3.000,00
10/10/2026;10/10/2026;TRANSFERENCIA RECIBIDA;1.000,00;4.000,00`,
    expected: [["2026-10-09", "SUSCRIPCION FONDO INDEXADO", 200, "gasto"], ["2026-10-10", "TRANSFERENCIA RECIBIDA", 1000, "ingreso"]],
  },
}

describe("plantillas de bancos españoles", () => {
  for (const [id, sample] of Object.entries(SAMPLES) as [BankId, Sample][]) {
    it(`detecta ${bankLabel(id)} automáticamente y lee sus movimientos`, () => {
      const loaded = readCsvStatement(sample.text)
      expect(loaded).not.toBeNull()
      const result = resolveStatement(loaded!, "auto", sample.file)
      expect(result.detected).toBe(id)
      const movs = toMovements({ ...result.table, mapping: result.mapping }).movements
      expect(movs.map((m) => [m.fecha, m.descripcion, m.monto, m.tipo])).toEqual(sample.expected)
      expect(detectionLabel(result, "auto")).toBe(`Detectado: ${bankLabel(id)} · 2 movimientos listos`)
    })

    it(`plantilla elegida a mano: ${bankLabel(id)}`, () => {
      const loaded = readCsvStatement(sample.text)!
      const result = resolveStatement(loaded, id, sample.file)
      expect(result.applied).toBe(id)
      const movs = toMovements({ ...result.table, mapping: result.mapping }).movements
      expect(movs.map((m) => [m.fecha, m.descripcion, m.monto, m.tipo])).toEqual(sample.expected)
    })
  }

  it("CaixaBank con Debe y Haber en columnas separadas", () => {
    const loaded = readCsvStatement(`CaixaBank;;;
Fecha;Concepto;Debe;Haber;Saldo
12/10/2026;TRANSFERENCIA RECIBIDA;;300,00;1.300,00
13/10/2026;COMPRA CORTE INGLES;89,90;;1.210,10`)!
    const result = resolveStatement(loaded, "auto")
    expect(result.detected).toBe("caixabank")
    expect(result.mapping.debit).toBe(2)
    expect(result.mapping.credit).toBe(3)
    expect(toMovements({ ...result.table, mapping: result.mapping }).movements.map((m) => [m.monto, m.tipo])).toEqual([[300, "ingreso"], [89.9, "gasto"]])
  })

  it("otro banco: mantiene la detección genérica", () => {
    const loaded = readCsvStatement(`F. Operativa|Concepto|F. Valor|Importe|Saldo|Referencia 1
07/10/2026|RECIBO IBERDROLA|07/10/2026|-62,15|900,00|X1`)!
    const result = resolveStatement(loaded, "auto", "sabadell.csv")
    expect(result.detected).toBeNull()
    expect(result.mapping).toEqual(loaded.table.mapping)
    expect(detectionLabel(result, "auto")).toBe("Otro banco (detección automática) · 1 movimiento listo")
    expect(toMovements({ ...result.table, mapping: result.mapping }).movements[0]).toMatchObject({ descripcion: "RECIBO IBERDROLA", monto: 62.15 })
  })

  it("plantilla elegida distinta del banco detectado: avisa sin bloquear", () => {
    const loaded = readCsvStatement(SAMPLES.revolut.text)!
    const result = resolveStatement(loaded, "bbva")
    expect(result.detected).toBe("revolut")
    expect(detectionLabel(result, "bbva")).toBe("Plantilla: BBVA · 2 movimientos listos (el archivo parece de Revolut)")
  })

  it("Excel de BBVA con filas de título y fechas como fecha de Excel", () => {
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet([
      ["Últimos movimientos"],
      ["Titular: Ana López"],
      ["F.Valor", "Fecha", "Concepto", "Movimiento", "Importe", "Divisa"],
      [new Date(2026, 9, 2), new Date(2026, 9, 2), "MERCADONA VALENCIA", "Pago con tarjeta", -45.3, "EUR"],
      [new Date(2026, 9, 28), new Date(2026, 9, 28), "NOMINA ACME SL", "Abono de nómina", 2350, "EUR"],
    ], { cellDates: true })
    XLSX.utils.book_append_sheet(wb, ws, "Movimientos")
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer
    const loaded = readExcelStatement(buf)
    expect(loaded?.source).toBe("excel")
    const result = resolveStatement(loaded!, "auto", "bbva.xlsx")
    expect(result.detected).toBe("bbva")
    expect(toMovements({ ...result.table, mapping: result.mapping }).movements.map((m) => [m.fecha, m.descripcion, m.monto, m.tipo])).toEqual(SAMPLES.bbva.expected)
  })

  it("detectBank no confunde bancos", () => {
    const loaded = readCsvStatement(SAMPLES.ing.text)!
    expect(detectBank(loaded.table, loaded.preamble)).toBe("ing")
  })
})
