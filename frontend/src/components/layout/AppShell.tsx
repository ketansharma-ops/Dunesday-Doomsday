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
    <div className="flex h-screen overflow-hidden bg-swiss-grid text-[#0F254A]">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0A1A36]/75 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Persistent Navy Blue Sidebar */}
      <aside
        className={cn(
          'fixed lg:static inset-y-0 left-0 z-40 w-[238px] shrink-0 flex flex-col bg-[#0F254A] text-white border-r border-[#1B355F] transition-transform duration-150',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Brand lockup — directly inspired by Slide 1 */}
        <div className="h-14 px-4 flex items-center justify-between border-b border-[#1E3B69]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 bg-[#1657D7] text-white flex items-center justify-center font-display font-bold text-sm">
              D
            </div>
            <div>
              <div className="font-display font-bold text-sm tracking-wider leading-none text-white">
                DOOMSDAY
              </div>
              <div className="font-mono-tech text-[9px] text-[#B7D7FE] tracking-widest mt-0.5">
                SOC // v1.0
              </div>
            </div>
          </div>
          <button
            className="lg:hidden text-[#E3EEFF] p-1"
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
                    ? 'bg-[#1657D7] text-white border-l-[#B7D7FE] font-semibold'
                    : 'text-[#E3EEFF]/80 border-l-transparent hover:bg-[#193664] hover:text-white'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      'font-mono-tech text-[10px] w-5 shrink-0',
                      isActive ? 'text-[#B7D7FE] font-bold' : 'text-[#89A5CC] group-hover:text-[#B7D7FE]'
                    )}
                  >
                    {num}
                  </span>
                  <Icon className={cn('w-3.5 h-3.5 shrink-0', isActive ? 'text-white' : 'text-[#9CB7D9] group-hover:text-white')} />
                  <span className="truncate uppercase tracking-wide font-display text-[11px]">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Bottom system telemetry summary */}
        <div className="p-3 border-t border-[#1E3B69] bg-halftone-dark space-y-1.5 font-mono-tech text-[10px]">
          <div className="flex items-center justify-between text-[#B7D7FE]">
            <span>ENGINE</span>
            <span className={status?.ml_engine_loaded ? 'text-white font-semibold' : 'text-[#B7D7FE]'}>
              {status ? `${status.models_trained}/${status.models_total} ML` : 'SYNCING'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[#B7D7FE]">
            <span>DATABASE</span>
            <span className="uppercase text-white">{status?.database_dialect || '—'}</span>
          </div>
          <div className="flex items-center justify-between text-[#B7D7FE]">
            <span>WS STREAM</span>
            <span className={wsConnected ? 'text-[#6EE7B7]' : 'text-[#FDA29B]'}>
              {wsConnected ? 'LIVE' : 'RETRY'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Global Application Header */}
        <header className="h-14 shrink-0 bg-[#FFFFFF] border-b border-[#CEDDF2] px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              className="lg:hidden p-1.5 border border-[#ACBED2] hover:border-[#1657D7]"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="hidden sm:flex items-center gap-2 font-mono-tech text-[11px] min-w-0">
              <span className="font-bold tracking-widest text-[#0F254A] shrink-0">DOOMSDAY</span>
              <span className="text-[#ACBED2] hidden xl:inline shrink-0">//</span>
              <span className="text-[#3E5775] truncate hidden xl:inline">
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
                  ? 'bg-[#FEE4E2] text-[#912018] border-[#FDA29B]'
                  : modeLabel === 'SIMULATION'
                    ? 'bg-[#DBECFE] text-[#1657D7] border-[#B7D7FE]'
                    : 'bg-[#E2EAF5] text-[#3E5775] border-[#CEDDF2]'
              )}
            >
              <Radio className="w-3 h-3" />
              <span>MODE: {modeLabel}</span>
            </div>

            {/* System Health */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 border border-[#CEDDF2] bg-[#E2EAF5] font-mono-tech text-[10px] font-semibold text-[#0F254A]">
              <span className={cn('w-2 h-2 rounded-full', healthOk ? 'bg-[#067647]' : statusLoading ? 'bg-[#B54708]' : 'bg-[#B42318]')} />
              <span>{healthOk ? 'API OK' : statusLoading ? 'SYNCING' : 'OFFLINE'}</span>
            </div>

            {/* Dark / Light Mode Toggle */}
            <button
              onClick={toggleTheme}
              className="h-8 w-8 border border-[#ACBED2] bg-[#FFFFFF] hover:border-[#1657D7] hover:bg-[#DBECFE] text-[#0F254A] flex items-center justify-center cursor-pointer transition-colors"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to Light Off-White mode' : 'Switch to Dark Navy mode'}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            {/* How It Works / Help Guide trigger */}
            <button
              onClick={() => setHelpOpen(true)}
              className="h-8 px-2.5 border border-[#1657D7] bg-[#FFFFFF] hover:bg-[#1657D7] hover:text-white text-[#1657D7] flex items-center gap-1.5 font-mono-tech text-[10px] font-bold uppercase cursor-pointer transition-colors"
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
                className="relative h-8 w-8 border border-[#ACBED2] bg-[#FFFFFF] hover:border-[#1657D7] hover:bg-[#DBECFE] text-[#0F254A] flex items-center justify-center cursor-pointer transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-3.5 h-3.5" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 bg-[#B42318] text-white font-mono-tech text-[9px] font-bold px-1 leading-tight">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-1.5 w-80 bg-[#FFFFFF] border border-[#0F254A] shadow-lg z-50">
                  <div className="flex items-center justify-between px-3 py-2 bg-[#0F254A] text-white font-mono-tech text-[10px]">
                    <span className="font-bold">LIVE ALERTS ({notifications.length})</span>
                    <button onClick={clearNotifications} className="text-[#B7D7FE] hover:underline cursor-pointer">
                      CLEAR
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#E2EAF5]">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-[#3E5775] font-mono-tech text-center">
                        No live alerts received in this session.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="p-2.5 hover:bg-[#E2EAF5]">
                          <div className="flex items-center justify-between text-[10px] font-mono-tech">
                            <span className="font-bold text-[#0F254A] truncate">{n.title}</span>
                            <span className="text-[#5A7391] shrink-0 ml-2">{n.timestamp}</span>
                          </div>
                          <div className="text-[11px] text-[#3E5775] mt-0.5 truncate">{n.detail}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Analyst Role Badge */}
            <div className="hidden md:flex items-center gap-2 pl-2 border-l border-[#CEDDF2] font-mono-tech text-[10px]">
              <div className="w-6 h-6 bg-[#0F254A] text-white font-bold flex items-center justify-center">
                SA
              </div>
              <span className="font-semibold text-[#0F254A]">SOC-ADMIN</span>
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
