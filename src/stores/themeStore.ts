import { create } from 'zustand'

export type Theme = 'dark' | 'light' | 'ocean'

interface ThemeState {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const THEME_KEY = 'aiops_theme'

function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'dark'
  const saved = localStorage.getItem(THEME_KEY) as Theme | null
  if (saved && ['dark', 'light', 'ocean'].includes(saved)) return saved
  return 'dark'
}

export const useThemeStore = create<ThemeState>((set) => ({
  theme: getInitialTheme(),
  setTheme: (theme) => {
    localStorage.setItem(THEME_KEY, theme)
    document.documentElement.setAttribute('data-theme', theme)
    set({ theme })
  },
}))

export const themeLabels: Record<Theme, string> = {
  dark: '暗夜黑',
  light: '简洁白',
  ocean: '深海蓝',
}
