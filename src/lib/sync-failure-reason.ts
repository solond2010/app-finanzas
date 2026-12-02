// Motivo de un fallo de sincronización, listo para guardarlo en el registro de
// errores (columna «stack» de app_errors, sin migración). Solo texto técnico y
// corto: la fase, el código HTTP, un motivo ya limpio y el número de intento.
// Nunca importes, emails, ids ni valores de columnas.

import { isSyncNetworkError } from "@/lib/sync-offline-notice"
import { scrubText } from "@/lib/error-report"

const MAX_REASON = 160

/** Quita de un mensaje de la API lo que pudiera ser dato de usuario. */
export function cleanSyncReason(raw: string): string {
  const text = scrubText(String(raw ?? ""))
    // Postgres: «Key (user_id)=(…) already exists» / «Failing row contains (…)».
    .replace(/Key \([^)]*\)=\([^)]*\)/gi, "Key (…)=(…)")
    .replace(/Failing row contains \(.*$/i, "Failing row contains (…)")
    // Ids (uuid) y textos entre comillas, que pueden ser nombres o notas.
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "[id]")
    .replace(/"[^"]{1,200}"/g, '"…"')
    .replace(/'[^']{1,200}'/g, "'…'")
    .replace(/\s+/g, " ")
    .trim()
  return text.slice(0, MAX_REASON)
}

function statusOf(error: unknown): number | null {
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === "number" && Number.isFinite(status) ? status : null
}

/**
 * «fase=movimientos; http=500; motivo=…; intento=2; en_linea=si».
 * `error` puede ser el FinanceSyncError (su `cause` es el fallo real).
 */
export function describeSyncFailure(
  error: unknown,
  ctx: { step: string | null; attempt: number; online: boolean },
): string {
  const cause = (error as { cause?: unknown } | null)?.cause ?? error
  const status = statusOf(cause)
  const network = isSyncNetworkError(cause, ctx.online)
  const message = cause instanceof Error ? cause.message : typeof cause === "string" ? cause : ""
  // El texto crudo de un fallo de red («Failed to fetch») no aporta nada y el
  // registro lo descarta como ruido: se guarda solo que no hubo respuesta.
  const motivo = network ? "sin respuesta de red" : cleanSyncReason(message) || "sin detalle"
  return [
    `fase=${ctx.step ?? "desconocida"}`,
    `http=${status ?? "-"}`,
    `motivo=${motivo}`,
    `intento=${Math.max(1, Math.floor(ctx.attempt))}`,
    `en_linea=${ctx.online ? "si" : "no"}`,
  ].join("; ")
}
