import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  Bell,
  Bot,
  Cpu,
  FlaskConical,
  HelpCircle,
  LayoutDashboard,
  Menu,
  Moon,
  Network,
  Radio,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Sun,
  X,
} from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { recordOnboardingDismiss, shouldShowOnboarding } from '@/lib/onboarding'
import { HelpGuideModal } from '@/components/layout/HelpGuideModal'
import { useAppStore } from '@/store/useAppStore'
import { useLiveStream } from '@/hooks/useLiveStream'
import { cn } from '@/lib/utils'
import type { SystemStatus } from '@/types/api'

const NAV_ITEMS = [
  { num: '01', to: '/', label: 'Overview', icon: LayoutDashboard },
  { num: '02', to: '/monitoring', label: 'Monitoring', icon: Activity },
  { num: '03', to: '/network-map', label: 'Network Map', icon: Network },
  { num: '04', to: '/threats', label: 'Threat Intel', icon: ShieldAlert },
  { num: '05', to: '/incidents', label: 'Incidents', icon: Siren },
  { num: '06', to: '/response', label: 'Response Center', icon: ShieldCheck },
  { num: '07', to: '/simulation', label: 'Simulation Lab', icon: FlaskConical },
  { num: '08', to: '/assistant', label: 'AI Assistant', icon: Bot },
  { num: '09', to: '/models', label: 'Model Analytics', icon: Cpu },
  { num: '10', to: '/settings', label: 'Settings', icon: Settings },
]

export function AppShell() {
  useLiveStream()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)

  useEffect(() => {
    if (shouldShowOnboarding(window.localStorage)) {
      setHelpOpen(true)
    }
  }, [])
  const wsConnected = useAppStore((s) => s.wsConnected)
  const notifications = useAppStore((s) => s.notifications)
  const clearNotifications = useAppStore((s) => s.clearNotifications)
  const theme = useAppStore((s) => s.theme)
  const toggleTheme = useAppStore((s) => s.toggleTheme)

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }, [theme])

  const { data: status, isLoading: statusLoading } = useQuery<SystemStatus>({
    queryKey: ['system'],
    queryFn: () => apiFetch<SystemStatus>('/api/system/status'),
    refetchInterval: 8000,
    staleTime: 4000,
  })

  const modeLabel = (status?.mode || 'idle').toUpperCase()
  const healthOk = status !== undefined

  return (
    <div className="flex h-screen overflow-hidden bg-swiss-grid text-[#171716]">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#171717]/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Persistent Left Industrial Sidebar */}
      <aside
        className={cn(
          'fixed lg:static inset-y-0 left-0 z-40 w-[238px] shrink-0 flex flex-col bg-[#161614] text-white border-r border-[#262624] transition-transform duration-150',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Brand lockup */}
        <div className="h-14 px-4 flex items-center justify-between border-b border-[#2A2A27]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 bg-[#F2DC00] text-[#161614] flex items-center justify-center font-display font-bold text-sm">
              D
            </div>
            <div>
              <div className="font-display font-bold text-sm tracking-wider leading-none text-white">
                DOOMSDAY
              </div>
              <div className="font-mono-tech text-[9px] text-[#B8B6A8] tracking-widest mt-0.5">
                SOC // v1.0
              </div>
            </div>
          </div>
          <button
            className="lg:hidden text-white p-1"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation links */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          {NAV_ITEMS.map(({ num, to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                cn(
                  'group flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium border-l-[3px] transition-colors',
                  isActive
                    ? 'bg-[#252522] text-white border-l-[#F2DC00] font-semibold'
                    : 'text-[#B8B7AF] border-l-transparent hover:bg-[#20201E] hover:text-white'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      'font-mono-tech text-[10px] w-5 shrink-0',
                      isActive ? 'text-[#F2DC00] font-bold' : 'text-[#6A6A63] group-hover:text-[#B8B7AF]'
                    )}
                  >
                    {num}
                  </span>
                  <Icon className={cn('w-3.5 h-3.5 shrink-0', isActive ? 'text-[#F2DC00]' : 'text-[#8F8E86] group-hover:text-white')} />
                  <span className="truncate uppercase tracking-wide font-display text-[11px]">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Bottom system telemetry summary */}
        <div className="p-3 border-t border-[#2A2A27] bg-halftone-dark space-y-1.5 font-mono-tech text-[10px]">
          <div className="flex items-center justify-between text-[#B8B7AF]">
            <span>ENGINE</span>
            <span className={status?.ml_engine_loaded ? 'text-[#F2DC00]' : 'text-[#B8B7AF]'}>
              {status ? `${status.models_trained}/${status.models_total} ML` : 'SYNCING'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[#B8B7AF]">
            <span>DATABASE</span>
            <span className="uppercase text-[#E5E4DD]">{status?.database_dialect || '—'}</span>
          </div>
          <div className="flex items-center justify-between text-[#B8B7AF]">
            <span>WS STREAM</span>
            <span className={wsConnected ? 'text-[#5DBB87]' : 'text-[#E06C6C]'}>
              {wsConnected ? 'LIVE' : 'RETRY'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Global Application Header */}
        <header className="h-14 shrink-0 bg-[#FFFFFF] border-b border-[#D7D6CF] px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              className="lg:hidden p-1.5 border border-[#C4C3BC] hover:border-[#171716]"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="hidden sm:flex items-center gap-2 font-mono-tech text-[11px] min-w-0">
              <span className="font-bold tracking-widest text-[#171716] shrink-0">DOOMSDAY</span>
              <span className="text-[#B8B7AF] hidden xl:inline shrink-0">//</span>
              <span className="text-[#6A6A63] truncate hidden xl:inline">
                SEE THE THREAT. UNDERSTAND THE ATTACK. CONTAIN THE DAMAGE.
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Active Mode Badge */}
            <div
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1 border font-mono-tech text-[10px] font-bold uppercase',
                modeLabel === 'LIVE'
                  ? 'bg-[#FBEAEA] text-[#8F1D1D] border-[#E2B4B4]'
                  : modeLabel === 'SIMULATION'
                    ? 'bg-[#FAF5C2] text-[#4D4500] border-[#DCD276]'
                    : 'bg-[#F8F7F4] text-[#5B5B56] border-[#D7D6CF]'
              )}
            >
              <Radio className="w-3 h-3" />
              <span>MODE: {modeLabel}</span>
            </div>

            {/* System Health */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 border border-[#D7D6CF] bg-[#F8F7F4] font-mono-tech text-[10px] font-semibold text-[#3F3F3B]">
              <span className={cn('w-2 h-2 rounded-full', healthOk ? 'bg-[#1F6E43]' : statusLoading ? 'bg-[#9A6700]' : 'bg-[#A62626]')} />
              <span>{healthOk ? 'API OK' : statusLoading ? 'SYNCING' : 'OFFLINE'}</span>
            </div>

            {/* Dark / Light Mode Toggle */}
            <button
              onClick={toggleTheme}
              className="h-8 w-8 border border-[#C4C3BC] bg-[#FFFFFF] hover:border-[#171716] hover:bg-[#FAF5C2] text-[#171716] flex items-center justify-center cursor-pointer transition-colors"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to Light Stone mode' : 'Switch to Dark Charcoal mode'}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            {/* How It Works / Help Guide trigger */}
            <button
              onClick={() => setHelpOpen(true)}
              className="h-8 px-2.5 border border-[#171716] bg-[#FFFFFF] hover:bg-[#FAF5C2] text-[#171716] flex items-center gap-1.5 font-mono-tech text-[10px] font-bold uppercase cursor-pointer transition-colors"
              aria-label="How this website works"
              title="How DOOMSDAY works — Feature Guide & FAQ"
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">GUIDE</span>
            </button>

            {/* Notifications popover */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative h-8 w-8 border border-[#C4C3BC] bg-[#FFFFFF] hover:border-[#171716] hover:bg-[#F8F7F4] flex items-center justify-center cursor-pointer transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-3.5 h-3.5 text-[#171716]" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 bg-[#A62626] text-white font-mono-tech text-[9px] font-bold px-1 leading-tight">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-1.5 w-80 bg-[#FFFFFF] border border-[#171716] shadow-lg z-50">
                  <div className="flex items-center justify-between px-3 py-2 bg-[#171716] text-white font-mono-tech text-[10px]">
                    <span className="font-bold">LIVE ALERTS ({notifications.length})</span>
                    <button onClick={clearNotifications} className="text-[#F2DC00] hover:underline cursor-pointer">
                      CLEAR
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#E7E6DF]">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-[#6A6A63] font-mono-tech text-center">
                        No live alerts received in this session.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="p-2.5 hover:bg-[#F8F7F4]">
                          <div className="flex items-center justify-between text-[10px] font-mono-tech">
                            <span className="font-bold text-[#171716] truncate">{n.title}</span>
                            <span className="text-[#787770] shrink-0 ml-2">{n.timestamp}</span>
                          </div>
                          <div className="text-[11px] text-[#5B5B56] mt-0.5 truncate">{n.detail}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Analyst Role Badge */}
            <div className="hidden md:flex items-center gap-2 pl-2 border-l border-[#D7D6CF] font-mono-tech text-[10px]">
              <div className="w-6 h-6 bg-[#171716] text-[#F2DC00] font-bold flex items-center justify-center">
                SA
              </div>
              <span className="font-semibold text-[#3F3F3B]">SOC-ADMIN</span>
            </div>
          </div>
        </header>

        {/* Scrollable Route Content */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          <Outlet />
        </main>
      </div>

      {/* Onboarding & Help Guide Pop-up */}
      <HelpGuideModal
        open={helpOpen}
        onOpenChange={setHelpOpen}
        onDismissRemember={(dontAutoShow) => recordOnboardingDismiss(window.localStorage, dontAutoShow)}
      />
    </div>
  )
}
