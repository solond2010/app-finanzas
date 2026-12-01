// Pareja de movimientos de un traspaso: el mismo modelo que usa la web
// (handleTransfer en quick-actions) y el Atajo. Gasto en origen + ingreso
// en destino, categoría Transferencia y etiquetas traspaso / traspaso:id
// para que countsTowardCashFlow no los cuente como gasto ni ingreso.

import { transferDescription } from "@/lib/transfer-description"

export const TRANSFER_CATEGORY = "Transferencia"
export const TRANSFER_TAG = "traspaso"

export function isTransferTagList(tags?: string[] | null): boolean {
  return tags?.includes(TRANSFER_TAG) ?? false
}

export type TransferPairInput = {
  sourceId: string
  destinationId: string
  sourceAmount: number
  destinationAmount: number
  fecha: string
  note: string
  sourceName: string
  destinationName: string
  outgoingId: string
  incomingId: string
  pairId: string
  extraTags?: string[]
  createdAt: string
  userId?: string
}

export type TransferMovement = {
  id: string
  cuenta_id: string
  monto: number
  fecha: string
  tipo: "gasto" | "ingreso"
  categoria: string
  es_necesidad: boolean
  descripcion: string
  tags: string[]
  created_at: string
  user_id?: string
}

export function buildTransferPair(input: TransferPairInput): {
  descripcion: string
  tags: string[]
  outgoing: TransferMovement
  incoming: TransferMovement
} {
  const descripcion = transferDescription(input.note, input.sourceName, input.destinationName)
  const tags = [TRANSFER_TAG, ...(input.extraTags ?? []), `${TRANSFER_TAG}:${input.pairId}`]
  const shared = {
    fecha: input.fecha,
    categoria: TRANSFER_CATEGORY,
    es_necesidad: false,
    descripcion,
    tags,
    created_at: input.createdAt,
    ...(input.userId ? { user_id: input.userId } : {}),
  }
  return {
    descripcion,
    tags,
    outgoing: {
      id: input.outgoingId,
      cuenta_id: input.sourceId,
      monto: input.sourceAmount,
      tipo: "gasto",
      ...shared,
    },
    incoming: {
      id: input.incomingId,
      cuenta_id: input.destinationId,
      monto: input.destinationAmount,
      tipo: "ingreso",
      ...shared,
    },
  }
}
