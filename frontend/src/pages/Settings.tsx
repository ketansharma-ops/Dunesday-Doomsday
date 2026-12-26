import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'
import { formatDateTime } from '@/lib/utils'
import { Badge, Panel, PanelHeader, SectionHeader } from '@/components/ui/primitives'
import type { DetectionRuleItem, SystemStatus } from '@/types/api'

interface AuditItem {
  id: number
  timestamp: string
  actor: string
  action: string
  target: string | null
  severity: string
}

export default function Settings() {
  const queryClient = useQueryClient()

  const { data: rules } = useQuery<DetectionRuleItem[]>({
    queryKey: ['rules'],
    queryFn: () => apiFetch<DetectionRuleItem[]>('/api/rules'),
  })

  const { data: status } = useQuery<SystemStatus>({
    queryKey: ['system'],
    queryFn: () => apiFetch<SystemStatus>('/api/system/status'),
  })

  const { data: auditLogs } = useQuery<AuditItem[]>({
    queryKey: ['audit'],
    queryFn: () => apiFetch<AuditItem[]>('/api/audit-logs?limit=25'),
    refetchInterval: 10000,
  })

  const updateRule = useMutation({
    mutationFn: ({ rule_id, patch }: { rule_id: string; patch: Partial<DetectionRuleItem> }) =>
      apiFetch(`/api/rules/${rule_id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rules'] }),
  })

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <SectionHeader
        index="10"
        title="Settings & Rule Engine"
        subtitle="Configure live detection rule thresholds without restarting the server, review deployment parameters, and inspect audit logs."
      />

      {/* Rule Engine Config */}
      <Panel>
        <PanelHeader index="A" title="Configurable Detection Rules" subtitle="Synced immediately with the hybrid detection engine" dark />
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse font-mono-tech text-[11px]">
            <thead className="bg-[#182030] border-b border-[#232E42] text-[10px]">
              <tr>
                <th className="py-2 px-3">ID</th>
                <th className="py-2 px-3">RULE NAME</th>
                <th className="py-2 px-3">CATEGORY</th>
                <th className="py-2 px-3">METRIC</th>
                <th className="py-2 px-3">THRESHOLD</th>
                <th className="py-2 px-3">SEV</th>
                <th className="py-2 px-3 text-right">ENABLED</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232E42]">
              {(rules || []).map((r) => (
                <tr key={r.rule_id} className="hover:bg-[#182030]">
                  <td className="py-2.5 px-3 font-bold">{r.rule_id}</td>
                  <td className="py-2.5 px-3 font-sans font-semibold text-xs">{r.name}</td>
                  <td className="py-2.5 px-3">{r.category}</td>
                  <td className="py-2.5 px-3 text-[#97A4B9]">{r.metric} {r.operator}</td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      step="any"
                      defaultValue={r.threshold}
                      onBlur={(e) => {
                        const val = Number(e.target.value)
                        if (!Number.isNaN(val) && val !== r.threshold) {
                          updateRule.mutate({ rule_id: r.rule_id, patch: { threshold: val } })
                        }
                      }}
                      className="w-24 h-7 px-2 border border-[#232E42] bg-[#121824] font-mono-tech text-xs"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <Badge className="bg-[#121824] text-[#E8EDF5] border-[#31405A]">{r.severity.toUpperCase()}</Badge>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <input
                      type="checkbox"
                      checked={r.enabled}
                      onChange={(e) => updateRule.mutate({ rule_id: r.rule_id, patch: { enabled: e.target.checked } })}
                      className="accent-[#22D3EE] w-4 h-4 cursor-pointer"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Deployment Runtime + Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel>
          <PanelHeader index="B" title="Runtime & Deployment Architecture" />
          <div className="p-4 space-y-2 font-mono-tech text-xs">
            {[
              ['DATABASE DIALECT', (status?.database_dialect || '—').toUpperCase()],
              ['LOW RESOURCE MODE', status?.low_resource_mode ? 'ENABLED (8GB RAM TARGET)' : 'DISABLED'],
              ['ML MODELS LOADED', status?.ml_engine_loaded ? 'YES (SINGLETON REUSE)' : 'NO'],
              ['EXTERNAL LLM API', status?.llm_configured ? 'CONFIGURED' : 'OFF (RULE-GROUNDED DEFAULT)'],
              ['PACKET PAYLOAD STORAGE', 'DISABLED (METADATA ONLY)'],
              ['LIVE BLOCKING POLICY', 'RECOMMENDATION-ONLY BY DEFAULT'],
              ['BOUNDED QUEUE', `${status?.pipeline_queue_size ?? 0} / ${status?.pipeline_queue_max ?? 2000}`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-1.5 border-b border-[#232E42]">
                <span className="text-[#97A4B9]">{k}</span>
                <span className="font-bold text-[#E8EDF5]">{v}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel>
          <PanelHeader index="C" title="System Audit Logs" />
          <div className="max-h-72 overflow-y-auto divide-y divide-[#232E42]">
            {(auditLogs || []).map((a) => (
              <div key={a.id} className="px-3 py-2 font-mono-tech text-[10px] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-bold text-[#E8EDF5]">{a.action}</span>
                  <span className="text-[#97A4B9] ml-2 truncate">{a.target || ''}</span>
                </div>
                <div className="text-[#97A4B9] shrink-0">{formatDateTime(a.timestamp)}</div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  )
}
