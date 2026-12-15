type BrowserStorage = Pick<Window, 'sessionStorage'>

function withAttributionStorage<T>(
  operation: (storage: Storage) => T,
  browser: BrowserStorage | undefined = globalThis.window,
): T | undefined {
  try {
    return browser ? operation(browser.sessionStorage) : undefined
  } catch {
    return undefined
  }
}

const OAUTH_INITIATED_KEY = 'pn_oauth_initiated'

export function clearOAuthAttribution(browser?: BrowserStorage): void {
  withAttributionStorage((storage) => storage.removeItem(OAUTH_INITIATED_KEY), browser)
}

export function recordOAuthAttribution(
  provider: string,
  at: number,
  browser?: BrowserStorage,
): void {
  withAttributionStorage(
    (storage) => storage.setItem(OAUTH_INITIATED_KEY, JSON.stringify({ provider, at })),
    browser,
  )
}

export function markAttributionOnce(key: string, browser?: BrowserStorage): boolean {
  return (
    withAttributionStorage((storage) => {
      if (storage.getItem(key)) return false
      storage.setItem(key, '1')
      return true
    }, browser) ?? false
  )
}
