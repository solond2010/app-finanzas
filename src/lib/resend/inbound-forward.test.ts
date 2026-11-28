import { describe, expect, it } from "vitest"
import {
  REVIEWER_COPY_TO,
  buildCopyContent,
  extractEmailAddress,
  handleInboundEvent,
  inboundEventMeta,
  shouldSkipForward,
  type InboundResendClient,
  type ReceivedEmail,
} from "@/lib/resend/inbound-forward"

function email(partial: Partial<ReceivedEmail> = {}): ReceivedEmail {
  return {
    id: "em_in_1",
    from: "Ada Lovelace <ada@example.org>",
    to: ["contacto@migarra.app"],
    subject: "Consulta sobre mi cuenta",
    text: "Hola, tengo una pregunta.",
    html: "<p>Hola, tengo una pregunta.</p>",
    direction: "inbound",
    received_at: "2026-11-28T13:00:00.000Z",
    attachments: [],
    ...partial,
  }
}

function client(overrides: Partial<InboundResendClient> & { sent?: unknown[] } = {}) {
  const sent: unknown[] = overrides.sent ?? []
  const stored = email()
  const api: InboundResendClient & { sent: unknown[] } = {
    sent,
    async getInboxEmail() { return stored },
    async getReceivingEmail() { return stored },
    async getAttachment() { return { filename: "recibo.pdf", contentType: "application/pdf", downloadUrl: "https://cdn.example/recibo.pdf" } },
    async downloadBase64() { return Buffer.from("pdf").toString("base64") },
    async sendCopy(input) {
      sent.push(input)
      return { id: "sent_1", replayed: false }
    },
    ...overrides,
  }
  return api
}

describe("reglas de la copia a la bandeja del Revisor", () => {
  it("extrae la dirección de un From con nombre", () => {
    expect(extractEmailAddress("Ada Lovelace <ada@example.org>")).toBe("ada@example.org")
    expect(extractEmailAddress("ADA@Example.org")).toBe("ada@example.org")
  })

  it("no reenvía correos del Revisor, de contacto@ ni los enviados por nosotros", () => {
    expect(shouldSkipForward({ from: "migarra@mail.grokbot.com" })).toEqual({ skip: true, reason: "loop" })
    expect(shouldSkipForward({ from: "Garra <contacto@migarra.app>" })).toEqual({ skip: true, reason: "loop" })
    expect(shouldSkipForward({ from: "ada@example.org", direction: "outbound" })).toEqual({ skip: true, reason: "outbound" })
    expect(shouldSkipForward({ from: "Ada <ada@example.org>", direction: "inbound" })).toEqual({ skip: false })
  })

  it("reconoce los eventos de inbox y de receiving", () => {
    expect(inboundEventMeta({ type: "email.sent" })).toBeNull()
    expect(inboundEventMeta({
      type: "inbox.email.received",
      data: { inbox_id: "inb_1", thread_id: "th_1", email_id: "em_1", email: { from: "ada@example.org", direction: "inbound" } },
    })).toMatchObject({ type: "inbox.email.received", emailId: "em_1", inboxId: "inb_1", threadId: "th_1", from: "ada@example.org" })
    expect(inboundEventMeta({
      type: "email.received",
      data: { email_id: "em_2", from: "ada@example.org", subject: "Hola" },
    })).toMatchObject({ type: "email.received", emailId: "em_2" })
  })

  it("conserva asunto, cuerpo, fecha y el remitente original", () => {
    const copy = buildCopyContent(email())
    expect(copy.subject).toBe("Consulta sobre mi cuenta")
    expect(copy.text).toContain("De: Ada Lovelace <ada@example.org>")
    expect(copy.text).toContain("Hola, tengo una pregunta.")
    expect(copy.text).toContain("Europe/Madrid")
    expect(copy.html).toContain("<p>Hola, tengo una pregunta.</p>")
  })

  it("reenvía un inbox.email.received con Reply-To del remitente y adjuntos", async () => {
    const api = client({
      async getInboxEmail() {
        return email({ attachments: [{ id: "att_1", filename: "recibo.pdf", size: 3 }] })
      },
    })
    const result = await handleInboundEvent({
      type: "inbox.email.received",
      data: {
        inbox_id: "inb_1",
        thread_id: "th_1",
        email_id: "em_in_1",
        email: { id: "em_in_1", from: "Ada <ada@example.org>", direction: "inbound" },
      },
    }, api)
    expect(result).toEqual({ status: 200, body: { ok: true, forwarded: true, email_id: "em_in_1", replayed: false } })
    expect(api.sent).toHaveLength(1)
    const sent = api.sent[0] as Record<string, unknown>
    expect(sent.to).toBe(REVIEWER_COPY_TO)
    expect(sent.from).toBe("Garra <contacto@migarra.app>")
    expect(sent.replyTo).toBe("ada@example.org")
    expect(sent.subject).toBe("Consulta sobre mi cuenta")
    expect(sent.idempotencyKey).toBe("garra-contacto-copy:em_in_1")
    expect(sent.attachments).toEqual([{ filename: "recibo.pdf", content: Buffer.from("pdf").toString("base64"), contentType: "application/pdf" }])
  })

  it("omite el reenvío si el remitente es el propio Revisor o el correo es saliente", async () => {
    const api = client()
    const loop = await handleInboundEvent({
      type: "email.received",
      data: { email_id: "em_loop", from: "migarra@mail.grokbot.com" },
    }, api)
    expect(loop.body).toMatchObject({ ok: true, skipped: "loop" })
    const outbound = await handleInboundEvent({
      type: "inbox.email.received",
      data: { inbox_id: "inb_1", thread_id: "th_1", email_id: "em_out", email: { from: "ada@example.org", direction: "outbound" } },
    }, api)
    expect(outbound.body).toMatchObject({ ok: true, skipped: "outbound" })
    expect(api.sent).toHaveLength(0)
  })

  it("es idempotente: reutiliza la misma clave por email_id y acepta un reenvío ya hecho", async () => {
    const keys: string[] = []
    const api = client({
      async sendCopy(input) {
        keys.push(input.idempotencyKey)
        return keys.length === 1 ? { id: "sent_1", replayed: false } : { id: "sent_1", replayed: true }
      },
    })
    const event = { type: "email.received", data: { email_id: "em_in_1", from: "ada@example.org" } }
    const first = await handleInboundEvent(event, api)
    const second = await handleInboundEvent(event, api)
    expect(first.body).toMatchObject({ forwarded: true, replayed: false })
    expect(second.body).toMatchObject({ forwarded: true, replayed: true })
    expect(keys).toEqual(["garra-contacto-copy:em_in_1", "garra-contacto-copy:em_in_1"])
  })

  it("ignora eventos que no son de correo recibido", async () => {
    const api = client()
    const result = await handleInboundEvent({ type: "email.sent", data: {} }, api)
    expect(result).toEqual({ status: 200, body: { ok: true, ignored: "event" } })
    expect(api.sent).toHaveLength(0)
  })
})
