import { createContext, useContext } from 'react'

/** Leaves the open scenario, for one that draws its own way back. */
export const BackContext = createContext<() => void>(() => {})

export function useGoBack(): () => void {
  return useContext(BackContext)
}
