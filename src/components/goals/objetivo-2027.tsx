"use client"

import Link from "next/link"
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { Check, PencilLine, Target } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { usePrivacy } from "@/lib/privacy"
import { parseEuroInput } from "@/lib/wealth-goals"
import { madridDate } from "@/lib/year-summary"
import { annualGoalProgress, GOAL_YEAR, goalMoney, shouldPromptAnnualGoal } from "@/lib/objetivo-2027"
import { annualGoalWaitsForOnboarding, changeAnnualGoal, useAnnualGoal } from "@/lib/use-objetivo-2027"
import { useSyncStatus } from "@/lib/store"
import { cn } from "@/lib/utils"

function Private({ children, className }: { children: ReactNode; className?: string }) {
  const { privacy } = usePrivacy()
  if (privacy) return <span className={className} aria-label="Cantidad oculta">••••</span>
  return <span className={className}>{children}</span>
}

function Money({ value }: { value: number }) {
  return <Private className="whitespace-nowrap tabular-nums">{goalMoney(value)}</Private>
}

function Bar({ percent }: { percent: number }) {
  const { privacy } = usePrivacy()
  if (privacy) return <div aria-hidden="true" className="h-3 w-full rounded-full bg-muted" />
  return (
    <div
      role="progressbar"
      aria-label="Progreso del objetivo de 2027"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.floor(percent)}
      className="h-3 w-full overflow-hidden rounded-full bg-muted"
    >
      <div className="h-full rounded-full bg-[var(--gold)] transition-[width] duration-[120ms] motion-reduce:transition-none" style={{ width: percent + "%" }} />
    </div>
  )
}

function GoalForm() {
  const { goal, today, money, editor, store, blocked } = useAnnualGoal()
  const existing = goal?.target ?? null
  const [value, setValue] = useState(() => existing === null ? "" : String(existing).replace(".", ","))
  const [error, setError] = useState("")
  const { privacy } = usePrivacy()
  const id = useId()
  const parsed = parseEuroInput(value)
  const projection = parsed === null ? null : annualGoalProgress(parsed, money, today)

  const [saving, setSaving] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    const target = parseEuroInput(value)
    if (target === null) {
      setError("Escribe una cantidad mayor que 0, por ejemplo 15.000.")
      return
    }
    setSaving(true)
    const ok = await changeAnnualGoal(store, { kind: "guardar", target, start: goal?.start ?? money })
    setSaving(false)
    if (ok) store?.setEditor(null)
    else setError("No se pudo guardar el objetivo. Inténtalo de nuevo.")
  }

  function dismiss() {
    if (saving) return
    store?.setEditor(null)
    // La ventana inicial ya quedó marcada como mostrada al abrirla.
    if (existing === null && editor === "inicio" && !blocked) {
      void changeAnnualGoal(store, { kind: "omitir", start: goal?.start ?? money })
    }
  }

  return (
    <form onSubmit={submit} className="min-w-0 space-y-5" noValidate>
      <div className="space-y-2">
        <div className="flex size-11 items-center justify-center rounded-2xl bg-[var(--gold)]/15 text-[var(--gold)]">
          <Target className="size-6" />
        </div>
        <DialogHeader>
          <p className="pt-1 text-sm font-semibold text-[var(--gold)]">Tu objetivo de {GOAL_YEAR}</p>
          <DialogTitle className="text-xl leading-snug font-bold tracking-tight break-words sm:text-2xl">
            {money === null ? "Aún no has apuntado tu dinero. " : <>{money < 0 ? "Tus cuentas suman " : "Hoy tienes "}<Money value={money} />. </>}
            ¿A cuánto quieres llegar a final de {GOAL_YEAR}?
          </DialogTitle>
          <DialogDescription className="pt-1 leading-5">
            Una sola cifra para el 31 de diciembre. Cuenta el total en cuentas, incluidas las de inversión.
            {money !== null && money < 0 && " El total es negativo porque tus saldos negativos superan a los positivos; puedes ponerte un objetivo y empezar reduciendo esa diferencia."}
            {money === null && " Puedes guardar un objetivo y crear tu cuenta después."}
          </DialogDescription>
        </DialogHeader>
      </div>

      <div className="space-y-2">
        <label htmlFor={id} className="text-sm font-medium text-foreground">Dinero total a final de {GOAL_YEAR}</label>
        <div className="relative">
          <input
            id={id}
            type={privacy ? "password" : "text"}
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onChange={(e) => { setValue(e.target.value); setError("") }}
            placeholder="Ej. 15.000"
            aria-invalid={Boolean(error)}
            aria-describedby={id + "-ayuda"}
            className="h-14 w-full min-w-0 rounded-xl border border-input bg-background pr-12 pl-4 text-2xl font-semibold text-foreground tabular-nums transition-colors duration-[120ms] outline-none placeholder:text-lg placeholder:font-normal placeholder:text-muted-foreground focus-visible:border-[var(--gold)] focus-visible:ring-2 focus-visible:ring-[var(--gold)]/30"
          />
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-xl text-muted-foreground">€</span>
        </div>
        <div id={id + "-ayuda"} className="text-sm leading-5">
          {error ? <p role="alert" className="text-red-500">{error}</p> :
            projection && money !== null ? (
              projection.achieved
                ? <p className="text-muted-foreground">Ya tienes esta cantidad o más. Puedes guardarla si quieres mantenerla.</p>
                : <p className="text-muted-foreground">Necesitarás aumentar tu dinero en unos <strong className="font-semibold text-foreground"><Money value={projection.monthly ?? 0} /></strong> al mes hasta diciembre.</p>
            ) : <p className="text-muted-foreground">Podrás cambiarlo cuando quieras.</p>}
        </div>
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" disabled={saving} className="min-h-11 rounded-full px-5" onClick={dismiss}>
          {editor === "inicio" ? "Ahora no" : "Cancelar"}
        </Button>
        <Button type="submit" disabled={saving || Boolean(blocked)} className="min-h-11 rounded-full px-5">{saving ? "Guardando…" : "Guardar objetivo"}</Button>
      </div>
    </form>
  )
}

function AnnualGoalEntry() {
  const pathname = usePathname()
  const annual = useAnnualGoal()
  const sync = useSyncStatus()
  const { ready, loading, goal, today, money, editor, error, blocked, store, demo, transactions } = annual
  const latest = useRef(annual)
  useEffect(() => { latest.current = annual })
  const syncUncertain = sync.status === "error" || sync.status === "offline"

  useEffect(() => {
    if (demo || !store || !ready || loading || blocked || syncUncertain || pathname !== "/dashboard" || editor !== null) return
    if (!shouldPromptAnnualGoal({ today, goal, hasData: money !== null, free: false })) return
    let alive = true
    let timer = 0
    let attempts = 0
    const attempt = async () => {
      if (!alive) return
      const localOnboarding = document.getElementById("onboarding-title")
      const otherDialog = document.querySelector('[role="dialog"], [role="alertdialog"]')
      if (localOnboarding || otherDialog) {
        timer = window.setTimeout(() => { void attempt() }, 1500)
        return
      }
      attempts++
      const waits = await annualGoalWaitsForOnboarding(transactions)
      if (!alive) return
      if (waits) {
        if (attempts < 20) timer = window.setTimeout(() => { void attempt() }, 5000)
        return
      }
      if (document.querySelector('[role="dialog"], [role="alertdialog"]') || document.getElementById("onboarding-title")) {
        timer = window.setTimeout(() => { void attempt() }, 1500)
        return
      }
      const now = latest.current
      if (!now.ready || now.loading || now.money === null) return
      if (!shouldPromptAnnualGoal({ today: madridDate(), goal: store.getSnapshot().goal, hasData: true, free: false })) return
      // Vuelve a leer la nube y marca la ventana como mostrada antes de abrirla.
      const claimed = await changeAnnualGoal(store, { kind: "mostrar", start: now.money })
      if (claimed) store.setEditor("inicio")
    }
    timer = window.setTimeout(() => { void attempt() }, 400)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [demo, store, ready, loading, blocked, syncUncertain, pathname, editor, today, goal, money, transactions])

  const open = editor !== null

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (next) return
          store?.setEditor(null)
          if (goal?.target == null && editor === "inicio" && !blocked) {
            void changeAnnualGoal(store, { kind: "omitir", start: goal?.start ?? money })
          }
        }}
      >
        <DialogContent showCloseButton={false} className="border border-border p-5 sm:max-w-md sm:p-6">
          {open && <GoalForm />}
        </DialogContent>
      </Dialog>
      {error && !open && pathname === "/dashboard" && (
        <p role="status" className="fixed inset-x-4 bottom-24 z-50 rounded-xl border border-border bg-popover p-3 text-sm text-foreground">
          {error}
        </p>
      )}
    </>
  )
}

export function Objetivo2027Entry() {
  return <AnnualGoalEntry />
}

function Tracking() {
  const { ready, loading, goal, today, money, closing, store, blocked, error } = useAnnualGoal()
  const { privacy } = usePrivacy()
  if (!ready || loading) return null
  const setAnnualGoalEditor = (editor: "editar") => store?.setEditor(editor)
  if (blocked) {
    return (
      <section aria-label="Objetivo de 2027" data-testid="objetivo-2027" className="min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <h2 className="text-base font-semibold tracking-tight text-foreground">Objetivo de {GOAL_YEAR}</h2>
        <p role="status" className="mt-2 text-sm leading-6 text-muted-foreground">
          {blocked === "dañado" ? "No se pudo leer tu objetivo guardado. Tus datos se conservan sin cambios." : "No se pudo cargar tu objetivo guardado. No se ha cambiado nada."}
        </p>
        {goal?.target != null && <p className="mt-2 text-sm text-foreground">Último objetivo guardado: <Money value={goal.target} /></p>}
        <Button type="button" variant="outline" size="sm" className="mt-3 min-h-10 rounded-full" onClick={() => { void store?.refresh() }}>Volver a intentarlo</Button>
      </section>
    )
  }
  const ended = today > GOAL_YEAR + "-12-31"
  const target = goal?.target ?? null
  const value = ended ? closing : money
  const progress = target === null ? null : annualGoalProgress(target, value, today)
  const months = annualGoalProgress(target ?? 1, value, today).monthsLeft

  return (
    <section aria-label="Objetivo de 2027" data-testid="objetivo-2027" className="min-w-0 rounded-2xl border border-[var(--gold)]/30 bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Target className="size-5 shrink-0 text-[var(--gold)]" />
          <h2 className="text-base font-semibold tracking-tight text-foreground">Objetivo de {GOAL_YEAR}</h2>
        </div>
        {!ended && target !== null && (
          <Button type="button" variant="outline" size="sm" className="min-h-10 gap-1.5 rounded-full" onClick={() => setAnnualGoalEditor("editar")}>
            <PencilLine className="size-3.5" /> Cambiar objetivo
          </Button>
        )}
      </div>

      {target === null || progress === null ? (
        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm leading-6 text-muted-foreground">
            {ended ? "No guardaste un objetivo para 2027." : <>¿Cuánto dinero quieres tener en total el 31 de diciembre de 2027?{money !== null && <> Hoy tienes <Money value={money} />.</>}</>}
          </p>
          {!ended && <Button type="button" className="min-h-11 shrink-0 rounded-full px-5" onClick={() => setAnnualGoalEditor("editar")}>Poner objetivo</Button>}
        </div>
      ) : value === null ? (
        <div className="mt-4 space-y-3">
          <p className="text-lg font-semibold text-foreground">Tu objetivo: <Money value={target} /></p>
          <p className="text-sm leading-6 text-muted-foreground">Aún no has apuntado tu dinero. Añade una cuenta con su saldo para ver cuánto te falta.</p>
          <Link href="/cuentas#nueva" className="inline-flex min-h-10 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline">Añadir una cuenta</Link>
        </div>
      ) : (
        <>
          <div className="mt-4 flex min-w-0 flex-wrap items-end justify-between gap-x-4 gap-y-2">
            <p className="min-w-0 text-2xl leading-tight font-bold tracking-tight text-foreground sm:text-3xl">
              {ended ? "Llegaste a " : "Llevas "}<Money value={value} /> de <Money value={target} />
            </p>
          </div>
          <div className="mt-4 space-y-1.5">
            <Bar percent={progress.percent} />
            {!privacy && <p className="text-right text-xs font-semibold text-[var(--gold)] tabular-nums">{Math.floor(progress.percent)} % del objetivo</p>}
          </div>

          <div className={cn("mt-4 rounded-xl p-4", progress.achieved ? "bg-emerald-500/10" : "bg-muted/50")}>
            {progress.achieved ? (
              <p className="flex items-start gap-2 text-sm leading-6 font-medium text-foreground">
                <Check className="mt-1 size-4 shrink-0 text-emerald-500" />
                <span>{value > target ? <>Has superado tu objetivo en <Money value={value - target} />.</> : "Has alcanzado tu objetivo."}</span>
              </p>
            ) : ended ? (
              <p className="text-sm leading-6 text-foreground">El año terminó y te faltaron <Money value={progress.remaining ?? 0} />.</p>
            ) : (
              <>
                <p className="text-base leading-6 font-semibold text-foreground">
                  Necesitas aumentar tu dinero en <Money value={progress.monthly ?? 0} /> al mes
                </p>
                <p className="mt-1 text-sm leading-5 text-muted-foreground">
                  Te faltan <Money value={progress.remaining ?? 0} /> en total hasta el 31 de diciembre.
                  {" "}{months === 1 ? "Queda este mes." : "Contamos " + months + " meses, incluido el actual."}
                </p>
              </>
            )}
          </div>
          {value < 0 && <p className="mt-3 text-sm leading-5 text-muted-foreground">Tus cuentas suman una cantidad negativa. Lo que necesitas aumentar también incluye cubrir esa diferencia.</p>}
        </>
      )}

      <div className="mt-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <p className="text-xs leading-5 text-muted-foreground">Total en cuentas, incluidas las de inversión. No cuenta bienes ni deudas apuntados aparte.</p>
          {error && <p role="status" className="text-xs leading-5 text-red-500">{error}</p>}
      </div>
    </section>
  )
}

export function Objetivo2027Seguimiento() {
  return <Tracking />
}

function ClosingView({ value, target, final, hidden = false }: { value: number | null; target: number; final: boolean; hidden?: boolean }) {
  const { privacy } = usePrivacy()
  const mask = privacy || hidden
  const amount = (n: number) => mask
    ? <span aria-label="Cantidad oculta">••••</span>
    : <Money value={n} />

  return (
    <div data-testid="objetivo-2027-cierre" className="min-w-0 rounded-2xl border border-[var(--gold)]/30 bg-card p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <Target className="size-5 shrink-0 text-[var(--gold)]" />
        <h3 className="text-sm font-semibold text-[var(--gold)]">Objetivo de {GOAL_YEAR} · {final ? "Cierre del 31 de diciembre" : "Año en curso"}</h3>
      </div>
      {value === null ? (
        <p className="mt-3 text-base leading-6 text-foreground">Te propusiste {amount(target)}. No hay datos de tus cuentas para {final ? "calcular el cierre" : "ver tu progreso"}.</p>
      ) : (
        <>
          <p className="mt-3 text-xl leading-snug font-bold tracking-tight text-foreground sm:text-2xl">
            Te propusiste {amount(target)} y {final ? "llegaste a " : "llevas "}{amount(value)}
          </p>
          <div className="mt-4">
            {mask ? <div aria-hidden="true" className="h-3 w-full rounded-full bg-muted" /> : <Bar percent={annualGoalProgress(target, value, GOAL_YEAR + "-12-31").percent} />}
          </div>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {!final ? "El resultado final se conocerá el 31 de diciembre de 2027." :
              value > target ? <>Superaste tu objetivo en {amount(value - target)}.</> :
              value === target ? "Alcanzaste tu objetivo." :
              <>Te faltaron {amount(target - value)} para alcanzar tu objetivo.</>}
          </p>
        </>
      )}
      <div className="mt-3">
        <p className="text-xs leading-5 text-muted-foreground">{final ? "Total en cuentas a 31/12/2027, según los movimientos apuntados." : "Total actual en cuentas, incluidas las de inversión."}</p>
      </div>
    </div>
  )
}

function Closing({ year, hide = false }: { year: number; hide?: boolean }) {
  const { ready, loading, goal, today, money, closing } = useAnnualGoal()
  if (year !== GOAL_YEAR || !ready || loading || goal?.target == null) return null
  const final = today >= GOAL_YEAR + "-12-31"
  return <ClosingView value={final ? closing : money} target={goal.target} final={final} hidden={hide} />
}

export function Objetivo2027Cierre({ year, hide = false }: { year: number; hide?: boolean }) {
  if (year !== GOAL_YEAR) return null
  return <Closing year={year} hide={hide} />
}
