import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, Play, RefreshCw, ShieldAlert } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { formatBytes, formatTime, severityStyle } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { EChartBox } from '@/components/charts/EChartBox'
import { Badge, Button, EmptyState, Panel, PanelHeader, SectionHeader, SelectNative } from '@/components/ui/primitives'
import type { OverviewData } from '@/types/api'
import type { EChartsOption } from 'echarts'

interface TrafficAnalytics {
  timeline: Array<{ time: string; bytes: number; packets: number; suspicious: number }>
  protocols: Record<string, number>
  sampled_events: number
}

interface ThreatStats {
  total: number
  by_severity: Record<string, number>
  by_category: Record<string, number>
  by_method: Record<string, number>
}

export default function Overview() {
  const queryClient = useQueryClient()
  const isDark = useAppStore((s) => s.theme === 'dark')
  const [range, setRange] = useState('all')
  const [severity, setSeverity] = useState('all')

  const { data: overview, isLoading, isError, refetch } = useQuery<OverviewData>({
    queryKey: ['analytics', 'overview', range, severity],
    queryFn: () => apiFetch<OverviewData>(`/api/analytics/overview?range=${range}&severity=${severity}`),
    refetchInterval: 10000,
  })

  const { data: traffic } = useQuery<TrafficAnalytics>({
    queryKey: ['analytics', 'traffic', range],
    queryFn: () => apiFetch<TrafficAnalytics>(`/api/analytics/traffic?range=${range}`),
    refetchInterval: 10000,
  })

  const { data: threatStats } = useQuery<ThreatStats>({
    queryKey: ['analytics', 'threats'],
    queryFn: () => apiFetch<ThreatStats>('/api/analytics/threats'),
    refetchInterval: 10000,
  })

  const quickDemoMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/simulation/scenarios', {
        method: 'POST',
        body: JSON.stringify({ scenario: 'compromised_device', intensity: 1.2, source_ip: '10.0.1.66', target_ip: '10.0.1.12' }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['analytics'] })
      queryClient.invalidateQueries({ queryKey: ['threats'] })
      queryClient.invalidateQueries({ queryKey: ['incidents'] })
      queryClient.invalidateQueries({ queryKey: ['devices'] })
    },
  })

  const trafficOption = useMemo<EChartsOption>(() => {
    const tl = traffic?.timeline || []
    const axisInk = isDark ? '#A5A49B' : '#51514F'
    const splitCol = isDark ? '#2E2E2A' : '#DDDDDA'
    const lineCol = isDark ? '#F2DC00' : '#171716'
    return {
      animation: false,
      grid: { top: 28, right: 16, bottom: 28, left: 48 },
      tooltip: { trigger: 'axis', backgroundColor: '#171716', borderColor: '#F2DC00', textStyle: { color: '#FFFFFF', fontFamily: 'IBM Plex Mono', fontSize: 11 } },
      legend: { top: 0, right: 0, textStyle: { fontFamily: 'IBM Plex Mono', fontSize: 10, color: axisInk } },
      xAxis: {
        type: 'category',
        data: tl.map((d) => d.time),
        axisLine: { lineStyle: { color: isDark ? '#464640' : '#171716' } },
        axisLabel: { fontFamily: 'IBM Plex Mono', fontSize: 10, color: axisInk },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: splitCol, type: 'dashed' } },
        axisLabel: { fontFamily: 'IBM Plex Mono', fontSize: 10, color: axisInk },
      },
      series: [
        {
          name: 'PACKETS',
          type: 'line',
          data: tl.map((d) => d.packets),
          smooth: false,
          lineStyle: { color: lineCol, width: 2 },
          itemStyle: { color: lineCol },
          areaStyle: { color: isDark ? 'rgba(242,220,0,0.09)' : 'rgba(23,23,22,0.06)' },
        },
        {
          name: 'SUSPICIOUS',
          type: 'bar',
          data: tl.map((d) => d.suspicious),
          itemStyle: { color: isDark ? '#E05252' : '#D9A300', borderColor: isDark ? '#F28B8B' : '#A67C00', borderWidth: 1 },
          barMaxWidth: 16,
        },
      ],
    }
  }, [traffic, isDark])

  const threatCatOption = useMemo<EChartsOption>(() => {
    const entries = Object.entries(threatStats?.by_category || {})
    const axisInk = isDark ? '#A5A49B' : '#51514F'
    const splitCol = isDark ? '#2E2E2A' : '#DDDDDA'
    return {
      animation: false,
      grid: { top: 14, right: 18, bottom: 24, left: 120 },
      tooltip: { trigger: 'axis', backgroundColor: '#171716', textStyle: { color: '#fff', fontFamily: 'IBM Plex Mono', fontSize: 11 } },
      xAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: splitCol, type: 'dashed' } },
        axisLabel: { fontFamily: 'IBM Plex Mono', fontSize: 10, color: axisInk },
      },
      yAxis: {
        type: 'category',
        data: entries.map(([k]) => k),
        axisLine: { lineStyle: { color: isDark ? '#464640' : '#171716' } },
        axisLabel: { fontFamily: 'IBM Plex Mono', fontSize: 10, color: isDark ? '#EFEEE9' : '#171716' },
      },
      series: [
        {
          type: 'bar',
          data: entries.map(([, v]) => v),
          itemStyle: { color: isDark ? '#F2DC00' : '#262624' },
          emphasis: { itemStyle: { color: isDark ? '#FFF700' : '#C9B600' } },
          barMaxWidth: 18,
        },
      ],
    }
  }, [threatStats, isDark])

  const riskDistOption = useMemo<EChartsOption>(() => {
    const dist = overview?.risk_distribution || {}
    const rows = [
      { name: 'NORMAL', value: dist.normal || 0, itemStyle: { color: isDark ? '#3A3A35' : '#D7D6CF' } },
      { name: 'LOW', value: dist.low || 0, itemStyle: { color: '#E8D458' } },
      { name: 'SUSPICIOUS', value: dist.suspicious || 0, itemStyle: { color: '#B54708' } },
      { name: 'HIGH RISK', value: dist.high_risk || 0, itemStyle: { color: isDark ? '#E05252' : '#A62626' } },
      { name: 'ISOLATED', value: dist.isolated || 0, itemStyle: { color: '#1F6E43' } },
    ]
    return {
      animation: false,
      tooltip: { trigger: 'item', backgroundColor: '#171716', textStyle: { color: '#fff', fontFamily: 'IBM Plex Mono', fontSize: 11 } },
      legend: { bottom: 0, textStyle: { fontFamily: 'IBM Plex Mono', fontSize: 10, color: isDark ? '#A5A49B' : '#51514F' } },
      series: [
        {
          type: 'pie',
          radius: ['46%', '72%'],
          center: ['50%', '44%'],
          itemStyle: { borderColor: isDark ? '#1A1A18' : '#FFFFFF', borderWidth: 1.5 },
          label: { show: false },
          data: rows,
        },
      ],
    }
  }, [overview, isDark])

  const scoreColor =
    (overview?.security_score ?? 100) >= 80
      ? 'text-[#F2DC00]'
      : (overview?.security_score ?? 100) >= 55
        ? 'text-[#F5C542]'
        : 'text-[#FF7A7A]'

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <SectionHeader
        index="01"
        title="Command Overview"
        subtitle="Real-time posture summary sourced directly from PostgreSQL telemetry, hybrid ML detections, and incident records."
        actions={
          <>
            <SelectNative value={range} onChange={(e) => setRange(e.target.value)} aria-label="Time range filter">
              <option value="all">RANGE: ALL TIME</option>
              <option value="15m">LAST 15M</option>
              <option value="1h">LAST 1H</option>
              <option value="6h">LAST 6H</option>
              <option value="24h">LAST 24H</option>
              <option value="7d">LAST 7D</option>
            </SelectNative>
            <SelectNative value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Severity filter">
              <option value="all">SEV: ALL</option>
              <option value="critical">CRITICAL</option>
              <option value="high">HIGH</option>
              <option value="medium">MEDIUM</option>
              <option value="low">LOW</option>
            </SelectNative>
            <Button variant="outline" size="default" onClick={() => refetch()}>
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            <Button
              variant="default"
              size="default"
              onClick={() => quickDemoMutation.mutate()}
              disabled={quickDemoMutation.isPending}
            >
              <Play className="w-3.5 h-3.5" />
              {quickDemoMutation.isPending ? 'Running...' : 'Trigger Demo Attack'}
            </Button>
          </>
        }
      />

      {isError && (
        <div className="p-4 border-2 border-[#D49A9A] bg-white text-xs font-mono-tech text-[#A62626]">
          Failed to reach backend API. Verify FastAPI is running on port 8000 (cold starts may take a few seconds).
        </div>
      )}

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="bg-[#161614] text-white border border-[#161614] border-t-[3px] border-t-[#F2DC00] p-4 flex flex-col justify-between shadow-panel">
          <div className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#B8B7AF]">
            SECURITY SCORE
          </div>
          <div className={`font-display text-4xl font-bold leading-none mt-2 ${scoreColor}`}>
            {isLoading ? '—' : overview?.security_score.toFixed(0)}
            <span className="text-sm font-mono-tech font-medium text-[#8F8E86]">/100</span>
          </div>
          <div className="font-mono-tech text-[10px] mt-2 text-[#E5E4DD]">
            HEALTH: {overview?.network_health || '—'}
          </div>
        </div>

        <div className="bg-[#FFFFFF] text-[#171716] border border-[#D7D6CF] border-t-[3px] border-t-[#A62626] p-4 flex flex-col justify-between shadow-panel">
          <div className="font-mono-tech text-[10px] uppercase tracking-wider text-[#5B5B56] font-semibold">
            CRITICAL INCIDENTS
          </div>
          <div className="font-display text-4xl font-bold leading-none mt-2 text-[#A62626]">
            {isLoading ? '—' : overview?.critical_incidents ?? 0}
          </div>
          <div className="font-mono-tech text-[10px] mt-2 text-[#6A6A63]">
            OPEN: {overview?.open_incidents ?? 0} TOTAL
          </div>
        </div>

        {[
          { label: 'MONITORED DEVICES', value: overview?.total_devices ?? 0, sub: `MODE: ${(overview?.monitoring_mode || 'idle').toUpperCase()}` },
          { label: 'ACTIVE CONNECTIONS', value: overview?.active_connections ?? 0, sub: 'UNIQUE FLOW EDGES' },
          { label: 'DETECTED THREATS', value: overview?.total_threats ?? 0, sub: 'HYBRID FUSION HITS' },
          { label: 'TRAFFIC VOLUME', value: formatBytes(overview?.total_bytes ?? 0), sub: `${overview?.total_events ?? 0} EVENTS` },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#D7D6CF] p-4 flex flex-col justify-between shadow-panel">
            <div className="font-mono-tech text-[10px] uppercase tracking-wider text-[#6A6A63] font-semibold">
              {kpi.label}
            </div>
            <div className="font-display text-3xl font-bold leading-none mt-2 text-[#171716]">
              {isLoading ? '—' : kpi.value}
            </div>
            <div className="font-mono-tech text-[10px] mt-2 text-[#787770]">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Directional Traffic Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 border border-[#D7D6CF] bg-white divide-y md:divide-y-0 md:divide-x divide-[#D7D6CF] shadow-panel">
        {[
          { k: 'INBOUND TRAFFIC', v: formatBytes(overview?.inbound_bytes ?? 0) },
          { k: 'OUTBOUND TRAFFIC', v: formatBytes(overview?.outbound_bytes ?? 0) },
          { k: 'INTERNAL EAST-WEST', v: formatBytes(overview?.internal_bytes ?? 0) },
        ].map((item) => (
          <div key={item.k} className="px-4 py-2.5 flex items-center justify-between font-mono-tech text-xs">
            <span className="text-[#6A6A63] text-[10px] uppercase font-semibold">{item.k}</span>
            <span className="font-bold text-[#171716]">{item.v}</span>
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Panel className="xl:col-span-2">
          <PanelHeader
            index="A"
            title="Network Activity & Suspicious Flow Windows"
            subtitle="Aggregated 5-second canvas buckets (zero per-packet DOM thrashing)"
          />
          <div className="p-3">
            {(traffic?.timeline?.length || 0) === 0 ? (
              <EmptyState
                title="No traffic windows captured yet"
                description="Start the network simulator or trigger the demo attack scenario to stream events through the hybrid detection pipeline."
                action={
                  <Link to="/simulation">
                    <Button variant="dark" size="sm">
                      Open Simulation Lab <ArrowRight className="w-3 h-3" />
                    </Button>
                  </Link>
                }
              />
            ) : (
              <EChartBox option={trafficOption} height={260} />
            )}
          </div>
        </Panel>

        <Panel>
          <PanelHeader index="B" title="Device Risk Distribution" subtitle="Live risk posture across observed hosts" />
          <div className="p-3">
            {(overview?.total_devices || 0) === 0 ? (
              <EmptyState title="No devices observed" description="Devices appear automatically once traffic flows." />
            ) : (
              <EChartBox option={riskDistOption} height={260} />
            )}
          </div>
        </Panel>
      </div>

      {/* Threat Distribution + Recent Events */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <Panel className="xl:col-span-2">
          <PanelHeader index="C" title="Threat Distribution by Category" subtitle="Hybrid detection classifications" />
          <div className="p-3">
            {Object.keys(threatStats?.by_category || {}).length === 0 ? (
              <EmptyState title="No threats detected" description="Baseline traffic appears clean. Run an attack scenario to populate detections." />
            ) : (
              <EChartBox option={threatCatOption} height={250} />
            )}
          </div>
        </Panel>

        <Panel className="xl:col-span-3">
          <PanelHeader
            index="D"
            title="Recent Security Events"
            subtitle="Latest threat detections stored in database"
            right={
              <Link to="/threats">
                <Button variant="outline" size="sm">
                  View All <ArrowRight className="w-3 h-3" />
                </Button>
              </Link>
            }
          />
          <div className="overflow-x-auto">
            {!overview?.recent_events?.length ? (
              <div className="p-4">
                <EmptyState
                  title="Event queue is empty"
                  description="Trigger 'THE COMPROMISED DEVICE' demo scenario from above or visit Simulation Lab."
                />
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8F7F4] border-b border-[#D7D6CF] font-mono-tech text-[10px] uppercase text-[#64635D]">
                    <th className="py-2 px-3">EVENT ID</th>
                    <th className="py-2 px-3">TIME</th>
                    <th className="py-2 px-3">SOURCE → TARGET</th>
                    <th className="py-2 px-3">CATEGORY</th>
                    <th className="py-2 px-3">SEV</th>
                    <th className="py-2 px-3 text-right">RISK</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E4DD] font-mono-tech text-[11px]">
                  {overview.recent_events.map((ev) => {
                    const st = severityStyle(ev.severity)
                    return (
                      <tr key={ev.id} className="hover:bg-[#F2DC00]/15">
                        <td className="py-2 px-3 font-bold text-[#171716]">{ev.event_uid}</td>
                        <td className="py-2 px-3 text-[#64635D]">{formatTime(ev.timestamp)}</td>
                        <td className="py-2 px-3">
                          {ev.src_ip} → {ev.dst_ip}
                        </td>
                        <td className="py-2 px-3 font-sans font-medium text-xs">{ev.threat_category}</td>
                        <td className="py-2 px-3">
                          <Badge className={`${st.bg} ${st.text} ${st.border}`}>{st.label}</Badge>
                        </td>
                        <td className="py-2 px-3 text-right font-bold">{ev.risk_score.toFixed(1)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </Panel>
      </div>

      {/* Innovation quick strip */}
      <div className="bg-[#171716] text-white border border-[#D7D6CF] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-[#F2DC00] text-[#171716] shrink-0">
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div>
            <div className="font-mono-tech text-[10px] text-[#F2DC00] uppercase tracking-widest">
              DEMO WORKFLOW // THE COMPROMISED DEVICE
            </div>
            <div className="text-xs text-[#E5E4DD] mt-0.5">
              12 virtual hosts → Port Scan attack → Rule + Isolation Forest + Random Forest fusion → Incident creation → AI Assistant explanation → One-click simulated isolation.
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link to="/network-map">
            <Button variant="outline" size="sm" className="bg-transparent text-white border-white hover:bg-[#F2DC00] hover:text-[#171716]">
              Topology
            </Button>
          </Link>
          <Link to="/response">
            <Button variant="default" size="sm">
              Response Center
            </Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
