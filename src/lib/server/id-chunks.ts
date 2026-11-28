/**
 * Las consultas `.in("id", ids)` meten cada id en la dirección de la petición
 * a Supabase. Con muchos movimientos (≈1.600 ids ≈ 64 KB) Cloudflare corta la
 * petición (error 520) y el guardado falla entero. Partiendo los ids en trozos
 * pequeños, cada dirección queda acotada (100 ids ≈ 4 KB) sea cual sea el total.
 */
export const ID_CHUNK = 100

export function chunk<T>(items: T[], size = ID_CHUNK): T[][] {
  if (size <= 0) throw new Error("size debe ser > 0")
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** Ejecuta `run` por trozos de ids, en serie. Para en el primer error. */
export async function forEachIdChunk<R>(
  ids: string[],
  run: (part: string[]) => PromiseLike<{ data?: R[] | null; error: { message: string } | null }>,
  size = ID_CHUNK,
): Promise<{ data: R[]; error: { message: string } | null }> {
  const data: R[] = []
  for (const part of chunk(ids, size)) {
    const result = await run(part)
    if (result.error) return { data, error: result.error }
    if (result.data) data.push(...result.data)
  }
  return { data, error: null }
}
