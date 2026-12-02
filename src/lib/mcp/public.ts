/** URL pública del MCP. Se muestra en Ajustes; no depende del origen local. */
export const MCP_ENDPOINT_URL = "https://www.migarra.app/api/mcp"

export const MCP_TOKEN_DEFAULT_NAME = "MCP"
export const MAX_ACTIVE_MCP_TOKENS = 5

/** Pasos de ChatGPT, Claude.ai y Grok Bot visibles en Ajustes tras la prueba real. */
export const MCP_OAUTH_CONNECTORS_PUBLIC = true

// PASOS POR CONFIRMAR (Grok Bot): salen de la documentación de Grok Bot
// («Use the computer and apps»), no se han probado botón a botón. La conexión
// con esta misma URL ya funciona, pero los nombres exactos de los botones
// pueden variar. Esta rama NO debe publicarse hasta que el dueño confirme los
// pasos; hasta entonces el texto es prudente y no los da por seguros.
export const GROK_BOT_CONNECTOR_TEXT =
  "En la app de escritorio de Grok Bot, abre «Conectar apps» y elige «Añadir un conector personalizado». Ponle el nombre «Garra», elige el tipo «Remote HTTPS» y pega la URL https://www.migarra.app/api/mcp. Pulsa «Añadir plugin» y, cuando lo pida, inicia sesión en Garra y autoriza. En el chat, escribe @ para elegir Garra."
export const GROK_BOT_CONNECTOR_NOTE =
  "Pasos según la documentación de Grok Bot. Si algún botón se llama distinto en tu versión, busca la opción de conector personalizado."

export const MCP_OAUTH_CONNECTOR_STEPS = [
  {
    title: "ChatGPT",
    text: "En la web de ChatGPT (no en el móvil), elige un modelo que no sea Ligero. Ve a Complementos (chatgpt.com/plugins), pulsa + y añade un servidor MCP personalizado llamado «Garra» con la URL https://www.migarra.app/api/mcp. Inicia sesión en Garra con OAuth y autoriza. En cada chat nuevo, escribe @Garra para activarlo y entonces pregunta.",
  },
  {
    title: "Claude.ai",
    text: "En Claude.ai, ve a Ajustes › Conectores, añade un conector personalizado con la misma URL y pulsa Conectar. Inicia sesión en Garra y autoriza el acceso.",
  },
  {
    title: "Grok Bot",
    text: `${GROK_BOT_CONNECTOR_TEXT} ${GROK_BOT_CONNECTOR_NOTE}`,
  },
] as const

export type McpTokenItem = {
  id: string
  name: string
  created_at: string
  last_used_at: string | null
}

export type McpGrantItem = {
  id: string
  name: string
  created_at: string
  last_used_at: string | null
}

export function formatMcpTokenDate(value: string | null): string {
  if (!value) return "nunca"
  return new Date(value).toLocaleString("es-ES", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Madrid",
  })
}
