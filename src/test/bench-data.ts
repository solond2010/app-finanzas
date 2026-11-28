// Datos inventados para pruebas de rendimiento (sin datos reales).
const MERCHANTS = ["MERCADONA", "CARREFOUR EXPRESS", "LIDL", "REPSOL ESTACION", "AMAZON EU SARL", "NETFLIX.COM", "SPOTIFY", "BIZUM DE", "CAFETERIA LA PLAZA", "RESTAURANTE EL PATIO", "ZARA", "IKEA", "RENFE VIAJEROS", "FARMACIA CENTRAL", "NOMINA EMPRESA", "TRANSFERENCIA A", "RECIBO IBERDROLA", "VODAFONE", "GLOVO", "UBER TRIP"]
const CATS = ["Supermercado", "Restaurantes", "Coche", "Suscripciones", "Ropa", "Hogar", "Transporte", "Salud", "Salario", "Otros gastos", "Ocio", "Compras"]
let seed = 42
export function rand() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
export function resetSeed(s = 42) { seed = s }
export function fakeDescription(i: number) {
  const m = MERCHANTS[Math.floor(rand() * MERCHANTS.length)]
  return `${m} ${rand() < 0.6 ? `REF ${Math.floor(rand() * 900000 + 100000)}` : `TIENDA ${i % 97}`}`
}
export function fakeHistory(n: number) {
  return Array.from({ length: n }, (_, i) => ({ descripcion: fakeDescription(i), categoria: CATS[Math.floor(rand() * CATS.length)], tipo: (rand() < 0.15 ? "ingreso" : "gasto") as "ingreso" | "gasto" }))
}
export function fakeMovements(n: number) {
  return Array.from({ length: n }, (_, i) => ({ row: i, fecha: `2026-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`, descripcion: fakeDescription(i), monto: Math.round(rand() * 20000) / 100 + 0.01, tipo: (rand() < 0.15 ? "ingreso" : "gasto") as "ingreso" | "gasto" }))
}
export const FAKE_CATEGORIES = [...CATS, "Otros ingresos", "Supermercado"].map((name) => ({ name }))
