import type { Metadata } from "next"
import { McpGuide } from "@/components/mcp/mcp-guide"
import { createSupabaseRouteClient } from "@/lib/server/request-context"
import { isSupabaseAuthEnabled } from "@/lib/auth-mode"
import { pricingProHref } from "@/lib/billing/pricing-page"

const TITLE = "Conecta Garra a ChatGPT, Claude o Grok Bot"
const DESCRIPTION = "En 3 pasos: añade Garra en Plugins, autoriza y escribe @Garra. Funciona con ChatGPT, Claude y Grok Bot, con la misma URL. También puedes importar un Excel de gastos. Está en Pro; si ya lo usabas en Gratis, lo conservas."
const OG_IMAGE = "https://www.migarra.app/opengraph-image.png"
const CANONICAL = "https://www.migarra.app/mcp"

export const metadata: Metadata = {
  title: "Conector IA (ChatGPT, Claude y Grok Bot)",
  description: DESCRIPTION,
  alternates: { canonical: CANONICAL },
  openGraph: {
    type: "website",
    url: CANONICAL,
    siteName: "Garra",
    title: `${TITLE} · Garra`,
    description: DESCRIPTION,
    locale: "es_ES",
    images: [{ url: OG_IMAGE }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${TITLE} · Garra`,
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
}

export const dynamic = "force-dynamic"

async function viewerSignedIn(): Promise<boolean> {
  if (!isSupabaseAuthEnabled()) return false
  try {
    const supabase = await createSupabaseRouteClient()
    const { data } = await supabase.auth.getUser()
    return Boolean(data.user)
  } catch {
    return false
  }
}

export default async function McpPublicPage() {
  const signedIn = await viewerSignedIn()
  return <McpGuide proHref={pricingProHref(signedIn)} />
}
