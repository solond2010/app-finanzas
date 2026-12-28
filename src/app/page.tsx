import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { CalendarDots, CaretDown, ChartPieSlice, DeviceMobile, Envelope, FileArrowUp, PiggyBank, PlayCircle, Scales, ShieldCheck, Sparkle } from "@phosphor-icons/react/dist/ssr"
import { GarraMark } from "@/components/brand/garra-logo"
import { RecoveryHashRedirect } from "@/components/auth/recovery-hash-redirect"
import { publicLifetimeOffer } from "@/lib/billing/black-friday"
import { PRICES_EUR } from "@/lib/billing/plans"
import { formatPriceEur } from "@/lib/billing/pricing-page"

// Portada pública (sin sesión). Con sesión, src/proxy.ts manda directo a
// /dashboard antes de renderizar nada, así que no hay parpadeo.
const TITLE = "Garra · Tus finanzas personales, claras y en un solo sitio"
const DESCRIPTION = "Junta tus cuentas, gastos, inversiones, bienes y deudas para saber cuánto tienes de verdad. Empieza gratis. Pro desde 1,99 €/mes. Pruébala sin registrarte."

export const revalidate = 60

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "https://www.migarra.app/" },
  openGraph: { type: "website", url: "https://www.migarra.app/", siteName: "Garra", title: TITLE, description: DESCRIPTION, locale: "es_ES" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
}

const SIGNUP = "/login?modo=registro"
type Feature = { icon: typeof Scales; title: string; text: string; pro?: boolean }
const FEATURES: Feature[] = [
  { icon: Scales, title: "Patrimonio completo", text: "Cuentas, vivienda, coche y deudas como la hipoteca: tu patrimonio neto real en una cifra." },
  { icon: ChartPieSlice, title: "Inversiones", text: "Fondos y acciones con su ganancia, tus aportaciones periódicas y en qué está invertido tu dinero.", pro: true },
  { icon: CalendarDots, title: "Gastos fijos", text: "Alquiler, nómina, suscripciones y cuotas en una agenda que te avisa antes de cada pago." },
  { icon: FileArrowUp, title: "Importa del banco", text: "Sube el CSV de tu banco y elige qué movimientos guardar. El archivo se lee en tu dispositivo." },
  { icon: DeviceMobile, title: "Atajo del iPhone", text: "Apunta un gasto en dos toques desde el iPhone, sin abrir la app.", pro: true },
  { icon: ShieldCheck, title: "Privado por diseño", text: "No te pedimos las claves del banco, no vendemos datos y puedes ocultar las cifras con un toque." },
  { icon: ChartPieSlice, title: "Historial de patrimonio", text: "Mira cómo evoluciona tu patrimonio en el tiempo, no solo la cifra de hoy.", pro: true },
  { icon: Sparkle, title: "Nuevo: Resumen del año", text: "Mira cuánto ingresaste, gastaste y ahorraste durante el año, con tus meses y gastos más destacados. Descarga una tarjeta para compartirlo.", pro: true },
  { icon: FileArrowUp, title: "Exportación", text: "Descarga una copia de tus datos desde Configuración cuando la necesites.", pro: true },
]
const STEPS = [
  { title: "Crea tu cuenta", text: "Regístrate con tu email y empieza en el plan gratis." },
  { title: "Añade tus cuentas", text: "Pon el saldo de cada una o importa los movimientos del banco en CSV." },
  { title: "Apunta y revisa", text: "Apunta gastos desde el móvil y mira cómo vas cada mes." },
]

function gratisFaqAnswer(now: Date | number = Date.now()) {
  const monthly = formatPriceEur(PRICES_EUR.pro_monthly)
  const lifetime = formatPriceEur(PRICES_EUR.pro_lifetime)
  const offer = publicLifetimeOffer(now)
  const proPrice = offer
    ? monthly + "/mes o " + formatPriceEur(offer.salePrice) + " de por vida (oferta Black Friday hasta el lunes 30 de noviembre de 2026, 23:59, hora peninsular; después, " + lifetime + ")"
    : monthly + "/mes o " + lifetime + " pago único de por vida"
  return "Sí. El plan gratis incluye cuentas, importar CSV y la puntuación financiera. Pro cuesta " + proPrice + ", con inversiones, historial, Resumen del año, exportación, Conector IA (ChatGPT, Claude y Grok Bot) y Atajo de iPhone. Primer mes gratis en el Pro mensual; después, " + monthly + "/mes. Puedes cancelar cuando quieras."
}

const BTN = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-bold transition-[filter,transform] active:scale-[0.98]"
const PRI = `${BTN} bg-[#F5A524] text-[#0B0F14] shadow-[0_10px_30px_-10px_#F5A52499] hover:brightness-110`
const SEC = `${BTN} border border-[#232B36] bg-white/[0.03] text-[#EEF1F4] hover:bg-white/[0.07]`
const CARD = "rounded-[18px] border border-[#232B36] bg-[#151B23]"
const SHOT = "overflow-hidden rounded-[18px] border border-[#232B36] bg-[#151B23] shadow-[0_30px_80px_-30px_#000,0_0_0_1px_#F5A52422]"

function Shot({ src, alt, w, h, caption, priority }: { src: string; alt: string; w: number; h: number; caption?: React.ReactNode; priority?: boolean }) {
  return (
    <figure className={SHOT}>
      <Image src={src} alt={alt} width={w} height={h} priority={priority} sizes="(max-width: 820px) 100vw, 700px" className="block h-auto w-full" />
      {caption && <figcaption className="border-t border-[#232B36] px-4 py-2.5 text-[13px] text-[#8C96A3]">{caption}</figcaption>}
    </figure>
  )
}

export default function Landing() {
  return (
    <div className="min-h-svh overflow-x-clip bg-[#0B0F14] text-[#EEF1F4] [color-scheme:dark]">
      <RecoveryHashRedirect />
      <div className="mx-auto max-w-[1180px] px-5">
        <nav className="flex items-center justify-between gap-3 py-4">
          <Link href="/" className="flex min-w-0 items-center gap-2 text-lg font-extrabold sm:gap-2.5 sm:text-xl"><GarraMark className="size-7 shrink-0 sm:size-8" />Garra</Link>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link href="/precios" className="inline-flex min-h-10 items-center px-2 text-sm font-semibold text-[#C3CAD3] hover:text-[#F5A524] sm:px-3">Precios</Link>
            <Link href="/login" className="inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-full border border-[#232B36] px-3 text-sm font-semibold hover:bg-white/[0.06] sm:px-4">Entrar</Link>
            <Link href={SIGNUP} className="inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-full bg-[#F5A524] px-3 text-sm font-bold text-[#0B0F14] hover:brightness-110 sm:px-4">Crear cuenta</Link>
          </div>
        </nav>

        <header className="grid items-center gap-10 pb-10 pt-6 lg:grid-cols-[1fr_1.1fr] lg:pt-14">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5A52440] bg-[#F5A5241a] px-3 py-1 text-[13px] font-bold text-[#F5A524]"><Sparkle weight="duotone" className="size-4" />Pro mensual: primer mes gratis</span>
            <h1 className="my-4 text-[2.4rem] font-extrabold leading-[1.05] tracking-tight sm:text-[3.5rem]">Todo tu dinero, <span className="text-[#F5A524]">claro</span> y en un solo sitio.</h1>
            <p className="max-w-[520px] text-[17px] text-[#C3CAD3] sm:text-[19px]">Garra junta tus cuentas, gastos, inversiones, bienes y deudas para que sepas cuánto tienes de verdad y a dónde va cada euro. Sin conectar tu banco.</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/demo" className={PRI}><PlayCircle weight="duotone" className="size-5" />Probar la demo sin cuenta</Link>
              <Link href={SIGNUP} className={SEC}>Crear cuenta gratis</Link>
              <Link href="/precios" className={SEC}>Ver precios</Link>
              <Link href="/login" className="inline-flex min-h-12 items-center justify-center px-2 text-[15px] font-semibold text-[#EEF1F4] underline-offset-4 hover:text-[#F5A524] hover:underline">Ya tengo cuenta</Link>
            </div>
            <p className="mt-3 text-[13px] text-[#8C96A3]">La demo usa datos ficticios: toca lo que quieras, nada se guarda.</p>
          </div>
          <div className="relative pb-6 pr-2">
            <Shot src="/landing/inicio.webp" alt="Inicio de Garra con el patrimonio total, el resumen del mes y el gráfico de ingresos y gastos" w={1440} h={900} priority />
            <div className="absolute -bottom-2 right-0 w-[26%] min-w-[96px] overflow-hidden rounded-[22px] border-[5px] border-[#1d242e] shadow-2xl">
              <Image src="/landing/movil.webp" alt="Garra en el móvil" width={390} height={844} sizes="160px" className="block h-auto w-full" />
            </div>
          </div>
        </header>
      </div>

      <section className="py-14" aria-labelledby="funciones">
        <div className="mx-auto max-w-[1180px] px-5">
          <h2 id="funciones" className="text-[1.75rem] font-extrabold tracking-tight sm:text-4xl">Lo que puedes hacer con Garra</h2>
          <p className="mb-7 mt-1 text-[17px] text-[#8C96A3]">Pensada para llevar tus finanzas personales sin hojas de cálculo.</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text, pro }) => (
              <div key={title} className={`${CARD} p-6`}>
                <div className="flex items-start justify-between gap-3">
                  <Icon weight="duotone" className="size-8 text-[#F5A524]" />
                  {pro ? <span className="rounded-full border border-[#F5A52455] bg-[#F5A5241a] px-2 py-0.5 text-[11px] font-bold text-[#F5A524]">Pro</span> : null}
                </div>
                <h3 className="mb-1.5 mt-3 text-lg font-bold">{title}</h3>
                <p className="text-[15px] text-[#8C96A3]">{text}</p>
              </div>
            ))}
          </div>
          <div className={`${CARD} mt-4 flex flex-col items-start gap-4 border-[#F5A52455] bg-gradient-to-br from-[#1A1610] to-[#151B23] p-5 sm:flex-row sm:items-center sm:p-6`}>
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#F5A52422] text-[#F5A524]">
              <PiggyBank weight="duotone" className="size-7" />
            </span>
            <div className="min-w-0">
              <h3 className="text-lg font-bold">Metas de ahorro, como una hucha</h3>
              <p className="mt-1 text-[15px] text-[#8C96A3]">Ponle un objetivo a tu ahorro y ve el porcentaje, lo que llevas y lo que te falta, con una barra de progreso clara.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="py-14" aria-labelledby="capturas">
        <div className="mx-auto max-w-[1180px] px-5">
          <h2 id="capturas" className="text-[1.75rem] font-extrabold tracking-tight sm:text-4xl">Así se ve por dentro</h2>
          <p className="mb-7 mt-1 text-[17px] text-[#8C96A3]">Capturas reales de la demo.</p>
          <div className="grid items-start gap-4 lg:grid-cols-[1.3fr_1fr]">
            <Shot src="/landing/grafico.webp" alt="Gráfico de ingresos y gastos de los últimos meses" w={1200} h={548} caption={<>Ingresos <span className="text-[#2BD9A0]">verde</span>, gastos <span className="text-[#FF6B5B]">rojo</span> y ahorro mes a mes.</>} />
            <div className="grid gap-4">
              <Shot src="/landing/patrimonio.webp" alt="Patrimonio con bienes y deudas" w={1200} h={476} caption="Patrimonio con bienes y deudas." />
              <Shot src="/landing/agenda.webp" alt="Agenda de gastos fijos" w={1200} h={714} caption="Gastos fijos y próximos pagos." />
            </div>
          </div>
        </div>
      </section>

      <section className="py-14" aria-labelledby="pasos">
        <div className="mx-auto max-w-[1180px] px-5">
          <h2 id="pasos" className="text-[1.75rem] font-extrabold tracking-tight sm:text-4xl">Empieza en 3 pasos</h2>
          <p className="mb-7 mt-1 text-[17px] text-[#8C96A3]">En unos minutos tienes tu primera foto financiera.</p>
          <ol className="grid gap-4 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className={`${CARD} p-6`}>
                <span className="mb-3 grid size-10 place-items-center rounded-xl bg-[#F5A5241f] text-lg font-bold text-[#F5A524]">{i + 1}</span>
                <h3 className="mb-1.5 text-lg font-bold">{s.title}</h3>
                <p className="text-[#8C96A3]">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="py-14" aria-labelledby="planes-portada">
        <div className="mx-auto max-w-[820px] px-5">
          <div className="rounded-[24px] border border-[#F5A52455] bg-[#151B23] px-5 py-10 text-center sm:px-8">
            <p className="inline-flex rounded-full border border-[#F5A52455] bg-[#F5A5241a] px-3 py-1 text-sm font-bold text-[#F5A524]">Primer mes gratis</p>
            <h2 id="planes-portada" className="mt-4 text-[1.75rem] font-extrabold tracking-tight sm:text-4xl">Prueba Garra Pro</h2>
            <p className="mx-auto mt-3 max-w-[560px] text-[17px] leading-7 text-[#C3CAD3]">Incluye el nuevo Resumen del año, inversiones, historial de patrimonio y Conector IA (ChatGPT, Claude y Grok Bot).</p>
            <p className="mt-4 text-[17px] font-bold">Pro mensual: {formatPriceEur(PRICES_EUR.pro_monthly)}/mes después del primer mes gratis</p>
            <Link href="/precios" className={PRI + " mt-5 w-full sm:w-auto"}>Ver planes Pro</Link>
            <p className="mt-3 text-sm text-[#8C96A3]">Pago seguro con Stripe. Cancela cuando quieras</p>
            <p className="mx-auto mt-6 max-w-[480px] border-t border-[#232B36] pt-5 text-[15px] text-[#C3CAD3]">¿Prefieres un pago único? Pro de por vida por {formatPriceEur(PRICES_EUR.pro_lifetime)}. También puedes seguir usando el plan Gratis.</p>
          </div>
        </div>
      </section>

      <section className="py-14" aria-labelledby="faq">
        <div className="mx-auto max-w-[820px] px-5">
          <h2 id="faq" className="text-[1.75rem] font-extrabold tracking-tight sm:text-4xl">Preguntas frecuentes</h2>
          <p className="mb-7 mt-1 text-[17px] text-[#8C96A3]">Lo que suele preguntar la gente antes de empezar.</p>
          {([
            { q: "¿Es gratis?", a: gratisFaqAnswer(), link: true },
            { q: "¿Mis datos están seguros?", a: "Tus datos se guardan en servidores de la Unión Europea y solo tu cuenta puede verlos. Garra no se conecta a tu banco ni te pide sus claves. En Pro puedes descargar una copia de tus datos. También puedes borrar tu cuenta cuando quieras." },
            { q: "¿Funciona en el móvil?", a: "Sí. Garra está pensada para el móvil y el ordenador, y puedes añadirla a la pantalla de inicio como una app." },
            { q: "¿Puedo probarla sin registrarme?", a: "Sí: la demo usa datos ficticios, puedes tocarlo todo y nada se guarda." },
          ] as const).map((f) => (
            <details key={f.q} className={`${CARD} group mb-2.5 rounded-[14px] px-5 py-4`}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-bold [&::-webkit-details-marker]:hidden">{f.q}<CaretDown weight="bold" className="size-4 shrink-0 text-[#8C96A3] transition-transform group-open:rotate-180" /></summary>
              <p className="mt-2.5 text-[#8C96A3]">
                {f.a}
                {"link" in f && f.link ? <>{" "}<Link href="/precios" className="font-semibold text-[#F5A524] hover:underline">Ver planes en Precios</Link>.</> : null}
              </p>
            </details>
          ))}
        </div>
      </section>

      <section className="py-14">
        <div className="mx-auto max-w-[1180px] px-5">
          <div className="rounded-[24px] border border-[#F5A52433] bg-gradient-to-br from-[#1A1610] to-[#151B23] px-5 py-12 text-center">
            <h2 className="text-[1.75rem] font-extrabold tracking-tight sm:text-4xl">Pruébala ahora, sin registrarte</h2>
            <p className="mb-6 mt-1 text-[17px] text-[#8C96A3]">Mira la demo con datos de ejemplo y decide después.</p>
            <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link href="/demo" className={PRI}>Probar la demo sin cuenta</Link>
              <Link href={SIGNUP} className={SEC}>Crear cuenta</Link>
              <Link href="/login" className="inline-flex min-h-12 items-center justify-center px-2 text-[15px] font-semibold text-[#EEF1F4] underline-offset-4 hover:text-[#F5A524] hover:underline">Ya tengo cuenta</Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3 border-t border-[#232B36] px-5 pb-10 pt-6 text-sm text-[#8C96A3]">
        <span className="flex items-center gap-2"><GarraMark className="size-6" />Garra · migarra.app</span>
        <nav className="flex flex-wrap items-center gap-5" aria-label="Legal y contacto">
          <a href="mailto:contacto@migarra.app" className="inline-flex items-center gap-2 rounded-full border border-[#F5A52455] bg-[#F5A52414] py-[7px] pl-2.5 pr-3 text-[#EEF1F4] hover:bg-[#F5A52422]">
            <Envelope weight="regular" className="size-4 text-[#F5A524]" />
            <span>Contacto · <span className="font-semibold text-[#F5A524]">contacto@migarra.app</span></span>
          </a>
          <Link href="/precios" className="hover:text-[#EEF1F4]">Precios</Link>
          <Link href="/mcp" className="hover:text-[#EEF1F4]">Conector IA</Link>
          <Link href="/ayuda" className="hover:text-[#EEF1F4]">Ayuda</Link>
          <Link href="/privacidad" className="hover:text-[#EEF1F4]">Privacidad</Link>
          <Link href="/terminos" className="hover:text-[#EEF1F4]">Condiciones de uso</Link>
          <Link href="/login" className="hover:text-[#EEF1F4]">Entrar</Link>
        </nav>
      </footer>
    </div>
  )
}
