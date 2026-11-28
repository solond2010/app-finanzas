// Guardado de movimientos por tandas.
//
// Antes, cada cambio mandaba TODOS los movimientos del usuario en una sola
// petición. Con muchos movimientos eso rompía el guardado (dirección
// demasiado larga en Supabase, y con ~17.000 el límite de 4,5 MB de Vercel).
// Ahora solo se mandan los movimientos nuevos o cambiados, en tandas de 200,
// con reintentos. Si una tanda falla, lo que no se confirmó sigue pendiente y
// se reintenta después; nunca se borra nada en el servidor por un fallo.

export const SYNC_BATCH_SIZE = 200

export type TxRow = { id: string } & Record<string, unknown>
export type TxBatch = { rows: TxRow[]; deleteIds: string[] }

/** Huella de una fila: si no cambia, la fila no hace falta volver a enviarla. */
export function fingerprint(row: TxRow): string {
  return JSON.stringify(row)
}

/** Filas nuevas o distintas de lo último confirmado por el servidor. */
export function changedRows(rows: TxRow[], synced: ReadonlyMap<string, string>): TxRow[] {
  return rows.filter((row) => synced.get(row.id) !== fingerprint(row))
}

/** Reparte filas y borrados en tandas de como mucho `size` elementos. */
export function planBatches(rows: TxRow[], deleteIds: string[], size = SYNC_BATCH_SIZE): TxBatch[] {
  if (size <= 0) throw new Error("size debe ser > 0")
  const batches: TxBatch[] = []
  for (let i = 0; i < rows.length; i += size) batches.push({ rows: rows.slice(i, i + size), deleteIds: [] })
  for (let i = 0; i < deleteIds.length; i += size) batches.push({ rows: [], deleteIds: deleteIds.slice(i, i + size) })
  return batches
}

export type RunBatchesOptions = {
  send: (batch: TxBatch, index: number) => Promise<void>
  /** Se llama tras cada tanda confirmada: aquí se marca como guardada. */
  onBatchSaved?: (batch: TxBatch) => void
  /** Movimientos (filas + borrados) confirmados / total. */
  onProgress?: (done: number, total: number) => void
  retries?: number
  wait?: (ms: number) => Promise<void>
  retryDelaysMs?: number[]
}

/**
 * Envía las tandas en orden. Cada tanda se reintenta `retries` veces; si
 * sigue fallando, se lanza el error y las tandas siguientes no se envían (se
 * reintentarán en la próxima sincronización). Las ya confirmadas no se repiten.
 */
export async function runBatches(batches: TxBatch[], opts: RunBatchesOptions): Promise<void> {
  const retries = opts.retries ?? 2
  const delays = opts.retryDelaysMs ?? [500, 1500, 4000]
  const wait = opts.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const total = batches.length
  const size = (batch: TxBatch) => batch.rows.length + batch.deleteIds.length
  const totalItems = batches.reduce((sum, batch) => sum + size(batch), 0)
  let doneItems = 0
  opts.onProgress?.(0, totalItems)
  for (let index = 0; index < total; index++) {
    const batch = batches[index]
    for (let attempt = 0; ; attempt++) {
      try {
        await opts.send(batch, index)
        break
      } catch (error) {
        if (attempt >= retries) throw error
        await wait(delays[Math.min(attempt, delays.length - 1)])
      }
    }
    opts.onBatchSaved?.(batch)
    doneItems += size(batch)
    opts.onProgress?.(doneItems, totalItems)
  }
}

/** Actualiza las huellas tras una tanda confirmada. */
export function markBatchSaved(synced: Map<string, string>, batch: TxBatch) {
  for (const row of batch.rows) synced.set(row.id, fingerprint(row))
  for (const id of batch.deleteIds) synced.delete(id)
}
