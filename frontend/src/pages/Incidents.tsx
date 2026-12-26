import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, Send, ShieldBan } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { formatDateTime, severityStyle } from '@/lib/utils'
import { Badge, Button, EmptyState, Input, Panel, PanelHeader, SectionHeader, SelectNative } from '@/components/ui/primitives'
import type { IncidentDetail, IncidentItem } from '@/types/api'

interface IncidentPage {
  items: IncidentItem[]
  total: number
}

export default function Incidents() {
  const queryClient = useQueryClient()
  const [statusFilter, setStatusFilter] = useState('all')
  const [severityFilter, setSeverityFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [noteText, setNoteText] = useState('')

  const params = new URLSearchParams({ status: statusFilter, severity: severityFilter })
  if (search.trim()) params.set('search', search.trim())

  const { data: listData } = useQuery<IncidentPage>({
    queryKey: ['incidents', statusFilter, severityFilter, search],
    queryFn: () => apiFetch<IncidentPage>(`/api/incidents?${params.toString()}`),
    refetchInterval: 8000,
  })

  const items = listData?.items || []
  const activeId = selectedId ?? items[0]?.id ?? null

  const { data: detail } = useQuery<IncidentDetail>({
    queryKey: ['incidents', 'detail', activeId],
    queryFn: () => apiFetch<IncidentDetail>(`/api/incidents/${activeId}`),
    enabled: activeId !== null,
  })

  const updateStatus = useMutation({
    mutationFn: (status: string) =>
      apiFetch(`/api/incidents/${activeId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incidents'] })
      queryClient.invalidateQueries({ queryKey: ['analytics'] })
    },
  })

  const addNote = useMutation({
    mutationFn: (content: string) =>
      apiFetch(`/api/incidents/${activeId}/notes`, {
        method: 'POST',
        body: JSON.stringify({ author: 'soc-analyst', content }),
      }),
    onSuccess: () => {
      setNoteText('')
      queryClient.invalidateQueries({ queryKey: ['incidents', 'detail', activeId] })
    },
  })

  const isolateMut = useMutation({
    mutationFn: (target_ip: string) =>
      apiFetch('/api/responses/isolate', {
        method: 'POST',
        body: JSON.stringify({ target_ip, incident_id: activeId, reason: `Containment for incident ${detail?.incident_uid}` }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incidents'] })
      queryClient.invalidateQueries({ queryKey: ['devices'] })
      queryClient.invalidateQueries({ queryKey: ['topology'] })
      queryClient.invalidateQueries({ queryKey: ['analytics'] })
      queryClient.invalidateQueries({ queryKey: ['responses'] })
    },
  })

  const downloadReport = () => {
    if (!detail) return
    const lines = [
      `DOOMSDAY INCIDENT REPORT — ${detail.incident_uid}`,
      `Title: ${detail.title}`,
      `Severity: ${detail.severity.toUpperCase()} | Status: ${detail.status.toUpperCase()} | Risk: ${detail.risk_score}`,
      `Primary Source: ${detail.primary_src_ip}`,
      `Affected IPs: ${(detail.affected_ips || []).join(', ')}`,
      `Events Grouped: ${detail.event_count}`,
      `Description: ${detail.description}`,
      ``,
      `--- INVESTIGATION NOTES ---`,
      ...detail.notes.map((n) => `[${n.created_at}] ${n.author}: ${n.content}`),
      ``,
      `--- RESPONSE ACTIONS ---`,
      ...detail.responses.map((r) => `[${r.created_at}] ${r.action_type} ${r.target_ip} (${r.risk_before} -> ${r.risk_after}) [${r.status}]`),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${detail.incident_uid}-report.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <SectionHeader
        index="05"
        title="Incident Management"
        subtitle="Correlated security incidents automatically grouped from related hybrid detections. Persist triage state, notes, and reports."
        actions={
          <>
            <Input placeholder="Search ID, IP, title..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-52 h-8" />
            <SelectNative value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8">
              <option value="all">STATUS: ALL</option>
              <option value="new">NEW</option>
              <option value="investigating">INVESTIGATING</option>
              <option value="contained">CONTAINED</option>
              <option value="resolved">RESOLVED</option>
              <option value="false_positive">FALSE POSITIVE</option>
            </SelectNative>
            <SelectNative value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} className="h-8">
              <option value="all">SEV: ALL</option>
              <option value="critical">CRITICAL</option>
              <option value="high">HIGH</option>
              <option value="medium">MEDIUM</option>
              <option value="low">LOW</option>
            </SelectNative>
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Incident Queue */}
        <Panel>
          <PanelHeader index="A" title={`Incident Queue (${listData?.total ?? 0})`} />
          <div className="divide-y divide-[#E5E4DD] max-h-[640px] overflow-y-auto">
            {items.length === 0 ? (
              <div className="p-5">
                <EmptyState title="No incidents open" description="Trigger an attack scenario in Simulation Lab to auto-correlate incidents." />
              </div>
            ) : (
              items.map((inc) => {
                const st = severityStyle(inc.severity)
                const active = inc.id === activeId
                return (
                  <button
                    key={inc.id}
                    onClick={() => setSelectedId(inc.id)}
                    className={`w-full text-left p-3.5 block cursor-pointer transition-colors ${active ? 'bg-[#F2DC00]/30 border-l-4 border-l-[#171716]' : 'hover:bg-[#F8F7F4]'}`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono-tech text-[10px]">
                      <span className="font-bold text-[#171716]">{inc.incident_uid}</span>
                      <Badge className={`${st.bg} ${st.text} ${st.border}`}>{st.label}</Badge>
                    </div>
                    <div className="text-xs font-semibold text-[#171716] mt-1 leading-snug">{inc.title}</div>
                    <div className="flex items-center justify-between font-mono-tech text-[10px] text-[#64635D] mt-1.5">
                      <span>{inc.status.toUpperCase()} // {inc.event_count} EVT</span>
                      <span className="font-bold text-[#171716]">RISK {inc.risk_score.toFixed(1)}</span>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </Panel>

        {/* Investigation Detail */}
        <Panel className="xl:col-span-2">
          <PanelHeader
            index="B"
            title={detail ? `${detail.incident_uid} // Investigation Workspace` : 'Incident Detail'}
            dark
            right={
              detail && (
                <Button variant="default" size="sm" onClick={downloadReport}>
                  <FileText className="w-3.5 h-3.5" /> Export Report
                </Button>
              )
            }
          />
          {!detail ? (
            <div className="p-8 font-mono-tech text-xs text-[#64635D]">Select an incident to investigate evidence, notes, and containment history.</div>
          ) : (
            <div className="p-4 space-y-5">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-[#E5E4DD]">
                <div>
                  <h2 className="font-display text-xl font-bold">{detail.title}</h2>
                  <p className="text-xs text-[#64635D] mt-1">{detail.description}</p>
                  <div className="flex flex-wrap gap-2 mt-2.5 font-mono-tech text-[10px]">
                    <Badge className="bg-[#F8F7F4] border-[#171716] text-[#171716]">SRC: {detail.primary_src_ip}</Badge>
                    <Badge className="bg-[#F8F7F4] border-[#171716] text-[#171716]">AFFECTED: {detail.affected_ips?.length || 0} HOST(S)</Badge>
                    <Badge className="bg-[#F8F7F4] border-[#171716] text-[#171716]">CREATED: {formatDateTime(detail.created_at)}</Badge>
                  </div>
                </div>
                <div className="flex flex-col gap-2 shrink-0 min-w-[200px]">
                  <SelectNative
                    value={detail.status}
                    onChange={(e) => updateStatus.mutate(e.target.value)}
                  >
                    <option value="new">STATUS: NEW</option>
                    <option value="investigating">STATUS: INVESTIGATING</option>
                    <option value="contained">STATUS: CONTAINED</option>
                    <option value="resolved">STATUS: RESOLVED</option>
                    <option value="false_positive">STATUS: FALSE POSITIVE</option>
                  </SelectNative>
                  <Button variant="danger" size="sm" onClick={() => isolateMut.mutate(detail.primary_src_ip)} disabled={isolateMut.isPending}>
                    <ShieldBan className="w-3.5 h-3.5" /> Isolate {detail.primary_src_ip}
                  </Button>
                </div>
              </div>

              {/* Linked threats */}
              <div>
                <div className="font-mono-tech text-[10px] font-bold uppercase text-[#64635D] mb-2">
                  DETECTION EVIDENCE ({detail.threats.length})
                </div>
                <div className="max-h-48 overflow-y-auto border border-[#D7D6CF]">
                  <table className="w-full text-left border-collapse font-mono-tech text-[11px]">
                    <thead className="bg-[#F8F7F4] border-b border-[#D7D6CF] text-[10px]">
                      <tr>
                        <th className="py-1.5 px-2">EVENT</th>
                        <th className="py-1.5 px-2">FLOW</th>
                        <th className="py-1.5 px-2">METHOD</th>
                        <th className="py-1.5 px-2 text-right">RISK</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E4DD]">
                      {detail.threats.map((t) => (
                        <tr key={t.id}>
                          <td className="py-1.5 px-2 font-bold">{t.event_uid}</td>
                          <td className="py-1.5 px-2">{t.src_ip} → {t.dst_ip}</td>
                          <td className="py-1.5 px-2 uppercase text-[10px] text-[#64635D]">{t.detection_method}</td>
                          <td className="py-1.5 px-2 text-right font-bold">{t.risk_score.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Notes & Response history */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="font-mono-tech text-[10px] font-bold uppercase text-[#64635D] mb-2">
                    INVESTIGATION NOTES ({detail.notes.length})
                  </div>
                  <div className="space-y-2 max-h-44 overflow-y-auto mb-2">
                    {detail.notes.length === 0 ? (
                      <div className="text-[11px] font-mono-tech text-[#64635D] p-2 border border-dashed border-[#E5E4DD]">No notes recorded yet.</div>
                    ) : (
                      detail.notes.map((n) => (
                        <div key={n.id} className="p-2 border border-[#E5E4DD] bg-[#F8F7F4] text-xs">
                          <div className="flex justify-between font-mono-tech text-[9px] text-[#64635D]">
                            <span className="font-bold text-[#171716]">{n.author.toUpperCase()}</span>
                            <span>{formatDateTime(n.created_at)}</span>
                          </div>
                          <p className="mt-1">{n.content}</p>
                        </div>
                      ))
                    )}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (noteText.trim()) addNote.mutate(noteText.trim())
                    }}
                    className="flex gap-2"
                  >
                    <Input
                      placeholder="Add analyst note..."
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      className="flex-1 h-8"
                    />
                    <Button type="submit" variant="dark" size="sm" disabled={addNote.isPending || !noteText.trim()}>
                      <Send className="w-3 h-3" />
                    </Button>
                  </form>
                </div>

                <div>
                  <div className="font-mono-tech text-[10px] font-bold uppercase text-[#64635D] mb-2">
                    RESPONSE HISTORY ({detail.responses.length})
                  </div>
                  <div className="space-y-2 max-h-52 overflow-y-auto">
                    {detail.responses.length === 0 ? (
                      <div className="text-[11px] font-mono-tech text-[#64635D] p-2 border border-dashed border-[#E5E4DD]">No containment actions recorded for this incident.</div>
                    ) : (
                      detail.responses.map((r) => (
                        <div key={r.id} className="p-2 border border-[#D7D6CF] bg-[#F2DC00]/15 font-mono-tech text-[10px]">
                          <div className="flex justify-between font-bold">
                            <span>{r.action_type.toUpperCase()}</span>
                            <span>{r.status.toUpperCase()}</span>
                          </div>
                          <div className="mt-0.5 text-[#64635D]">{r.target_ip} // Risk {r.risk_before} → {r.risk_after}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}
