"use client"

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { SheetHandle, SHEET_CONTENT } from "@/components/dashboard/sheet-handle"
import { CategoryIcon } from "@/components/icons/category-icon"
import { AccountLogo } from "@/components/dashboard/account-logo"
import { Copy, Info, Pencil, Trash2 } from "@/components/icons"
import { Sensitive } from "@/components/shared/sensitive"
import { formatMoney, type CurrencyCode } from "@/lib/currency"
import { isInitialBalanceTransaction } from "@/lib/format"
import { isTransfer } from "@/lib/calculations"
import { parseLocalDate } from "@/lib/date-utils"
import type { Account, Category, Transaction } from "@/lib/store"
import { cn } from "@/lib/utils"
import { expenseShareOfMonth, formatExpenseShareLine } from "@/lib/expense-share"

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</dt>
      <dd className="text-sm leading-snug text-foreground">{children}</dd>
    </div>
  )
}

function tipoLabel(transaction: Transaction): string {
  if (isInitialBalanceTransaction(transaction.id)) return "Ajuste de saldo"
  if (isTransfer(transaction)) return "Traspaso"
  return transaction.tipo === "ingreso" ? "Ingreso" : "Gasto"
}

function formatFecha(fecha: string): string {
  const d = parseLocalDate(fecha)
  const s = d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function formatCreatedAt(iso: string): string | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleString("es-ES", {
    timeZone: "Europe/Madrid",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function amountClass(transaction: Transaction): string {
  if (isTransfer(transaction) || isInitialBalanceTransaction(transaction.id)) return "text-foreground"
  return transaction.tipo === "ingreso" ? "text-emerald-500" : "text-red-500"
}

export function TransactionDetailDialog({
  transaction,
  transactions,
  accounts,
  categories,
  open,
  onOpenChange,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  transaction: Transaction | null
  transactions: Transaction[]
  accounts: Account[]
  categories: Category[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onEdit: (transaction: Transaction) => void
  onDuplicate: (transaction: Transaction) => void
  onDelete: (transaction: Transaction) => void
}) {
  const t = transaction
  const account = t ? accounts.find((a) => a.id === t.cuenta_id) : undefined
  const category = t ? categories.find((c) => c.name === t.categoria) : undefined
  const currency = (account?.currency ?? "EUR") as CurrencyCode
  const systemAdjustment = t ? isInitialBalanceTransaction(t.id) : false
  const transfer = t ? isTransfer(t) : false
  const canMutate = !!t && !systemAdjustment
  const canDuplicate = canMutate && !transfer
  const share = t ? expenseShareOfMonth(t, transactions, accounts) : null
  const shareLine = share != null ? formatExpenseShareLine(share) : null
  const createdLabel = t?.created_at ? formatCreatedAt(t.created_at) : null
  const concepto = t?.descripcion?.trim() ? t.descripcion : "Sin nota"
  const subtitle = t
    ? `${tipoLabel(t)} · ${formatFecha(t.fecha)}`
    : "Consulta los datos de este movimiento"

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("sm:max-w-md", SHEET_CONTENT)}>
        <SheetHandle />
        <DialogHeader className="pr-8">
          <DialogTitle className="flex items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklch,var(--gold),transparent_86%)] text-[var(--gold)]">
              <Info className="size-4" />
            </span>
            Detalle del movimiento
          </DialogTitle>
          <DialogDescription className="text-xs">{subtitle}</DialogDescription>
        </DialogHeader>

        {t && (
          <>
            <p className={cn("text-[28px] font-bold leading-none tracking-tight tabular-nums sm:text-[32px]", amountClass(t))}>
              <Sensitive>
                {t.tipo === "ingreso" && !transfer ? "+" : transfer || systemAdjustment ? "" : "−"}
                {formatMoney(Math.abs(t.monto), currency)}
              </Sensitive>
            </p>

            <div className="h-px bg-border" role="separator" />

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <Field label="Fecha">{formatFecha(t.fecha)}</Field>
              <Field label="Importe">
                <Sensitive className={cn("font-semibold tabular-nums", amountClass(t))}>
                  {formatMoney(Math.abs(t.monto), currency)}
                </Sensitive>
              </Field>
              <Field label="Concepto">
                <span className="break-words">{concepto}</span>
              </Field>
              <Field label="Categoría">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <CategoryIcon name={t.categoria} icon={category?.icon} color={category?.color} />
                  <span className="truncate">{t.categoria || "Sin categoría"}</span>
                </span>
              </Field>
              <Field label="Cuenta">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  {account && <AccountLogo account={account} className="size-6 rounded-lg" />}
                  <span className="truncate">{account?.nombre ?? "Cuenta eliminada"}</span>
                </span>
              </Field>
              <Field label="Tipo">{tipoLabel(t)}</Field>
              {t.id ? (
                <Field label="Identificador">
                  <span className="block break-all font-mono text-[11px] text-muted-foreground">{t.id}</span>
                </Field>
              ) : null}
              {createdLabel ? <Field label="Fecha de creación">{createdLabel}</Field> : null}
            </dl>

            {shareLine && (
              <p className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs leading-5 text-muted-foreground">
                {shareLine}
              </p>
            )}

            {canMutate && (
              <div className="flex flex-wrap gap-2">
                {canDuplicate && (
                  <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => onDuplicate(t)}>
                    <Copy className="size-3.5" /> Duplicar
                  </Button>
                )}
                <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => onEdit(t)}>
                  <Pencil className="size-3.5" /> Editar
                </Button>
                <Button type="button" variant="outline" size="sm" className="gap-1.5 text-red-500 hover:text-red-500" onClick={() => onDelete(t)}>
                  <Trash2 className="size-3.5" /> Eliminar
                </Button>
              </div>
            )}

            <DialogFooter className="flex-row justify-between sm:flex-row sm:justify-between">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cerrar</Button>
              {canMutate && (
                <Button type="button" onClick={() => onEdit(t)}>Editar</Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
