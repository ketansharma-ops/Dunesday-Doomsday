import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ShieldBan, ShieldCheck } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { formatBytes } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { Badge, Button, EmptyState, Input, Panel, PanelHeader, SectionHeader, SelectNative } from '@/components/ui/primitives'

interface TopoNodeData extends Record<string, unknown> {
  ip_address: string
  hostname: string
  role: string
  status: string
  is_isolated: boolean
  risk_score: number
  packet_count: number
  threat_count: number
  bytes_in: number
  bytes_out: number
  mode: string
}

interface TopologyResp {
  nodes: Array<TopoNodeData & { id: string; position: { x: number; y: number } }>
  edges: Array<{
    id: string
    source: string
    target: string
    protocol: string
    packet_count: number
    byte_count: number
    unique_ports: number
    risk_score: number
    is_suspicious: boolean
  }>
}

function DeviceNode({ data, selected }: NodeProps<Node<TopoNodeData>>) {
  const status = data.is_isolated ? 'isolated' : data.status
  let border = 'border-[#171716]'
  let headerBg = 'bg-[#F8F7F4] text-[#171716]'
  let dot = 'bg-[#64635D]'

  if (status === 'high_risk') {
    border = 'border-[#D49A9A] border-2'
    headerBg = 'bg-[#A62626] text-white'
    dot = 'bg-white'
  } else if (status === 'suspicious') {
    border = 'border-[#171716] border-2'
    headerBg = 'bg-[#F2DC00] text-[#171716]'
    dot = 'bg-[#171716]'
  } else if (status === 'isolated') {
    border = 'border-[#C9B600] border-2 border-dashed'
    headerBg = 'bg-[#171716] text-[#F2DC00]'
    dot = 'bg-[#F2DC00]'
  }

  return (
    <div
      className={`min-w-[168px] bg-white ${border} ${selected ? 'ring-2 ring-[#F2DC00]' : ''}`}
    >
      <Handle type="target" position={Position.Top} className="!bg-[#171716] !w-2 !h-2 !rounded-none" />
      <div className={`px-2 py-1 flex items-center justify-between gap-2 font-mono-tech text-[9px] font-bold uppercase ${headerBg}`}>
        <span className="truncate">{data.role}</span>
        <span className={`w-1.5 h-1.5 shrink-0 ${dot}`} />
      </div>
      <div className="p-2 font-mono-tech">
        <div className="text-[11px] font-bold text-[#171716] truncate">{data.hostname}</div>
        <div className="text-[10px] text-[#64635D]">{data.ip_address}</div>
        <div className="mt-1.5 pt-1 border-t border-[#E5E4DD] flex items-center justify-between text-[9px]">
          <span className="text-[#64635D]">RISK</span>
          <span className={`font-bold ${data.risk_score >= 65 ? 'text-[#A62626]' : data.risk_score >= 30 ? 'text-[#9A6700]' : 'text-[#171716]'}`}>
            {data.risk_score.toFixed(1)}
          </span>
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-[#171716] !w-2 !h-2 !rounded-none" />
    </div>
  )
}

const nodeTypes = { device: DeviceNode }

export default function NetworkMap() {
  const queryClient = useQueryClient()
  const isDark = useAppStore((s) => s.theme === 'dark')
  const [riskFilter, setRiskFilter] = useState('all')
  const [searchIp, setSearchIp] = useState('')
  const [highlightSuspicious, setHighlightSuspicious] = useState(true)
  const [selectedIp, setSelectedIp] = useState<string | null>(null)

  const { data: topo, isLoading } = useQuery<TopologyResp>({
    queryKey: ['topology'],
    queryFn: () => apiFetch<TopologyResp>('/api/devices/topology'),
    refetchInterval: 8000,
  })

  const isolateMut = useMutation({
    mutationFn: (target_ip: string) =>
      apiFetch('/api/responses/isolate', {
        method: 'POST',
        body: JSON.stringify({ target_ip, reason: 'Isolated from Network Map inspector' }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['topology'] })
      queryClient.invalidateQueries({ queryKey: ['devices'] })
      queryClient.invalidateQueries({ queryKey: ['analytics'] })
      queryClient.invalidateQueries({ queryKey: ['responses'] })
    },
  })

  const releaseMut = useMutation({
    mutationFn: (target_ip: string) =>
      apiFetch('/api/responses/release', {
        method: 'POST',
        body: JSON.stringify({ target_ip, reason: 'Released from Network Map inspector' }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['topology'] })
      queryClient.invalidateQueries({ queryKey: ['devices'] })
    },
  })

  const filteredNodes = useMemo<Node<TopoNodeData>[]>(() => {
    const src = topo?.nodes || []
    return src
      .filter((n) => {
        if (searchIp.trim()) {
          const s = searchIp.trim().toLowerCase()
          if (!n.ip_address.toLowerCase().includes(s) && !n.hostname.toLowerCase().includes(s)) return false
        }
        if (riskFilter === 'high_risk') return n.risk_score >= 65
        if (riskFilter === 'suspicious') return n.risk_score >= 30
        if (riskFilter === 'isolated') return n.is_isolated
        return true
      })
      .map((n) => ({
        id: n.id,
        type: 'device',
        position: n.position,
        data: n,
      }))
  }, [topo, searchIp, riskFilter])

  const filteredEdges = useMemo<Edge[]>(() => {
    const validIds = new Set(filteredNodes.map((n) => n.id))
    return (topo?.edges || [])
      .filter((e) => validIds.has(e.source) && validIds.has(e.target))
      .map((e) => {
        const isSusp = e.is_suspicious && highlightSuspicious
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          animated: isSusp,
          label: e.packet_count > 0 ? `${e.protocol} (${e.packet_count})` : undefined,
          labelBgStyle: { fill: isDark ? '#1A1A18' : '#FFFFFF', fillOpacity: 0.9 },
          labelBgPadding: [3, 2],
          labelStyle: { fontFamily: 'IBM Plex Mono', fontSize: 9, fill: isSusp ? (isDark ? '#F28B8B' : '#A62626') : (isDark ? '#A5A49B' : '#5B5B56'), fontWeight: 700 },
          style: {
            stroke: isSusp ? (isDark ? '#E05252' : '#A62626') : e.protocol === 'LINK' ? (isDark ? '#31312D' : '#D7D6CF') : (isDark ? '#828179' : '#4A4A45'),
            strokeWidth: isSusp ? 2.5 : e.protocol === 'LINK' ? 1 : 1.5,
            strokeDasharray: e.protocol === 'LINK' ? '4 4' : undefined,
          },
          markerEnd: e.protocol !== 'LINK' ? { type: MarkerType.ArrowClosed, color: isSusp ? (isDark ? '#E05252' : '#A62626') : (isDark ? '#828179' : '#4A4A45'), width: 12, height: 12 } : undefined,
        }
      })
  }, [topo, filteredNodes, highlightSuspicious, isDark])

  const selectedNode = useMemo(() => (topo?.nodes || []).find((n) => n.ip_address === selectedIp) || null, [topo, selectedIp])
  const selectedEdges = useMemo(() => (topo?.edges || []).filter((e) => e.source === selectedIp || e.target === selectedIp), [topo, selectedIp])

  useEffect(() => {
    if (!selectedIp && topo?.nodes?.length) {
      const riskiest = [...topo.nodes].sort((a, b) => b.risk_score - a.risk_score)[0]
      setSelectedIp(riskiest.ip_address)
    }
  }, [topo, selectedIp])

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <SectionHeader
        index="03"
        title="Network Topology"
        subtitle="Interactive React Flow graph built from live and simulated connections. Click any host to inspect risk and execute containment."
        actions={
          <>
            <Input placeholder="Search IP or host..." value={searchIp} onChange={(e) => setSearchIp(e.target.value)} className="w-44 h-8" />
            <SelectNative value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} className="h-8">
              <option value="all">RISK: ALL</option>
              <option value="suspicious">SUSPICIOUS (30+)</option>
              <option value="high_risk">HIGH RISK (65+)</option>
              <option value="isolated">ISOLATED ONLY</option>
            </SelectNative>
            <label className="flex items-center gap-1.5 text-xs font-mono-tech cursor-pointer px-2 border border-[#D7D6CF] bg-white h-8">
              <input type="checkbox" checked={highlightSuspicious} onChange={(e) => setHighlightSuspicious(e.target.checked)} className="accent-[#171716]" />
              HIGHLIGHT ATTACK EDGES
            </label>
          </>
        }
      />

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 px-3 py-2 bg-white border border-[#D7D6CF] font-mono-tech text-[10px] uppercase">
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 bg-[#F8F7F4] border border-[#D7D6CF]" /> Normal</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 bg-[#FAF5C2] border border-[#DCD276] text-[#3F3800]" /> Suspicious</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 bg-[#A62626] border border-[#D7D6CF]" /> High Risk</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 bg-[#171716] border border-[#C9B600] border-dashed" /> Isolated</span>
        <span className="ml-auto text-[#64635D]">NODES: {filteredNodes.length} // EDGES: {filteredEdges.length}</span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
        <Panel className="xl:col-span-3 overflow-hidden">
          <div className="h-[580px] bg-[#F8F7F4]">
            {isLoading ? (
              <div className="h-full flex items-center justify-center font-mono-tech text-xs text-[#64635D]">Loading topology graph...</div>
            ) : filteredNodes.length === 0 ? (
              <div className="p-8">
                <EmptyState title="No matching topology nodes" description="Reset filters or run Simulation Lab to populate virtual hosts." />
              </div>
            ) : (
              <ReactFlow
                nodes={filteredNodes}
                edges={filteredEdges}
                nodeTypes={nodeTypes}
                fitView
                fitViewOptions={{ padding: 0.25, includeHiddenNodes: false }}
                minZoom={0.35}
                onNodeClick={(_, node) => setSelectedIp(node.id)}
              >
                <Background color={isDark ? '#2E2E2A' : '#E5E4DD'} gap={24} size={1} />
                <Controls showInteractive={false} />
              </ReactFlow>
            )}
          </div>
        </Panel>

        {/* Inspector Drawer */}
        <Panel className="flex flex-col">
          <PanelHeader index="INS" title="Device Inspector" dark />
          {!selectedNode ? (
            <div className="p-4 text-xs font-mono-tech text-[#64635D]">Select a device node on the map to inspect details.</div>
          ) : (
            <div className="p-4 space-y-4 flex-1 overflow-y-auto">
              <div>
                <div className="font-mono-tech text-[10px] text-[#64635D] uppercase">{selectedNode.role}</div>
                <div className="font-display text-xl font-bold text-[#171716]">{selectedNode.hostname}</div>
                <div className="font-mono-tech text-xs text-[#64635D]">{selectedNode.ip_address}</div>
                <div className="mt-2 flex items-center gap-2">
                  <Badge className={selectedNode.is_isolated ? 'bg-[#171716] text-[#F2DC00] border-[#C9B600]' : selectedNode.risk_score >= 65 ? 'bg-[#FBEAEA] text-[#8F1D1D] border-[#E2B4B4]' : selectedNode.risk_score >= 30 ? 'bg-[#FAF5C2] text-[#4D4500] border-[#DCD276]' : 'bg-[#E5E4DD] text-[#171716] border-[#64635D]'}>
                    {selectedNode.is_isolated ? 'ISOLATED' : selectedNode.status.toUpperCase()}
                  </Badge>
                  <Badge className="bg-white text-[#171716] border-[#171716]">{selectedNode.mode.toUpperCase()}</Badge>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono-tech text-xs">
                <div className="border border-[#D7D6CF] p-2 bg-[#F8F7F4]">
                  <div className="text-[9px] text-[#64635D]">RISK SCORE</div>
                  <div className="font-bold text-lg">{selectedNode.risk_score.toFixed(1)}</div>
                </div>
                <div className="border border-[#D7D6CF] p-2 bg-[#F8F7F4]">
                  <div className="text-[9px] text-[#64635D]">THREATS</div>
                  <div className="font-bold text-lg">{selectedNode.threat_count}</div>
                </div>
                <div className="border border-[#E5E4DD] p-2">
                  <div className="text-[9px] text-[#64635D]">BYTES IN</div>
                  <div className="font-bold">{formatBytes(selectedNode.bytes_in)}</div>
                </div>
                <div className="border border-[#E5E4DD] p-2">
                  <div className="text-[9px] text-[#64635D]">BYTES OUT</div>
                  <div className="font-bold">{formatBytes(selectedNode.bytes_out)}</div>
                </div>
              </div>

              <div>
                {selectedNode.is_isolated ? (
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => releaseMut.mutate(selectedNode.ip_address)}
                    disabled={releaseMut.isPending}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Release Isolation
                  </Button>
                ) : (
                  <Button
                    variant="danger"
                    className="w-full"
                    onClick={() => isolateMut.mutate(selectedNode.ip_address)}
                    disabled={isolateMut.isPending}
                  >
                    <ShieldBan className="w-3.5 h-3.5" /> Isolate Device
                  </Button>
                )}
              </div>

              <div>
                <div className="font-mono-tech text-[10px] font-bold uppercase text-[#64635D] mb-2">
                  CONNECTED PEERS ({selectedEdges.length})
                </div>
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {selectedEdges.map((e) => (
                    <div key={e.id} className={`p-2 border font-mono-tech text-[10px] ${e.is_suspicious ? 'border-[#D49A9A] bg-[#A62626]/5' : 'border-[#E5E4DD] bg-[#F8F7F4]'}`}>
                      <div className="flex justify-between font-bold">
                        <span>{e.source === selectedNode.ip_address ? `→ ${e.target}` : `← ${e.source}`}</span>
                        <span>{e.protocol}</span>
                      </div>
                      <div className="flex justify-between text-[#64635D] mt-0.5">
                        <span>{e.packet_count} pkts</span>
                        <span className={e.is_suspicious ? 'text-[#A62626] font-bold' : ''}>RISK {e.risk_score.toFixed(1)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}
