import { describe, expect, it } from "vitest"
import { formatMcpTokenDate, MCP_ENDPOINT_URL, MCP_OAUTH_CONNECTORS_PUBLIC, MCP_OAUTH_CONNECTOR_STEPS } from "@/lib/mcp/public"

describe("textos públicos del MCP", () => {
  it("usa la URL de producción y no incluye nombres personales", () => {
    expect(MCP_ENDPOINT_URL).toBe("https://www.migarra.app/api/mcp")
    expect(MCP_ENDPOINT_URL.toLowerCase()).not.toMatch(/moha|mohamed|amin/)
    expect(MCP_OAUTH_CONNECTORS_PUBLIC).toBe(true)
    expect(MCP_OAUTH_CONNECTOR_STEPS.map((step) => step.title)).toEqual(["ChatGPT", "Claude.ai", "Grok Bot"])
    expect(MCP_OAUTH_CONNECTOR_STEPS[0].text).toContain("chatgpt.com/plugins")
    expect(MCP_OAUTH_CONNECTOR_STEPS[0].text).toContain("@Garra")
    expect(MCP_OAUTH_CONNECTOR_STEPS[0].text).toContain("https://www.migarra.app/api/mcp")
    expect(MCP_OAUTH_CONNECTOR_STEPS[0].text).toMatch(/Ligero/)
    expect(MCP_OAUTH_CONNECTOR_STEPS[0].text.toLowerCase()).not.toMatch(/moha|mohamed/)
    const grok = MCP_OAUTH_CONNECTOR_STEPS[2].text
    expect(grok).toContain("https://www.migarra.app/api/mcp")
    expect(grok).toContain("Añadir un conector personalizado")
    expect(grok).toMatch(/documentación de Grok Bot/)
    expect(grok.toLowerCase()).not.toMatch(/moha|mohamed|amin/)
  })

  it("formatea fechas en Europe/Madrid y deja 'nunca' si no hay uso", () => {
    expect(formatMcpTokenDate(null)).toBe("nunca")
    expect(formatMcpTokenDate("2026-11-25T10:00:00.000Z")).toContain("2026")
    expect(formatMcpTokenDate("2026-11-25T10:00:00.000Z")).toMatch(/11:00/)
  })
})
