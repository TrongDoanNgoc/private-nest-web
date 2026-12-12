type HtmlRewriterElement = {
  getAttribute: (name: string) => string | null
  onEndTag: (handler: () => void) => void
}

type HtmlRewriter = {
  on: (
    selector: string,
    handlers: { element: (element: HtmlRewriterElement) => void },
  ) => HtmlRewriter
  transform: (response: Response) => Response
}

type HtmlRewriterConstructor = new () => HtmlRewriter

const NAMED_REFERENCES: Record<string, string> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: '\u00a0',
  quot: '"',
}

export function decodeHtmlAttribute(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, reference: string) => {
    if (reference.startsWith('#')) {
      const hexadecimal = reference[1]?.toLowerCase() === 'x'
      const codePoint = Number.parseInt(reference.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10)
      if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) return match
      try {
        return String.fromCodePoint(codePoint)
      } catch {
        return match
      }
    }
    return NAMED_REFERENCES[reference.toLowerCase()] ?? match
  })
}

export function parseMetaRefreshTarget(content: string): string | null {
  const decoded = decodeHtmlAttribute(content).trim()
  const match = decoded.match(/^\d+(?:\.\d+)?\s*;\s*url\s*=\s*(.+)$/i)
  const target = match?.[1]?.trim()
  if (!target) return null
  const quote = target[0]
  if ((quote === '"' || quote === "'") && target.length >= 2 && target.endsWith(quote)) {
    return target.slice(1, -1)
  }
  return target
}

function resolveHtmlRewriter(): HtmlRewriterConstructor {
  const Rewriter = (globalThis as { HTMLRewriter?: HtmlRewriterConstructor }).HTMLRewriter
  if (!Rewriter) throw new Error('html_parser_unavailable')
  return Rewriter
}

async function readFromHead(
  html: string,
  selector: 'link' | 'meta',
  visit: (element: HtmlRewriterElement) => void,
): Promise<void> {
  const Rewriter = resolveHtmlRewriter()
  let headDepth = 0
  const document = new Rewriter()
    .on('head', {
      element(element) {
        headDepth += 1
        element.onEndTag(() => {
          headDepth -= 1
        })
      },
    })
    .on(selector, {
      element(element) {
        if (headDepth > 0) visit(element)
      },
    })
    .transform(new Response(html))
  await document.text()
}

export async function parseHeadMetaRefreshTarget(html: string): Promise<string | null> {
  let target: string | null = null
  await readFromHead(html, 'meta', (element) => {
    if (target) return
    if (element.getAttribute('id') !== '__next-page-redirect') return
    if (element.getAttribute('http-equiv')?.toLowerCase() !== 'refresh') return
    const content = element.getAttribute('content')
    if (content) target = parseMetaRefreshTarget(content)
  })
  return target
}

export async function parseHeadCanonicalHref(html: string): Promise<string | null> {
  let href: string | null = null
  await readFromHead(html, 'link', (element) => {
    if (href) return
    const rel = element.getAttribute('rel')
    if (!rel) return
    const isCanonical = rel.split(/\s+/).some((token) => token.toLowerCase() === 'canonical')
    if (!isCanonical) return
    const value = element.getAttribute('href')
    if (value) href = decodeHtmlAttribute(value)
  })
  return href
}
