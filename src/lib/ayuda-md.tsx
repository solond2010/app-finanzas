import type { ReactNode } from "react"

// Convierte el markdown sencillo del FAQ (párrafos, listas, negrita y enlaces)
// en HTML, sin HTML crudo.

const LINK = "font-semibold text-[#F5A524] hover:underline"

function inline(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g
  let last = 0
  let i = 0
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0
    if (at > last) out.push(text.slice(last, at))
    if (m[1] !== undefined) {
      const href = m[2]
      const external = href.startsWith("http")
      out.push(
        <a
          key={`${keyPrefix}-${i++}`}
          href={href}
          className={LINK}
          {...(external ? { rel: "noopener noreferrer" } : {})}
        >
          {m[1]}
        </a>,
      )
    } else {
      out.push(<strong key={`${keyPrefix}-${i++}`} className="text-[#EEF1F4]">{m[3]}</strong>)
    }
    last = at + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export function AyudaMarkdown({ text }: { text: string }) {
  const blocks = text.trim().split(/\n\n+/)
  return (
    <div className="mt-2 space-y-3 text-[15px] leading-7 text-[#8C96A3]">
      {blocks.map((block, bi) => {
        const lines = block.split("\n")
        if (lines.every((l) => /^\d+\. /.test(l))) {
          return (
            <ol key={bi} className="list-decimal space-y-1.5 pl-5">
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\d+\. /, ""), `${bi}-${li}`)}</li>
              ))}
            </ol>
          )
        }
        if (lines.every((l) => /^- /.test(l))) {
          return (
            <ul key={bi} className="list-disc space-y-1.5 pl-5">
              {lines.map((l, li) => (
                <li key={li}>{inline(l.slice(2), `${bi}-${li}`)}</li>
              ))}
            </ul>
          )
        }
        return <p key={bi}>{inline(lines.join(" "), `p${bi}`)}</p>
      })}
    </div>
  )
}
