/**
 * Tras elegir una opción, en táctil (sobre todo iOS) el navegador dispara
 * un mousedown de compatibilidad. Base UI abre el Select en mousedown, así
 * que ese toque fantasma vuelve a abrir la lista que se acababa de cerrar.
 */
export const SELECT_REOPEN_GUARD_MS = 500

export function shouldIgnoreSelectReopen(
  lastSelectedAt: number,
  now = Date.now(),
  guardMs = SELECT_REOPEN_GUARD_MS,
): boolean {
  return lastSelectedAt > 0 && now - lastSelectedAt < guardMs
}
