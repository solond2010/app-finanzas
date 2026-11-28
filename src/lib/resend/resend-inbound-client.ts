import "server-only"

import {
  type ForwardAttachment,
  type InboundResendClient,
  type ReceivedEmail,
} from "@/lib/resend/inbound-forward"

const API = "https://api.resend.com"

export function createResendInboundClient(apiKey: string): InboundResendClient {
  async function resendJson(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
    const response = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      signal: init?.signal ?? AbortSignal.timeout(15000),
    })
    let body: Record<string, unknown> = {}
    try { body = await response.json() as Record<string, unknown> } catch { /* cuerpo vacío o no JSON */ }
    return { ok: response.ok, status: response.status, body }
  }

  return {
    async getInboxEmail({ inboxId, threadId, emailId }) {
      const { ok, body, status } = await resendJson(`/inboxes/${encodeURIComponent(inboxId)}/threads/${encodeURIComponent(threadId)}/emails/${encodeURIComponent(emailId)}`)
      if (!ok) throw new Error(`inbox email ${status}`)
      return asReceivedEmail(body, emailId)
    },
    async getReceivingEmail(emailId) {
      const { ok, body, status } = await resendJson(`/emails/receiving/${encodeURIComponent(emailId)}`)
      if (!ok) throw new Error(`receiving email ${status}`)
      return asReceivedEmail(body, emailId)
    },
    async getAttachment(emailId, attachmentId) {
      const { ok, body } = await resendJson(`/emails/receiving/${encodeURIComponent(emailId)}/attachments/${encodeURIComponent(attachmentId)}`)
      const downloadUrl = typeof body.download_url === "string" ? body.download_url : null
      if (!ok || !downloadUrl) return null
      return {
        filename: typeof body.filename === "string" ? body.filename : null,
        contentType: typeof body.content_type === "string" ? body.content_type : null,
        downloadUrl,
      }
    },
    async downloadBase64(url) {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
      if (!response.ok) throw new Error("attachment download failed")
      const buffer = Buffer.from(await response.arrayBuffer())
      return buffer.toString("base64")
    },
    async sendCopy(input) {
      const attachments = input.attachments?.map((item: ForwardAttachment) => ({
        filename: item.filename,
        content: item.content,
        content_type: item.contentType,
      }))
      const { ok, status, body } = await resendJson("/emails", {
        method: "POST",
        headers: { "Idempotency-Key": input.idempotencyKey },
        body: JSON.stringify({
          from: input.from,
          to: [input.to],
          reply_to: input.replyTo,
          subject: input.subject,
          text: input.text,
          html: input.html,
          attachments: attachments && attachments.length > 0 ? attachments : undefined,
        }),
      })
      if (status === 409) return { replayed: true, id: typeof body.id === "string" ? body.id : undefined }
      if (!ok) throw new Error(`send ${status}`)
      return { id: typeof body.id === "string" ? body.id : undefined, replayed: false }
    },
  }
}

function asReceivedEmail(body: Record<string, unknown>, fallbackId: string): ReceivedEmail {
  const attachments = Array.isArray(body.attachments)
    ? body.attachments.flatMap((item) => {
        if (!item || typeof item !== "object") return []
        const row = item as Record<string, unknown>
        if (typeof row.id !== "string") return []
        return [{
          id: row.id,
          filename: typeof row.filename === "string" ? row.filename : null,
          size: typeof row.size === "number" ? row.size : null,
        }]
      })
    : []
  return {
    id: typeof body.id === "string" ? body.id : fallbackId,
    from: typeof body.from === "string" ? body.from : "",
    to: Array.isArray(body.to) ? body.to.filter((item): item is string => typeof item === "string") : [],
    subject: typeof body.subject === "string" ? body.subject : null,
    text: typeof body.text === "string" ? body.text : null,
    html: typeof body.html === "string" ? body.html : null,
    direction: typeof body.direction === "string" ? body.direction : undefined,
    received_at: typeof body.received_at === "string" ? body.received_at : typeof body.created_at === "string" ? body.created_at : null,
    attachments,
  }
}
