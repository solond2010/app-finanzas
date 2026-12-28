import type { Metadata } from "next"
import Link from "next/link"
import { CaretDown } from "@phosphor-icons/react/dist/ssr"
import { GarraMark } from "@/components/brand/garra-logo"
import { AYUDA_INTRO, AYUDA_SECTIONS, AYUDA_TITLE } from "@/lib/ayuda-faq"
import { AyudaMarkdown } from "@/lib/ayuda-md"

const TITLE = "Ayuda · Garra"
const DESCRIPTION = "Preguntas frecuentes sobre Garra: cuenta, planes, importar movimientos, privacidad y cómo cancelar. Soporte: contacto@migarra.app."

export const revalidate = 60

export const metadata: Metadata = {
  title: "Ayuda",
  description: DESCRIPTION,
  alternates: { canonical: "https://www.migarra.app/ayuda" },
  openGraph: {
    type: "website",
    url: "https://www.migarra.app/ayuda",
    siteName: "Garra",
    title: TITLE,
    description: DESCRIPTION,
    locale: "es_ES",
    images: [{ url: "https://www.migarra.app/opengraph-image.png" }],
  },
}

const BTN = "inline-flex min-h-12 items-center justify-center rounded-full px-5 text-[15px] font-bold transition-[filter,transform] active:scale-[0.98]"
const GHOST = BTN + " border border-[#232B36] text-[#EEF1F4] hover:bg-white/[0.06]"
const CARD = "rounded-[18px] border border-[#232B36] bg-[#151B23] p-5 sm:p-6"
const LINK = "font-semibold text-[#F5A524] hover:underline"

export default function AyudaPage() {
  return (
    <div className="min-h-svh overflow-x-clip bg-[#0B0F14] text-[#EEF1F4] [color-scheme:dark]">
      <div className="mx-auto max-w-[820px] px-5">
        <nav className="flex items-center justify-between gap-3 py-4">
          <Link href="/" className="flex min-w-0 items-center gap-2 text-lg font-extrabold sm:text-xl">
            <GarraMark className="size-7 shrink-0 sm:size-8" />Garra
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <Link href="/precios" className="inline-flex min-h-10 items-center px-2 text-sm font-semibold text-[#C3CAD3] hover:text-[#F5A524]">Precios</Link>
            <Link href="/login" className={GHOST + " !min-h-10 px-4 text-sm"}>Entrar</Link>
          </div>
        </nav>

        <header className="pb-4 pt-10">
          <h1 className="font-heading text-[2rem] font-extrabold leading-[1.05] tracking-tight sm:text-[3rem]">{AYUDA_TITLE}</h1>
          <div className="mt-4 max-w-2xl text-[17px] leading-7 text-[#C3CAD3]">
            <AyudaMarkdown text={AYUDA_INTRO} />
          </div>
          <nav className="mt-5 flex flex-wrap gap-2" aria-label="Temas">
            {AYUDA_SECTIONS.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="inline-flex min-h-9 items-center rounded-full border border-[#232B36] bg-[#151B23] px-3 text-[13px] font-semibold text-[#C3CAD3] hover:border-[#F5A52466] hover:text-[#F5A524]"
              >
                {section.title}
              </a>
            ))}
          </nav>
          <p className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
            <Link href="/precios" className={LINK}>Precios</Link>
            <Link href="/privacidad" className={LINK}>Privacidad</Link>
            <Link href="/terminos" className={LINK}>Condiciones</Link>
            <Link href="/mcp" className={LINK}>Conector IA</Link>
          </p>
        </header>

        {AYUDA_SECTIONS.map((section) => (
          <section key={section.id} id={section.id} className={CARD + " mt-4 scroll-mt-4"}>
            <h2 className="text-lg font-bold">{section.title}</h2>
            <div className="mt-3 divide-y divide-[#232B36]">
              {section.items.map((item) => (
                <details key={item.q} className="group py-3 first:pt-1 last:pb-0">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-3 text-[16px] font-bold leading-6 [&::-webkit-details-marker]:hidden">
                    <span>{item.q}</span>
                    <CaretDown weight="bold" className="mt-1 size-4 shrink-0 text-[#8C96A3] transition-transform group-open:rotate-180" />
                  </summary>
                  <AyudaMarkdown text={item.a} />
                </details>
              ))}
            </div>
          </section>
        ))}

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#232B36] py-8 text-sm text-[#8C96A3]">
          <span className="flex items-center gap-2 font-semibold"><GarraMark className="size-6" />Garra · migarra.app</span>
          <nav className="flex flex-wrap items-center gap-5" aria-label="Legal">
            <Link href="/precios" className="hover:text-[#EEF1F4]">Precios</Link>
            <Link href="/privacidad" className="hover:text-[#EEF1F4]">Privacidad</Link>
            <Link href="/terminos" className="hover:text-[#EEF1F4]">Condiciones de uso</Link>
            <Link href="/login" className="hover:text-[#EEF1F4]">Entrar</Link>
          </nav>
        </footer>
      </div>
    </div>
  )
}
