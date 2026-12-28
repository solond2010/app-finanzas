import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { decideCheckout } from "./checkout-policy"

describe("pago directo sin descuentos", () => {
  it("solo acepta el plan elegido por el cliente", () => {
    for (const option of ["pro_lifetime", "pro_monthly"]) {
      expect(decideCheckout({
        authenticated: true,
        currentPlan: "free",
        body: { option, code: "CODIGO-ANTIGUO", codigo: "OTRO", discounts: [{ coupon: "OTRO" }] },
      })).toEqual({ ok: true, option })
    }
  })

  it("no envía descuentos ni admite códigos promocionales en el pago", () => {
    const route = readFileSync(new URL("../../app/api/billing/checkout/route.ts", import.meta.url), "utf8")
    expect(route).toContain('"line_items[0][price]": priceIdFor(decision.option)')
    expect(route).not.toMatch(/discounts|coupon|allow_promotion_codes|promotion_code/)
  })
})
