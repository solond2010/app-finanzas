"use client"

import { useState } from "react"
import { Check, Copy } from "@phosphor-icons/react"
import { MCP_ENDPOINT_URL } from "@/lib/mcp/public"

export function CopyMcpUrlButton({ url = MCP_ENDPOINT_URL }: { url?: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="flex items-stretch gap-2 rounded-xl bg-[#0B0F14] p-2 pl-3 ring-1 ring-[#232B36]">
      <code className="min-w-0 flex-1 self-center break-all font-mono text-[13px] leading-5 text-[#EEF1F4] sm:text-sm">{url}</code>
      <button
        type="button"
        onClick={() => void copy()}
        className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-[#F5A524] px-4 text-sm font-bold text-[#0B0F14] transition-[filter,transform] hover:brightness-110 active:scale-[0.98]"
        aria-label="Copiar URL del servidor"
      >
        {copied ? <Check weight="bold" className="size-4" aria-hidden /> : <Copy weight="bold" className="size-4" aria-hidden />}
        <span aria-live="polite">{copied ? "Copiada" : "Copiar"}</span>
      </button>
    </div>
  )
}
