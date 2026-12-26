import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppShell } from '@/components/layout/AppShell'

// Route-level code splitting for fast initial load
const Overview = lazy(() => import('@/pages/Overview'))
const Monitoring = lazy(() => import('@/pages/Monitoring'))
const NetworkMap = lazy(() => import('@/pages/NetworkMap'))
const ThreatIntelligence = lazy(() => import('@/pages/ThreatIntelligence'))
const Incidents = lazy(() => import('@/pages/Incidents'))
const ResponseCenter = lazy(() => import('@/pages/ResponseCenter'))
const SimulationLab = lazy(() => import('@/pages/SimulationLab'))
const Assistant = lazy(() => import('@/pages/Assistant'))
const ModelAnalytics = lazy(() => import('@/pages/ModelAnalytics'))
const Settings = lazy(() => import('@/pages/Settings'))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 3000,
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
})

function PageFallback() {
  return (
    <div className="p-8 font-mono-tech text-xs text-[#51514F] uppercase tracking-widest">
      Loading module...
    </div>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<Overview />} />
              <Route path="/monitoring" element={<Monitoring />} />
              <Route path="/network-map" element={<NetworkMap />} />
              <Route path="/threats" element={<ThreatIntelligence />} />
              <Route path="/incidents" element={<Incidents />} />
              <Route path="/response" element={<ResponseCenter />} />
              <Route path="/simulation" element={<SimulationLab />} />
              <Route path="/assistant" element={<Assistant />} />
              <Route path="/models" element={<ModelAnalytics />} />
              <Route path="/settings" element={<Settings />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
