import { NextResponse } from "next/server"
import { handleInboundEvent } from "@/lib/resend/inbound-forward"
import { createResendInboundClient } from "@/lib/resend/resend-inbound-client"
import { verifyResendWebhook } from "@/lib/resend/webhook-signature"

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } })
}

export async function POST(request: Request) {
  const secret = process.env.RESEND_INBOUND_WEBHOOK_SECRET || process.env.RESEND_WEBHOOK_SECRET
  const apiKey = process.env.RESEND_API_KEY
  if (!secret || !apiKey) return json({ error: "Webhook sin configurar" }, 503)

  const payload = await request.text()
  const valid = verifyResendWebhook(payload, {
    id: request.headers.get("svix-id") ?? request.headers.get("webhook-id"),
    timestamp: request.headers.get("svix-timestamp") ?? request.headers.get("webhook-timestamp"),
    signature: request.headers.get("svix-signature") ?? request.headers.get("webhook-signature"),
  }, secret)
  if (!valid) return json({ error: "Firma no válida" }, 400)

  let event: Record<string, unknown>
  try {
    event = JSON.parse(payload) as Record<string, unknown>
  } catch {
    return json({ error: "JSON no válido" }, 400)
  }

  try {
    const result = await handleInboundEvent(event, createResendInboundClient(apiKey))
    return json(result.body, result.status)
  } catch (error) {
    const message = error instanceof Error ? error.message : "error"
    // No registrar el cuerpo del correo ni secretos.
    console.warn("[resend-inbound]", message)
    return json({ error: "No se pudo reenviar" }, 500)
  }
}
