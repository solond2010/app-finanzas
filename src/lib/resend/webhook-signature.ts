import { createHmac, timingSafeEqual } from "crypto"

const SVIX_TOLERANCE_SECONDS = 5 * 60

export function signResendWebhook(payload: string, secret: string, opts?: { id?: string; timestamp?: number }): {
  id: string
  timestamp: string
  signature: string
} {
  const id = opts?.id ?? `msg_${Math.random().toString(36).slice(2)}`
  const timestamp = String(opts?.timestamp ?? Math.floor(Date.now() / 1000))
  const expected = hmacSignature(payload, secret, id, timestamp)
  return { id, timestamp, signature: `v1,${expected}` }
}

export function verifyResendWebhook(
  payload: string,
  headers: { id?: string | null; timestamp?: string | null; signature?: string | null },
  secret: string,
  now = new Date(),
): boolean {
  const id = headers.id?.trim()
  const timestamp = headers.timestamp?.trim()
  const signature = headers.signature?.trim()
  if (!id || !timestamp || !signature || !secret) return false
  const ts = Number(timestamp)
  if (!Number.isFinite(ts)) return false
  const age = Math.abs(now.getTime() / 1000 - ts)
  if (age > SVIX_TOLERANCE_SECONDS) return false
  const expected = hmacSignature(payload, secret, id, timestamp)
  const candidates = signature.split(" ").map((part) => {
    const [, value] = part.split(",")
    return value ?? part
  }).filter(Boolean)
  return candidates.some((value) => safeEqual(value, expected))
}

function secretBytes(secret: string): Buffer {
  const raw = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret
  return Buffer.from(raw, "base64")
}

function hmacSignature(payload: string, secret: string, id: string, timestamp: string): string {
  const signed = `${id}.${timestamp}.${payload}`
  return createHmac("sha256", secretBytes(secret)).update(signed).digest("base64")
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}
