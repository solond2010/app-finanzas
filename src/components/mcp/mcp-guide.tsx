import type { ComponentType } from "react"
import Link from "next/link"
import { ChatCircleText, Plugs, ShieldCheck } from "@phosphor-icons/react/dist/ssr"
import { GarraMark } from "@/components/brand/garra-logo"
import { GROK_BOT_CONNECTOR_NOTE, GROK_BOT_CONNECTOR_TEXT, MCP_ENDPOINT_URL } from "@/lib/mcp/public"
import { CopyMcpUrlButton } from "@/components/mcp/copy-mcp-url-button"

const BTN = "inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold transition-[filter,transform] active:scale-[0.98]"
const GOLD = `${BTN} bg-[#F5A524] text-[#0B0F14] hover:brightness-110`
const GHOST = `${BTN} border border-[#232B36] text-[#EEF1F4] hover:bg-white/[0.06]`
const GOLD_LG = "inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#F5A524] px-5 text-[15px] font-bold text-[#0B0F14] shadow-[0_10px_30px_-10px_#F5A52499] transition-[filter,transform] hover:brightness-110 active:scale-[0.98] sm:w-auto sm:min-w-[220px]"

const PLUGINS_URL = "https://chatgpt.com/plugins"

type IconType = ComponentType<{ weight?: "duotone" | "bold" | "regular"; className?: string; "aria-hidden"?: boolean }>

const STEPS: { title: string; icon: IconType; body: string }[] = [
  {
    title: "Añade Garra en Plugins",
    icon: Plugs,
    body: "En ChatGPT (no en modo Ligero), abre Plugins, pulsa + y añade un servidor MCP personalizado llamado «Garra» con esta URL.",
  },
  {
    title: "Entra y pulsa Autorizar",
    icon: ShieldCheck,
    body: "Inicia sesión en Garra y pulsa Autorizar. Solo lo haces una vez.",
  },
  {
    title: "Escribe @Garra",
    icon: ChatCircleText,
    body: "En cualquier chat: «Añade 20 € de comida». O sube un Excel (hasta 500 filas) y di «importa estos gastos».",
  },
]

export function McpGuide({ proHref }: { proHref: string }) {
  return (
    <div className="min-h-svh overflow-x-clip bg-[#0B0F14] text-[#EEF1F4] [color-scheme:dark]">
      <div className="mx-auto max-w-[880px] px-5">
        <nav className="flex items-center justify-between gap-3 py-4">
          <Link href="/" className="flex min-w-0 items-center gap-2 text-lg font-extrabold sm:text-xl">
            <GarraMark className="size-7 shrink-0 sm:size-8" />Garra
          </Link>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link href="/precios" className="hidden min-h-10 items-center px-2 text-sm font-semibold text-[#C3CAD3] hover:text-[#F5A524] sm:inline-flex">Precios</Link>
            <Link href="/login" className={GHOST}>Entrar</Link>
            <Link href={proHref} className={GOLD}>Hazte Pro</Link>
          </div>
        </nav>

        <header className="pb-8 pt-10 text-center sm:pt-14">
          <p className="inline-flex rounded-full border border-[#F5A52440] bg-[#F5A5241a] px-3 py-1 text-[13px] font-bold text-[#F5A524]">Solo en Pro</p>
          <h1 className="mt-4 font-heading text-[2rem] font-extrabold leading-[1.05] tracking-tight sm:text-[3rem]">Conecta Garra a ChatGPT, Claude o Grok Bot</h1>
          <p className="mx-auto mt-4 max-w-xl text-[17px] leading-7 text-[#C3CAD3]">
            Tres pasos (aquí, con ChatGPT). Luego apuntas gastos o importas un Excel desde el chat. La URL es la misma en Claude y Grok Bot.
          </p>
        </header>

        <section className="rounded-[18px] border border-[#232B36] bg-[#151B23] p-4 sm:p-5" aria-label="URL del servidor MCP">
          <p className="text-sm font-semibold">URL del servidor</p>
          <div className="mt-2">
            <CopyMcpUrlButton url={MCP_ENDPOINT_URL} />
          </div>
        </section>

        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {STEPS.map((step, index) => {
            const Icon = step.icon
            return (
              <li key={step.title} className="flex flex-col rounded-[18px] border border-[#232B36] bg-[#151B23] p-5">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-[#F5A5241a] text-[#F5A524]">
                    <Icon weight="duotone" className="size-7" aria-hidden />
                  </span>
                  <span className="font-heading text-sm font-extrabold tabular-nums text-[#F5A524]">{index + 1}</span>
                </div>
                <h2 className="text-lg font-bold leading-tight">{step.title}</h2>
                <p className="mt-2 text-[15px] leading-6 text-[#8C96A3]">{step.body}</p>
                {index === 0 ? (
                  <a
                    href={PLUGINS_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-flex min-h-10 items-center text-sm font-semibold text-[#F5A524] hover:underline"
                  >
                    Abrir Plugins
                  </a>
                ) : null}
              </li>
            )
          })}
        </ol>

        {/* PASOS POR CONFIRMAR (Grok Bot): ver GROK_BOT_CONNECTOR_TEXT en lib/mcp/public.ts. */}
        <section className="mt-4 rounded-[18px] border border-[#232B36] bg-[#151B23] p-5" aria-label="Otros chats">
          <h2 className="text-lg font-bold leading-tight">También en Claude.ai y Grok Bot</h2>
          <p className="mt-2 text-[15px] leading-6 text-[#8C96A3]">
            <strong className="font-semibold text-[#C3CAD3]">Claude.ai:</strong> Conectores, con la misma URL.
          </p>
          <p className="mt-2 text-[15px] leading-6 text-[#8C96A3]">
            <strong className="font-semibold text-[#C3CAD3]">Grok Bot:</strong> {GROK_BOT_CONNECTOR_TEXT}
          </p>
          <p className="mt-2 text-[13px] leading-5 text-[#8C96A3]">{GROK_BOT_CONNECTOR_NOTE}</p>
        </section>

        <section className="my-8 rounded-[24px] border border-[#F5A52433] bg-gradient-to-br from-[#1A1610] to-[#151B23] px-5 py-10 text-center">
          <h2 className="font-heading text-[1.5rem] font-extrabold tracking-tight sm:text-[2rem]">El MCP es una función de Pro</h2>
          <p className="mx-auto mt-2 max-w-md text-[15px] leading-6 text-[#8C96A3]">
            Si ya lo usabas en el plan gratis, lo conservas.
          </p>
          <Link href={proHref} className={`${GOLD_LG} mt-6`}>Hazte Pro</Link>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#232B36] py-8 text-sm text-[#8C96A3]">
          <span className="flex items-center gap-2 font-semibold"><GarraMark className="size-6" />Garra · migarra.app</span>
          <nav className="flex flex-wrap items-center gap-5" aria-label="Legal">
            <Link href="/precios" className="hover:text-[#EEF1F4]">Precios</Link>
            <Link href="/ayuda" className="hover:text-[#EEF1F4]">Ayuda</Link>
            <Link href="/privacidad" className="hover:text-[#EEF1F4]">Privacidad</Link>
            <Link href="/terminos" className="hover:text-[#EEF1F4]">Condiciones de uso</Link>
          </nav>
        </footer>
      </div>
    </div>
  )
}
