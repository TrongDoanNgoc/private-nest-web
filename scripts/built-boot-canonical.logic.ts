export function parseCanonicalLinkHref(html: string): string | null {
  const linkMatch = html.match(
    /<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']+)["'][^>]*>/i,
  )
  const href = linkMatch?.[1]
  if (href) return href
  const reverseMatch = html.match(
    /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']canonical["'][^>]*>/i,
  )
  return reverseMatch?.[1] ?? null
}

export function canonicalLinkMatchesOrigin(html: string, expectedOrigin: string): boolean {
  const href = parseCanonicalLinkHref(html)
  if (!href) return false
  try {
    return new URL(href).origin === expectedOrigin
  } catch {
    return false
  }
}
