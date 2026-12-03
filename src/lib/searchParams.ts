import { createLoader, createSerializer, parseAsString } from 'nuqs/server'

export const loadAuthSearchParams = createLoader({
  next: parseAsString,
  reset: parseAsString,
  auth_error: parseAsString,
})

export const serializeAuthNext = createSerializer({ next: parseAsString })
