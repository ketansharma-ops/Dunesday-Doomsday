import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Pause, Play, Radio, Square, AlertTriangle } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { useAppStore } from '@/store/useAppStore'
import { formatTime } from '@/lib/utils'
import { EChartBox } from '@/components/charts/EChartBox'
import { Badge, Button, EmptyState, Input, Panel, PanelHeader, SectionHeader, SelectNative } from '@/components/ui/primitives'
import type { NetworkEventItem } from '@/types/api'
import type { EChartsOption } from 'echarts'

interface MonitoringStatus {
  live_running: boolean
  active_interface: string | null
  captured_count: number
  last_error: string | null
  simulation: { is_running: boolean; active_scenario: string; total_generated: number }
  pipeline: { processed: number; threats: number; dropped: number; queue_size: number }
}

interface InterfaceResp {
  available: boolean
  interfaces: Array<{ name: string; description: string; ip: string | null; is_loopback: boolean }>
  note: string | null
}

interface EventPage {
  items: NetworkEventItem[]
  total: number
  page: number
  page_size: number
}

export default function Monitoring() {
  const queryClient = useQueryClient()
  const isDark = useAppStore((s) => s.theme === 'dark')
  const displayPaused = useAppStore((s) => s.displayPaused)
  const toggleDisplayPaused = useAppStore((s) => s.toggleDisplayPaused)

  const [selectedIface, setSelectedIface] = useState('')
  const [ipFilter, setIpFilter] = useState('')
  const [protocol, setProtocol] = useState('ALL')
  const [port, setPort] = useState('')
  const [modeFilter, setModeFilter] = useState('all')
  const [suspiciousOnly, setSuspiciousOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [notice, setNotice] = useState<string | null>(null)

  const { data: status } = useQuery<MonitoringStatus>({
    queryKey: ['monitoring'],
    queryFn: () => apiFetch<MonitoringStatus>('/api/monitoring/status'),
    refetchInterval: 4000,
  })

  const { data: ifaceResp } = useQuery<InterfaceResp>({
    queryKey: ['interfaces'],
    queryFn: () => apiFetch<InterfaceResp>('/api/system/interfaces'),
    staleTime: 60000,
  })

  const queryParams = new URLSearchParams({
    page: String(page),
    page_size: '80',
    protocol,
    mode: modeFilter,
    suspicious_only: String(suspiciousOnly),
  })
  if (ipFilter.trim()) queryParams.set('ip', ipFilter.trim())
  if (port.trim()) queryParams.set('port', port.trim())

  const { data: eventsData, isLoading } = useQuery<EventPage>({
    queryKey: ['events', page, protocol, modeFilter, suspiciousOnly, ipFilter, port],
    queryFn: () => apiFetch<EventPage>(`/api/monitoring/events?${queryParams.toString()}`),
    refetchInterval: displayPaused ? false : 4000,
  })

  const { data: traffic } = useQuery<{ timeline: Array<{ time: string; packets: number; suspicious: number }>; protocols: Record<string, number> }>({
    queryKey: ['analytics', 'traffic', 'monitoring'],
    queryFn: () => apiFetch('/api/analytics/traffic'),
    refetchInterval: displayPaused ? false : 5000,
  })

  const startLive = useMutation({
    mutationFn: () =>
      apiFetch<{ started: boolean; error: string | null }>('/api/monitoring/start', {
        method: 'POST',
        body: JSON.stringify({ mode: 'live', interface: selectedIface || null }),
      }),
    onSuccess: (res) => {
      setNotice(res.started ? 'Live packet capture started (metadata only — payloads are never stored).' : res.error || 'Unable to start live capture. Use Simulation Mode.')
      queryClient.invalidateQueries({ queryKey: ['monitoring'] })
      queryClient.invalidateQueries({ queryKey: ['system'] })
    },
  })

  const startSim = useMutation({
    mutationFn: () =>
      apiFetch('/api/monitoring/start', {
        method: 'POST',
        body: JSON.stringify({ mode: 'simulation' }),
      }),
    onSuccess: () => {
      setNotice('Simulation mode streaming into the unified detection pipeline.')
      queryClient.invalidateQueries({ queryKey: ['monitoring'] })
      queryClient.invalidateQueries({ queryKey: ['system'] })
    },
  })

  const stopAll = useMutation({
    mutationFn: () => apiFetch('/api/monitoring/stop', { method: 'POST' }),
    onSuccess: () => {
      setNotice('Monitoring and simulation stopped.')
      queryClient.invalidateQueries({ queryKey: ['monitoring'] })
      queryClient.invalidateQueries({ queryKey: ['system'] })
    },
  })

  // Virtualized scrolling container
  const scrollParentRef = useRef<HTMLDivElement | null>(null)
  const rows = eventsData?.items || []
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 34,
    overscan: 10,
  })

  const protoOption = useMemo<EChartsOption>(() => {
    const entries = Object.entries(traffic?.protocols || {})
    return {
      animation: false,
      tooltip: { trigger: 'item', backgroundColor: '#171716', textStyle: { color: '#fff', fontFamily: 'IBM Plex Mono', fontSize: 11 } },
      series: [
        {
          type: 'pie',
          radius: ['42%', '72%'],
          itemStyle: { borderColor: isDark ? '#1A1A18' : '#FFFFFF', borderWidth: 1.5 },
          label: { fontFamily: 'IBM Plex Mono', fontSize: 10, color: isDark ? '#EFEEE9' : '#171716' },
          data: entries.map(([name, value], idx) => ({
            name,
            value,
            itemStyle: { color: (isDark ? ['#F2DC00', '#A5A49B', '#4A4A43', '#2C2C28'] : ['#171716', '#E8D458', '#64635D', '#E5E4DD'])[idx % 4] },
          })),
        },
      ],
    }
  }, [traffic, isDark])

  const timelineOption = useMemo<EChartsOption>(() => {
    const tl = traffic?.timeline || []
    return {
      animation: false,
      grid: { top: 20, right: 16, bottom: 26, left: 42 },
      tooltip: { trigger: 'axis', backgroundColor: '#171716', textStyle: { color: '#fff', fontFamily: 'IBM Plex Mono', fontSize: 11 } },
      xAxis: { type: 'category', data: tl.map((t) => t.time), axisLabel: { fontFamily: 'IBM Plex Mono', fontSize: 10, color: isDark ? '#A5A49B' : '#64635D' } },
      yAxis: { type: 'value', splitLine: { lineStyle: { color: isDark ? '#2E2E2A' : '#E5E4DD', type: 'dashed' } }, axisLabel: { fontFamily: 'IBM Plex Mono', fontSize: 10, color: isDark ? '#A5A49B' : '#64635D' } },
      series: [
        { name: 'Packets', type: 'bar', data: tl.map((t) => t.packets), itemStyle: { color: isDark ? '#A5A49B' : '#171716' }, barMaxWidth: 14 },
        { name: 'Suspicious', type: 'bar', data: tl.map((t) => t.suspicious), itemStyle: { color: '#F2DC00', borderColor: isDark ? '#F2DC00' : '#171716', borderWidth: 1 }, barMaxWidth: 14 },
      ],
    }
  }, [traffic, isDark])

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <SectionHeader
        index="02"
        title="Live Network Monitoring"
        subtitle="Unified packet metadata collector (Scapy live capture + Simulation stream). Payloads are never stored by default."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={toggleDisplayPaused}>
              {displayPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {displayPaused ? 'Resume UI' : 'Pause UI'}
            </Button>
            <Button variant="dark" size="sm" onClick={() => startSim.mutate()}>
              <Play className="w-3.5 h-3.5" /> Start Simulation
            </Button>
            <Button variant="default" size="sm" onClick={() => startLive.mutate()}>
              <Radio className="w-3.5 h-3.5" /> Start Live Capture
            </Button>
            <Button variant="danger" size="sm" onClick={() => stopAll.mutate()}>
              <Square className="w-3.5 h-3.5" /> Stop All
            </Button>
          </>
        }
      />

      {notice && (
        <div className="p-3 bg-[#FAF5C2] border border-[#DCD276] text-[#3F3800] font-mono-tech text-xs font-semibold text-[#171716] flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="underline text-[10px] cursor-pointer">DISMISS</button>
        </div>
      )}

      {(!ifaceResp?.available || status?.last_error) && (
        <div className="p-3 bg-white border border-[#E6CE82] flex items-start gap-2.5 text-xs">
          <AlertTriangle className="w-4 h-4 text-[#9A6700] shrink-0 mt-0.5" />
          <div>
            <div className="font-mono-tech font-bold text-[#9A6700] uppercase text-[10px]">
              LIVE CAPTURE DIAGNOSTIC
            </div>
            <p className="text-[#64635D] mt-0.5">
              {status?.last_error || ifaceResp?.note || 'Raw packet capture may require Npcap (Windows) or elevated permissions. Simulation Mode feeds the exact same detection pipeline.'}
            </p>
          </div>
        </div>
      )}

      {/* Collector control strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <Panel className="p-3 md:col-span-2">
          <div className="font-mono-tech text-[10px] uppercase text-[#64635D] mb-1.5 font-semibold">
            NETWORK INTERFACE (SCAPY)
          </div>
          <SelectNative
            value={selectedIface}
            onChange={(e) => setSelectedIface(e.target.value)}
            className="w-full"
          >
            <option value="">Auto-select default interface</option>
            {(ifaceResp?.interfaces || []).map((ifc) => (
              <option key={ifc.name} value={ifc.name}>
                {ifc.description} {ifc.ip ? `(${ifc.ip})` : ''}
              </option>
            ))}
          </SelectNative>
        </Panel>
        <Panel className="p-3 flex flex-col justify-between">
          <div className="font-mono-tech text-[10px] uppercase text-[#64635D] font-semibold">PIPELINE PROCESSED</div>
          <div className="font-display text-2xl font-bold">{status?.pipeline.processed ?? 0}</div>
          <div className="font-mono-tech text-[10px] text-[#64635D]">
            DROPPED: {status?.pipeline.dropped ?? 0} | Q: {status?.pipeline.queue_size ?? 0}
          </div>
        </Panel>
        <Panel className="p-3 flex flex-col justify-between bg-[#171716] text-white">
          <div className="font-mono-tech text-[10px] uppercase text-[#E5E4DD] font-semibold">ACTIVE COLLECTOR</div>
          <div className="font-display text-xl font-bold text-[#F2DC00] uppercase">
            {status?.live_running ? 'LIVE SCAPY' : status?.simulation.is_running ? 'SIMULATOR' : 'STANDBY'}
          </div>
          <div className="font-mono-tech text-[10px] text-[#E5E4DD]">
            LIVE PKTS: {status?.captured_count ?? 0} | SIM: {status?.simulation.total_generated ?? 0}
          </div>
        </Panel>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Panel className="lg:col-span-2">
          <PanelHeader index="A" title="Packet Activity Timeline" subtitle="Aggregated traffic spikes & flagged windows" />
          <div className="p-3">
            {(traffic?.timeline?.length || 0) === 0 ? (
              <EmptyState title="No traffic timeline" description="Start Monitoring or Simulation to collect packet metadata." />
            ) : (
              <EChartBox option={timelineOption} height={200} />
            )}
          </div>
        </Panel>
        <Panel>
          <PanelHeader index="B" title="Protocol Distribution" subtitle="Observed TCP / UDP / ICMP share" />
          <div className="p-3">
            {Object.keys(traffic?.protocols || {}).length === 0 ? (
              <EmptyState title="No protocols observed" description="Awaiting packet metadata." />
            ) : (
              <EChartBox option={protoOption} height={200} />
            )}
          </div>
        </Panel>
      </div>

      {/* Filters + Virtualized Event Table */}
      <Panel>
        <PanelHeader
          index="C"
          title={`Packet Metadata Stream (${eventsData?.total ?? 0} total)`}
          subtitle="Virtualized rows for smooth 60fps scrolling on low-resource machines. Payloads excluded by policy."
          right={
            <div className="flex items-center gap-2 font-mono-tech text-[10px]">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Prev
              </Button>
              <span>PG {page}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={(eventsData?.items?.length || 0) < 80}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          }
        />

        {/* Filter bar */}
        <div className="p-3 bg-[#F8F7F4] border-b border-[#D7D6CF] flex flex-wrap items-center gap-2">
          <Input
            placeholder="Filter by IP..."
            value={ipFilter}
            onChange={(e) => { setIpFilter(e.target.value); setPage(1) }}
            className="w-44 h-8"
          />
          <Input
            placeholder="Port..."
            value={port}
            onChange={(e) => { setPort(e.target.value.replace(/\D/g, '')); setPage(1) }}
            className="w-24 h-8"
          />
          <SelectNative value={protocol} onChange={(e) => { setProtocol(e.target.value); setPage(1) }} className="h-8">
            <option value="ALL">PROTO: ALL</option>
            <option value="TCP">TCP</option>
            <option value="UDP">UDP</option>
            <option value="ICMP">ICMP</option>
          </SelectNative>
          <SelectNative value={modeFilter} onChange={(e) => { setModeFilter(e.target.value); setPage(1) }} className="h-8">
            <option value="all">MODE: ALL</option>
            <option value="live">LIVE</option>
            <option value="simulation">SIMULATION</option>
          </SelectNative>
          <label className="flex items-center gap-1.5 text-xs font-mono-tech cursor-pointer ml-1">
            <input
              type="checkbox"
              checked={suspiciousOnly}
              onChange={(e) => { setSuspiciousOnly(e.target.checked); setPage(1) }}
              className="accent-[#171716]"
            />
            SUSPICIOUS ONLY
          </label>
        </div>

        {/* Sticky header */}
        <div className="grid grid-cols-12 px-3 py-2 bg-[#171716] text-white font-mono-tech text-[10px] uppercase">
          <div className="col-span-2">TIME</div>
          <div className="col-span-2">SOURCE</div>
          <div className="col-span-2">DESTINATION</div>
          <div className="col-span-1">PROTO</div>
          <div className="col-span-1">FLAGS</div>
          <div className="col-span-1 text-right">SIZE</div>
          <div className="col-span-1 text-center">MODE</div>
          <div className="col-span-2 text-right">STATUS</div>
        </div>

        {isLoading ? (
          <div className="p-8 text-center font-mono-tech text-xs text-[#64635D]">Loading network events...</div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching packet events"
              description="Adjust filters or start Simulation / Live Capture above."
            />
          </div>
        ) : (
          <div ref={scrollParentRef} className="h-[380px] overflow-auto">
            <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative' }}>
              {rowVirtualizer.getVirtualItems().map((vRow) => {
                const ev = rows[vRow.index]
                return (
                  <div
                    key={ev.id}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: `${vRow.size}px`,
                      transform: `translateY(${vRow.start}px)`,
                    }}
                    className={`grid grid-cols-12 items-center px-3 border-b border-[#E5E4DD] font-mono-tech text-[11px] ${
                      ev.is_suspicious ? 'bg-[#F2DC00]/25' : vRow.index % 2 === 0 ? 'bg-white' : 'bg-[#F8F7F4]/50'
                    }`}
                  >
                    <div className="col-span-2 text-[#64635D]">{formatTime(ev.timestamp)}</div>
                    <div className="col-span-2 truncate font-medium">
                      {ev.src_ip}:{ev.src_port}
                    </div>
                    <div className="col-span-2 truncate font-medium">
                      {ev.dst_ip}:{ev.dst_port}
                    </div>
                    <div className="col-span-1 font-bold">{ev.protocol}</div>
                    <div className="col-span-1 text-[#64635D]">{ev.tcp_flags || '—'}</div>
                    <div className="col-span-1 text-right">{ev.packet_size} B</div>
                    <div className="col-span-1 text-center uppercase text-[10px]">{ev.mode === 'simulation' ? 'SIM' : 'LIVE'}</div>
                    <div className="col-span-2 text-right">
                      {ev.is_suspicious ? (
                        <Badge className="bg-[#FBEAEA] text-[#8F1D1D] border-[#E2B4B4]">SUSPICIOUS</Badge>
                      ) : (
                        <Badge className="bg-[#E5E4DD] text-[#171716] border-[#64635D]">NORMAL</Badge>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </Panel>
    </div>
  )
}
