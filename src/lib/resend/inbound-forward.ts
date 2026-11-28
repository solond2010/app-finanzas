// Copia de solo lectura: correos que llegan a contacto@migarra.app
// (inbox de Resend) se reenvían a la bandeja del Revisor.
// El webhook no trae el cuerpo: hay que leerlo por la API de Resend.

export const CONTACTO_INBOX = "contacto@migarra.app"
export const REVIEWER_COPY_TO = "migarra@mail.grokbot.com"
export const FORWARD_FROM = "Garra <contacto@migarra.app>"

const LOOP_ADDRESSES = new Set([
  REVIEWER_COPY_TO.toLowerCase(),
  CONTACTO_INBOX.toLowerCase(),
])

export type InboundWebhookHeaders = {
  id?: string | null
  timestamp?: string | null
  signature?: string | null
}

export type ReceivedEmail = {
  id: string
  from: string
  to?: string[]
  subject?: string | null
  text?: string | null
  html?: string | null
  direction?: "inbound" | "outbound" | string
  received_at?: string | null
  attachments?: Array<{ id: string; filename?: string | null; size?: number | null }>
}

export type ForwardAttachment = {
  filename: string
  content: string
  contentType?: string
}

export type InboundResendClient = {
  getInboxEmail(input: { inboxId: string; threadId: string; emailId: string }): Promise<ReceivedEmail>
  getReceivingEmail(emailId: string): Promise<ReceivedEmail>
  getAttachment(emailId: string, attachmentId: string): Promise<{ filename?: string | null; contentType?: string | null; downloadUrl: string } | null>
  downloadBase64(url: string): Promise<string>
  sendCopy(input: {
    from: string
    to: string
    replyTo: string
    subject: string
    text: string
    html?: string
    attachments?: ForwardAttachment[]
    idempotencyKey: string
  }): Promise<{ id?: string; replayed?: boolean }>
}

export type HandleInboundResult = {
  status: number
  body: Record<string, unknown>
}

export function extractEmailAddress(value: string | null | undefined): string | null {
  if (!value) return null
  const angle = /<([^>]+)>/.exec(value)
  const raw = (angle?.[1] ?? value).trim().toLowerCase()
  return raw.includes("@") ? raw : null
}

export function shouldSkipForward(input: { from?: string | null; direction?: string | null }): { skip: true; reason: string } | { skip: false } {
  if (input.direction && input.direction.toLowerCase() === "outbound") {
    return { skip: true, reason: "outbound" }
  }
  const from = extractEmailAddress(input.from)
  if (from && LOOP_ADDRESSES.has(from)) {
    return { skip: true, reason: "loop" }
  }
  return { skip: false }
}

export function inboundEventMeta(event: Record<string, unknown>): {
  type: string
  emailId?: string
  inboxId?: string
  threadId?: string
  from?: string
  direction?: string
  subject?: string
} | null {
  const type = typeof event.type === "string" ? event.type : ""
  const data = (event.data ?? {}) as Record<string, unknown>
  if (type === "inbox.email.received") {
    const email = (data.email ?? {}) as Record<string, unknown>
    return {
      type,
      emailId: asString(data.email_id) ?? asString(email.id),
      inboxId: asString(data.inbox_id),
      threadId: asString(data.thread_id),
      from: asString(email.from),
      direction: asString(email.direction),
      subject: asString(email.subject),
    }
  }
  if (type === "email.received") {
    return {
      type,
      emailId: asString(data.email_id),
      from: asString(data.from),
      subject: asString(data.subject),
    }
  }
  return null
}

export function buildCopyContent(email: ReceivedEmail): { subject: string; text: string; html?: string } {
  const subject = (email.subject ?? "").trim() || "(sin asunto)"
  const when = formatMadrid(email.received_at)
  const header = `Copia de un correo recibido en ${CONTACTO_INBOX}\nDe: ${email.from}\nFecha: ${when}\nAsunto: ${subject}`
  const textBody = email.text?.trim() || stripHtml(email.html ?? "") || "(sin texto)"
  const text = `${header}\n\n----------\n\n${textBody}`
  if (!email.html?.trim()) return { subject, text }
  const htmlHeader = `<p>Copia de un correo recibido en ${escapeHtml(CONTACTO_INBOX)}<br>De: ${escapeHtml(email.from)}<br>Fecha: ${escapeHtml(when)}<br>Asunto: ${escapeHtml(subject)}</p><hr>`
  return { subject, text, html: `${htmlHeader}${email.html}` }
}

export async function handleInboundEvent(
  event: Record<string, unknown>,
  client: InboundResendClient,
): Promise<HandleInboundResult> {
  const meta = inboundEventMeta(event)
  if (!meta) return { status: 200, body: { ok: true, ignored: "event" } }
  if (!meta.emailId) return { status: 400, body: { error: "email_id ausente" } }

  const early = shouldSkipForward({ from: meta.from, direction: meta.direction })
  if (early.skip) return { status: 200, body: { ok: true, skipped: early.reason, email_id: meta.emailId } }

  const email = meta.inboxId && meta.threadId
    ? await client.getInboxEmail({ inboxId: meta.inboxId, threadId: meta.threadId, emailId: meta.emailId })
    : await client.getReceivingEmail(meta.emailId)

  const skip = shouldSkipForward({ from: email.from, direction: email.direction })
  if (skip.skip) return { status: 200, body: { ok: true, skipped: skip.reason, email_id: meta.emailId } }

  const replyTo = extractEmailAddress(email.from)
  if (!replyTo) return { status: 200, body: { ok: true, skipped: "from", email_id: meta.emailId } }

  const copy = buildCopyContent(email)
  const attachments = await loadAttachments(client, email)
  const sent = await client.sendCopy({
    from: FORWARD_FROM,
    to: REVIEWER_COPY_TO,
    replyTo,
    subject: copy.subject,
    text: copy.text,
    html: copy.html,
    attachments: attachments.length > 0 ? attachments : undefined,
    idempotencyKey: `garra-contacto-copy:${email.id}`,
  })
  return { status: 200, body: { ok: true, forwarded: true, email_id: email.id, replayed: Boolean(sent.replayed) } }
}

async function loadAttachments(client: InboundResendClient, email: ReceivedEmail): Promise<ForwardAttachment[]> {
  const listed = email.attachments ?? []
  if (listed.length === 0) return []
  const out: ForwardAttachment[] = []
  let total = 0
  for (const item of listed) {
    if (!item.id) continue
    try {
      const meta = await client.getAttachment(email.id, item.id)
      if (!meta?.downloadUrl) continue
      const content = await client.downloadBase64(meta.downloadUrl)
      const bytes = Math.ceil((content.length * 3) / 4)
      total += bytes
      if (total > 8 * 1024 * 1024) break
      out.push({
        filename: meta.filename || item.filename || "adjunto",
        content,
        contentType: meta.contentType ?? undefined,
      })
    } catch {
      // Si un adjunto falla, se envía el cuerpo igualmente.
    }
  }
  return out
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined
}

function formatMadrid(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : new Date()
  if (Number.isNaN(date.getTime())) return "fecha desconocida"
  return new Intl.DateTimeFormat("es-ES", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Madrid",
  }).format(date) + " (Europe/Madrid)"
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char] ?? char))
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
}
