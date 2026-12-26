import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { apiFetch, getExportUrl } from '@/lib/api'
import { formatDateTime, severityStyle } from '@/lib/utils'
import { Badge, Button, EmptyState, Input, Panel, PanelHeader, SectionHeader, SelectNative } from '@/components/ui/primitives'
import type { ThreatItem } from '@/types/api'

interface ThreatsPage {
  items: ThreatItem[]
  total: number
  page: number
  page_size: number
}

export default function ThreatIntelligence() {
  const [search, setSearch] = useState('')
  const [severity, setSeverity] = useState('all')
  const [category, setCategory] = useState('all')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<number | null>(null)

  const params = new URLSearchParams({ page: String(page), page_size: '30', severity, category })
  if (search.trim()) params.set('search', search.trim())

  const { data, isLoading } = useQuery<ThreatsPage>({
    queryKey: ['threats', page, severity, category, search],
    queryFn: () => apiFetch<ThreatsPage>(`/api/threats?${params.toString()}`),
    refetchInterval: 8000,
  })

  const items = data?.items || []
  const selected = items.find((i) => i.id === selectedId) || items[0] || null

  const exportUrl = getExportUrl(`/api/threats/export?severity=${severity}&category=${encodeURIComponent(category)}`)

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <SectionHeader
        index="04"
        title="Threat Intelligence"
        subtitle="Hybrid detection log with explainable rule triggers, Isolation Forest anomaly score, Random Forest probabilities, and CSV export."
        actions={
          <a href={exportUrl} download="doomsday-threats.csv">
            <Button variant="dark" size="sm">
              <Download className="w-3.5 h-3.5" /> Export CSV
            </Button>
          </a>
        }
      />

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2 p-3 bg-[#121824] border border-[#232E42]">
        <Input
          placeholder="Search IP, event ID, category..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1) }}
          className="w-60 h-8"
        />
        <SelectNative value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1) }} className="h-8">
          <option value="all">SEVERITY: ALL</option>
          <option value="critical">CRITICAL</option>
          <option value="high">HIGH</option>
          <option value="medium">MEDIUM</option>
          <option value="low">LOW</option>
        </SelectNative>
        <SelectNative value={category} onChange={(e) => { setCategory(e.target.value); setPage(1) }} className="h-8">
          <option value="all">CATEGORY: ALL</option>
          <option value="Port Scanning">Port Scanning</option>
          <option value="DoS/DDoS">DoS/DDoS</option>
          <option value="Brute Force">Brute Force</option>
          <option value="Suspicious Connection">Suspicious Connection</option>
          <option value="Traffic Anomaly">Traffic Anomaly</option>
          <option value="Unknown Anomaly">Unknown Anomaly</option>
        </SelectNative>
        <div className="ml-auto font-mono-tech text-[11px] text-[#97A4B9]">TOTAL: {data?.total ?? 0}</div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Table */}
        <Panel className="xl:col-span-2">
          <PanelHeader
            index="A"
            title="Detection Ledger"
            right={
              <div className="flex items-center gap-1.5 font-mono-tech text-[10px]">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</Button>
                <span>PG {page}</span>
                <Button variant="outline" size="sm" disabled={items.length < 30} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            }
          />
          <div className="overflow-x-auto">
            {isLoading ? (
              <div className="p-8 text-center font-mono-tech text-xs text-[#97A4B9]">Loading threats...</div>
            ) : items.length === 0 ? (
              <div className="p-5">
                <EmptyState title="No threat detections" description="Run a scenario in Simulation Lab or monitor live traffic to generate detections." />
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#0D1119] text-white font-mono-tech text-[10px] uppercase">
                    <th className="py-2 px-3">EVENT ID</th>
                    <th className="py-2 px-3">SOURCE → TARGET</th>
                    <th className="py-2 px-3">CATEGORY</th>
                    <th className="py-2 px-3">METHOD</th>
                    <th className="py-2 px-3">SEV</th>
                    <th className="py-2 px-3 text-right">RISK</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232E42] font-mono-tech text-[11px]">
                  {items.map((t) => {
                    const st = severityStyle(t.severity)
                    const active = selected?.id === t.id
                    return (
                      <tr
                        key={t.id}
                        onClick={() => setSelectedId(t.id)}
                        className={`cursor-pointer ${active ? 'bg-[#22D3EE]/35' : 'hover:bg-[#182030]'}`}
                      >
                        <td className="py-2 px-3 font-bold">{t.event_uid}</td>
                        <td className="py-2 px-3">{t.src_ip} → {t.dst_ip}</td>
                        <td className="py-2 px-3 font-sans font-medium text-xs">{t.threat_category}</td>
                        <td className="py-2 px-3 text-[10px] text-[#97A4B9] uppercase">{t.detection_method}</td>
                        <td className="py-2 px-3">
                          <Badge className={`${st.bg} ${st.text} ${st.border}`}>{st.label}</Badge>
                        </td>
                        <td className="py-2 px-3 text-right font-bold">{t.risk_score.toFixed(1)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </Panel>

        {/* Explainable Detection Panel */}
        <Panel>
          <PanelHeader index="XAI" title="Explainable Detection" subtitle="Why this event was flagged" dark />
          {!selected ? (
            <div className="p-5 font-mono-tech text-xs text-[#97A4B9]">Select a threat row to inspect its hybrid ML evidence.</div>
          ) : (
            <div className="p-4 space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-xs font-bold">{selected.event_uid}</span>
                  <Badge className={`${severityStyle(selected.severity).bg} ${severityStyle(selected.severity).text} ${severityStyle(selected.severity).border}`}>
                    {selected.severity.toUpperCase()} // {selected.risk_score.toFixed(1)}
                  </Badge>
                </div>
                <div className="font-display text-lg font-bold mt-1">{selected.threat_category}</div>
                <div className="font-mono-tech text-[10px] text-[#97A4B9]">{formatDateTime(selected.timestamp)} // {selected.mode.toUpperCase()}</div>
              </div>

              <div className="p-3 bg-[#182030] border border-[#232E42] text-xs leading-relaxed">
                {selected.explanation}
              </div>

              {/* Score Breakdown */}
              {selected.evidence_json?.score_breakdown && (
                <div>
                  <div className="font-mono-tech text-[10px] font-bold uppercase text-[#97A4B9] mb-1.5">FUSION SCORE BREAKDOWN</div>
                  <div className="space-y-1 font-mono-tech text-[11px]">
                    {Object.entries(selected.evidence_json.score_breakdown).map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between border-b border-[#232E42] py-1">
                        <span className="text-[#97A4B9] uppercase">{k.replace(/_/g, ' ')}</span>
                        <span className="font-bold">{Number(v).toFixed(1)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Triggered rules */}
              <div>
                <div className="font-mono-tech text-[10px] font-bold uppercase text-[#97A4B9] mb-1.5">
                  TRIGGERED RULES ({selected.triggered_rules?.length || 0})
                </div>
                {!selected.triggered_rules?.length ? (
                  <div className="text-[11px] font-mono-tech text-[#97A4B9]">No rule thresholds breached.</div>
                ) : (
                  <div className="space-y-1.5">
                    {selected.triggered_rules.map((r) => (
                      <div key={r.rule_id} className="p-2 border border-[#232E42] bg-[#22D3EE]/20 text-[11px]">
                        <div className="font-mono-tech font-bold">[{r.rule_id}] {r.name}</div>
                        <div className="text-[#97A4B9] mt-0.5">{r.explanation}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* RF Probabilities */}
              {selected.evidence_json?.rf_probabilities && (
                <div>
                  <div className="font-mono-tech text-[10px] font-bold uppercase text-[#97A4B9] mb-1.5">
                    RANDOM FOREST PROBABILITIES
                  </div>
                  <div className="space-y-1.5">
                    {Object.entries(selected.evidence_json.rf_probabilities)
                      .sort((a, b) => b[1] - a[1])
                      .map(([cls, prob]) => (
                        <div key={cls}>
                          <div className="flex justify-between font-mono-tech text-[10px]">
                            <span>{cls}</span>
                            <span className="font-bold">{(prob * 100).toFixed(1)}%</span>
                          </div>
                          <div className="h-2 bg-[#232E42] border border-[#232E42]">
                            <div
                              className={`h-full ${cls === selected.model_prediction ? 'bg-[#0D1119]' : 'bg-[#97A4B9]'}`}
                              style={{ width: `${Math.min(100, prob * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Isolation Forest */}
              <div className="p-2.5 border border-[#232E42] flex items-center justify-between font-mono-tech text-[11px]">
                <span className="text-[#97A4B9]">ISOLATION FOREST</span>
                <span className="font-bold">
                  {selected.is_anomaly ? 'ANOMALY' : 'NORMAL'} ({(selected.anomaly_score ?? 0).toFixed(2)})
                </span>
              </div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}
