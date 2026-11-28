import { describe, expect, it } from "vitest"
import { signResendWebhook, verifyResendWebhook } from "@/lib/resend/webhook-signature"

const SECRET = "whsec_" + Buffer.from("garra-test-webhook-secret-bytes").toString("base64")
const payload = JSON.stringify({ type: "inbox.email.received", data: { email_id: "em_1" } })

describe("firma de webhooks de Resend (Svix)", () => {
  it("acepta una firma válida recién generada", () => {
    const signed = signResendWebhook(payload, SECRET)
    expect(verifyResendWebhook(payload, signed, SECRET)).toBe(true)
  })

  it("rechaza payload alterado, secreto distinto o marca de tiempo vieja", () => {
    const signed = signResendWebhook(payload, SECRET)
    expect(verifyResendWebhook(payload + " ", signed, SECRET)).toBe(false)
    expect(verifyResendWebhook(payload, signed, "whsec_" + Buffer.from("otra-clave-distinta-xxxxx").toString("base64"))).toBe(false)
    const stale = signResendWebhook(payload, SECRET, { timestamp: Math.floor(Date.now() / 1000) - 10 * 60 })
    expect(verifyResendWebhook(payload, stale, SECRET)).toBe(false)
    expect(verifyResendWebhook(payload, { ...signed, signature: "v1,aaaa" }, SECRET)).toBe(false)
    expect(verifyResendWebhook(payload, { id: signed.id, timestamp: signed.timestamp, signature: null }, SECRET)).toBe(false)
  })
})
