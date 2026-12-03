'use client'

import { createContext, type ReactNode, useContext } from 'react'

export type CurrentUser = {
  userId: string
  email: string | null
}

const CurrentUserContext = createContext<CurrentUser | null>(null)

export function CurrentUserProvider({
  value,
  children,
}: {
  value: CurrentUser
  children: ReactNode
}) {
  return <CurrentUserContext.Provider value={value}>{children}</CurrentUserContext.Provider>
}

export function useCurrentUser(): CurrentUser {
  const value = useContext(CurrentUserContext)
  if (!value) {
    throw new Error('useCurrentUser must be used inside CurrentUserProvider')
  }
  return value
}
