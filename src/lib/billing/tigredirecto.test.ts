import { describe, expect, it } from "vitest"
import { BLACK_FRIDAY_END_UTC, BLACK_FRIDAY_START_UTC } from "./black-friday"
import {
  checkoutPromoCouponParams,
  normalizePromoCode,
  TIGRE_DIRECTO_INVALID,
  TIGRE_DIRECTO_MONTHLY,
} from "./tigredirecto"

describe("precio directo sin códigos de descuento", () => {
  it("normaliza mayúsculas y espacios", () => {
    expect(normalizePromoCode("  tigre directo  ")).toBe("TIGREDIRECTO")
    expect(normalizePromoCode("TigreDirecto")).toBe("TIGREDIRECTO")
  })

  it("no aplica descuentos al vitalicio, con o sin código antiguo", () => {
    const dates = [Date.parse(BLACK_FRIDAY_START_UTC) - 1, Date.parse(BLACK_FRIDAY_START_UTC) + 60_000, Date.parse(BLACK_FRIDAY_END_UTC), Date.parse("2026-12-28T12:00:00Z")]
    for (const now of dates) {
      for (const code of [undefined, null, "", "   ", "TIGREDIRECTO", " tigre directo "]) {
        expect(checkoutPromoCouponParams("pro_lifetime", code, now)).toEqual({ ok: true, params: {}, couponId: null })
      }
      for (const code of ["no-vale", "BLACKFRIDAY", "TIGRE4DIC", 123]) {
        expect(checkoutPromoCouponParams("pro_lifetime", code, now)).toEqual({ ok: false, error: TIGRE_DIRECTO_INVALID })
      }
      expect(checkoutPromoCouponParams("pro_monthly", "TIGREDIRECTO", now)).toEqual({ ok: false, error: TIGRE_DIRECTO_MONTHLY })
      expect(checkoutPromoCouponParams("pro_monthly", "", now)).toEqual({ ok: true, params: {}, couponId: null })
    }
  })
})
