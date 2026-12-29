"use client"

import { alreadyExistsInMessage, categoryKey, cleanCategoryName, findBlockingCategory, transactionMatchesCategoryKind, categoryKindsConflict } from "@/lib/category-names"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useFinance, useSyncStatus, type CategoryKind } from "@/lib/store"
import { useInvestments } from "@/lib/investments"
import { useToast } from "@/components/ui/toast"
import { cn } from "@/lib/utils"
import { Plus, Trash2, Download, Tags, FileDown, Layers, Search, Pencil, Cloud, CloudOff, Loader2, HardDrive, ShieldCheck, ShieldAlert, AlertTriangle } from "@/components/icons"
import { Skeleton } from "@/components/shared/skeleton"
import { auditFinanceState } from "@/lib/finance-integrity"
import Link from "next/link"
import { LEGACY_USER_ID, USER_ID_COOKIE } from "@/lib/auth-mode"
import { AccountSettings } from "@/components/settings/account-settings"
import { FeedbackCard } from "@/components/settings/feedback-card"
import { DeleteAccountCard } from "@/components/settings/delete-account-card"
import { PlanCard } from "@/components/settings/plan-card"
import { CategoryRulesCard } from "@/components/settings/category-rules-card"
import { McpConnectCard } from "@/components/settings/mcp-connect-card"
import { CategoryIcon } from "@/components/icons/category-icon"
import { CategoryIconPicker } from "@/components/categories/category-icon-picker"
import { DemoLockedCard } from "@/components/demo/demo-locked-card"
import { useDemo } from "@/lib/demo/context"
import { usePlan } from "@/lib/billing/use-plan"
import { PaywallPreview } from "@/components/billing/paywall-preview"

export default function ConfiguracionPage({ adminSettings = null }: { adminSettings?: ReactNode }) {
  // La nota de la copia automática del Mac solo tiene sentido para Moha
  // (dueño histórico); los demás usuarios no tienen ese Mac.
  const isOwnerDevice = useIsOwner()
  const { state, loading, dispatch } = useFinance()
  const demo = useDemo()
  const plan = usePlan()
  const exportLocked = plan.enabled && !plan.entitlements.export
  const { status: syncStatus, lastSyncedAt, retrySync, localBackupStatus, retryLocalBackup } = useSyncStatus()
  const { positions, contributions, loaded: investmentsLoaded, syncStatus: investmentSyncStatus, retrySync: retryInvestmentSync } = useInvestments()
  const backupBlocked = ["syncing", "error", "offline"].includes(syncStatus) || ["syncing", "error", "offline"].includes(investmentSyncStatus)
  const syncFailed = syncStatus === "error" || syncStatus === "offline" || investmentSyncStatus === "error" || investmentSyncStatus === "offline"
  const syncIcon = syncFailed ? CloudOff : backupBlocked ? Loader2 : Cloud
  const SyncIcon = syncIcon
  const lastSyncLabel = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleString("es-ES", { day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "Aún no hay un guardado confirmado desde este navegador"
  const syncLabel = syncFailed
    ? syncStatus === "offline" || investmentSyncStatus === "offline" ? "Sin conexión" : "No se pudo guardar"
    : backupBlocked ? "Sincronizando cambios…" : syncStatus === "saved" || investmentSyncStatus === "saved" ? "Guardado en la nube" : "Último estado de sincronización"
  const { toast } = useToast()
  const addCategoryLock = useRef(false)
  const [newCat, setNewCat] = useState("")
  const [newCatKind, setNewCatKind] = useState<"ingreso" | "gasto">("gasto")
  const [categorySearch, setCategorySearch] = useState("")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState("")
  const [editingIcon, setEditingIcon] = useState<string | null>(null)
  const [newCatIcon, setNewCatIcon] = useState<string | null>(null)
  const [newCatPicker, setNewCatPicker] = useState(false)
  const integrityFindings = useMemo(() => auditFinanceState(state, positions, contributions), [state, positions, contributions])
  const integrityReviewLink = (code: string) => {
    if (["duplicate-accounts", "orphan-funds", "invalid-balances", "balance-mismatch"].includes(code)) return { href: "/cuentas", label: "Revisar cuentas" }
    if (code === "estimated-net-worth-history") return { href: "/cuentas", label: "Ver cuentas" }
    if (["duplicate-transactions", "orphan-transactions", "invalid-amounts", "invalid-types", "invalid-dates"].includes(code)) return { href: "/transactions", label: "Revisar movimientos" }
    if (["duplicate-categories", "duplicate-category-names", "orphan-budgets"].includes(code)) return { href: "#categorias", label: "Revisar categorías" }
    if (["orphan-positions", "duplicate-positions", "invalid-positions", "orphan-contributions", "invalid-contributions"].includes(code)) return { href: "/cuentas", label: "Revisar inversiones en Cuentas" }
    return null
  }
  // Explicación en lenguaje llano de cada incidencia: qué significa y dónde se corrige.
  const integrityHelp: Record<string, string> = {
    "balance-mismatch": "El saldo guardado de la cuenta no coincide con la suma de sus movimientos. Suele deberse a un movimiento que falta o sobra, o a un saldo cambiado fuera de la app. Abre la cuenta, compara sus movimientos con el banco y añade el que falte o corrige el saldo desde «Editar cuenta» (se registra como ajuste).",
    "estimated-net-worth-history": "Tus totales son correctos. La app no sabe en qué fecha entró el saldo de apertura de estas cuentas, así que la evolución histórica del patrimonio es aproximada. Es informativo: no hace falta hacer nada.",
    "duplicate-category-names": "Hay categorías que se llaman igual (aunque cambien mayúsculas o tildes) y tus movimientos pueden quedar repartidos entre ellas. En Categorías, abajo, elimina la copia que sobre o renómbrala.",
    "duplicate-categories": "Hay categorías repetidas con el mismo identificador. Elimina la copia sobrante en Categorías.",
    "orphan-transactions": "Hay movimientos cuya cuenta ya no existe. No cuentan en ningún saldo.",
    "orphan-funds": "Hay metas de ahorro vinculadas a una cuenta que ya no existe.",
    "orphan-budgets": "Hay presupuestos de una categoría que ya no existe.",
  }
  const [resetOpen, setResetOpen] = useState(false)
  const [resetText, setResetText] = useState("")
  const resetConfirmed = resetText.trim().toUpperCase() === "BORRAR"
  const closeReset = (open: boolean) => { setResetOpen(open); if (!open) setResetText("") }

  const addCategory = () => {
    // Evita el toast doble: Enter en el input + clic en Añadir (o submit implícito).
    if (addCategoryLock.current) return
    addCategoryLock.current = true
    window.setTimeout(() => { addCategoryLock.current = false }, 400)
    const name = cleanCategoryName(newCat)
    if (!name) return
    const blocking = findBlockingCategory(state.categories, name, newCatKind)
    if (blocking) {
      toast(alreadyExistsInMessage(blocking.kind), "error")
      return
    }
    dispatch({ type: "ADD_CATEGORY", payload: { name, color: "#64748b", kind: newCatKind, icon: newCatIcon } })
    setNewCat("")
    setNewCatIcon(null)
    setNewCatPicker(false)
    toast(`Categoría "${name}" creada`, "success")
  }

  const catGroups: { key: CategoryKind; label: string }[] = [
    { key: "ingreso", label: "Ingresos" },
    { key: "gasto", label: "Gastos" },
    { key: "both", label: "Ambos" },
  ]

  const deleteCategory = (id: string, name: string) => {
    const category = state.categories.find((c) => c.id === id)
    // Las txs se guardan por nombre: solo cuentan las del tipo de esta categoría,
    // para no bloquear el borrado de «Inversión» en gastos por ingresos homónimos.
    const inUse = state.transactions.some((t) => t.categoria === name && transactionMatchesCategoryKind(t, category?.kind))
    const isLastWithNameAndKind = state.categories.filter((c) =>
      categoryKey(c.name) === categoryKey(name) && categoryKindsConflict(c.kind, category?.kind)
    ).length <= 1
    if (inUse && isLastWithNameAndKind) {
      toast("No puedes eliminar una categoría con movimientos", "error")
      return
    }
    dispatch({ type: "DELETE_CATEGORY", payload: id })
    toast(`Categoría "${name}" eliminada`, "success")
  }

  const saveCategoryName = (id: string) => {
    const category = state.categories.find((c) => c.id === id)
    const name = cleanCategoryName(editingName)
    if (!category || !name) return
    // Solo si cambia el nombre: si solo cambia el icono no hace falta (y así
    // también se puede poner icono a una categoría que tenga duplicados).
    if (categoryKey(name) !== categoryKey(category.name)) {
      const blocking = findBlockingCategory(state.categories.filter((c) => c.id !== id), name, category.kind)
      if (blocking) { toast(alreadyExistsInMessage(blocking.kind), "error"); return }
    }
    dispatch({ type: "UPDATE_CATEGORY", payload: { ...category, name, icon: editingIcon } })
    setEditingId(null)
    toast(name !== category.name ? "Categoría actualizada; sus movimientos conservaron la categoría" : "Categoría actualizada", "success")
  }
  const editingCategory = editingId ? state.categories.find((c) => c.id === editingId) ?? null : null

  const exportBackup = async () => {
    if (exportLocked) { toast("La exportación es de Garra Pro. Tus datos siguen ahí.", "error"); return }
    try {
      const response = await fetch("/api/backup", { cache: "no-store" })
      if (response.status === 402) throw new Error("La exportación es de Garra Pro. Tus datos siguen ahí.")
      if (!response.ok) throw new Error("No se pudo leer la copia completa desde la nube")
      const backup = await response.blob()
      if (!backup.size) throw new Error("La copia recibida está vacía")
      const url = URL.createObjectURL(backup)
      const a = document.createElement("a")
      a.href = url
      a.download = `app-finanzas-backup_${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
      toast("Copia completa descargada", "success")
    } catch (error) {
      toast(error instanceof Error ? error.message : "No se pudo descargar la copia", "error")
    }
  }

  const csvCell = (value: unknown) => {
    const text = String(value ?? "")
    const safe = /^[\u0000-\u0020]*[=+\-@]/.test(text) ? `'${text}` : text
    return `"${safe.replaceAll('"', '""')}"`
  }

  const exportCSV = () => {
    if (exportLocked) { toast("La exportación es de Garra Pro. Tus datos siguen ahí.", "error"); return }
    const headers = ["fecha", "tipo", "categoria", "descripcion", "monto", "cuenta", "tags"]
    const rows = state.transactions.map((t) => {
      const account = state.accounts.find((a) => a.id === t.cuenta_id)
      return [t.fecha, t.tipo, t.categoria, t.descripcion, t.monto, account?.nombre ?? "", t.tags.join(", ")].map(csvCell).join(",")
    })
    const csv = [headers.map(csvCell).join(","), ...rows].join("\r\n")
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `finanzas_${new Date().toISOString().slice(0, 7)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast("CSV exportado correctamente", "success")
  }

  return (
    <div className="content-fade space-y-6 pb-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom)+5rem)] sm:space-y-7 lg:pb-0">
      {/* Misma cabecera que el resto de páginas (etiqueta + título + subtítulo). */}
      <header>
        <p className="page-section-label">Ajustes</p>
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Configuración</h1>
        <p className="mt-1 text-sm text-muted-foreground">Gestiona categorías, exporta tus datos y mantén el control de toda tu información.</p>
        <p className="mt-3"><Link href="/ayuda" className="text-sm font-semibold text-primary underline-offset-2 hover:underline">Ayuda</Link></p>
      </header>

      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Skeleton className="h-64" /><Skeleton className="h-40" />
        </div>
      ) : (
      // Dos columnas independientes en escritorio: cada tarjeta ocupa su altura
      // real, sin los huecos que dejaba la rejilla por filas (Categorías corta
      // junto a Exportar datos larga, Tu cuenta corta junto a Claves para
      // Atajos…). Se reparten para que ambas columnas midan parecido.
      // En móvil es una sola columna, en este mismo orden.
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
        <Card id="categorias" className="border border-border scroll-mt-6">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Layers className="h-4 w-4 text-amber-500" />
              Categorías
            </CardTitle>
            <p className="text-sm text-muted-foreground font-normal">{state.categories.length} categorías configuradas</p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="inline-flex rounded-full bg-muted/60 p-0.5 text-xs font-semibold">
                <button onClick={() => setNewCatKind("gasto")} className={cn("rounded-full px-3 py-1 transition-colors duration-[120ms]", newCatKind === "gasto" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>Gasto</button>
                <button onClick={() => setNewCatKind("ingreso")} className={cn("rounded-full px-3 py-1 transition-colors duration-[120ms]", newCatKind === "ingreso" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>Ingreso</button>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setNewCatPicker((v) => !v)}
                  aria-expanded={newCatPicker}
                  aria-label="Elegir icono de la nueva categoría"
                  title="Elegir icono"
                  className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors duration-[120ms]", newCatPicker ? "border-primary/60 bg-primary/10" : "border-border bg-background/40 hover:bg-muted/70")}
                >
                  <CategoryIcon name={newCat} icon={newCatIcon} className="size-4" />
                </button>
                <div className="relative flex-1">
                  <Tags className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                  <Input
                    value={newCat}
                    onChange={(e) => setNewCat(e.target.value)}
                    placeholder={`Nueva categoría de ${newCatKind}`}
                    className="pl-9"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCategory() } }}
                  />
                </div>
                <Button type="button" size="sm" className="gap-1 shrink-0" onClick={addCategory}>
                  <Plus className="h-3.5 w-3.5" /> Añadir
                </Button>
              </div>
              {newCatPicker && <CategoryIconPicker value={newCatIcon} onChange={setNewCatIcon} name={newCat} />}
            </div>
            <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={categorySearch} onChange={(e) => setCategorySearch(e.target.value)} placeholder="Buscar categoría…" className="pl-9" /></div>
            <div className="space-y-4">
              {catGroups.map(({ key, label }) => {
                const cats = state.categories.filter((c) => (c.kind ?? "both") === key && c.name.toLowerCase().includes(categorySearch.trim().toLowerCase()))
                if (cats.length === 0) return null
                return (
                  <div key={key} className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
                    <div className="flex flex-wrap gap-2">
                      {cats.map((cat) => (
                        <div key={cat.id} className="stagger-fade group flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ring-1 bg-muted/60 text-foreground ring-border/40">
                          <CategoryIcon name={cat.name} icon={cat.icon} color={cat.color} className="size-3.5" />
                          <span>{cat.name}</span>
                          <button onClick={() => { setEditingId(cat.id); setEditingName(cat.name); setEditingIcon(cat.icon ?? null) }} aria-label={`Editar categoría ${cat.name}`} className="opacity-50 hover:opacity-100"><Pencil className="h-3 w-3" /></button>
                          <button onClick={() => deleteCategory(cat.id, cat.name)} className="opacity-40 group-hover:opacity-100 transition-opacity duration-[120ms] hover:opacity-100 cursor-pointer" aria-label={`Eliminar categoría ${cat.name}`}>
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
              {categorySearch && !state.categories.some((c) => c.name.toLowerCase().includes(categorySearch.trim().toLowerCase())) && <p className="py-5 text-center text-sm text-muted-foreground">No hay categorías coincidentes.</p>}
            </div>
          </CardContent>
        </Card>
        <CategoryRulesCard />
        <Dialog open={editingCategory !== null} onOpenChange={(open) => { if (!open) setEditingId(null) }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Editar categoría</DialogTitle>
              <DialogDescription>Cambia el nombre o el icono. Sus movimientos se quedan como están.</DialogDescription>
            </DialogHeader>
            {editingCategory && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background/40"><CategoryIcon name={editingName} icon={editingIcon} color={editingCategory.color} className="size-5" /></span>
                  <Input autoFocus value={editingName} onChange={(e) => setEditingName(e.target.value)} aria-label="Nombre de la categoría" className="h-10 text-base sm:text-sm" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveCategoryName(editingCategory.id) } }} />
                </div>
                <CategoryIconPicker value={editingIcon} onChange={setEditingIcon} name={editingName} />
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditingId(null)}>Cancelar</Button>
              <Button onClick={() => editingCategory && saveCategoryName(editingCategory.id)}>Guardar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

          {demo
            ? <DemoLockedCard title="Atajo de iPhone" text="Con tu cuenta puedes apuntar un gasto desde el iPhone en dos toques, sin abrir la app." />
            : <AccountSettings part="atajos" />}
          {demo
            ? <DemoLockedCard title="Conectar con ChatGPT, Claude o Grok Bot" text="Con tu cuenta podrás apuntar gastos e ingresos desde un chat, y se verán en tu cuenta." />
            : <McpConnectCard />}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
        {demo && <DemoLockedCard title="Exportar datos y copias" text="Con tu cuenta puedes descargar todos tus movimientos (CSV) y una copia completa de tus datos, guardados en la nube." />}
        {!demo && <Card className="border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <FileDown className="h-4 w-4 text-blue-500" />
              Exportar datos
            </CardTitle>
            <p className="text-sm text-muted-foreground font-normal">{state.transactions.length} movimientos registrados</p>
          </CardHeader>
          <CardContent className="space-y-3">
            <PaywallPreview locked={exportLocked} title="Esto es de Garra Pro" description="La exportación CSV y la copia completa son de Pro. Tus datos siguen en Garra.">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl bg-muted/30 p-4 ring-1 ring-border/20">
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-medium">Descarga tu histórico</p>
                <p className="text-xs text-muted-foreground">Todos tus movimientos en formato CSV, listos para analizar en Excel o Google Sheets.</p>
              </div>
              <Button variant="outline" size="sm" className="gap-1.5 shrink-0 sm:ml-4" onClick={exportCSV}>
                <Download className="h-3.5 w-3.5" /> CSV
              </Button>
            </div>
            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl bg-muted/30 p-4 ring-1 ring-border/20">
              <div className="space-y-1 min-w-0"><p className="text-sm font-medium">Copia completa</p><p className="text-xs text-muted-foreground">Incluye cuentas, movimientos, metas, presupuestos, inversiones y ajustes. Solo descarga datos ya sincronizados.</p></div>
              <Button variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={exportBackup} disabled={backupBlocked}>
                <Download className="h-3.5 w-3.5" /> JSON
              </Button>
            </div>
            </PaywallPreview>
            <div className="flex items-center gap-3 rounded-2xl border border-border/70 bg-background/35 p-4" role="status" aria-live="polite">
              <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", syncFailed ? "bg-red-500/10 text-red-500" : backupBlocked ? "bg-amber-500/10 text-amber-500" : "bg-emerald-500/10 text-emerald-500")}>
                <SyncIcon className={cn("h-4 w-4", backupBlocked && !syncFailed && "animate-spin")} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{syncLabel}</span>
                <span className="block text-xs text-muted-foreground">Último guardado confirmado: {lastSyncLabel}</span>
              </span>
              {syncFailed && <Button variant="outline" size="sm" className="shrink-0" onClick={() => { retrySync(); retryInvestmentSync() }}>Reintentar</Button>}
            </div>
            <div className={cn("flex items-center gap-3 rounded-2xl border p-4", localBackupStatus === "error" ? "border-red-500/25 bg-red-500/5" : "border-border/70 bg-background/35")} role="status" aria-live="polite">
              <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", localBackupStatus === "error" ? "bg-red-500/10 text-red-500" : "bg-blue-500/10 text-blue-500")}><HardDrive className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{localBackupStatus === "error" ? "Copia local no actualizada" : localBackupStatus === "saved" ? "Copia local actualizada" : "Copia local de este navegador"}</span>
                <span className="block text-xs text-muted-foreground">{localBackupStatus === "error" ? "El almacenamiento del navegador puede estar lleno; comprueba que la nube figure como guardada." : "Último estado de recuperación disponible en este navegador y dispositivo."}</span>
              </span>
              {localBackupStatus === "error" && <Button variant="outline" size="sm" className="shrink-0" onClick={retryLocalBackup}>Reintentar</Button>}
            </div>
            <div id="revision-datos" className={cn("scroll-mt-6 rounded-2xl border p-4", integrityFindings.length ? "border-amber-500/25 bg-amber-500/5" : "border-emerald-500/20 bg-emerald-500/5")}>
              <div className="flex items-start gap-3">
                {!investmentsLoaded ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-muted-foreground" /> : integrityFindings.length ? <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" /> : <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />}
                <div className="min-w-0">
                  <p className="text-sm font-medium">{!investmentsLoaded ? "Revisión de datos: comprobando…" : integrityFindings.length ? "Revisión de datos: requiere atención" : "Revisión de datos: sin incidencias detectadas"}</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">Se comprueban movimientos, saldos, referencias e inversiones. La revisión es de solo lectura: nunca corrige, elimina ni reescribe tus datos.</p>
                  {investmentsLoaded && integrityFindings.length > 0 && <ul className="mt-2 space-y-3 text-xs text-amber-700 dark:text-amber-300">{integrityFindings.map((finding) => {
                    const reviewLink = integrityReviewLink(finding.code)
                    return <li key={finding.code}>
                      <span className="font-medium">{finding.count} · {finding.label}</span>
                      {integrityHelp[finding.code] && <p className="mt-0.5 leading-5 text-muted-foreground">{integrityHelp[finding.code]}</p>}
                      {finding.details?.length ? <ul className="mt-1 space-y-0.5 pl-3 text-amber-800/80 dark:text-amber-200/80">{finding.details.map((detail, index) => {
                        const accountId = finding.refs?.[index]
                        return <li key={`${finding.code}-${index}`} className="break-words">{accountId ? <Link href={`/cuentas/${encodeURIComponent(accountId)}`} className="underline decoration-amber-500/40 underline-offset-2 hover:text-amber-900 dark:hover:text-amber-100">{detail}</Link> : detail}</li>
                      })}</ul> : null}
                      {reviewLink && <Link href={reviewLink.href} className="mt-1 inline-flex min-h-8 items-center rounded-lg px-2 font-semibold text-amber-800 underline decoration-amber-500/40 underline-offset-2 transition-colors duration-[120ms] hover:bg-amber-500/10 dark:text-amber-200">{reviewLink.label}</Link>}
                    </li>
                  })}</ul>}
                </div>
              </div>
            </div>
            {isOwnerDevice && <p className="px-1 text-xs text-muted-foreground">En este Mac se guarda al iniciar sesión si falta la copia del mes y los días 1 y 2 a las 09:15, en Documentos → Finanzas Backups.</p>}
          </CardContent>
        </Card>}
          {!demo && <div id="plan" className="scroll-mt-24"><PlanCard /></div>}
          {!demo && <AccountSettings part="cuenta" />}
          {!demo && <FeedbackCard />}{adminSettings}
          {!demo && <DeleteAccountCard />}
          <p className="px-1 text-xs text-muted-foreground">
            <a href="/ayuda" className="underline underline-offset-2 hover:text-foreground">Ayuda</a> · <a href="/privacidad" className="underline underline-offset-2 hover:text-foreground">Política de privacidad</a> · <a href="/terminos" className="underline underline-offset-2 hover:text-foreground">Condiciones de uso</a>
          </p>
        </div>
      </div>
      )}

      {!loading && (
        <Card className="border border-red-500/30 bg-red-500/[0.03]">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-red-600 dark:text-red-400">
              <AlertTriangle className="h-4 w-4" />
              Zona de peligro
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-sm font-medium">Borrar todos los datos</p>
              <p className="text-xs text-muted-foreground">Elimina todas tus cuentas, movimientos y metas. No se puede deshacer: descarga antes la copia completa (JSON).</p>
            </div>
            <Button variant="destructive" size="sm" className="shrink-0" onClick={() => setResetOpen(true)}>Borrar todos los datos</Button>
          </CardContent>
        </Card>
      )}

      <Dialog open={resetOpen} onOpenChange={closeReset}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Borrar todos los datos?</DialogTitle>
            <DialogDescription>Esta acción eliminará todas tus cuentas, movimientos y metas. No se puede deshacer. Escribe <strong>BORRAR</strong> para confirmar.</DialogDescription>
          </DialogHeader>
          <Input value={resetText} onChange={(e) => setResetText(e.target.value)} placeholder="BORRAR" aria-label="Escribe BORRAR para confirmar" autoComplete="off" />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => closeReset(false)}>Cancelar</Button>
            <Button variant="destructive" disabled={!resetConfirmed} onClick={() => { if (!resetConfirmed) return; dispatch({ type: "RESET" }); closeReset(false) }}>Borrar todo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Moha: su id coincide con el del dueño histórico (o modo de contraseña única, sin cookie de usuario). */
function useIsOwner(): boolean {
  const [owner, setOwner] = useState(false)
  useEffect(() => {
    const match = document.cookie.split("; ").find((c) => c.startsWith(`${USER_ID_COOKIE}=`))
    const uid = match ? decodeURIComponent(match.slice(USER_ID_COOKIE.length + 1)) : null
    queueMicrotask(() => setOwner(!uid || uid === LEGACY_USER_ID))
  }, [])
  return owner
}
