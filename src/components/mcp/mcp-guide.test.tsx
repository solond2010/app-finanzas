import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { McpGuide } from "@/components/mcp/mcp-guide"
import { MCP_ENDPOINT_URL } from "@/lib/mcp/public"
import { pricingProHref } from "@/lib/billing/pricing-page"

describe("guía pública /mcp", () => {
  it("enseña 3 pasos, la URL con botón de copiar, el Excel y el atajo a Pro, sin nombres personales", () => {
    const proHref = pricingProHref(false)
    const html = renderToStaticMarkup(<McpGuide proHref={proHref} />)
    expect(html).toContain("Conecta Garra a ChatGPT, Claude o Grok Bot")
    expect(html).toContain("Solo en Pro")
    expect(html).toContain("Añade Garra en Plugins")
    expect(html).toContain("Entra y pulsa Autorizar")
    expect(html).toContain("Escribe @Garra")
    expect(html).toContain("Añade 20 € de comida")
    expect(html).toContain("importa estos gastos")
    expect(html).toContain("Excel")
    expect(html).toContain("500")
    expect(html).toContain("chatgpt.com/plugins")
    expect(html).toContain(MCP_ENDPOINT_URL)
    expect(html).toContain("Copiar URL del servidor")
    expect(html).toContain("Hazte Pro")
    expect(html).toContain(proHref.replaceAll("&", "&amp;"))
    expect(html).toContain("Si ya lo usabas en el plan gratis, lo conservas.")
    expect(html).toContain("Claude.ai")
    expect(html).toContain("Grok Bot")
    expect(html).toContain("Conectar apps")
    expect(html).toContain("Remote HTTPS")
    expect(html).toContain("Pasos según la documentación de Grok Bot")
    expect(html).toContain("/ayuda")
    expect(html).toContain(">Ayuda</a>")
    expect(html).not.toContain("Ajustes")
    expect((html.match(/<h2/g) ?? []).length).toBeGreaterThanOrEqual(3)
    expect(html.toLowerCase()).not.toMatch(/moha|mohamed|amin/)
  })

  it("si hay sesión, el botón de Pro va directo a la tarjeta de plan", () => {
    const proHref = pricingProHref(true)
    const html = renderToStaticMarkup(<McpGuide proHref={proHref} />)
    expect(html).toContain("/configuracion#plan")
    expect(html).not.toContain("/login?modo=registro")
  })
})
