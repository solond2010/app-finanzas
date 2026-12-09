/**
 * Un solo desplegable Select abierto a la vez.
 * Base UI, en modo modal, pone una capa que tapa el otro filtro: el clic
 * cierra el primero pero no abre el segundo. Con teclado se pueden abrir
 * los dos, y Escape solo cierra el que tiene el foco.
 */

type SelectCloser = () => void

const openSelects = new Set<SelectCloser>()
let escapeListening = false

function onEscapeCapture(event: KeyboardEvent) {
  if (event.key !== "Escape") return
  if (openSelects.size === 0) return
  closeAllSelects()
}

function ensureEscapeListener() {
  if (escapeListening || typeof window === "undefined") return
  escapeListening = true
  window.addEventListener("keydown", onEscapeCapture, true)
}

export function registerOpenSelect(close: SelectCloser): () => void {
  openSelects.add(close)
  ensureEscapeListener()
  return () => {
    openSelects.delete(close)
  }
}

export function closeOtherSelects(self: SelectCloser) {
  for (const close of [...openSelects]) {
    if (close !== self) close()
  }
}

export function closeAllSelects() {
  for (const close of [...openSelects]) close()
}

export function openSelectCount() {
  return openSelects.size
}
