"use client"

import { useState, type FormEvent } from "react"

export function LifetimePromoCta({
  signedIn,
  href,
  className,
}: {
  signedIn: boolean
  href: string
  className: string
}) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (!signedIn) {
      window.location.href = href
      return
    }
    setBusy(true)
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ option: "pro_lifetime" }),
      })
      const body = await response.json().catch(() => null)
      if (response.ok && typeof body?.url === "string") {
        window.location.href = body.url
        return
      }
      setError(typeof body?.error === "string" ? body.error : "No se pudo abrir el pago")
    } catch {
      setError("No se pudo abrir el pago")
    }
    setBusy(false)
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 space-y-3">
      {error && <p className="text-left text-xs leading-5 text-[#E85D4C]" role="alert">{error}</p>}
      <button type="submit" className={className} disabled={busy}>
        {busy ? "Abriendo…" : "Hazte Pro"}
      </button>
    </form>
  )
}
