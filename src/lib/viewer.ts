export function isSameVerifiedViewer(
  expected: string | null | undefined,
  actual: string | null | undefined,
): boolean {
  return Boolean(expected) && Boolean(actual) && expected === actual
}
