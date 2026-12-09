import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'
export type ContentWidthMode = 'contained' | 'full'
export type TableDensityMode = 'comfortable' | 'compact'

const THEME_KEY = 'newapi_tools_theme'
const WIDTH_KEY = 'newapi_tools_width'
const DENSITY_KEY = 'newapi_tools_density'
const SIDEBAR_COLLAPSED_KEY = 'newapi_tools_sidebar_collapsed'

interface ThemeContextValue {
  theme: ThemeMode
  resolvedTheme: ResolvedTheme
  setTheme: (theme: ThemeMode) => void
  contentWidth: ContentWidthMode
  setContentWidth: (width: ContentWidthMode) => void
  tableDensity: TableDensityMode
  setTableDensity: (density: TableDensityMode) => void
  sidebarCollapsed: boolean
  setSidebarCollapsed: (collapsed: boolean) => void
  toggleSidebarCollapsed: () => void
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

function readInitialTheme(): ThemeMode {
  try {
    const v = localStorage.getItem(THEME_KEY)
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch { /* ignore */ }
  return 'system'
}

function readInitialWidth(): ContentWidthMode {
  try {
    const v = localStorage.getItem(WIDTH_KEY)
    if (v === 'contained' || v === 'full') return v
  } catch { /* ignore */ }
  return 'contained'
}

function readInitialDensity(): TableDensityMode {
  try {
    const v = localStorage.getItem(DENSITY_KEY)
    if (v === 'comfortable' || v === 'compact') return v
  } catch { /* ignore */ }
  return 'comfortable'
}

function readInitialSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true'
  } catch { /* ignore */ }
  return false
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme)
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme)
  const [contentWidth, setContentWidthState] = useState<ContentWidthMode>(readInitialWidth)
  const [tableDensity, setTableDensityState] = useState<TableDensityMode>(readInitialDensity)
  const [sidebarCollapsed, setSidebarCollapsedState] = useState<boolean>(readInitialSidebarCollapsed)

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const listener = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? 'dark' : 'light')
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [])

  const resolvedTheme: ResolvedTheme = theme === 'system' ? systemTheme : theme

  useEffect(() => {
    const root = document.documentElement
    if (resolvedTheme === 'dark') root.classList.add('dark')
    else root.classList.remove('dark')
    root.style.colorScheme = resolvedTheme
  }, [resolvedTheme])

  useEffect(() => {
    document.documentElement.setAttribute('data-density', tableDensity)
  }, [tableDensity])

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next)
    try { localStorage.setItem(THEME_KEY, next) } catch { /* ignore */ }
  }, [])

  const setContentWidth = useCallback((next: ContentWidthMode) => {
    setContentWidthState(next)
    try { localStorage.setItem(WIDTH_KEY, next) } catch { /* ignore */ }
  }, [])

  const setTableDensity = useCallback((next: TableDensityMode) => {
    setTableDensityState(next)
    try { localStorage.setItem(DENSITY_KEY, next) } catch { /* ignore */ }
  }, [])

  const setSidebarCollapsed = useCallback((next: boolean) => {
    setSidebarCollapsedState(next)
    try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next)) } catch { /* ignore */ }
  }, [])

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsedState((prev) => {
      const next = !prev
      try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next)) } catch { /* ignore */ }
      return next
    })
  }, [])

  const value = useMemo<ThemeContextValue>(() => ({
    theme,
    resolvedTheme,
    setTheme,
    contentWidth,
    setContentWidth,
    tableDensity,
    setTableDensity,
    sidebarCollapsed,
    setSidebarCollapsed,
    toggleSidebarCollapsed,
  }), [
    theme,
    resolvedTheme,
    setTheme,
    contentWidth,
    setContentWidth,
    tableDensity,
    setTableDensity,
    sidebarCollapsed,
    setSidebarCollapsed,
    toggleSidebarCollapsed,
  ])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within a ThemeProvider')
  return ctx
}
