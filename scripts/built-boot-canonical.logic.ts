import { parseHeadCanonicalHref } from './built-boot-html.logic'

export async function canonicalLinkMatchesOrigin(
  html: string,
  expectedOrigin: string,
): Promise<boolean> {
  const href = await parseHeadCanonicalHref(html)
  if (!href) return false
  try {
    return new URL(href).origin === expectedOrigin
  } catch {
    return false
  }
}
