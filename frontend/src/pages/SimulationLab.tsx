import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, Plus, RotateCcw, Square, Trash2, Zap } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { Badge, Button, Input, Panel, PanelHeader, SectionHeader, SelectNative } from '@/components/ui/primitives'

interface SimDevice {
  id: number
  ip_address: string
  hostname: string
  role: string
  subnet: string
  is_compromised: boolean
  is_isolated: boolean
  risk_score: number
  status: string
  connected_to: string[]
}

interface SimState {
  status: { is_running: boolean; active_scenario: string; intensity: number; speed: number; total_generated: number }
  devices: SimDevice[]
}

interface WhatIfResp {
  action: string
  target_ip?: string
  before: Record<string, number>
  after: Record<string, number>
  summary: string
}

const SCENARIOS = [
  { id: 'normal', label: 'Normal Network Activity', desc: 'Healthy HTTP/HTTPS/DNS/DB flows across virtual hosts.' },
  { id: 'port_scan', label: 'Port Scanning', desc: 'SYN probe sweep across 18+ sensitive ports targeting db-prod-01.' },
  { id: 'dos_flood', label: 'Traffic Flood / DoS-like', desc: 'High-rate SYN burst targeting api-gw-01 to trip volume & ML rules.' },
  { id: 'brute_force', label: 'Brute Force (SSH)', desc: 'Repeated failed authentication attempts against auth-srv-01.' },
  { id: 'suspicious_comm', label: 'Suspicious Beaconing', desc: 'High-payload unusual port connections between IoT and vault.' },
  { id: 'compromised_device', label: 'THE COMPROMISED DEVICE', desc: 'Flagship repeatable demo scenario for full end-to-end showcase.' },
]

export default function SimulationLab() {
  const queryClient = useQueryClient()
  const [intensity, setIntensity] = useState(1.2)
  const [speed, setSpeed] = useState(1.0)
  const [newIp, setNewIp] = useState('')
  const [newHost, setNewHost] = useState('')
  const [newRole, setNewRole] = useState('workstation')
  const [whatIfAction, setWhatIfAction] = useState<'isolate_device' | 'multi_compromise' | 'traffic_surge' | 'ignore_threat'>('isolate_device')
  const [whatIfTarget, setWhatIfTarget] = useState('10.0.1.66')
  const [whatIfResult, setWhatIfResult] = useState<WhatIfResp | null>(null)
  const [lastRunMsg, setLastRunMsg] = useState<string | null>(null)

  const { data: state } = useQuery<SimState>({
    queryKey: ['simulation'],
    queryFn: () => apiFetch<SimState>('/api/simulation/state'),
    refetchInterval: 5000,
  })

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['simulation'] })
    queryClient.invalidateQueries({ queryKey: ['analytics'] })
    queryClient.invalidateQueries({ queryKey: ['threats'] })
    queryClient.invalidateQueries({ queryKey: ['incidents'] })
    queryClient.invalidateQueries({ queryKey: ['devices'] })
    queryClient.invalidateQueries({ queryKey: ['topology'] })
    queryClient.invalidateQueries({ queryKey: ['responses'] })
  }

  const runScenario = useMutation({
    mutationFn: (scenario: string) =>
      apiFetch<{ generated: number; processed: number; threats: number; incidents: number; note?: string }>('/api/simulation/scenarios', {
        method: 'POST',
        body: JSON.stringify({ scenario, intensity, speed }),
      }),
    onSuccess: (res, scenario) => {
      setLastRunMsg(
        res.note
          ? `[${scenario}] ${res.note}`
          : `[${scenario.toUpperCase()}] Generated ${res.generated} pkts → ${res.threats} threat(s) detected, ${res.incidents} new incident(s) created.`
      )
      invalidateAll()
    },
  })

  const startLoop = useMutation({
    mutationFn: () => apiFetch('/api/simulation/start', { method: 'POST', body: JSON.stringify({ scenario: 'normal', intensity, speed }) }),
    onSuccess: () => invalidateAll(),
  })

  const stopLoop = useMutation({
    mutationFn: () => apiFetch('/api/simulation/stop', { method: 'POST' }),
    onSuccess: () => invalidateAll(),
  })

  const resetEnv = useMutation({
    mutationFn: () => apiFetch('/api/simulation/reset', { method: 'POST' }),
    onSuccess: () => {
      setLastRunMsg('Digital twin environment reset to clean baseline (12 hosts).')
      setWhatIfResult(null)
      invalidateAll()
    },
  })

  const addDevice = useMutation({
    mutationFn: () =>
      apiFetch('/api/simulation/devices', {
        method: 'POST',
        body: JSON.stringify({ ip_address: newIp.trim(), hostname: newHost.trim(), role: newRole, connected_to: ['10.0.1.2'] }),
      }),
    onSuccess: () => {
      setNewIp('')
      setNewHost('')
      invalidateAll()
    },
  })

  const delDevice = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/simulation/devices/${id}`, { method: 'DELETE' }),
    onSuccess: () => invalidateAll(),
  })

  const runWhatIf = useMutation({
    mutationFn: () =>
      apiFetch<WhatIfResp>('/api/simulation/what-if', {
        method: 'POST',
        body: JSON.stringify({ action: whatIfAction, target_ip: whatIfTarget || null, multiplier: 3.0 }),
      }),
    onSuccess: (res) => setWhatIfResult(res),
  })

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <SectionHeader
        index="07"
        title="Simulation Lab / Digital Twin"
        subtitle="Stateful virtual subnet feeding the exact same detection, ML scoring, and incident pipelines as live Scapy capture."
        actions={
          <>
            {state?.status.is_running ? (
              <Button variant="danger" size="sm" onClick={() => stopLoop.mutate()}>
                <Square className="w-3.5 h-3.5" /> Stop Continuous Sim
              </Button>
            ) : (
              <Button variant="dark" size="sm" onClick={() => startLoop.mutate()}>
                <Play className="w-3.5 h-3.5" /> Start Background Traffic
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => resetEnv.mutate()}>
              <RotateCcw className="w-3.5 h-3.5" /> Reset Environment
            </Button>
          </>
        }
      />

      {lastRunMsg && (
        <div className="p-3 bg-[#FAF5C2] border border-[#DCD276] text-[#3F3800] font-mono-tech text-xs font-bold flex items-center justify-between">
          <span>{lastRunMsg}</span>
          <button onClick={() => setLastRunMsg(null)} className="underline text-[10px] cursor-pointer">DISMISS</button>
        </div>
      )}

      {/* Scenario Launcher Grid */}
      <Panel>
        <PanelHeader
          index="A"
          title="Controlled Attack Scenarios"
          subtitle={`Intensity ${intensity.toFixed(1)}x // Speed ${speed.toFixed(1)}x // Generated ${state?.status.total_generated ?? 0} pkts`}
          right={
            <div className="flex items-center gap-4 font-mono-tech text-[10px]">
              <label className="flex items-center gap-1.5">
                INTENSITY
                <input type="range" min="0.4" max="3.0" step="0.2" value={intensity} onChange={(e) => setIntensity(Number(e.target.value))} className="w-20 accent-[#171716]" />
              </label>
              <label className="flex items-center gap-1.5">
                SPEED
                <input type="range" min="0.5" max="3.0" step="0.5" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="w-20 accent-[#171716]" />
              </label>
            </div>
          }
        />
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {SCENARIOS.map((sc) => {
            const isHero = sc.id === 'compromised_device'
            return (
              <div
                key={sc.id}
                className={`p-3.5 border border-[#D7D6CF] flex flex-col justify-between ${isHero ? 'bg-[#171716] text-white' : 'bg-[#F8F7F4]'}`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className={`font-display font-bold text-sm uppercase ${isHero ? 'text-[#F2DC00]' : 'text-[#171716]'}`}>
                      {sc.label}
                    </span>
                    {isHero && <Badge className="bg-[#F2DC00] text-[#171716] border-[#C9B600]">DEMO</Badge>}
                  </div>
                  <p className={`text-[11px] mt-1 ${isHero ? 'text-[#E5E4DD]' : 'text-[#64635D]'}`}>{sc.desc}</p>
                </div>
                <Button
                  variant={isHero ? 'default' : 'dark'}
                  size="sm"
                  className="mt-3 w-full"
                  onClick={() => runScenario.mutate(sc.id)}
                  disabled={runScenario.isPending}
                >
                  <Zap className="w-3.5 h-3.5" /> Execute Scenario
                </Button>
              </div>
            )
          })}
        </div>
      </Panel>

      {/* What-If Analysis + Digital Twin Device Table */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Panel>
          <PanelHeader index="B" title="What-If Analysis (NetworkX)" subtitle="Graph reachability & risk projections" dark />
          <div className="p-4 space-y-3">
            <div>
              <label className="font-mono-tech text-[10px] uppercase text-[#64635D] block mb-1">SIMULATE CONDITION</label>
              <SelectNative value={whatIfAction} onChange={(e) => setWhatIfAction(e.target.value as typeof whatIfAction)} className="w-full">
                <option value="isolate_device">Isolate a suspicious device</option>
                <option value="multi_compromise">Multiple devices compromised</option>
                <option value="traffic_surge">3.0x network traffic surge</option>
                <option value="ignore_threat">Ignore active threat</option>
              </SelectNative>
            </div>
            {whatIfAction === 'isolate_device' && (
              <div>
                <label className="font-mono-tech text-[10px] uppercase text-[#64635D] block mb-1">TARGET DEVICE</label>
                <SelectNative value={whatIfTarget} onChange={(e) => setWhatIfTarget(e.target.value)} className="w-full">
                  {(state?.devices || []).map((d) => (
                    <option key={d.id} value={d.ip_address}>{d.hostname} ({d.ip_address})</option>
                  ))}
                </SelectNative>
              </div>
            )}
            <Button variant="default" className="w-full" onClick={() => runWhatIf.mutate()} disabled={runWhatIf.isPending}>
              Compute Impact Comparison
            </Button>

            {whatIfResult && (
              <div className="mt-3 p-3 border border-[#B8B7AF] bg-[#F8F7F4] space-y-2.5">
                <p className="text-xs leading-relaxed text-[#171716]">{whatIfResult.summary}</p>
                <div className="grid grid-cols-2 gap-2 font-mono-tech text-[11px]">
                  <div className="p-2 bg-white border border-[#D7D6CF]">
                    <div className="text-[9px] text-[#64635D] font-bold">BEFORE</div>
                    {Object.entries(whatIfResult.before).map(([k, v]) => (
                      <div key={k} className="flex justify-between mt-0.5">
                        <span className="text-[#64635D] text-[10px]">{k.replace(/_/g, ' ')}</span>
                        <span className="font-bold">{v}</span>
                      </div>
                    ))}
                  </div>
                  <div className="p-2 bg-[#F2DC00]/30 border border-[#D7D6CF]">
                    <div className="text-[9px] text-[#171716] font-bold">PROJECTED AFTER</div>
                    {Object.entries(whatIfResult.after).map(([k, v]) => (
                      <div key={k} className="flex justify-between mt-0.5">
                        <span className="text-[#64635D] text-[10px]">{k.replace(/_/g, ' ')}</span>
                        <span className="font-bold">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </Panel>

        <Panel className="xl:col-span-2">
          <PanelHeader index="C" title={`Virtual Subnet Devices (${state?.devices?.length || 0})`} subtitle="10.0.1.0/24 — Add or remove twin hosts" />
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (newIp && newHost) addDevice.mutate()
            }}
            className="p-3 bg-[#F8F7F4] border-b border-[#D7D6CF] flex flex-wrap gap-2"
          >
            <Input placeholder="IP (e.g. 10.0.1.99)" value={newIp} onChange={(e) => setNewIp(e.target.value)} className="w-40 h-8" />
            <Input placeholder="Hostname (e.g. ws-lab-9)" value={newHost} onChange={(e) => setNewHost(e.target.value)} className="w-44 h-8" />
            <SelectNative value={newRole} onChange={(e) => setNewRole(e.target.value)} className="h-8">
              <option value="workstation">workstation</option>
              <option value="server">server</option>
              <option value="database">database</option>
              <option value="iot">iot</option>
              <option value="switch">switch</option>
            </SelectNative>
            <Button type="submit" variant="dark" size="sm" disabled={!newIp || !newHost}>
              <Plus className="w-3.5 h-3.5" /> Add Host
            </Button>
          </form>
          <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
            <table className="w-full text-left border-collapse font-mono-tech text-[11px]">
              <thead className="bg-[#171716] text-white text-[10px] sticky top-0">
                <tr>
                  <th className="py-2 px-3">IP ADDRESS</th>
                  <th className="py-2 px-3">HOSTNAME</th>
                  <th className="py-2 px-3">ROLE</th>
                  <th className="py-2 px-3">STATE</th>
                  <th className="py-2 px-3 text-right">RISK</th>
                  <th className="py-2 px-3 text-right">RM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E4DD]">
                {(state?.devices || []).map((d) => (
                  <tr key={d.id} className="hover:bg-[#F8F7F4]">
                    <td className="py-2 px-3 font-bold">{d.ip_address}</td>
                    <td className="py-2 px-3">{d.hostname}</td>
                    <td className="py-2 px-3 uppercase text-[10px] text-[#64635D]">{d.role}</td>
                    <td className="py-2 px-3">
                      <Badge className={d.is_isolated ? 'bg-[#171716] text-[#F2DC00] border-[#C9B600]' : d.risk_score >= 65 ? 'bg-[#FBEAEA] text-[#8F1D1D] border-[#E2B4B4]' : d.is_compromised ? 'bg-[#FAF5C2] text-[#4D4500] border-[#DCD276]' : 'bg-[#E5E4DD] text-[#171716] border-[#64635D]'}>
                        {d.is_isolated ? 'ISOLATED' : d.status.toUpperCase()}
                      </Badge>
                    </td>
                    <td className="py-2 px-3 text-right font-bold">{d.risk_score.toFixed(1)}</td>
                    <td className="py-2 px-3 text-right">
                      <button onClick={() => delDevice.mutate(d.id)} className="text-[#64635D] hover:text-[#A62626] cursor-pointer" aria-label={`Remove ${d.hostname}`}>
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  )
}
