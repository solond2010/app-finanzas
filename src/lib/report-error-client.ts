import { isIgnorableClientError } from "@/lib/error-report"

// Envía un error del navegador a /api/errors. Como mucho 5 avisos por carga
// de página y nunca el mismo mensaje dos veces: un fallo en bucle no inunda
// la tabla (el servidor y la base de datos tienen además sus propios topes).
const seen = new Set<string>()
let sent = 0
const MAX_PER_PAGE = 5

// Avisos de fallos de sincronización/guardado que no llegaron a /api/errors
// (la misma red que falló al guardar suele tumbar también este envío). Se
// guardan en el navegador y se reenvían al volver la conexión o al abrir la
// app otra vez, para que el motivo no se pierda. Solo texto técnico ya limpio.
const PENDING_KEY = "garra-error-reports-pending"
const MAX_PENDING = 10
const MAX_PENDING_AGE_MS = 7 * 24 * 60 * 60 * 1000
const MAX_FLUSH_ATTEMPTS = 8

type ErrorPayload = { message: string; stack: string | null; digest: string | null; route: string | null }
type PendingReport = ErrorPayload & { queuedAt: number; tries: number }

function readPending(): PendingReport[] {
  try {
    const raw = window.localStorage.getItem(PENDING_KEY)
    const list = raw ? JSON.parse(raw) : []
    if (!Array.isArray(list)) return []
    const now = Date.now()
    return list.filter((item): item is PendingReport =>
      !!item && typeof item.message === "string" && typeof item.queuedAt === "number" && now - item.queuedAt < MAX_PENDING_AGE_MS)
  } catch {
    return []
  }
}

function writePending(list: PendingReport[]) {
  try {
    if (list.length === 0) window.localStorage.removeItem(PENDING_KEY)
    else window.localStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(-MAX_PENDING)))
  } catch {
    // Sin almacenamiento: el aviso se pierde, como antes.
  }
}

function keepForLater(payload: ErrorPayload) {
  const list = readPending()
  const same = list.some((item) => item.message === payload.message && item.stack === payload.stack && item.route === payload.route)
  if (!same) list.push({ ...payload, queuedAt: Date.now(), tries: 0 })
  writePending(list)
}

async function post(payload: ErrorPayload): Promise<"ok" | "retry" | "drop"> {
  try {
    const res = await fetch("/api/errors", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
    // 429 = demasiados avisos por minuto: se reintenta más tarde.
    if (res.status === 429 || res.status >= 500) return "retry"
    return "ok"
  } catch {
    return "retry"
  }
}

let flushing = false
/** Reenvía los avisos de sincronización pendientes. Nunca lanza. */
export async function flushPendingErrorReports() {
  if (typeof window === "undefined" || flushing) return
  flushing = true
  try {
    let list = readPending()
    while (list.length > 0) {
      const [next, ...rest] = list
      const { tries, ...payload } = next
      const result = await post(payload)
      if (result === "retry") {
        if (tries + 1 < MAX_FLUSH_ATTEMPTS) writePending([{ ...next, tries: tries + 1 }, ...rest])
        else writePending(rest)
        return
      }
      list = rest
      writePending(list)
    }
  } catch {
    // Nunca provocar otro error.
  } finally {
    flushing = false
  }
}

let listening = false
function listenForRetry() {
  if (listening || typeof window === "undefined") return
  listening = true
  window.addEventListener("online", () => { void flushPendingErrorReports() })
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void flushPendingErrorReports()
  })
}

/** `detail`: texto técnico ya limpio (p. ej. el motivo de un fallo de sincronización); se guarda en la columna «stack». */
export function reportClientError(error: unknown, extra?: { digest?: string; detail?: string }) {
  if (typeof window === "undefined") return
  const err = error instanceof Error ? error : new Error(typeof error === "string" ? error : "Error desconocido")
  const message = err.message || "Error sin mensaje"
  if (isIgnorableClientError(message) || isIgnorableClientError(err.stack ?? "")) return
  const detail = extra?.detail?.trim() || null
  if (detail && isIgnorableClientError(detail)) return
  const key = detail ? `${message.slice(0, 200)}|${detail.slice(0, 200)}` : message.slice(0, 200)
  if (seen.has(key) || sent >= MAX_PER_PAGE) return
  seen.add(key)
  sent += 1
  const payload: ErrorPayload = {
    message,
    stack: detail ?? err.stack ?? null,
    digest: extra?.digest ?? (err as Error & { digest?: string }).digest ?? null,
    route: window.location.pathname,
  }
  // Solo los fallos de sincronización/guardado (los que traen motivo) se
  // guardan para reenviarlos; el resto de avisos se comporta como siempre.
  const keepIfLost = detail !== null
  try {
    if (keepIfLost) listenForRetry()
    void post(payload).then((result) => {
      if (keepIfLost && result === "retry") keepForLater(payload)
    }).catch(() => {})
  } catch {
    // Avisar de un error nunca debe provocar otro.
  }
}