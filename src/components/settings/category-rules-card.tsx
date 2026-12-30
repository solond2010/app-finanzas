"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ChevronDownIcon, ChevronUpIcon, Lock, Pencil, Plus, Sparkles, Trash2 } from "@/components/icons"
import { CategoryIcon } from "@/components/icons/category-icon"
import { useFinance } from "@/lib/store"
import { usePlan, isProAccess } from "@/lib/billing/use-plan"
import { useCategoryRules } from "@/lib/use-category-rules"
import { moveRule, validateRule, type CategoryRule, type RuleKind } from "@/lib/category-rules"
import { cn } from "@/lib/utils"

const SELECT = "h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"
const KIND_LABEL: Record<RuleKind, string> = { cualquiera: "Gasto o ingreso", gasto: "Solo gastos", ingreso: "Solo ingresos" }

type Draft = { id: string | null; contains: string; category: string; kind: RuleKind }

/** Reglas automáticas de categoría (Pro). */
export function CategoryRulesCard() {
  const { state } = useFinance()
  const plan = usePlan()
  const locked = !plan.loading && !isProAccess(plan)
  const editable = !plan.loading && !locked
  const { rules, update: saveChanges, loaded, error: storageError, readFailed, retry } = useCategoryRules(plan.loading ? undefined : !locked)
  const disabled = loaded === false || !editable || readFailed
  const update = (next: CategoryRule[] | ((prev: CategoryRule[]) => CategoryRule[])) => { if (editable) void saveChanges(next, true) }
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState("")
  const [confirmDelete, setConfirmDelete] = useState<CategoryRule | null>(null)

  const categories = useMemo(() => [...state.categories].sort((a, b) => a.name.localeCompare(b.name, "es")), [state.categories])
  const colorOf = (name: string) => state.categories.find((c) => c.name === name)?.color

  const openNew = () => { setError(""); setDraft({ id: null, contains: "", category: "", kind: "cualquiera" }) }
  const openEdit = (r: CategoryRule) => { setError(""); setDraft({ id: r.id, contains: r.contains, category: r.category, kind: r.kind }) }

  const save = () => {
    if (!draft || disabled) return
    const problem = validateRule(draft, rules, draft.id ?? undefined)
    if (problem) { setError(problem); return }
    const contains = draft.contains.trim()
    if (draft.id) update((prev) => prev.map((r) => (r.id === draft.id ? { ...r, contains, category: draft.category, kind: draft.kind } : r)))
    else update((prev) => [...prev, { id: crypto.randomUUID?.() ?? String(Date.now()), contains, category: draft.category, kind: draft.kind, enabled: true }])
    setDraft(null)
  }

  return (
    <Card id="reglas-automaticas" data-testid="reglas-automaticas" className="scroll-mt-6 scroll-mb-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom)+5.5rem)] border border-border max-lg:mb-4">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base font-semibold">
          <Sparkles className="h-4 w-4 text-primary" />
          Reglas automáticas
          <span className="rounded-full border border-[color-mix(in_oklch,var(--gold),transparent_60%)] bg-[color-mix(in_oklch,var(--gold),transparent_88%)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--gold)]">Pro</span>
        </CardTitle>
        <p className="text-sm font-normal text-muted-foreground">Si el concepto contiene un texto, Garra pone la categoría sola al importar del banco o al crear un movimiento.</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {storageError && (
          <div role="alert" className="flex flex-col gap-2 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-500 sm:flex-row sm:items-center sm:justify-between">
            <span>{storageError}</span>
            {readFailed && <Button type="button" variant="outline" size="sm" onClick={retry}>Reintentar</Button>}
          </div>
        )}
        {locked && (
          <div data-testid="reglas-solo-pro" className="flex flex-col gap-3 rounded-2xl border border-[color-mix(in_oklch,var(--gold),transparent_65%)] bg-[color-mix(in_oklch,var(--gold),transparent_94%)] p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-[var(--gold)]"><Lock className="size-4" /></span>
              <div className="min-w-0">
                <p className="text-sm font-semibold">Solo en Pro</p>
                <p className="text-xs text-muted-foreground">Las reglas automáticas son de Garra Pro. {rules.length > 0 ? "Tus reglas siguen guardadas y volverán a aplicarse si vuelves a Pro." : "Puedes ver cómo funcionan; para crear reglas necesitas Pro."}</p>
              </div>
            </div>
            <Button nativeButton={false} render={<Link href="/precios" />} variant="outline" size="sm" className="shrink-0">Ver Pro</Button>
          </div>
        )}

        {!loaded ? (
          <p className="rounded-xl bg-muted/30 px-3 py-4 text-center text-sm text-muted-foreground">Cargando reglas…</p>
        ) : rules.length === 0 ? (
          <p className="rounded-xl bg-muted/30 px-3 py-4 text-center text-sm text-muted-foreground">Aún no tienes reglas. Por ejemplo: si el concepto contiene «MERCADONA» → Supermercado.</p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {rules.map((r, i) => (
              <li key={r.id} className={cn("flex items-center gap-2 px-3 py-2.5 max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)] max-sm:gap-y-1.5", !r.enabled && "opacity-60")}>
                <div className="flex shrink-0 flex-col max-sm:col-start-1 max-sm:row-start-2 max-sm:flex-row">
                  <button type="button" disabled={disabled || i === 0} onClick={() => update((prev) => moveRule(prev, r.id, -1))} aria-label={`Subir la regla ${r.contains}`} className="grid size-6 place-items-center rounded text-muted-foreground transition-colors duration-[120ms] hover:text-foreground disabled:opacity-30"><ChevronUpIcon className="size-4" /></button>
                  <button type="button" disabled={disabled || i === rules.length - 1} onClick={() => update((prev) => moveRule(prev, r.id, 1))} aria-label={`Bajar la regla ${r.contains}`} className="grid size-6 place-items-center rounded text-muted-foreground transition-colors duration-[120ms] hover:text-foreground disabled:opacity-30"><ChevronDownIcon className="size-4" /></button>
                </div>
                <div className="min-w-0 flex-1 space-y-1 max-sm:col-span-2 max-sm:row-start-1">
                  <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm">
                    <span className="text-muted-foreground">Si contiene</span>
                    <span className="max-w-full rounded-md bg-muted/60 px-1.5 py-0.5 font-mono text-xs font-semibold [overflow-wrap:anywhere]">{r.contains}</span>
                  </p>
                  <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm">
                    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 font-medium"><span className="shrink-0 text-muted-foreground">→</span><CategoryIcon name={r.category} color={colorOf(r.category)} className="size-4 shrink-0" /><span className="min-w-0 [overflow-wrap:anywhere]">{r.category}</span></span>
                  </p>
                  <p className="text-[11px] text-muted-foreground">{KIND_LABEL[r.kind]}{!r.enabled ? " · Desactivada" : ""}{!state.categories.some((c) => c.name === r.category) ? " · La categoría ya no existe" : ""}</p>
                </div>
                <div className="contents max-sm:col-start-2 max-sm:row-start-2 max-sm:flex max-sm:items-center max-sm:justify-end max-sm:gap-1">
                <button
                  type="button"
                  role="switch"
                  aria-checked={r.enabled}
                  disabled={disabled}
                  aria-label={`${r.enabled ? "Desactivar" : "Activar"} la regla ${r.contains}`}
                  onClick={() => update((prev) => prev.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)))}
                  className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors duration-100 disabled:cursor-not-allowed", r.enabled ? "bg-emerald-500" : "bg-muted")}
                >
                  <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] duration-100", r.enabled ? "left-[1.125rem]" : "left-0.5")} />
                </button>
                <button type="button" disabled={disabled} onClick={() => openEdit(r)} aria-label={`Editar la regla ${r.contains}`} className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors duration-[120ms] hover:bg-muted hover:text-foreground disabled:opacity-30"><Pencil className="size-4" /></button>
                <button type="button" disabled={disabled} onClick={() => setConfirmDelete(r)} aria-label={`Borrar la regla ${r.contains}`} className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors duration-[120ms] hover:bg-red-500/10 hover:text-red-500 disabled:opacity-30"><Trash2 className="size-4" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {rules.length > 1 && <p className="text-[11px] text-muted-foreground">Si un concepto coincide con varias reglas, se aplica la que está más arriba.</p>}

        {!locked && (
          <div className="max-lg:pr-16">
            <Button type="button" variant="outline" className="h-10 w-full scroll-mb-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom)+5.5rem)] gap-1.5 duration-[120ms]" disabled={disabled} onClick={openNew}>
              <Plus className="size-4" /> Nueva regla
            </Button>
          </div>
        )}
      </CardContent>

      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) setDraft(null) }}>
        <DialogContent className="sm:max-w-md" data-testid="regla-formulario">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Editar regla" : "Nueva regla"}</DialogTitle>
            <DialogDescription>Garra pondrá la categoría sola cuando el concepto contenga ese texto.</DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs text-muted-foreground">Si el concepto contiene</span>
                <Input autoFocus value={draft.contains} onChange={(e) => { setDraft({ ...draft, contains: e.target.value }); setError("") }} placeholder="Ej: MERCADONA" className="h-10" />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-muted-foreground">Entonces la categoría es</span>
                <select className={SELECT} value={draft.category} onChange={(e) => { setDraft({ ...draft, category: e.target.value }); setError("") }}>
                  <option value="">Elige una categoría</option>
                  {categories.filter((c) => draft.kind === "cualquiera" || !c.kind || c.kind === "both" || c.kind === draft.kind).map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </label>
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground">Aplicar a</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["cualquiera", "gasto", "ingreso"] as RuleKind[]).map((k) => (
                    <button key={k} type="button" aria-pressed={draft.kind === k} onClick={() => setDraft({ ...draft, kind: k })} className={cn("min-h-10 rounded-xl border px-2 text-xs font-semibold transition-colors duration-100", draft.kind === k ? "border-primary/45 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
                      {k === "cualquiera" ? "Cualquiera" : k === "gasto" ? "Gastos" : "Ingresos"}
                    </button>
                  ))}
                </div>
              </div>
              {draft.contains.trim() && draft.category && (
                <p className="rounded-xl bg-muted/30 px-3 py-2 text-xs text-muted-foreground">Vista previa: «{draft.contains.trim().toUpperCase()} MADRID» → <span className="font-medium text-foreground">{draft.category}</span></p>
              )}
              {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>Cancelar</Button>
            <Button disabled={disabled} onClick={save}>Guardar regla</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete !== null} onOpenChange={(open) => { if (!open) setConfirmDelete(null) }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>¿Borrar esta regla?</DialogTitle>
            <DialogDescription>Los movimientos que ya tienen su categoría no cambian.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={() => { if (confirmDelete) update((prev) => prev.filter((r) => r.id !== confirmDelete.id)); setConfirmDelete(null) }}>Borrar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
