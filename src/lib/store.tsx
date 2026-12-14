"use client"

import { registerCategoryIcons } from "@/components/icons/category-icon"
import { findBlockingCategory, transactionMatchesCategoryKind } from "./category-names"
import { DEFAULT_CATEGORY_COLOR, isMissingCategoryColor, normalizeCategoryColor } from "./category-color"
import { createContext, useContext, useReducer, useEffect, useCallback, useMemo, useRef, useState, type ReactNode } from "react"
import { dbSelect, dbUpsert, dbDeleteIn } from "./db-client"
import { changedRows, fingerprint, markBatchSaved, planBatches, runBatches, SYNC_BATCH_SIZE, type TxRow } from "./sync-batches"
import { signedAmount, isInitialTx, isLocalOnlyOpeningTx, collectSaldoDeltas, transactionsForSync, isPendingSaldoDelta, type PendingSaldoDelta } from "./saldo-sync"
import { reportClientError } from "./report-error-client"
import { describeSyncFailure } from "./sync-failure-reason"
import { isSyncNetworkError } from "./sync-offline-notice"
import { type CurrencyCode, refreshExchangeRates } from "./currency"
import { buildPreciseNetWorthHistory, hasTransferPair, isTransfer } from "./calculations"
import { sinkingFundAfterRemovingAccount } from "./sinking-fund"
import { localDateKey, parseLocalDate } from "./date-utils"
import type { InterestFrequency } from "./remunerated-accounts"

export interface Account {
  id: string
  nombre: string
  tipo: "emergencia" | "ahorro" | "inversion" | "efectivo" | "gastos" | "remunerada" | "deposito"
  banco: string
  saldo: number
  currency: CurrencyCode
  objetivo: number | null
  limite_mensual: number | null
  color: string
  /** Logo subido por el usuario (Supabase Storage). Si no hay, se usa el logo de un banco reconocido o un icono por tipo. */
  logoUrl?: string
  /** Parámetros opcionales de una cuenta remunerada; las estimaciones nunca forman parte del saldo. */
  interest_tae?: number | null
  interest_frequency?: InterestFrequency | null
  interest_start_date?: string | null
  interest_last_payment_date?: string | null
  interest_balance_cap?: number | null
}

export interface Transaction {
  id: string
  cuenta_id: string
  monto: number
  fecha: string
  tipo: "ingreso" | "gasto"
  categoria: string
  es_necesidad: boolean
  descripcion: string
  tags: string[]
  // Tienda del supermercado. Opcional: ausente en diarios antiguos y en
  // clientes que aún no tenían el campo, para no enviarlo al sincronizar.
  tienda?: string
  // Momento real de creación del registro (no el día del movimiento, que es
  // `fecha`). Permite ordenar varias transacciones del mismo día en el
  // histórico de patrimonio. Opcional porque las filas anteriores a la
  // migración `supabase-transactions-timestamp.sql` no la tenían.
  created_at?: string
  // Solo en memoria: un residual que normalize crea al cargar. No se envía ni se borra en el servidor.
  localOnly?: boolean
}

export interface SinkingFund {
  id: string
  nombre: string
  cantidad_objetivo: number
  fecha_limite: string
  ahorrado_actual: number
  cuenta_id: string
  /** Varias cuentas; si falta o está vacía, cuenta solo cuenta_id (metas actuales). */
  cuenta_ids?: string[]
}

export interface MonthlySummary {
  mes: string
  ingresos: number
  gastos: number
}

export interface NetWorthSnapshot {
  mes: string
  patrimonio: number
  /** Fecha (ISO, solo día) del punto, cuando aplica — permite sustituir el
   * ledger de inversión por su valor de mercado DE ESE DÍA en vez de uno
   * constante de hoy (ver dashboard-content.tsx). */
  date?: string
}

export type CategoryKind = "ingreso" | "gasto" | "both"

export interface Category {
  id: string
  name: string
  color: string
  kind?: CategoryKind
  /** Icono elegido (clave de CATEGORY_ICON_CHOICES); null/ausente = automático. */
  icon?: string | null
  /**
   * Solo en memoria: el color se rellenó al cargar porque en la BD estaba vacío.
   * No se envía al sincronizar, para no escribirlo como un cambio.
   */
  colorDefaulted?: boolean
}

export interface Budget {
  id: string
  category_id: string
  amount: number
  month: string
  /** Lo rellena el servidor con el usuario conectado; el navegador no lo envía. */
  user_id?: string
}

export interface FinanceState {
  accounts: Account[]
  transactions: Transaction[]
  sinkingFunds: SinkingFund[]
  categories: Category[]
  budgets: Budget[]
}

type SyncStatus = "idle" | "syncing" | "saved" | "error" | "offline"
type SyncStep = "cuentas" | "movimientos" | "fondos" | "categorías" | "presupuestos" | "borrados"

class FinanceSyncError extends Error {
  constructor(readonly step: SyncStep, cause: unknown) {
    super(`Falló la sincronización en ${step}`, { cause })
    this.name = "FinanceSyncError"
  }
}

type Action =
  | { type: "SET_STATE"; payload: FinanceState }
  | { type: "ADD_ACCOUNT"; payload: Account; initialBalanceDate?: string; initialBalanceCreatedAt?: string }
  | { type: "UPDATE_ACCOUNT"; payload: Account; adjustment?: Transaction }
  | { type: "DELETE_ACCOUNT"; payload: string }
  | { type: "ADD_TRANSACTION"; payload: Transaction }
  | { type: "ADD_TRANSFER"; payload: [Transaction, Transaction] }
  | { type: "ADD_TRANSACTIONS"; payload: Transaction[] }
  // Importación de un extracto: keepBalance = el saldo actual ya incluye esos
  // movimientos (se ajusta el saldo inicial hacia atrás en vez del saldo).
  | { type: "IMPORT_TRANSACTIONS"; payload: Transaction[]; accountId: string; keepBalance: boolean }
  | { type: "UNDO_IMPORT"; ids: string[]; accountId: string; keepBalance: boolean; initialBefore: Transaction | null }
  | { type: "UPDATE_TRANSACTION"; payload: Transaction }
  | { type: "DELETE_TRANSACTION"; payload: string }
  | { type: "ADD_SINKING_FUND"; payload: SinkingFund }
  | { type: "UPDATE_SINKING_FUND"; payload: SinkingFund }
  | { type: "DELETE_SINKING_FUND"; payload: string }
  | { type: "RESET" }
  | { type: "ADD_CATEGORY"; payload: Omit<Category, 'id'> & { id?: string } }
  | { type: "UPDATE_CATEGORY"; payload: Category }
  | { type: "DELETE_CATEGORY"; payload: string }
  | { type: "ADD_BUDGET"; payload: Omit<Budget, 'id'> & { id?: string } }
  | { type: "UPDATE_BUDGET"; payload: Budget }
  | { type: "DELETE_BUDGET"; payload: string }

// Categorías predeterminadas, separadas por tipo (ingreso / gasto / ambos).
const DEFAULT_CATEGORY_DEFS: { name: string; kind: CategoryKind }[] = [
  // Ingresos
  { name: "Salario", kind: "ingreso" },
  { name: "Freelance", kind: "ingreso" },
  { name: "Negocio", kind: "ingreso" },
  { name: "Inversión", kind: "ingreso" },
  { name: "Dividendos", kind: "ingreso" },
  { name: "Intereses", kind: "ingreso" },
  { name: "Rentas", kind: "ingreso" },
  { name: "Reembolso", kind: "ingreso" },
  { name: "Regalo", kind: "ingreso" },
  { name: "Venta", kind: "ingreso" },
  { name: "Bonus", kind: "ingreso" },
  { name: "Otros ingresos", kind: "ingreso" },
  // Gastos
  { name: "Supermercado", kind: "gasto" },
  { name: "Restaurantes", kind: "gasto" },
  { name: "Cena", kind: "gasto" },
  { name: "Transporte", kind: "gasto" },
  { name: "Coche", kind: "gasto" },
  { name: "Vivienda", kind: "gasto" },
  { name: "Alquiler", kind: "gasto" },
  { name: "Suministros", kind: "gasto" },
  { name: "Internet", kind: "gasto" },
  { name: "Móvil", kind: "gasto" },
  { name: "Suscripciones", kind: "gasto" },
  { name: "Spotify", kind: "gasto" },
  { name: "Ocio", kind: "gasto" },
  { name: "Ropa", kind: "gasto" },
  { name: "Salud", kind: "gasto" },
  { name: "Gym", kind: "gasto" },
  { name: "Educación", kind: "gasto" },
  { name: "Viajes", kind: "gasto" },
  { name: "Mascotas", kind: "gasto" },
  { name: "Regalos", kind: "gasto" },
  { name: "Impuestos", kind: "gasto" },
  { name: "Hogar", kind: "gasto" },
  { name: "Tecnología", kind: "gasto" },
  { name: "Otros gastos", kind: "gasto" },
  // Ambos
  { name: "Transferencia", kind: "both" },
  { name: "Otros", kind: "both" },
]

const CATEGORY_PALETTE = ["#3b82f6", "#10b981", "#ef4444", "#f59e0b", "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16"]

const DIACRITICS = new RegExp("[\\u0300-\\u036f]", "g")

function slugifyCategory(name: string): string {
  return "cat_" + name.toLowerCase().normalize("NFD").replace(DIACRITICS, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")
}

const DEFAULT_CATEGORIES: Category[] = DEFAULT_CATEGORY_DEFS.map((d, i) => ({
  id: slugifyCategory(d.name),
  name: d.name,
  color: CATEGORY_PALETTE[i % CATEGORY_PALETTE.length],
  kind: d.kind,
}))

// Rellena `kind` en las categorías antiguas (por id) y deja las personalizadas
// sin tipo conocido como "both" para que sigan apareciendo en ambos formularios.
// Las categorías predeterminadas SOLO se siembran si el usuario aún no tiene
// ninguna (cuenta nueva). Antes se volvían a añadir en cada carga todas las
// predeterminadas que faltaban, así que las que el usuario borraba
// «resucitaban» y el siguiente sync las volvía a subir a Supabase.
export function mergeDefaultCategories(loaded: Category[]): Category[] {
  if (loaded.length === 0) return DEFAULT_CATEGORIES
  return loaded.map((c) => {
    if (c.kind) return c
    const def = DEFAULT_CATEGORIES.find((d) => d.id === c.id)
    return { ...c, kind: def?.kind ?? "both" }
  })
}

/**
 * ¿Hay datos financieros del usuario en la nube?
 * Solo cuentas / movimientos / fondos: las categorías por defecto NO cuentan.
 * Si contaran, un remoto «vacío + categorías» impediría restaurar la copia
 * local y re-subirla tras un wipe o un fallo parcial en el servidor.
 */
export function hasRemoteData(remote: FinanceState | null | undefined): remote is FinanceState {
  return !!remote && (remote.accounts.length > 0 || remote.transactions.length > 0 || remote.sinkingFunds.length > 0)
}

type AccountRow = {
  id: string
  nombre: string
  tipo: Account["tipo"]
  banco: string | null
  saldo: number | string
  currency?: CurrencyCode | null
  objetivo: number | string | null
  limite_mensual: number | string | null
  color: string | null
  logo_url?: string | null
  interest_tae?: number | string | null
  interest_frequency?: InterestFrequency | null
  interest_start_date?: string | null
  interest_last_payment_date?: string | null
  interest_balance_cap?: number | string | null
}

type TransactionRow = {
  id: string
  cuenta_id: string
  monto: number | string
  fecha: string
  tipo: Transaction["tipo"]
  categoria: string
  es_necesidad: boolean
  descripcion: string | null
  tags: unknown
  tienda?: string | null
  created_at?: string
}

type SinkingFundRow = {
  id: string
  nombre: string | null
  objetivo: number | string | null
  ahorrado: number | string | null
  fecha_limite: string | null
  cuenta_id?: string | null
  cuenta_ids?: string[] | null
}

type TransactionPayload = Omit<TransactionRow, "monto" | "tags" | "descripcion" | "tienda"> & { monto: number; tags: string[]; descripcion: string; tienda?: string }

export const defaultState: FinanceState = {
  // Una cuenta nueva empieza vacía: el usuario crea sus propias cuentas
  // (Cuentas muestra «Sin cuentas aún» + «Crear primera cuenta»).
  accounts: [],
  transactions: [],
  sinkingFunds: [],
  categories: DEFAULT_CATEGORIES,
  budgets: [],
}

export function reducer(state: FinanceState, action: Action): FinanceState {
  switch (action.type) {
    case "SET_STATE":
      return normalizeFinanceState(action.payload)
    case "RESET":
      return defaultState
    case "ADD_ACCOUNT": {
      const newAccount = { ...action.payload }
      const newTransactions = [...state.transactions]
      if (newAccount.saldo !== 0) {
        newTransactions.push({
          id: `init_${newAccount.id}`,
          cuenta_id: newAccount.id,
          monto: newAccount.saldo,
          fecha: action.initialBalanceDate ?? localDateKey(),
          tipo: "ingreso",
          categoria: "Saldo inicial",
          es_necesidad: false,
          descripcion: `Saldo inicial de ${newAccount.nombre}`,
          tags: [],
          created_at: action.initialBalanceCreatedAt ?? new Date().toISOString(),
        })
      }
      return { ...state, accounts: [...state.accounts, newAccount], transactions: newTransactions }
    }
    case "UPDATE_ACCOUNT": {
      // Si se edita el saldo de una cuenta ya existente, generamos una transacción
      // de ajuste por la diferencia en vez de sobrescribir el campo a secas.
      // Si no, el saldo mostrado (dato persistido) se desincroniza silenciosamente
      // del historial de transacciones real (que es lo que usa el detalle de cuenta
      // para calcular ingresos/gastos/neto), como pasó con la cuenta "Papel".
      const prevAccount = state.accounts.find((a) => a.id === action.payload.id)
      const delta = prevAccount ? action.payload.saldo - prevAccount.saldo : 0
      const newTransactions =
        delta !== 0
          ? [
              ...state.transactions,
              {
                // Prefijo "adj_" para que isInitialBalanceTransaction() la excluya
                // de los totales de ingresos/gastos (no es actividad real del mes).
                id: action.adjustment?.id ?? `adj_${generateId()}`,
                cuenta_id: action.payload.id,
                monto: delta,
                fecha: action.adjustment?.fecha ?? localDateKey(),
                tipo: "ingreso" as const,
                categoria: "Ajuste de saldo",
                es_necesidad: false,
                descripcion: `Ajuste de saldo de ${action.payload.nombre}`,
                tags: [],
                created_at: action.adjustment?.created_at ?? new Date().toISOString(),
              },
            ]
          : state.transactions
      return {
        ...state,
        accounts: state.accounts.map((a) => (a.id === action.payload.id ? action.payload : a)),
        transactions: newTransactions,
      }
    }
    case "DELETE_ACCOUNT": {
      // Al borrar una cuenta se van sus transacciones. Si había un traspaso
      // hacia/desde otra cuenta, la pata que queda quedaría etiquetada
      // "traspaso" para siempre y desaparecería de ingresos/gastos aunque el
      // dinero sí esté en el perímetro restante. Se le quita el tag.
      const deletedId = action.payload
      const deletedTransfers = state.transactions.filter((t) => t.cuenta_id === deletedId && isTransfer(t))
      const deletedTransferPairTags = new Set(
        deletedTransfers
          .filter((t) => hasTransferPair(t, state.transactions))
          .flatMap((t) => t.tags?.filter((tag) => tag.startsWith("traspaso:")) ?? [])
      )
      const remaining = state.transactions
        .filter((t) => t.cuenta_id !== deletedId)
        .map((t) => {
          if (!isTransfer(t)) return t
          const pairTag = t.tags?.find((tag) => tag.startsWith("traspaso:"))
          const pairedById = pairTag != null && deletedTransferPairTags.has(pairTag)
          const wasPaired = deletedTransfers.some(
            (d) => d.tipo !== t.tipo && (
              pairedById
                ? d.tags?.includes(pairTag!)
                : !pairTag && !d.tags?.some((tag) => tag.startsWith("traspaso:")) && d.monto === t.monto && d.fecha === t.fecha
            )
          )
          if (!wasPaired) return t
          return { ...t, tags: t.tags.filter((tag) => tag !== "traspaso" && !tag.startsWith("traspaso:")) }
        })
      return {
        ...state,
        accounts: state.accounts.filter((a) => a.id !== deletedId),
        transactions: remaining,
        sinkingFunds: state.sinkingFunds
          .map((s) => sinkingFundAfterRemovingAccount(s, deletedId))
          .filter((s): s is SinkingFund => s !== null),
      }
    }
    case "ADD_TRANSACTION": {
      // created_at se fija aquí (punto único) en vez de en cada sitio que
      // despacha ADD_TRANSACTION, para poder ordenar por hora real de alta
      // varias transacciones del mismo día en el histórico de patrimonio.
      const newTransaction = { ...action.payload, created_at: action.payload.created_at ?? new Date().toISOString() }
      return {
        ...state,
        transactions: [...state.transactions, newTransaction],
        accounts: state.accounts.map((a) =>
          a.id === newTransaction.cuenta_id ? { ...a, saldo: a.saldo + signedAmount(newTransaction) } : a
        ),
      }
    }
    case "ADD_TRANSFER": {
      // Traspasos son una sola acción para que el ledger y los saldos nunca
      // queden temporalmente con solo una de sus dos patas.
      const transfers = action.payload.map((transaction) => ({
        ...transaction,
        created_at: transaction.created_at ?? new Date().toISOString(),
      }))
      const deltas = new Map<string, number>()
      for (const transaction of transfers) {
        deltas.set(transaction.cuenta_id, (deltas.get(transaction.cuenta_id) ?? 0) + signedAmount(transaction))
      }
      return {
        ...state,
        transactions: [...state.transactions, ...transfers],
        accounts: state.accounts.map((account) => {
          const delta = deltas.get(account.id) ?? 0
          return delta === 0 ? account : { ...account, saldo: account.saldo + delta }
        }),
      }
    }
    case "ADD_TRANSACTIONS":
      return action.payload.reduce((next, transaction) => reducer(next, { type: "ADD_TRANSACTION", payload: transaction }), state)
    case "IMPORT_TRANSACTIONS": {
      if (!action.keepBalance) return reducer(state, { type: "ADD_TRANSACTIONS", payload: action.payload })
      const now = new Date().toISOString()
      const imported = action.payload.map((t) => ({ ...t, created_at: t.created_at ?? now }))
      const sum = imported.reduce((acc, t) => acc + signedAmount(t), 0)
      const earliest = imported.reduce((min, t) => (t.fecha < min ? t.fecha : min), localDateKey())
      const initial = state.transactions.find((t) => t.cuenta_id === action.accountId && isInitialTx(t))
      const initialSigned = (initial ? signedAmount(initial) : 0) - sum
      const dayBefore = (() => { const d = parseLocalDate(earliest); d.setDate(d.getDate() - 1); return localDateKey(d) })()
      const account = state.accounts.find((a) => a.id === action.accountId)
      const nextInitial: Transaction = {
        ...(initial ?? { id: `init_${action.accountId}`, cuenta_id: action.accountId, categoria: "Saldo inicial", es_necesidad: false, descripcion: `Saldo inicial de ${account?.nombre ?? "la cuenta"}`, tags: [], created_at: now }),
        monto: Math.round(Math.abs(initialSigned) * 100) / 100,
        tipo: initialSigned < 0 ? "gasto" : "ingreso",
        fecha: initial && initial.fecha < dayBefore ? initial.fecha : dayBefore,
      }
      const others = state.transactions.filter((t) => t !== initial)
      return { ...state, transactions: [...others, nextInitial, ...imported] }
    }
    case "UNDO_IMPORT": {
      const ids = new Set(action.ids)
      const removed = state.transactions.filter((t) => ids.has(t.id))
      let transactions = state.transactions.filter((t) => !ids.has(t.id))
      if (!action.keepBalance) {
        const delta = removed.reduce((acc, t) => acc + signedAmount(t), 0)
        return { ...state, transactions, accounts: state.accounts.map((a) => (a.id === action.accountId ? { ...a, saldo: a.saldo - delta } : a)) }
      }
      transactions = transactions.filter((t) => !(t.cuenta_id === action.accountId && isInitialTx(t)))
      if (action.initialBefore) transactions.push(action.initialBefore)
      return { ...state, transactions }
    }
    case "UPDATE_TRANSACTION":
      return updateTransactionWithBalance(state, action.payload)
    case "DELETE_TRANSACTION":
      return deleteTransactionWithBalance(state, action.payload)
    case "ADD_SINKING_FUND":
      return { ...state, sinkingFunds: [...state.sinkingFunds, action.payload] }
    case "UPDATE_SINKING_FUND":
      return { ...state, sinkingFunds: state.sinkingFunds.map((s) => (s.id === action.payload.id ? action.payload : s)) }
    case "DELETE_SINKING_FUND":
      return { ...state, sinkingFunds: state.sinkingFunds.filter((s) => s.id !== action.payload) }
    case "ADD_CATEGORY": {
      // Mismo nombre sí puede existir en gasto y en ingreso; no si el tipo
      // coincide o si una de las dos es «Ambos».
      if (findBlockingCategory(state.categories, action.payload.name, action.payload.kind)) return state
      const colorMissing = isMissingCategoryColor(action.payload.color)
      const added: Category = {
        ...action.payload,
        id: action.payload.id ?? generateId(),
        color: colorMissing ? DEFAULT_CATEGORY_COLOR : action.payload.color,
      }
      return { ...state, categories: [...state.categories, added] }
    }
    case "UPDATE_CATEGORY": {
      const previous = state.categories.find((c) => c.id === action.payload.id)
      if (!previous) return state
      const nextCategory: Category = { ...action.payload }
      if (isMissingCategoryColor(nextCategory.color)) {
        nextCategory.color = DEFAULT_CATEGORY_COLOR
        nextCategory.colorDefaulted = true
      } else if (previous.colorDefaulted && nextCategory.color === previous.color) {
        nextCategory.colorDefaulted = true
      } else {
        delete nextCategory.colorDefaulted
      }
      return {
        ...state,
        categories: state.categories.map((c) => c.id === action.payload.id ? nextCategory : c),
        // Solo remapea movimientos del mismo tipo: si hay «Inversión» en
        // ingresos y en gastos, renombrar una no debe arrastrar la otra.
        transactions: previous.name === action.payload.name ? state.transactions : state.transactions.map((t) => (
          t.categoria === previous.name && transactionMatchesCategoryKind(t, previous.kind)
            ? { ...t, categoria: action.payload.name }
            : t
        )),
      }
    }
    case "DELETE_CATEGORY":
      // Al borrar una categoría también eliminamos sus presupuestos dependientes
      // (budgets.category_id → categories.id) para no dejar filas huérfanas ni
      // violar la FK al sincronizar el borrado con Supabase.
      return {
        ...state,
        categories: state.categories.filter((c) => c.id !== action.payload),
        budgets: state.budgets.filter((b) => b.category_id !== action.payload),
      }
    case "ADD_BUDGET":
      return { ...state, budgets: [...state.budgets, { id: action.payload.id ?? generateId(), ...action.payload }] }
    case "UPDATE_BUDGET":
      return { ...state, budgets: state.budgets.map((b) => (b.id === action.payload.id ? action.payload : b)) }
    case "DELETE_BUDGET":
      return { ...state, budgets: state.budgets.filter((b) => b.id !== action.payload) }
    default:
      return state
  }
}

function updateTransactionWithBalance(state: FinanceState, updated: Transaction): FinanceState {
  const prev = state.transactions.find((t) => t.id === updated.id)
  if (!prev) return { ...state, transactions: state.transactions.map((t) => (t.id === updated.id ? updated : t)) }

  const withPrevReverted = state.accounts.map((a) =>
    a.id === prev.cuenta_id ? { ...a, saldo: a.saldo - signedAmount(prev) } : a
  )

  const withUpdatedApplied = withPrevReverted.map((a) =>
    a.id === updated.cuenta_id ? { ...a, saldo: a.saldo + signedAmount(updated) } : a
  )

  return {
    ...state,
    accounts: withUpdatedApplied,
    transactions: state.transactions.map((t) => (t.id === updated.id ? updated : t)),
  }
}

function deleteTransactionWithBalance(state: FinanceState, id: string): FinanceState {
  const deleted = state.transactions.find((t) => t.id === id)
  if (!deleted) return { ...state, transactions: state.transactions.filter((t) => t.id !== id) }
  // Un inicial sintético (localOnly) solo se quita de la vista; no toca el saldo ni el servidor.
  // Borrar un inicial real sí mueve el saldo, para no dejar una cuenta nueva con saldo y sin movimiento.
  if (isLocalOnlyOpeningTx(deleted)) return { ...state, transactions: state.transactions.filter((t) => t.id !== id) }

  return {
    ...state,
    transactions: state.transactions.filter((t) => t.id !== id),
    accounts: state.accounts.map((a) =>
      a.id === deleted.cuenta_id ? { ...a, saldo: a.saldo - signedAmount(deleted) } : a
    ),
  }
}

interface FinanceContextValue {
  state: FinanceState
  dispatch: React.Dispatch<Action>
  loading: boolean
}

const FinanceContext = createContext<FinanceContextValue | null>(null)
// El estado de sincronización vive en su propio contexto: cambia dos veces por
// cada dispatch ("syncing" → "saved") y solo lo consume el indicador del
// sidebar — si viviera en FinanceContext, cada sync re-renderizaría todos los
// consumidores de useFinance() de la app dos veces extra. `retrySync` es
// estable (useCallback), así que viaja aquí en vez de en FinanceContext: solo
// cambia la referencia del objeto cuando cambia `status`, no en cada dispatch.
interface SyncStatusContextValue {
  status: SyncStatus
  failedStep: SyncStep | null
  retrySync: () => void
  lastSyncedAt: number | null
  localBackupStatus: "idle" | "saved" | "error"
  retryLocalBackup: () => void
  pendingSync: boolean
  /** Tandas de movimientos enviadas / total, mientras se guardan varias. */
  progress: { done: number; total: number } | null
}
const SyncStatusContext = createContext<SyncStatusContextValue>({ status: "idle", failedStep: null, retrySync: () => {}, lastSyncedAt: null, localBackupStatus: "idle", retryLocalBackup: () => {}, pendingSync: false, progress: null })

const LOCAL_STATE_KEY = "app-finanzas-data"
const LOCAL_OUTBOX_KEY = "app-finanzas-outbox-v1"
const LOCAL_JOURNAL_KEY = "app-finanzas-journal-v1"
const LOCAL_SYNCED_AT_KEY = "app-finanzas-last-synced-at"

type LocalJournal = { version: 1; writtenAt: number; state: FinanceState; pendingSync: boolean; pendingDeletes: Record<keyof PendingDeletes, string[]>; pendingSaldoDeltas?: PendingSaldoDelta[] }

function writeLocalJournal(state: FinanceState, pending: PendingDeletes, pendingSync = false, saldoDeltas: PendingSaldoDelta[] = []) {
  const journal: LocalJournal = {
    version: 1,
    writtenAt: Date.now(),
    state,
    pendingSync,
    pendingDeletes: serializePendingDeletes(pending) as LocalJournal["pendingDeletes"],
    pendingSaldoDeltas: saldoDeltas,
  }
  // Una sola escritura hace atómicos snapshot + borrados pendientes: evita que
  // un cierre entre ambas escrituras resucite una cuenta recién eliminada.
  localStorage.setItem(LOCAL_JOURNAL_KEY, JSON.stringify(journal))
  // El diario sustituye las dos claves antiguas (estado y outbox separados).
  // Borrarlas evita duplicar todo el historial y agotar la cuota del navegador.
  try { localStorage.removeItem(LOCAL_STATE_KEY) } catch {}
  try { localStorage.removeItem(LOCAL_OUTBOX_KEY) } catch {}
}

function serializePendingDeletes(pending: PendingDeletes) {
  return Object.fromEntries(Object.entries(pending).map(([key, ids]) => [key, [...ids]]))
}

function readLocalJournal(): LocalJournal | null {
  try {
    const raw = localStorage.getItem(LOCAL_JOURNAL_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<LocalJournal>
    const state = hydrateFinanceState(value.state)
    if (value.version !== 1 || !state || typeof value.pendingSync !== "boolean" || !value.pendingDeletes || typeof value.pendingDeletes !== "object") return null
    return { ...value, state } as LocalJournal
  } catch { return null }
}

function hasPendingLocalChanges() {
  try {
    const journal = readLocalJournal()
    if (journal?.pendingSync || (journal && Object.values(journal.pendingDeletes).some((ids) => Array.isArray(ids) && ids.length > 0)) || (journal?.pendingSaldoDeltas && journal.pendingSaldoDeltas.length > 0)) return true
    return localStorage.getItem(LOCAL_OUTBOX_KEY) !== null
  } catch { return false }
}

function restorePendingDeletes(): PendingDeletes {
  const pending = emptyPendingDeletes()
  try {
    const journal = readLocalJournal()
    const raw = localStorage.getItem(LOCAL_OUTBOX_KEY)
    const parsed = journal?.pendingDeletes ?? (raw ? JSON.parse(raw) as Partial<Record<keyof PendingDeletes, unknown>> : null)
    if (!parsed) return pending
    for (const key of Object.keys(pending) as (keyof PendingDeletes)[]) {
      if (Array.isArray(parsed[key])) pending[key] = new Set(parsed[key].filter((id): id is string => typeof id === "string"))
    }
  } catch { /* se conserva la copia local aunque el outbox esté corrupto */ }
  return pending
}

function restorePendingSaldoDeltas(): PendingSaldoDelta[] {
  try {
    const journal = readLocalJournal()
    if (!Array.isArray(journal?.pendingSaldoDeltas)) return []
    return journal.pendingSaldoDeltas.filter(isPendingSaldoDelta)
  } catch {
    return []
  }
}


export function FinanceProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, defaultState)
  // Iconos elegidos por categoría: se registran antes de pintar los hijos para
  // que cualquier <CategoryIcon name=…> los muestre.
  useMemo(() => registerCategoryIcons(state.categories), [state.categories])
  const [loading, setLoading] = useState(true)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle")
  const [failedSyncStep, setFailedSyncStep] = useState<SyncStep | null>(null)
  const [localBackupStatus, setLocalBackupStatus] = useState<"idle" | "saved" | "error">("idle")
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [initialized, setInitialized] = useState(false)
  const [pendingSync, setPendingSync] = useState(false)
  const loadedRef = useRef(false)
  const syncChainRef = useRef(Promise.resolve())
  // El estado recién leído de Supabase no necesita volver a escribirse: sin
  // este flag, el efecto de sincronización (ver más abajo) reaccionaba a ESE
  // mismo SET_STATE y reenviaba un upsert completo de todas las tablas en
  // cada carga de página y cada vuelta de foco, sin que el usuario hubiera
  // cambiado nada.
  const skipNextSyncRef = useRef(false)
  // Borrados explícitos pendientes de enviar a Supabase (no espejo remoto).
  const pendingDeletesRef = useRef<PendingDeletes>(emptyPendingDeletes())
  const pendingSaldoDeltasRef = useRef<PendingSaldoDelta[]>([])
  // true tras cualquier acción del usuario aún no confirmada en remoto: evita
  // que un refetch al recuperar el foco pise cambios locales no sincronizados.
  const dirtyRef = useRef(false)
  // Generación de cambios locales: solo se limpia dirty si el sync terminó
  // sin que hubiera nuevas acciones en medio.
  const dirtyGenerationRef = useRef(0)
  // Huellas de lo que el servidor ya tiene: solo se envían movimientos nuevos o cambiados.
  const syncedTxRef = useRef<Map<string, string>>(new Map())
  const [syncProgress, setSyncProgress] = useState<{ done: number; total: number } | null>(null)

  // Una lectura completa de las cinco tablas confirma el estado de nube. Si
  // una escritura anterior falló después de guardar movimientos, esta lectura
  // evita dejar el indicador rojo obsoleto cuando el servidor ya tiene todo.
  const confirmRemoteSync = useCallback(() => {
    const confirmedAt = Date.now()
    setSyncStatus("saved")
    setFailedSyncStep(null)
    setPendingSync(false)
    setLastSyncedAt(confirmedAt)
    try { localStorage.setItem(LOCAL_SYNCED_AT_KEY, String(confirmedAt)) } catch { /* la lectura remota ya confirmó el estado */ }
  }, [])

  useEffect(() => {
    if (loadedRef.current) return
    loadedRef.current = true

    // Los tipos de cambio en vivo se piden en paralelo con los datos, y ambos
    // terminan antes de quitar el loading: así ninguna cifra convertida entre
    // divisas llega a pintarse con los valores de respaldo desactualizados.
    Promise.all([loadFromSupabase(), refreshExchangeRates()]).then(([remote]) => {
      const local = loadLocalBackup()
      const hasOutbox = typeof window !== "undefined" && hasPendingLocalChanges()
      if (hasOutbox && local) {
        pendingDeletesRef.current = restorePendingDeletes()
        pendingSaldoDeltasRef.current = restorePendingSaldoDeltas()
        dirtyRef.current = true
        dispatch({ type: "SET_STATE", payload: { ...local, categories: mergeDefaultCategories(local.categories) } })
      } else if (hasRemoteData(remote)) {
        skipNextSyncRef.current = true
        syncedTxRef.current = syncedTransactionFingerprints(remote.transactions)
        dispatch({ type: "SET_STATE", payload: { ...remote, categories: mergeDefaultCategories(remote.categories) } })
        confirmRemoteSync()
      } else {
        const hasLocalData = !!local && (local.accounts.length > 0 || local.transactions.length > 0 || local.sinkingFunds.length > 0)
        if (hasLocalData) {
          dispatch({ type: "SET_STATE", payload: { ...local, categories: mergeDefaultCategories(local.categories) } })
        } else if (remote && !hasOutbox) {
          // También puede estar correctamente sincronizada una cuenta nueva vacía.
          confirmRemoteSync()
        }
      }
    }).finally(() => {
      try {
        const savedAt = Number(localStorage.getItem(LOCAL_SYNCED_AT_KEY))
        if (Number.isFinite(savedAt) && savedAt > 0) setLastSyncedAt(savedAt)
      } catch { /* el estado financiero sigue disponible aunque falle el indicador */ }
      setLoading(false)
      setInitialized(true)
    })
  }, [confirmRemoteSync])

  // Una PWA anclada a la pantalla de inicio no se recarga al reabrirla: iOS
  // mantiene el mismo proceso web en segundo plano indefinidamente, así que
  // este componente nunca se vuelve a montar y loadedRef.current sigue en
  // true. Sin esto, cualquier cambio hecho desde otro sitio (otra pestaña,
  // el Atajo, otro dispositivo) se queda invisible hasta forzar una recarga
  // manual. Al recuperar el foco/visibilidad se vuelve a pedir todo a
  // Supabase, igual que en la carga inicial.
  // Solo "visibilitychange" (no "focus" ni "pageshow": disparan con mucha más
  // facilidad — p. ej. cada vez que un diálogo o input roba el foco — y aquí
  // solo interesa la transición real de app en segundo plano a primer plano).
  // El propio evento ya solo se dispara en transiciones reales según spec,
  // pero se añade además un margen mínimo entre refetch por seguridad.
  const lastRefetchRef = useRef(0)
  useEffect(() => {
    const refetchIfVisible = () => {
      if (document.visibilityState !== "visible") return
      // No pisar el estado local si hay cambios sin sincronizar o un sync en
      // curso: un SET_STATE remoto con skipNextSync borraría patrimonio/txs
      // que aún no han llegado a Supabase.
      if (dirtyRef.current) return
      const now = Date.now()
      if (now - lastRefetchRef.current < 10000) return
      lastRefetchRef.current = now
      loadFromSupabase().then((remote) => {
        if (dirtyRef.current) return
        if (remote) {
          skipNextSyncRef.current = true
          syncedTxRef.current = syncedTransactionFingerprints(remote.transactions)
          dispatch({ type: "SET_STATE", payload: { ...remote, categories: mergeDefaultCategories(remote.categories) } })
          confirmRemoteSync()
        }
      })
    }
    document.addEventListener("visibilitychange", refetchIfVisible)
    return () => document.removeEventListener("visibilitychange", refetchIfVisible)
  }, [confirmRemoteSync])

  // state en un ref: los reintentos disparados por setTimeout/eventos 'online'
  // deben sincronizar siempre el estado MÁS RECIENTE, no el que había en el
  // closure cuando se programó el reintento.
  const stateRef = useRef(state)
  useEffect(() => { stateRef.current = state }, [state])
  const retryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryAttemptRef = useRef(0)
  const mountedRef = useRef(true)
  useEffect(() => () => { mountedRef.current = false }, [])

  const clearRetry = useCallback(() => {
    if (retryTimeoutRef.current) { clearTimeout(retryTimeoutRef.current); retryTimeoutRef.current = null }
  }, [])

  // Backoff entre reintentos tras un fallo (3s, 8s, 20s, luego cada 30s): evita
  // machacar Supabase si está caído, pero sin dejar de intentarlo — cualquier
  // cambio de estado nuevo cancela este reintento y prueba de inmediato con el
  // dato fresco, así que en uso normal esto solo se nota si Supabase sigue
  // caído varios segundos seguidos.
  const RETRY_DELAYS = [3000, 8000, 20000, 30000]

  // attemptSync se reprograma a sí mismo vía setTimeout tras un fallo. Referenciar
  // la función directamente por su nombre dentro de su propio cuerpo dispara el
  // lint "accessed before it is declared" (y es fresco solo hasta que cambien sus
  // deps); pasando por un ref, el reintento programado siempre llama a la versión
  // más reciente sin ese problema.
  const attemptSyncRef = useRef<() => void>(() => {})

  const attemptSync = useCallback(() => {
    clearRetry()
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setPendingSync(dirtyRef.current)
      setSyncStatus("offline")
      return
    }
    setSyncStatus("syncing")
    setFailedSyncStep(null)
    // Copia de los borrados pendientes al inicio del intento: si el usuario
    // borra más cosas mientras corre el sync, esas IDs se acumulan en el ref
    // y no se pierden al limpiar solo las que este intento envió.
    const deletesSnapshot: PendingDeletes = {
      accounts: new Set(pendingDeletesRef.current.accounts),
      transactions: new Set(pendingDeletesRef.current.transactions),
      sinking_funds: new Set(pendingDeletesRef.current.sinking_funds),
      budgets: new Set(pendingDeletesRef.current.budgets),
      categories: new Set(pendingDeletesRef.current.categories),
    }
    const deltasSnapshot = pendingSaldoDeltasRef.current.slice()
    const generationAtStart = dirtyGenerationRef.current
    syncChainRef.current = syncChainRef.current
      .then(() => syncToSupabase(stateRef.current, deletesSnapshot, {
        saldoDeltas: deltasSnapshot,
        synced: syncedTxRef.current,
        // «Importando… X de N» solo cuando hay más de una tanda.
        onProgress: (done, total) => { if (mountedRef.current && total > SYNC_BATCH_SIZE) setSyncProgress(done < total ? { done, total } : null) },
      }))
      .then(() => {
        if (mountedRef.current) setSyncProgress(null)
        if (!mountedRef.current) return
        for (const id of deletesSnapshot.accounts) pendingDeletesRef.current.accounts.delete(id)
        for (const id of deletesSnapshot.transactions) pendingDeletesRef.current.transactions.delete(id)
        for (const id of deletesSnapshot.sinking_funds) pendingDeletesRef.current.sinking_funds.delete(id)
        for (const id of deletesSnapshot.budgets) pendingDeletesRef.current.budgets.delete(id)
        for (const id of deletesSnapshot.categories) pendingDeletesRef.current.categories.delete(id)
        const sentDeltaIds = new Set(deltasSnapshot.map((delta) => delta.id))
        pendingSaldoDeltasRef.current = pendingSaldoDeltasRef.current.filter((delta) => !sentDeltaIds.has(delta.id))
        if (dirtyGenerationRef.current === generationAtStart) {
          dirtyRef.current = false
          try {
            localStorage.removeItem(LOCAL_OUTBOX_KEY)
            writeLocalJournal(stateRef.current, emptyPendingDeletes(), false, [])
          } catch { /* Supabase ya confirmó el guardado */ }
        }
        retryAttemptRef.current = 0
        const savedAt = Date.now()
        setLastSyncedAt(savedAt)
        try { localStorage.setItem(LOCAL_SYNCED_AT_KEY, String(savedAt)) } catch { /* el estado ya quedó guardado en Supabase */ }
        setPendingSync(false)
        setSyncStatus("saved")
        setFailedSyncStep(null)
      })
      .catch((err) => {
        console.error("[Finance] Error al sincronizar con Supabase:", err)
        if (!mountedRef.current) return
        setSyncProgress(null)
        const step = err instanceof FinanceSyncError ? err.step : null
        setFailedSyncStep(step)
        // El motivo se registra también si el dispositivo está sin conexión: el
        // aviso queda guardado en el navegador y se envía al volver la red.
        reportClientError(new Error(`Fallo de sincronización financiera en ${step ?? "fase desconocida"}`), {
          detail: describeSyncFailure(err, {
            step,
            attempt: retryAttemptRef.current + 1,
            online: typeof navigator === "undefined" ? true : navigator.onLine,
          }),
        })
        if (isSyncNetworkError(err)) {
          setPendingSync(true)
          setSyncStatus("offline")
          if (typeof navigator !== "undefined" && !navigator.onLine) return
        } else {
          setSyncStatus("error")
        }
        // Los fallos de sincronización llegan al registro de Administración con
        // la fase y, en el detalle, el motivo ya limpio (código HTTP, causa
        // técnica sin ids ni importes, intento y conexión). El mensaje no cambia
        // para que sigan agrupándose igual.
        const delay = RETRY_DELAYS[Math.min(retryAttemptRef.current, RETRY_DELAYS.length - 1)]
        retryAttemptRef.current++
        retryTimeoutRef.current = setTimeout(() => attemptSyncRef.current(), delay)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearRetry])

  useEffect(() => { attemptSyncRef.current = attemptSync }, [attemptSync])

  const retrySync = useCallback(() => {
    retryAttemptRef.current = 0
    attemptSync()
  }, [attemptSync])

  const retryLocalBackup = useCallback(() => {
    try {
      writeLocalJournal(stateRef.current, dirtyRef.current ? pendingDeletesRef.current : emptyPendingDeletes(), dirtyRef.current, dirtyRef.current ? pendingSaldoDeltasRef.current : [])
      queueMicrotask(() => setLocalBackupStatus("saved"))
    } catch (error) {
      console.error("[Finance] No se pudo guardar la copia local:", error)
      queueMicrotask(() => setLocalBackupStatus("error"))
    }
  }, [])

  useEffect(() => {
    if (!initialized) return
    // Copia de seguridad local en cada cambio (red de seguridad ante pérdidas en
    // Supabase). La app la usa como fallback si Supabase está vacío/caído.
    try {
      writeLocalJournal(state, dirtyRef.current ? pendingDeletesRef.current : emptyPendingDeletes(), dirtyRef.current, dirtyRef.current ? pendingSaldoDeltasRef.current : [])
      queueMicrotask(() => setLocalBackupStatus("saved"))
    } catch (error) {
      console.error("[Finance] No se pudo guardar la copia local:", error)
      queueMicrotask(() => setLocalBackupStatus("error"))
    }
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false
      return
    }
    retryAttemptRef.current = 0
    // attemptSync() refleja en la UI ("syncing") el inicio de la sincronización
    // con Supabase (sistema externo) — uso previsto de un efecto, igual que antes
    // de que este cuerpo se moviera a una función reutilizable por los reintentos.
    attemptSync()
    return clearRetry
  }, [state, initialized, attemptSync, clearRetry])

  // Si el navegador pierde la conexión, no tiene sentido seguir reintentando
  // cada pocos segundos (solo va a fallar); en cuanto vuelve, se reintenta ya.
  useEffect(() => {
    const handleOnline = () => { retryAttemptRef.current = 0; attemptSync() }
    const handleOffline = () => {
      clearRetry()
      if (dirtyRef.current) {
        setPendingSync(true)
        setSyncStatus("offline")
      }
    }
    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)
    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
    }
  }, [attemptSync, clearRetry])

  // Envuelve dispatch para marcar dirty + acumular borrados explícitos antes
  // de reducir. SET_STATE (carga remota) no marca dirty.
  const trackedDispatch = useCallback((action: Action) => {
    let prepared: Action = action
    let nextState: FinanceState | null = null
    const today = localDateKey()
    if (action.type === "ADD_ACCOUNT" && action.payload.saldo !== 0) prepared = { ...action, initialBalanceDate: today, initialBalanceCreatedAt: new Date().toISOString() }
    if (action.type === "UPDATE_ACCOUNT") {
      const oldAccount = stateRef.current.accounts.find((account) => account.id === action.payload.id)
      const delta = oldAccount ? action.payload.saldo - oldAccount.saldo : 0
      if (delta !== 0) prepared = { ...action, adjustment: { id: `adj_${generateId()}`, cuenta_id: action.payload.id, monto: delta, fecha: today, tipo: "ingreso", categoria: "Ajuste de saldo", es_necesidad: false, descripcion: `Ajuste de saldo de ${action.payload.nombre}`, tags: [], created_at: new Date().toISOString() } }
    }
    if (action.type === "ADD_TRANSACTION" && !action.payload.created_at) prepared = { ...action, payload: { ...action.payload, created_at: new Date().toISOString() } }
    if (action.type === "ADD_TRANSFER") {
      const [outgoing, incoming] = action.payload
      prepared = {
        ...action,
        payload: [
          { ...outgoing, created_at: outgoing.created_at ?? new Date().toISOString() },
          { ...incoming, created_at: incoming.created_at ?? new Date().toISOString() },
        ],
      }
    }
    if (action.type === "ADD_TRANSACTIONS") prepared = { ...action, payload: action.payload.map((tx) => ({ ...tx, created_at: tx.created_at ?? new Date().toISOString() })) }
    if (action.type === "ADD_CATEGORY" && !action.payload.id) prepared = { ...action, payload: { ...action.payload, id: generateId() } }
    if (action.type === "ADD_BUDGET" && !action.payload.id) prepared = { ...action, payload: { ...action.payload, id: generateId() } }
    if (action.type !== "SET_STATE") {
      dirtyRef.current = true
      dirtyGenerationRef.current += 1
      collectDeletesFromAction(stateRef.current, prepared, pendingDeletesRef.current)
      const previous = stateRef.current
      const next = reducer(previous, prepared)
      nextState = next
      stateRef.current = next
      const { deltas } = collectSaldoDeltas(previous, next)
      if (deltas.length) pendingSaldoDeltasRef.current = [...pendingSaldoDeltasRef.current, ...deltas]
      try {
        writeLocalJournal(next, pendingDeletesRef.current, true, pendingSaldoDeltasRef.current)
        setLocalBackupStatus("saved")
      } catch (error) {
        console.error("[Finance] No se pudo guardar la copia local inmediata:", error)
        setLocalBackupStatus("error")
      }
    }
    // La edición del saldo es una conciliación, no un ingreso/gasto. El `adj_`
    // que se añade arriba mantiene sin cambios los días anteriores; el máximo
    // global se reconstruye desde esa serie para no conservar un pico antiguo
    // que se hubiese calculado con saldos desincronizados.
    if (prepared.type === "UPDATE_ACCOUNT" && prepared.adjustment && nextState) {
      const now = new Date()
      const firstTransactionDate = nextState.transactions.reduce(
        (oldest, transaction) => transaction.fecha < oldest ? transaction.fecha : oldest,
        nextState.transactions[0]?.fecha ?? localDateKey()
      )
      const firstDate = parseLocalDate(firstTransactionDate)
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
      const totalDays = Math.max(1, Math.ceil((todayStart.getTime() - firstDate.getTime()) / 86400000) + 1)
      const history = buildPreciseNetWorthHistory(nextState.accounts, nextState.transactions, Math.min(totalDays, 1000), now)
      const peakPoint = history.length > 0
        ? history.reduce((best, point) => point.patrimonio > best.patrimonio ? point : best, history[0])
        : null
      const recalculatedFrom = history[0]?.date
      if (peakPoint && recalculatedFrom && peakPoint.patrimonio > 0) {
        import("./net-worth-snapshots").then(({ reconcileNetWorthPeakAfterBalanceCorrection }) =>
          reconcileNetWorthPeakAfterBalanceCorrection(
            { value: peakPoint.patrimonio, date: peakPoint.date, label: peakPoint.label },
            recalculatedFrom
          )
        ).catch((error) => console.error("[Finance] No se pudo recalcular el máximo tras corregir un saldo:", error))
      }
    }
    dispatch(prepared)
  }, [])

  // Memoizado: si no, este objeto se recrea en cada render de FinanceProvider
  // (aunque state/loading no hayan cambiado) y como Context re-renderiza a
  // todos los consumidores cuando su `value` cambia de referencia, cualquier
  // cambio en cualquier parte del árbol forzaba un re-render de absolutamente
  // todo lo que usa useFinance() en la app.
  const contextValue = useMemo(() => ({ state, dispatch: trackedDispatch, loading }), [state, trackedDispatch, loading])
  const syncStatusValue = useMemo(() => ({ status: syncStatus, failedStep: failedSyncStep, retrySync, lastSyncedAt, localBackupStatus, retryLocalBackup, pendingSync, progress: syncProgress }), [syncStatus, failedSyncStep, retrySync, lastSyncedAt, localBackupStatus, retryLocalBackup, pendingSync, syncProgress])

  return (
    <FinanceContext.Provider value={contextValue}>
      <SyncStatusContext.Provider value={syncStatusValue}>{children}</SyncStatusContext.Provider>
    </FinanceContext.Provider>
  )
}

async function loadFromSupabase(): Promise<FinanceState | null> {
  try {
    const [accData, txData, sfData, catData, budData] = await Promise.all([
      dbSelect<AccountRow>("accounts"),
      dbSelect<TransactionRow>("transactions"),
      dbSelect<SinkingFundRow>("sinking_funds"),
      dbSelect<Category>("categories"),
      dbSelect<Budget>("budgets"),
    ])
    if (!accData || !txData || !sfData || !catData || !budData) return null
    const state: FinanceState = {
      accounts: accData.map(formatAccount),
      transactions: txData.map(formatTransaction),
      sinkingFunds: sfData.map(formatSinkingFund),
      categories: catData,
      budgets: budData,
    }
    // Un solo campo o fila inválida no puede vaciar todo el estado remoto.
    return hydrateFinanceState(state)
  } catch {
    return null
  }
}

// Ya no hay un USER_ID fijo en el navegador: el servidor asigna user_id con el
// usuario de la sesión (ver /api/data y src/lib/user-scope.ts).

type PendingDeletes = {
  accounts: Set<string>
  transactions: Set<string>
  sinking_funds: Set<string>
  budgets: Set<string>
  categories: Set<string>
}

export function emptyPendingDeletes(): PendingDeletes {
  return {
    accounts: new Set(),
    transactions: new Set(),
    sinking_funds: new Set(),
    budgets: new Set(),
    categories: new Set(),
  }
}

/**
 * Registra qué filas hay que borrar en remoto a partir de una acción del
 * usuario. Ya no se hace un "espejo" borrando todo lo que no está en local
 * (eso podía vaporizar cuentas/saldos si el estado local llegaba parcial).
 */
export function collectDeletesFromAction(state: FinanceState, action: Action, pending: PendingDeletes) {
  switch (action.type) {
    case "DELETE_ACCOUNT": {
      pending.accounts.add(action.payload)
      for (const t of state.transactions) {
        if (t.cuenta_id === action.payload && !isLocalOnlyOpeningTx(t)) pending.transactions.add(t.id)
      }
      for (const s of state.sinkingFunds) {
        if (sinkingFundAfterRemovingAccount(s, action.payload) === null) pending.sinking_funds.add(s.id)
      }
      break
    }
    case "DELETE_TRANSACTION": {
      const deleted = state.transactions.find((t) => t.id === action.payload)
      // Los residuales sintéticos y los init_ fantasma ocultos no se borran en el servidor.
      if (!deleted || isLocalOnlyOpeningTx(deleted)) break
      pending.transactions.add(action.payload)
      break
    }
    // «Deshacer» tras borrar: si el borrado aún no se había sincronizado, se
    // cancela (si no, la sincronización lo volvería a borrar tras subirlo).
    case "ADD_TRANSACTION":
      pending.transactions.delete(action.payload.id)
      break
    case "ADD_TRANSACTIONS":
      for (const t of action.payload) pending.transactions.delete(t.id)
      break
    case "UNDO_IMPORT":
      for (const id of action.ids) pending.transactions.add(id)
      if (action.keepBalance && !action.initialBefore) pending.transactions.add(`init_${action.accountId}`)
      break
    case "DELETE_SINKING_FUND":
      pending.sinking_funds.add(action.payload)
      break
    case "DELETE_BUDGET":
      pending.budgets.add(action.payload)
      break
    case "DELETE_CATEGORY": {
      pending.categories.add(action.payload)
      for (const b of state.budgets) {
        if (b.category_id === action.payload) pending.budgets.add(b.id)
      }
      break
    }
    case "RESET": {
      const keepAccounts = new Set(defaultState.accounts.map((a) => a.id))
      const keepCategories = new Set(defaultState.categories.map((c) => c.id))
      for (const a of state.accounts) {
        if (!keepAccounts.has(a.id)) pending.accounts.add(a.id)
      }
      for (const t of state.transactions) pending.transactions.add(t.id)
      for (const s of state.sinkingFunds) pending.sinking_funds.add(s.id)
      for (const b of state.budgets) pending.budgets.add(b.id)
      for (const c of state.categories) {
        if (!keepCategories.has(c.id)) pending.categories.add(c.id)
      }
      break
    }
    default:
      break
  }
}

/** Huellas de los movimientos tal y como los tiene el servidor (tras una carga remota). */
export function syncedTransactionFingerprints(transactions: Transaction[]): Map<string, string> {
  const rows = transactionsForSync(transactions).map((t) => unformatTransaction(t) as unknown as TxRow)
  return new Map(rows.map((row) => [row.id, fingerprint(row)]))
}

async function syncToSupabase(
  state: FinanceState,
  pending: PendingDeletes,
  opts: { saldoDeltas?: PendingSaldoDelta[]; synced?: Map<string, string>; onProgress?: (done: number, total: number) => void } = {},
) {
  // El saldo absoluto de cuentas existentes ya no se envía; el servidor lo
  // ignora y solo aplica deltas calculados a partir de los movimientos.
  await syncStep("cuentas", () => dbUpsert("accounts", state.accounts.map(a => unformatAccount(a)), { preserveExistingSaldo: true }))
  const txRows = transactionsForSync(state.transactions).map((t) => unformatTransaction(t) as unknown as TxRow)
  // Solo lo nuevo o cambiado, en tandas de 200 (antes: todo en una petición,
  // que con ~1.600 movimientos ya no cabía). Cada tanda confirmada se marca
  // como guardada; si una falla, el resto sigue pendiente para el reintento.
  const synced = opts.synced ?? new Map<string, string>()
  const batches = planBatches(changedRows(txRows, synced), [...pending.transactions])
  await syncStep("movimientos", () => runBatches(batches, {
    send: (batch, index) => dbUpsert("transactions", batch.rows, { saldoDeltas: index === 0 ? opts.saldoDeltas ?? [] : [], deleteIds: batch.deleteIds }),
    onBatchSaved: (batch) => markBatchSaved(synced, batch),
    onProgress: opts.onProgress,
  }))
  await syncStep("fondos", () => dbUpsert("sinking_funds", state.sinkingFunds.map(sf => unformatSinkingFund(sf))))
  await syncStep("categorías", () => dbUpsert("categories", categoriesForSync(state.categories)))
  // Los presupuestos deben subirse DESPUÉS de las categorías: budgets.category_id
  // tiene una FK a categories.id, así que la categoría referenciada ya debe existir.
  await syncStep("presupuestos", () => dbUpsert("budgets", state.budgets.map(b => ({ id: b.id, category_id: b.category_id, amount: b.amount, month: b.month }))))

  // Solo se borran IDs marcados por acciones explícitas del usuario (ver
  // collectDeletesFromAction). Orden: presupuestos antes que categorías (FK).
  // Los movimientos se borran en el mismo POST que aplica el delta de saldo.
  if (pending.sinking_funds.size) await syncStep("borrados", () => dbDeleteIn("sinking_funds", [...pending.sinking_funds]))
  if (pending.accounts.size) await syncStep("borrados", () => dbDeleteIn("accounts", [...pending.accounts]))
  if (pending.budgets.size) await syncStep("borrados", () => dbDeleteIn("budgets", [...pending.budgets]))
  if (pending.categories.size) await syncStep("borrados", () => dbDeleteIn("categories", [...pending.categories]))
}

async function syncStep(step: SyncStep, action: () => Promise<void>) {
  try {
    await action()
  } catch (error) {
    throw new FinanceSyncError(step, error)
  }
}

function loadLocalBackup(): FinanceState | null {
  if (typeof window === "undefined") return null
  try {
    const journal = readLocalJournal()
    if (journal) return journal.state
    const saved = localStorage.getItem(LOCAL_STATE_KEY)
    if (!saved) return null
    const parsed = hydrateFinanceState(JSON.parse(saved))
    if (!parsed) return null
    if (!parsed.accounts?.length && !parsed.transactions?.length && !parsed.sinkingFunds?.length) return null
    console.warn("[Finance] Recuperando datos de localStorage (Supabase no tenía datos)")
    return { ...parsed, categories: parsed.categories ?? DEFAULT_CATEGORIES }
  } catch {
    return null
  }
}


export function isCategoryValidEnough(value: unknown): value is Pick<Category, "id" | "name"> {
  if (!value || typeof value !== "object") return false
  const c = value as Partial<Category>
  return typeof c.id === "string" && c.id.length > 0 && typeof c.name === "string"
}

function coerceAccount(value: unknown): Account | null {
  if (!value || typeof value !== "object") return null
  const a = value as Partial<Account>
  if (typeof a.id !== "string" || a.id.length === 0) return null
  const saldo = typeof a.saldo === "number" ? a.saldo : Number(a.saldo)
  if (!Number.isFinite(saldo)) return null
  return { ...(a as Account), id: a.id, nombre: typeof a.nombre === "string" ? a.nombre : "", saldo }
}

function coerceTransaction(value: unknown): Transaction | null {
  if (!value || typeof value !== "object") return null
  const t = value as Partial<Transaction>
  if (typeof t.id !== "string" || t.id.length === 0) return null
  if (typeof t.cuenta_id !== "string" || t.cuenta_id.length === 0) return null
  const monto = typeof t.monto === "number" ? t.monto : Number(t.monto)
  if (!Number.isFinite(monto)) return null
  if (t.tipo !== "ingreso" && t.tipo !== "gasto") return null
  return {
    ...(t as Transaction),
    id: t.id,
    cuenta_id: t.cuenta_id,
    monto,
    fecha: typeof t.fecha === "string" ? t.fecha : "",
    tipo: t.tipo,
    categoria: typeof t.categoria === "string" ? t.categoria : "",
    tags: Array.isArray(t.tags) ? t.tags.map(String) : [],
  }
}

function coerceSinkingFund(value: unknown): SinkingFund | null {
  if (!value || typeof value !== "object") return null
  const f = value as Partial<SinkingFund>
  if (typeof f.id !== "string" || f.id.length === 0) return null
  const cantidad_objetivo = Number(f.cantidad_objetivo)
  const ahorrado_actual = Number(f.ahorrado_actual)
  if (!Number.isFinite(cantidad_objetivo) || !Number.isFinite(ahorrado_actual)) return null
  return {
    ...(f as SinkingFund),
    id: f.id,
    cuenta_id: typeof f.cuenta_id === "string" ? f.cuenta_id : "",
    ...(Array.isArray(f.cuenta_ids) ? { cuenta_ids: f.cuenta_ids.filter((id): id is string => typeof id === "string" && id.length > 0) } : {}),
    cantidad_objetivo,
    ahorrado_actual,
    nombre: typeof f.nombre === "string" ? f.nombre : "",
  }
}

function coerceBudget(value: unknown): Budget | null {
  if (!value || typeof value !== "object") return null
  const b = value as Partial<Budget>
  if (typeof b.id !== "string" || b.id.length === 0) return null
  if (typeof b.category_id !== "string" || b.category_id.length === 0) return null
  if (typeof b.month !== "string" || b.month.length === 0) return null
  const amount = typeof b.amount === "number" ? b.amount : Number(b.amount)
  if (!Number.isFinite(amount)) return null
  return { ...(b as Budget), id: b.id, category_id: b.category_id, amount, month: b.month }
}

export function coerceCategory(value: unknown): Category | null {
  if (!isCategoryValidEnough(value)) return null
  const c = value as Partial<Category> & Pick<Category, "id" | "name">
  const missing = isMissingCategoryColor(c.color)
  const category: Category = {
    id: c.id,
    name: c.name,
    color: normalizeCategoryColor(c.color),
    kind: c.kind,
    icon: c.icon,
  }
  if (missing || c.colorDefaulted) category.colorDefaulted = true
  return category
}

/**
 * Acepta un estado remoto o local incluso si alguna fila tiene un campo vacío
 * o inválido: normaliza lo que se puede (p. ej. color de categoría) y descarta
 * solo el elemento que no se puede reparar. Nunca devuelve null por una sola fila mala.
 */
export function hydrateFinanceState(value: unknown): FinanceState | null {
  if (!value || typeof value !== "object") return null
  const raw = value as Partial<FinanceState>
  if (!Array.isArray(raw.accounts) || !Array.isArray(raw.transactions) || !Array.isArray(raw.sinkingFunds) || !Array.isArray(raw.categories) || !Array.isArray(raw.budgets)) {
    return null
  }
  return {
    accounts: raw.accounts.map(coerceAccount).filter((row): row is Account => row !== null),
    transactions: raw.transactions.map(coerceTransaction).filter((row): row is Transaction => row !== null),
    sinkingFunds: raw.sinkingFunds.map(coerceSinkingFund).filter((row): row is SinkingFund => row !== null),
    categories: raw.categories.map(coerceCategory).filter((row): row is Category => row !== null),
    budgets: raw.budgets.map(coerceBudget).filter((row): row is Budget => row !== null),
  }
}

/** Quita marcas solo de memoria y no envía un color que se rellenó al cargar. */
export function categoriesForSync(categories: Category[]): Array<Record<string, unknown>> {
  return categories.map((category) => {
    const row: Record<string, unknown> = { id: category.id, name: category.name, color: category.color }
    if (category.kind !== undefined) row.kind = category.kind
    if (category.icon !== undefined) row.icon = category.icon
    if (category.colorDefaulted) delete row.color
    return row
  })
}

export function isFinanceState(value: unknown): value is FinanceState {
  if (!value || typeof value !== "object") return false
  const candidate = value as Partial<FinanceState>
  return Array.isArray(candidate.accounts) && Array.isArray(candidate.transactions) &&
    Array.isArray(candidate.sinkingFunds) && Array.isArray(candidate.categories) && Array.isArray(candidate.budgets) &&
    candidate.accounts.every((a) => !!a && typeof a.id === "string" && typeof a.nombre === "string" && typeof a.saldo === "number" && Number.isFinite(a.saldo)) &&
    candidate.transactions.every((t) => !!t && typeof t.id === "string" && typeof t.cuenta_id === "string" && typeof t.monto === "number" && Number.isFinite(t.monto) && typeof t.fecha === "string" && typeof t.categoria === "string" && (t.tipo === "ingreso" || t.tipo === "gasto") && Array.isArray(t.tags)) &&
    candidate.sinkingFunds.every((f) => !!f && typeof f.id === "string" && typeof f.cuenta_id === "string" && Number.isFinite(f.cantidad_objetivo) && Number.isFinite(f.ahorrado_actual)) &&
    candidate.categories.every((c) => !!c && typeof c.id === "string" && typeof c.name === "string" && (c.color == null || typeof c.color === "string")) &&
    candidate.budgets.every((b) => !!b && typeof b.id === "string" && typeof b.category_id === "string" && Number.isFinite(b.amount) && typeof b.month === "string")
}


function formatAccount(a: AccountRow): Account {
  const account: Account = { id: a.id, nombre: a.nombre, tipo: a.tipo, banco: a.banco ?? "", saldo: Number(a.saldo), currency: a.currency ?? "EUR", objetivo: a.objetivo ? Number(a.objetivo) : null, limite_mensual: a.limite_mensual ? Number(a.limite_mensual) : null, color: a.color ?? "", logoUrl: a.logo_url ?? undefined }
  // En despliegues antiguos las columnas aún pueden no existir. Mantenerlas
  // como `undefined` evita que la sincronización envíe campos inexistentes;
  // cuando la migración ya se aplicó, la API devuelve las columnas aunque sean null.
  if ("interest_tae" in a || "interest_frequency" in a || "interest_start_date" in a || "interest_last_payment_date" in a || "interest_balance_cap" in a) {
    account.interest_tae = a.interest_tae == null ? null : Number(a.interest_tae)
    account.interest_frequency = a.interest_frequency ?? null
    account.interest_start_date = a.interest_start_date ?? null
    account.interest_last_payment_date = a.interest_last_payment_date ?? null
    account.interest_balance_cap = a.interest_balance_cap == null ? null : Number(a.interest_balance_cap)
  }
  return account
}

export function normalizeFinanceState(state: FinanceState): FinanceState {
  const accounts = state.accounts.map((account) => ({ ...account, currency: account.currency ?? "EUR" }))
  let transactions = [...state.transactions]

  // 1) Quitar tag "traspaso" de patas huérfanas (la otra cuenta ya no existe).
  //    Si no, dejan de contar en ingresos/gastos aunque el dinero sí esté.
  transactions = transactions.map((t) => {
    if (!isTransfer(t) || hasTransferPair(t, transactions)) return t
    return { ...t, tags: t.tags.filter((tag) => tag !== "traspaso") }
  })

  // 2) Ocultar init_ fantasma en memoria (no en pendingDeletes ni en el servidor): se crearon con monto = saldo actual aunque ya
  //    hubiera movimientos que explicaban ese saldo (p.ej. un "Otros" de
  //    apertura). Si sin el init_ la suma del ledger ya cuadra con el saldo,
  //    el init_ sobra y desincroniza sumTx vs saldo.
  const phantomInitIds = new Set<string>()
  for (const account of accounts) {
    const initTx = transactions.find((t) => t.id === `init_${account.id}`)
    if (!initTx) continue
    const sumWithout = transactions
      .filter((t) => t.cuenta_id === account.id && t.id !== initTx.id)
      .reduce((s, t) => s + (t.tipo === "ingreso" ? t.monto : -t.monto), 0)
    if (Math.abs(sumWithout - account.saldo) < 0.005) phantomInitIds.add(initTx.id)
  }
  if (phantomInitIds.size) transactions = transactions.filter((t) => !phantomInitIds.has(t.id))

  // 3) Si una cuenta tiene saldo sin ningún movimiento que lo explique, crear
  //    un init_ solo por el RESIDUAL (saldo − suma ledger), nunca por el saldo
  //    entero cuando ya hay txs (eso duplicaba el ledger).
  for (const account of accounts) {
    const accountTxs = transactions.filter((t) => t.cuenta_id === account.id)
    const hasInitTx = accountTxs.some((t) => t.categoria === "Saldo inicial" || t.id.startsWith(`init_${account.id}`))
    if (hasInitTx) continue
    const sumTx = accountTxs.reduce((s, t) => s + (t.tipo === "ingreso" ? t.monto : -t.monto), 0)
    const residual = account.saldo - sumTx
    if (Math.abs(residual) < 0.005) continue
    const txDates = accountTxs.map((t) => t.fecha).sort()
    const fecha = txDates.length > 0 ? txDates[0] : localDateKey()
    transactions.push({
      // Prefijo propio para distinguir el residual sintético de un saldo
      // inicial real en los cálculos históricos incluso tras sincronizarlo.
      id: `adj_init_${account.id}`,
      cuenta_id: account.id,
      monto: Math.abs(residual),
      fecha,
      tipo: residual >= 0 ? "ingreso" : "gasto",
      categoria: "Saldo inicial",
      es_necesidad: false,
      descripcion: `Saldo inicial de ${account.nombre}`,
      tags: [],
      localOnly: true,
    })
  }
  return { ...state, accounts, transactions }
}

function formatTransaction(t: TransactionRow): Transaction {
  const transaction: Transaction = { id: t.id, cuenta_id: t.cuenta_id, monto: Number(t.monto), fecha: t.fecha, tipo: t.tipo, categoria: t.categoria, es_necesidad: t.es_necesidad, descripcion: t.descripcion ?? "", tags: Array.isArray(t.tags) ? t.tags.map(String) : [], created_at: t.created_at }
  // Si la columna aún no existe o el diario es antiguo, se deja undefined
  // para que el upsert no mande `tienda` y no pise un valor ya guardado.
  if ("tienda" in t) transaction.tienda = String(t.tienda ?? "")
  return transaction
}

function formatSinkingFund(s: SinkingFundRow): SinkingFund {
  const cuenta_ids = Array.isArray(s.cuenta_ids) ? s.cuenta_ids.filter((id): id is string => typeof id === "string" && id.length > 0) : undefined
  return { id: s.id, nombre: s.nombre ?? "", cantidad_objetivo: Number(s.objetivo) || 0, fecha_limite: s.fecha_limite ?? "", ahorrado_actual: Number(s.ahorrado) || 0, cuenta_id: s.cuenta_id ?? "", ...(cuenta_ids && cuenta_ids.length > 1 ? { cuenta_ids } : {}) }
}

function unformatAccount(a: Account) {
  const base: Record<string, unknown> = { id: a.id, nombre: a.nombre, tipo: a.tipo, banco: a.banco, saldo: a.saldo, currency: a.currency, objetivo: a.objetivo, limite_mensual: a.limite_mensual, color: a.color || null }
  // Solo se envía si el valor viene de AccountDialog (que siempre manda un
  // string, "" incluido al quitar el logo): así las cuentas que nunca han
  // pasado por ahí siguen sincronizando aunque la migración SQL
  // (supabase-account-logo.sql) no se haya ejecutado todavía (columna
  // logo_url inexistente rompería el upsert entero). Comparar con `!= null`
  // en vez de `!== undefined` haría que quitar el logo (string vacío) nunca
  // se enviara, dejando el logo antiguo huérfano en Supabase.
  if (a.logoUrl !== undefined) base.logo_url = a.logoUrl || null
  if (a.interest_tae !== undefined || a.interest_frequency !== undefined || a.interest_start_date !== undefined || a.interest_last_payment_date !== undefined || a.interest_balance_cap !== undefined) {
    base.interest_tae = a.interest_tae ?? null
    base.interest_frequency = a.interest_frequency ?? null
    base.interest_start_date = a.interest_start_date ?? null
    base.interest_last_payment_date = a.interest_last_payment_date ?? null
    base.interest_balance_cap = a.interest_balance_cap ?? null
  }
  return base
}

function unformatTransaction(t: Transaction): TransactionPayload {
  // created_at NO se manda: la columna la rellena Supabase con su propio
  // default (now()) al insertar, y así el guardado sigue funcionando aunque
  // todavía no se haya ejecutado supabase-transactions-timestamp.sql.
  return { id: t.id, cuenta_id: t.cuenta_id, monto: t.monto, fecha: t.fecha, tipo: t.tipo, categoria: t.categoria, es_necesidad: t.es_necesidad, descripcion: t.descripcion, tags: t.tags, ...(t.tienda !== undefined ? { tienda: t.tienda } : {}) }
}

function unformatSinkingFund(s: SinkingFund) {
  return {
    id: s.id, nombre: s.nombre, objetivo: s.cantidad_objetivo, ahorrado: s.ahorrado_actual, fecha_limite: s.fecha_limite || null,
    // Solo se envía cuando hay cuenta vinculada, para que una meta sin vincular
    // siga sincronizando aunque supabase-sinkingfunds-cuenta.sql no se haya
    // ejecutado todavía (la columna cuenta_id es nueva).
    ...(s.cuenta_id ? { cuenta_id: s.cuenta_id } : {}),
    // Solo se envía si el usuario eligió varias cuentas, o si pasó de varias
    // a una (array vacío → null) para borrar la lista. Así las metas que no
    // se han tocado siguen sincronizando aunque la columna aún no exista.
    ...(s.cuenta_ids && s.cuenta_ids.length > 1 ? { cuenta_ids: s.cuenta_ids } : {}),
    ...(s.cuenta_ids && s.cuenta_ids.length === 0 ? { cuenta_ids: null } : {}),
  }
}

export function useFinance() {
  const ctx = useContext(FinanceContext)
  if (!ctx) throw new Error("useFinance must be used within FinanceProvider")
  return ctx
}

export function useSyncStatus() {
  return useContext(SyncStatusContext)
}

export function generateId(): string {
  return crypto.randomUUID?.() ?? (Date.now().toString(36) + Math.random().toString(36).slice(2, 7))
}
