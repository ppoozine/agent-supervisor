import { createContext, useContext, useState, type ReactNode } from 'react'
import { readPreference, savePreference } from './preferences'

export const THEMES = ['system', 'light', 'dark'] as const
type Theme = (typeof THEMES)[number]
type Preference = [Theme, (value: string) => void]
const ThemeContext = createContext<Preference>(['system', () => undefined])

/** Share one selection across views, even when browser storage is unavailable. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = readPreference('theme')
    return THEMES.find((value) => value === saved) ?? 'system'
  })
  function select(value: string) {
    const choice = THEMES.find((mode) => mode === value)
    if (!choice) return
    setTheme(choice)
    savePreference('theme', choice)
  }
  return <ThemeContext.Provider value={[theme, select]}>{children}</ThemeContext.Provider>
}

/** Return the shared workspace color preference and its setter. */
export function useThemePreference(): Preference {
  return useContext(ThemeContext)
}
