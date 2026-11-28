import type { Metadata } from "next"
import Link from "next/link"
import type { ReactNode } from "react"
import { GarraMark } from "@/components/brand/garra-logo"
import { publicLifetimeOffer } from "@/lib/billing/black-friday"
import { FREE_MAX_ACCOUNTS, FREE_MAX_GOALS, PRICES_EUR } from "@/lib/billing/plans"
import { formatPriceEur } from "@/lib/billing/pricing-page"

// Ayuda pública (sin sesión). El precio del Pro de por vida sale de la misma
// fecha de corte que /precios, así que cambia solo a las 00:00 del 1 dic (Madrid).
const TITLE = "Ayuda · Garra"
const DESCRIPTION = "Respuestas rápidas sobre Garra: cuenta, planes, importar CSV, privacidad y cómo cancelar. Soporte: contacto@migarra.app."
const MAIL = "contacto@migarra.app"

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
const CARD = "rounded-[18px] border border-[#232B36] bg-[#151B23] p-6"
const LINK = "font-semibold text-[#F5A524] hover:underline"
const P = "mt-2 text-[15px] leading-7 text-[#8C96A3]"

function Mail() {
  return <a href={"mailto:" + MAIL} className={LINK}>{MAIL}</a>
}

function Q({ q, children }: { q: string; children: ReactNode }) {
  return (
    <div className="mt-5 first:mt-0">
      <h3 className="text-[16px] font-bold">{q}</h3>
      {children}
    </div>
  )
}

export default function AyudaPage() {
  const monthly = formatPriceEur(PRICES_EUR.pro_monthly)
  const lifetime = formatPriceEur(PRICES_EUR.pro_lifetime)
  const offer = publicLifetimeOffer()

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
          <h1 className="font-heading text-[2rem] font-extrabold leading-[1.05] tracking-tight sm:text-[3rem]">Ayuda</h1>
          <p className="mt-4 max-w-2xl text-[17px] leading-7 text-[#C3CAD3]">
            Lo habitual para usar Garra, en corto. Si no encuentras lo que buscas, escríbenos a <Mail />, el canal oficial de soporte. En la app también está «Enviar comentario» (menú lateral o «Más» en el móvil; también en la demo), pero el canal oficial es el email. No te pediremos la contraseña, ni los datos de tu tarjeta, ni las claves de tu banco.
          </p>
          <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
            <Link href="/precios" className={LINK}>Precios</Link>
            <Link href="/privacidad" className={LINK}>Privacidad</Link>
            <Link href="/terminos" className={LINK}>Condiciones</Link>
            <Link href="/mcp" className={LINK}>MCP</Link>
          </p>
        </header>

        <section className={CARD + " mt-4"}>
          <h2 className="text-lg font-bold">Qué es Garra y cómo funciona</h2>
          <div className="mt-3">
            <Q q="¿Qué es Garra?"><p className={P}>Garra es una app de finanzas personales para llevar cuentas, gastos, inversiones, bienes y deudas en un solo sitio, y ver cuánto tienes de verdad y a dónde va cada euro. No se conecta a tu banco. Es un proyecto personal en fase beta.</p></Q>
            <Q q="¿Garra se conecta a mi banco?"><p className={P}>No. No se conecta a tu banco ni te pide las claves. Los datos los introduces tú, a mano o importando un CSV.</p></Q>
            <Q q="¿Puedo probarla sin registrarme?"><p className={P}>Sí. Hay una <Link href="/demo" className={LINK}>demo</Link> con datos ficticios: puedes tocarlo todo y nada se guarda.</p></Q>
            <Q q="¿Funciona en el móvil y en el ordenador?"><p className={P}>Sí. Está pensada para el móvil y el ordenador, y puedes añadirla a la pantalla de inicio como una app.</p></Q>
            <Q q="¿Garra me da asesoramiento financiero?"><p className={P}>No. Los resúmenes, puntuaciones, objetivos y gráficos son orientativos. Garra no ofrece asesoramiento financiero, fiscal ni de inversión.</p></Q>
          </div>
        </section>

        <section className={CARD + " mt-4"}>
          <h2 className="text-lg font-bold">Cuenta y acceso</h2>
          <div className="mt-3">
            <Q q="¿Cómo creo una cuenta y cómo entro?"><p className={P}>Crea la cuenta con tu email, desde <Link href="/login?modo=registro" className={LINK}>Crear cuenta</Link>. Al hacerlo aceptas las <Link href="/terminos" className={LINK}>Condiciones de uso</Link> y la <Link href="/privacidad" className={LINK}>Política de privacidad</Link>. Para entrar, usa tu email y tu contraseña, o «Entrar sin contraseña (enlace por email)», en <Link href="/login" className={LINK}>migarra.app/login</Link>. Si olvidas la contraseña, pulsa «¿Olvidaste la contraseña?» en esa misma pantalla.</p></Q>
            <Q q="¿Puedo compartir mi cuenta?"><p className={P}>No. Usa una contraseña segura y no compartas tu cuenta.</p></Q>
          </div>
        </section>

        <section className={CARD + " mt-4"}>
          <h2 className="text-lg font-bold">Planes Gratis y Pro</h2>
          <div className="mt-3">
            <Q q="¿Qué planes hay y cuánto cuestan?">
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px] leading-7 text-[#8C96A3]">
                <li><strong className="text-[#EEF1F4]">Gratis</strong>: 0 € para siempre, sin tarjeta. Hasta {FREE_MAX_ACCOUNTS} cuentas, hasta {FREE_MAX_GOALS} metas de ahorro, importar CSV y puntuación financiera (con límites). Sin inversiones, historial de patrimonio, análisis avanzado, exportación, MCP ni Atajo de iPhone.</li>
                <li><strong className="text-[#EEF1F4]">Pro mensual</strong>: {monthly} al mes. El primer mes es gratis; a partir del 2.º mes se cobra {monthly} al mes. Puedes cancelar cuando quieras.</li>
                <li>
                  <strong className="text-[#EEF1F4]">Pro de por vida</strong>: pago único.{" "}
                  {offer
                    ? <>Oferta Black Friday a {formatPriceEur(offer.salePrice)} hasta el lunes 30 de noviembre de 2026, 23:59 (hora peninsular, Europe/Madrid). Después, {lifetime}.</>
                    : <>{lifetime}, pago único.</>}
                </li>
              </ul>
              <p className={P}>El detalle de lo que incluye cada plan está en <Link href="/precios" className={LINK}>Precios</Link>. No hay plan anual.</p>
              <p className={P}>Si ya usabas el MCP o el Atajo de iPhone en el plan Gratis, los conservas.</p>
            </Q>
            <Q q="Si bajo a Gratis, ¿se borra algo?"><p className={P}>No. Tus cuentas, movimientos y metas se quedan. En Gratis no podrás añadir más de {FREE_MAX_ACCOUNTS} cuentas o {FREE_MAX_GOALS} metas, ni usar inversiones, historial, análisis avanzado o exportación.</p></Q>
          </div>
        </section>

        <section className={CARD + " mt-4"}>
          <h2 className="text-lg font-bold">Importar CSV</h2>
          <div className="mt-3">
            <Q q="¿Cómo importo los movimientos de mi banco?">
              <p className={P}>Sube el CSV de tu banco y elige qué movimientos guardar. El archivo se lee en tu propio dispositivo: no se sube a ningún sitio. Solo se guardan los movimientos que eliges importar, igual que si los apuntaras a mano. Revisa lo que importas; los datos los introduces tú.</p>
              <p className={P}>Si un archivo no se lee bien, escríbenos a <Mail />. No nos envíes las claves de tu banco.</p>
            </Q>
          </div>
        </section>

        <section className={CARD + " mt-4"}>
          <h2 className="text-lg font-bold">Privacidad y datos</h2>
          <div className="mt-3">
            <Q q="¿Dónde se guardan mis datos?">
              <p className={P}>En un servidor de la Unión Europea (Estocolmo, Suecia). Solo tu cuenta puede verlos. No vendemos tus datos ni usamos herramientas de analítica o publicidad. El cobro lo procesa Stripe; Garra no guarda los datos de tu tarjeta.</p>
              <p className={P}>Puedes acceder a tus datos, corregirlos o borrarlos cuando quieras. La descarga de una copia desde Configuración es una función de Pro; si estás en Gratis y quieres una copia, escríbenos a <Mail />.</p>
              <p className={P}>Para borrar tu cuenta y todos tus datos, ve a Configuración → «Borrar mi cuenta». El borrado es inmediato y definitivo. Si no puedes entrar, escríbenos a <Mail /> con el email de la cuenta. Más detalle en la <Link href="/privacidad" className={LINK}>Política de privacidad</Link>.</p>
            </Q>
          </div>
        </section>

        <section id="cancelacion" className={CARD + " mt-4 scroll-mt-6"}>
          <h2 className="text-lg font-bold">Cancelación</h2>
          <div className="mt-3">
            <Q q="Cómo cancelar el Pro mensual">
              <p className={P}>Puedes cancelar el Pro mensual cuando quieras.</p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[15px] leading-7 text-[#8C96A3]">
                <li>Entra en tu cuenta de Garra.</li>
                <li>Ve a <strong className="text-[#EEF1F4]">Configuración</strong> y busca la tarjeta <strong className="text-[#EEF1F4]">Tu plan</strong>.</li>
                <li>Pulsa <strong className="text-[#EEF1F4]">«Gestionar suscripción»</strong>. Se abre el portal de pagos de Stripe.</li>
                <li>En el portal, cancela la suscripción.</li>
              </ol>
              <p className={P}>Si cancelas durante el mes de prueba, no hay cobro. Si cancelas después, sigues con Pro hasta el final del periodo ya pagado; no se renueva al mes siguiente.</p>
              <p className={P}>Si no puedes entrar en tu cuenta, escríbenos a <Mail /> con el email de la cuenta. No te pediremos la contraseña ni los datos de tu tarjeta.</p>
              <p className={P}>Cancelar la suscripción no borra tu cuenta ni tus datos. Si más adelante bajas a Gratis, tus cuentas, movimientos y metas se quedan; en Gratis no podrás añadir más de {FREE_MAX_ACCOUNTS} cuentas o {FREE_MAX_GOALS} metas, ni usar inversiones, historial, análisis avanzado o exportación.</p>
            </Q>
            <Q q="Pro de por vida"><p className={P}>El Pro de por vida es un pago único: no hay cuota mensual ni renovación. Tus datos se quedan.</p></Q>
            <Q q="Borrar la cuenta"><p className={P}>Cancelar Pro no elimina tu cuenta. Para borrar tu cuenta y todos tus datos, ve a Configuración → «Borrar mi cuenta». El borrado es inmediato y definitivo. Si no puedes entrar, escríbenos a <Mail /> con el email de la cuenta y lo haremos.</p></Q>
          </div>
        </section>

        <section className={CARD + " mt-4"}>
          <h2 className="text-lg font-bold">Problemas frecuentes</h2>
          <div className="mt-3">
            <Q q="¿Por qué no veo inversiones, historial, exportación, MCP o el Atajo de iPhone?"><p className={P}>Son funciones de Pro, salvo que ya usases el MCP o el Atajo en Gratis: en ese caso los conservas.</p></Q>
            <Q q="La app tiene un fallo o un dato no cuadra"><p className={P}>Garra está en beta y puede tener fallos. Escríbenos a <Mail />, el canal oficial de soporte. Los datos los introduces tú; conviene revisarlos, sobre todo lo que importas.</p></Q>
            <Q q="¿Cómo contacto con Garra?"><p className={P}>El canal oficial de soporte es <Mail />. En la app también está «Enviar comentario» (menú lateral o «Más» en el móvil; también en la demo), pero el canal oficial es el email. No te pediremos la contraseña, ni los datos de tu tarjeta, ni las claves de tu banco.</p></Q>
          </div>
        </section>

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
