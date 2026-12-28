// El Pro de por vida tiene un precio directo de 9,99 €, sin códigos de descuento.
// Los códigos anteriores ya no aplican ningún descuento, tampoco desde páginas
// antiguas o enlaces que todavía los envíen.
import type { CheckoutOption } from "./plans"

export const TIGRE_DIRECTO_COUPON_ID = "TIGREDIRECTO"
export const TIGRE_DIRECTO_INVALID = "Ese código no es válido."
export const TIGRE_DIRECTO_MONTHLY = "Este código solo vale para el Pro de por vida."

export function normalizePromoCode(value: string): string {
  return value.replace(/\s+/g, "").toLocaleUpperCase("es")
}

export type CheckoutPromoResult =
  | { ok: true; params: Record<string, string>; couponId: string | null }
  | { ok: false; error: string }

/** Ninguna compra nueva lleva descuento. Un código antiguo no cambia el precio directo. */
export function checkoutPromoCouponParams(
  option: CheckoutOption,
  code: unknown,
  _now: Date | number = Date.now(),
): CheckoutPromoResult {
  if (code === undefined || code === null || code === "") return { ok: true, params: {}, couponId: null }
  if (typeof code !== "string") return { ok: false, error: TIGRE_DIRECTO_INVALID }
  const normalized = normalizePromoCode(code)
  if (!normalized) return { ok: true, params: {}, couponId: null }
  if (normalized !== TIGRE_DIRECTO_COUPON_ID) return { ok: false, error: TIGRE_DIRECTO_INVALID }
  if (option !== "pro_lifetime") return { ok: false, error: TIGRE_DIRECTO_MONTHLY }
  return { ok: true, params: {}, couponId: null }
}
