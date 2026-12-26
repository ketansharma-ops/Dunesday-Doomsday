import { create } from 'zustand'

export interface LiveNotification {
  id: string
  type: 'threat' | 'incident' | 'response' | 'info'
  title: string
  detail: string
  severity?: string
  timestamp: string
}

interface AppState {
  wsConnected: boolean
  setWsConnected: (connected: boolean) => void
  displayPaused: boolean
  toggleDisplayPaused: () => void
  timeRange: string
  setTimeRange: (range: string) => void
  notifications: LiveNotification[]
  pushNotification: (n: Omit<LiveNotification, 'id' | 'timestamp'>) => void
  clearNotifications: () => void
  selectedContextIp: string | null
  setSelectedContextIp: (ip: string | null) => void
  theme: 'light' | 'dark'
  toggleTheme: () => void
  setTheme: (theme: 'light' | 'dark') => void
}

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem('doomsday_theme_v1')
    return saved === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

function applyThemeClass(theme: 'light' | 'dark') {
  try {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
    window.localStorage.setItem('doomsday_theme_v1', theme)
  } catch {
    // ignore storage errors
  }
}

export const useAppStore = create<AppState>((set) => ({
  wsConnected: false,
  setWsConnected: (connected) => set({ wsConnected: connected }),
  displayPaused: false,
  toggleDisplayPaused: () => set((s) => ({ displayPaused: !s.displayPaused })),
  timeRange: 'all',
  setTimeRange: (timeRange) => set({ timeRange }),
  notifications: [],
  pushNotification: (n) =>
    set((s) => ({
      notifications: [
        {
          ...n,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toLocaleTimeString([], { hour12: false }),
        },
        ...s.notifications,
      ].slice(0, 25),
    })),
  clearNotifications: () => set({ notifications: [] }),
  selectedContextIp: null,
  setSelectedContextIp: (selectedContextIp) => set({ selectedContextIp }),
  theme: typeof window !== 'undefined' ? getInitialTheme() : 'light',
  toggleTheme: () =>
    set((s) => {
      const next = s.theme === 'dark' ? 'light' : 'dark'
      applyThemeClass(next)
      return { theme: next }
    }),
  setTheme: (theme) => {
    applyThemeClass(theme)
    set({ theme })
  },
}))
