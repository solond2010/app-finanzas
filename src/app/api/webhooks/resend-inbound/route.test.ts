import { beforeEach, describe, expect, it, vi } from "vitest"
import { signResendWebhook } from "@/lib/resend/webhook-signature"

const handleInboundEvent = vi.fn()
const createResendInboundClient = vi.fn(() => ({ mock: true }))

vi.mock("@/lib/resend/inbound-forward", async () => {
  const actual = await vi.importActual<typeof import("@/lib/resend/inbound-forward")>("@/lib/resend/inbound-forward")
  return { ...actual, handleInboundEvent }
})
vi.mock("@/lib/resend/resend-inbound-client", () => ({ createResendInboundClient }))

const TEST_SECRET = "whsec_" + Buffer.from("garra-test-webhook-secret-bytes").toString("base64")

function request(body: string, headers: Record<string, string> = {}) {
  return new Request("http://garra.test/api/webhooks/resend-inbound", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  })
}

function signedRequest(payload: string) {
  const signed = signResendWebhook(payload, TEST_SECRET)
  return request(payload, {
    "svix-id": signed.id,
    "svix-timestamp": signed.timestamp,
    "svix-signature": signed.signature,
  })
}

describe("POST /api/webhooks/resend-inbound", () => {
  beforeEach(() => {
    vi.resetModules()
    handleInboundEvent.mockReset()
    createResendInboundClient.mockReset().mockReturnValue({ mock: true })
    delete process.env.RESEND_API_KEY
    delete process.env.RESEND_INBOUND_WEBHOOK_SECRET
    delete process.env.RESEND_WEBHOOK_SECRET
  })

  it("responde 503 si faltan las variables de entorno", async () => {
    const { POST } = await import("@/app/api/webhooks/resend-inbound/route")
    const response = await POST(request("{}"))
    expect(response.status).toBe(503)
  })

  it("rechaza un payload sin firma o con firma inválida", async () => {
    process.env.RESEND_API_KEY = "re_test_not_a_real_key"
    process.env.RESEND_INBOUND_WEBHOOK_SECRET = TEST_SECRET
    const { POST } = await import("@/app/api/webhooks/resend-inbound/route")
    const missing = await POST(request('{"type":"inbox.email.received"}'))
    expect(missing.status).toBe(400)
    const bad = await POST(request('{"type":"inbox.email.received"}', {
      "svix-id": "id",
      "svix-timestamp": String(Math.floor(Date.now() / 1000)),
      "svix-signature": "v1,not-a-valid-signature",
    }))
    expect(bad.status).toBe(400)
    expect(handleInboundEvent).not.toHaveBeenCalled()
  })

  it("acepta un payload de prueba firmado como lo enviaría Resend", async () => {
    process.env.RESEND_API_KEY = "re_test_not_a_real_key"
    process.env.RESEND_INBOUND_WEBHOOK_SECRET = TEST_SECRET
    handleInboundEvent.mockResolvedValueOnce({ status: 200, body: { ok: true, forwarded: true } })
    const { POST } = await import("@/app/api/webhooks/resend-inbound/route")
    const payload = JSON.stringify({
      type: "inbox.email.received",
      data: { inbox_id: "inb_1", thread_id: "th_1", email_id: "em_1", email: { from: "ada@example.org", direction: "inbound" } },
    })
    const response = await POST(signedRequest(payload))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, forwarded: true })
    expect(handleInboundEvent).toHaveBeenCalledTimes(1)
    const [event] = handleInboundEvent.mock.calls[0]
    expect(event).toMatchObject({ type: "inbox.email.received", data: { email_id: "em_1" } })
  })
})
