import { describe, expect, it } from "vitest"
import nextConfig from "../../../next.config"
import { isPublicAuthPath } from "../auth-mode"
import { BLACK_FRIDAY_END_UTC, BLACK_FRIDAY_NOTICE, checkoutCouponParams, publicLifetimeOffer } from "./black-friday"
import { pricingCatalog } from "./pricing-page"
import { checkoutPromoCouponParams } from "./tigredirecto"

// Corte: 1 dic 2026 00:00 en Madrid (UTC+1) = 30 nov 23:00 UTC. Sin despliegue a medianoche.
const lastOfferInstant = new Date("2026-11-30T22:59:59.999Z") // 30 nov 23:59:59.999 Madrid
const firstFullPriceInstant = new Date("2026-11-30T23:00:00.000Z") // 1 dic 00:00:00 Madrid

describe("corte del Black Friday: de 9,99 € a 14,99 € sin desplegar", () => {
  it("el corte es el 30 nov 23:00 UTC", () => {
    expect(BLACK_FRIDAY_END_UTC).toBe("2026-11-30T23:00:00.000Z")
  })

  it("el aviso dice fecha, hora, zona y el precio posterior", () => {
    expect(BLACK_FRIDAY_NOTICE).toContain("30 de noviembre de 2026, 23:59")
    expect(BLACK_FRIDAY_NOTICE).toContain("Europe/Madrid")
    expect(BLACK_FRIDAY_NOTICE).toContain("14,99 €")
  })

  it("hasta el último instante: 9,99 € en pantalla y cupón BLACKFRIDAY en Checkout", () => {
    const catalog = pricingCatalog({ now: lastOfferInstant })
    expect(catalog.lifetimeSalePrice).toMatch(/^9,99/)
    expect(catalog.lifetimePrice).toMatch(/^14,99/)
    expect(catalog.lifetimeOffer?.notice).toBe(BLACK_FRIDAY_NOTICE)
    expect(checkoutCouponParams("pro_lifetime", lastOfferInstant)).toEqual({ "discounts[0][coupon]": "BLACKFRIDAY" })
  })

  it("desde las 00:00 del 1 dic: solo 14,99 €, sin oferta y sin cupón automático", () => {
    const catalog = pricingCatalog({ now: firstFullPriceInstant })
    expect(catalog.lifetimeSalePrice).toBeNull()
    expect(catalog.lifetimeOffer).toBeNull()
    expect(catalog.lifetimePrice).toMatch(/^14,99/)
    expect(publicLifetimeOffer(firstFullPriceInstant)).toBeNull()
    expect(checkoutCouponParams("pro_lifetime", firstFullPriceInstant)).toEqual({})
    expect(checkoutPromoCouponParams("pro_lifetime", "", firstFullPriceInstant)).toEqual({ ok: true, params: {}, couponId: null })
  })

  it("después del corte, el código de los directos sigue aplicándose (5 € menos sobre 14,99 €)", () => {
    expect(checkoutPromoCouponParams("pro_lifetime", " tigredirecto ", firstFullPriceInstant)).toEqual({
      ok: true,
      params: { "discounts[0][coupon]": "TIGREDIRECTO" },
      couponId: "TIGREDIRECTO",
    })
  })
})

describe("ayuda pública", () => {
  it("/ayuda es pública y /help, /faq y /soporte redirigen a ella", async () => {
    expect(isPublicAuthPath("/ayuda")).toBe(true)
    const redirects = await nextConfig.redirects!()
    for (const source of ["/help", "/faq", "/soporte"]) {
      expect(redirects).toContainEqual({ source, destination: "/ayuda", permanent: false })
    }
  })
})
