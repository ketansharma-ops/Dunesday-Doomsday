import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ShieldBan, ShieldCheck, Ban } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { formatDateTime } from '@/lib/utils'
import { Badge, Button, EmptyState, Panel, PanelHeader, SectionHeader } from '@/components/ui/primitives'
import type { RecommendationItem, ResponseActionItem } from '@/types/api'

export default function ResponseCenter() {
  const queryClient = useQueryClient()
  const [feedback, setFeedback] = useState<string | null>(null)

  const { data: recData } = useQuery<{ recommendations: RecommendationItem[] }>({
    queryKey: ['responses', 'recommendations'],
    queryFn: () => apiFetch('/api/responses'),
    refetchInterval: 6000,
  })

  const { data: history } = useQuery<ResponseActionItem[]>({
    queryKey: ['responses', 'history'],
    queryFn: () => apiFetch('/api/responses/history?limit=60'),
    refetchInterval: 6000,
  })

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['responses'] })
    queryClient.invalidateQueries({ queryKey: ['devices'] })
    queryClient.invalidateQueries({ queryKey: ['topology'] })
    queryClient.invalidateQueries({ queryKey: ['incidents'] })
    queryClient.invalidateQueries({ queryKey: ['analytics'] })
  }

  const isolateMut = useMutation({
    mutationFn: (r: RecommendationItem) =>
      apiFetch<ResponseActionItem>('/api/responses/isolate', {
        method: 'POST',
        body: JSON.stringify({
          target_ip: r.ip_address,
          incident_id: r.incident_id,
          reason: `Response Center containment for ${r.top_category}`,
          confirm_live: false,
        }),
      }),
    onSuccess: (act) => {
      if (act.status === 'blocked_live_guard') {
        setFeedback(`Safety guard enforced: ${act.target_ip} is in LIVE mode (recommendation-only by default).`)
      } else {
        setFeedback(`Device ${act.target_ip} isolated. Risk reduced ${act.risk_before} → ${act.risk_after}.`)
      }
      refreshAll()
    },
  })

  const blockMut = useMutation({
    mutationFn: (r: RecommendationItem) =>
      apiFetch<ResponseActionItem>('/api/responses/block', {
        method: 'POST',
        body: JSON.stringify({
          target_ip: r.ip_address,
          incident_id: r.incident_id,
          reason: `Simulated IP block for ${r.top_category}`,
          confirm_live: false,
        }),
      }),
    onSuccess: (act) => {
      setFeedback(
        act.status === 'blocked_live_guard'
          ? `Safety guard enforced for live IP ${act.target_ip}.`
          : `IP ${act.target_ip} blocked (simulated). Risk ${act.risk_before} → ${act.risk_after}.`
      )
      refreshAll()
    },
  })

  const releaseMut = useMutation({
    mutationFn: (target_ip: string) =>
      apiFetch<ResponseActionItem>('/api/responses/release', {
        method: 'POST',
        body: JSON.stringify({ target_ip, reason: 'Manual restoration from Response Center' }),
      }),
    onSuccess: (act) => {
      setFeedback(`Device ${act.target_ip} released from isolation.`)
      refreshAll()
    },
  })

  const recs = recData?.recommendations || []
  const containedActions = (history || []).filter((h) => h.risk_before !== null && h.risk_after !== null && h.risk_after < h.risk_before)

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <SectionHeader
        index="06"
        title="Response Center"
        subtitle="Review automated recommendations, execute simulated containment, and verify before-and-after risk impact with full audit logging."
      />

      {/* Safety policy banner */}
      <div className="p-3.5 bg-[#0D1119] text-white border border-[#232E42] flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" />
        <div className="text-xs">
          <span className="font-mono-tech font-bold text-[#22D3EE] uppercase">SAFETY POLICY:</span>{' '}
          Live network mode is strictly <strong>recommendation-only</strong> by default. Real host isolation or IP blocking never executes automatically. Simulation Mode provides full interactive containment.
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-[#0E2C36] border border-[#1B5364] text-[#67E8F9] font-mono-tech text-xs font-semibold flex items-center justify-between">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)} className="underline text-[10px] cursor-pointer">DISMISS</button>
        </div>
      )}

      {/* Before vs After Summary Strip */}
      {containedActions.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {containedActions.slice(0, 3).map((act) => {
            const drop = ((act.risk_before || 0) - (act.risk_after || 0)).toFixed(1)
            return (
              <Panel key={act.id} className="p-3.5">
                <div className="flex items-center justify-between font-mono-tech text-[10px] text-[#97A4B9]">
                  <span>{act.action_uid}</span>
                  <Badge className="bg-[#0E2C36] text-[#67E8F9] border-[#1B5364]">-{drop} RISK</Badge>
                </div>
                <div className="font-display font-bold text-base mt-1">{act.target_ip}</div>
                <div className="mt-2 flex items-center gap-3 font-mono-tech text-xs">
                  <div>
                    <div className="text-[9px] text-[#97A4B9]">BEFORE</div>
                    <div className="font-bold text-[#FB7185]">{act.risk_before?.toFixed(1)}</div>
                  </div>
                  <span className="text-[#97A4B9]">→</span>
                  <div>
                    <div className="text-[9px] text-[#97A4B9]">AFTER</div>
                    <div className="font-bold text-[#34D399]">{act.risk_after?.toFixed(1)}</div>
                  </div>
                </div>
              </Panel>
            )
          })}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        {/* Recommendations */}
        <Panel className="xl:col-span-3">
          <PanelHeader index="A" title={`Actionable Recommendations (${recs.length})`} subtitle="High- and medium-risk hosts awaiting containment or release" />
          <div className="p-4 space-y-3">
            {recs.length === 0 ? (
              <EmptyState
                title="No elevated-risk devices require containment"
                description="All monitored devices are currently below the 30.0 risk threshold. Run an attack scenario in Simulation Lab to test automated recommendations."
              />
            ) : (
              recs.map((r) => (
                <div key={r.device_id} className={`p-3.5 border-2 ${r.is_isolated ? 'border-[#31405A] bg-[#182030]' : r.risk_score >= 65 ? 'border-[#6A2232] bg-[#121824]' : 'border-[#31405A] bg-[#22D3EE]/15'}`}>
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[10px]">
                        <span className="font-bold text-sm font-display text-[#E8EDF5]">{r.hostname}</span>
                        <span className="text-[#97A4B9]">{r.ip_address}</span>
                        <Badge className={r.is_isolated ? 'bg-[#0D1119] text-[#22D3EE] border-[#22D3EE]' : r.risk_score >= 65 ? 'bg-[#2C1219] text-[#FDA4AF] border-[#6A2232]' : 'bg-[#0E2C36] text-[#67E8F9] border-[#1B5364]'}>
                          {r.is_isolated ? 'ISOLATED' : `RISK ${r.risk_score.toFixed(1)}`}
                        </Badge>
                        {r.live_guard && (
                          <Badge className="bg-[#121824] text-[#FCD34D] border-[#634B16]">LIVE GUARD</Badge>
                        )}
                      </div>
                      <div className="text-xs font-semibold mt-1">{r.top_category} {r.incident_uid ? `// ${r.incident_uid}` : ''}</div>
                      <p className="text-[11px] text-[#97A4B9] mt-0.5 leading-relaxed">{r.reason}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {r.is_isolated ? (
                        <Button variant="outline" size="sm" onClick={() => releaseMut.mutate(r.ip_address)}>
                          <ShieldCheck className="w-3.5 h-3.5" /> Release
                        </Button>
                      ) : (
                        <>
                          <Button variant="outline" size="sm" onClick={() => blockMut.mutate(r)}>
                            <Ban className="w-3.5 h-3.5" /> Block IP
                          </Button>
                          <Button variant="danger" size="sm" onClick={() => isolateMut.mutate(r)}>
                            <ShieldBan className="w-3.5 h-3.5" /> Isolate Device
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Panel>

        {/* Response History & Audit Log */}
        <Panel className="xl:col-span-2">
          <PanelHeader index="B" title={`Response Audit History (${history?.length || 0})`} dark />
          <div className="divide-y divide-[#232E42] max-h-[540px] overflow-y-auto">
            {!history?.length ? (
              <div className="p-5">
                <EmptyState title="No response actions executed" description="Containment actions and safety-guard checks are permanently audited here." />
              </div>
            ) : (
              history.map((h) => (
                <div key={h.id} className="p-3 font-mono-tech text-[11px] hover:bg-[#182030]">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#E8EDF5]">{h.action_type.toUpperCase()}</span>
                    <Badge className={h.status === 'blocked_live_guard' ? 'bg-[#292110] text-[#FCD34D] border-[#634B16]' : 'bg-[#0D1119] text-[#22D3EE] border-[#31405A]'}>
                      {h.status.toUpperCase()}
                    </Badge>
                  </div>
                  <div className="mt-1 flex justify-between">
                    <span>{h.target_ip}</span>
                    <span className="text-[#97A4B9]">{h.risk_before?.toFixed(1)} → {h.risk_after?.toFixed(1)}</span>
                  </div>
                  <div className="text-[10px] text-[#97A4B9] mt-0.5 truncate">{h.reason}</div>
                  <div className="text-[9px] text-[#97A4B9] mt-1">{formatDateTime(h.created_at)} // {h.executed_by}</div>
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>
    </div>
  )
}
