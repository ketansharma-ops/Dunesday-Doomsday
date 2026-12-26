import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { formatDateTime } from '@/lib/utils'
import { EChartBox } from '@/components/charts/EChartBox'
import { Badge, Button, EmptyState, Panel, PanelHeader, SectionHeader } from '@/components/ui/primitives'
import type { ModelMeta } from '@/types/api'
import type { EChartsOption } from 'echarts'

function ConfusionHeatmap({ cm }: { cm: { labels: string[]; matrix: number[][] } }) {
  const option = useMemo<EChartsOption>(() => {
    const data: Array<[number, number, number]> = []
    let maxVal = 1
    cm.matrix.forEach((row, r) => {
      row.forEach((val, c) => {
        data.push([c, r, val])
        if (val > maxVal) maxVal = val
      })
    })
    return {
      animation: false,
      grid: { top: 20, right: 20, bottom: 52, left: 108 },
      tooltip: {
        position: 'top',
        backgroundColor: '#0D1119',
        textStyle: { color: '#fff', fontFamily: 'IBM Plex Mono', fontSize: 11 },
        formatter: (p: unknown) => {
          const item = p as { data: [number, number, number] }
          return `Actual: ${cm.labels[item.data[1]]}<br/>Pred: ${cm.labels[item.data[0]]}<br/>Count: ${item.data[2]}`
        },
      },
      xAxis: {
        type: 'category',
        data: cm.labels,
        axisLabel: { fontFamily: 'IBM Plex Mono', fontSize: 9, rotate: 20, color: '#E8EDF5' },
      },
      yAxis: {
        type: 'category',
        data: cm.labels,
        axisLabel: { fontFamily: 'IBM Plex Mono', fontSize: 9, color: '#E8EDF5' },
      },
      visualMap: {
        min: 0,
        max: maxVal,
        show: false,
        inRange: { color: ['#121824', '#0E4A5C', '#22D3EE'] },
      },
      series: [
        {
          type: 'heatmap',
          data,
          label: { show: true, fontFamily: 'IBM Plex Mono', fontSize: 10, fontWeight: 'bold', color: '#E8EDF5' },
          itemStyle: { borderColor: '#232E42', borderWidth: 1 },
        },
      ],
    }
  }, [cm])

  return <EChartBox option={option} height={260} />
}

export default function ModelAnalytics() {
  const queryClient = useQueryClient()
  const [msg, setMsg] = useState<string | null>(null)

  const { data: models } = useQuery<ModelMeta[]>({
    queryKey: ['models'],
    queryFn: () => apiFetch<ModelMeta[]>('/api/models'),
  })

  const trainMut = useMutation({
    mutationFn: () =>
      apiFetch<{ dataset_name: string; dataset_samples: number; random_forest_f1: number; isolation_forest_f1: number }>('/api/models/train', {
        method: 'POST',
        body: JSON.stringify({ sample_count: 2400 }),
      }),
    onSuccess: (res) => {
      setMsg(`Retrained on ${res.dataset_name} (${res.dataset_samples} flows). RF F1: ${res.random_forest_f1} | IF F1: ${res.isolation_forest_f1}`)
      queryClient.invalidateQueries({ queryKey: ['models'] })
      queryClient.invalidateQueries({ queryKey: ['system'] })
    },
    onError: (err: Error) => setMsg(`Training failed: ${err.message}`),
  })

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <SectionHeader
        index="09"
        title="Model Analytics"
        subtitle="Real measured evaluation metrics persisted from Scikit-learn holdout splits. Dataset provenance is explicitly labeled."
        actions={
          <Button variant="default" size="sm" onClick={() => trainMut.mutate()} disabled={trainMut.isPending}>
            <Play className="w-3.5 h-3.5" /> {trainMut.isPending ? 'Training...' : 'Retrain Models'}
          </Button>
        }
      />

      {msg && (
        <div className="p-3 bg-[#0E2C36] border border-[#1B5364] text-[#67E8F9] font-mono-tech text-xs font-bold">{msg}</div>
      )}

      {!models?.length ? (
        <EmptyState title="No models registered" description="Trigger retraining to initialize Random Forest and Isolation Forest." />
      ) : (
        <div className="space-y-5">
          {models.map((m) => {
            const met = m.latest_metric
            return (
              <Panel key={m.id}>
                <PanelHeader
                  index={m.model_key === 'random_forest' ? 'RF' : 'IF'}
                  title={m.model_name}
                  subtitle={`${m.model_type} // Dataset: ${m.dataset_name || 'untrained'} (${m.dataset_samples || 0} rows)`}
                  dark
                  right={
                    <Badge className={m.status === 'trained' ? 'bg-[#22D3EE] text-[#090C12] border-[#22D3EE]' : 'bg-[#97A4B9] text-white border-white'}>
                      {m.status.toUpperCase()}
                    </Badge>
                  }
                />
                {!met ? (
                  <div className="p-5 font-mono-tech text-xs text-[#97A4B9]">Model not yet evaluated. Click Retrain Models.</div>
                ) : (
                  <div className="p-4 space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5 font-mono-tech">
                      {[
                        { l: 'ACCURACY', v: met.accuracy !== null ? `${(met.accuracy * 100).toFixed(2)}%` : '—' },
                        { l: 'PRECISION', v: met.precision !== null ? `${(met.precision * 100).toFixed(2)}%` : '—' },
                        { l: 'RECALL', v: met.recall !== null ? `${(met.recall * 100).toFixed(2)}%` : '—' },
                        { l: 'F1-SCORE', v: met.f1_score !== null ? `${(met.f1_score * 100).toFixed(2)}%` : '—' },
                        { l: 'FALSE POS RATE', v: met.false_positive_rate !== null ? `${(met.false_positive_rate * 100).toFixed(2)}%` : '—' },
                        { l: 'AVG LATENCY', v: met.avg_latency_ms !== null ? `${met.avg_latency_ms.toFixed(4)} ms` : '—' },
                      ].map((k) => (
                        <div key={k.l} className="p-2.5 border border-[#232E42] bg-[#182030]">
                          <div className="text-[9px] text-[#97A4B9] font-semibold">{k.l}</div>
                          <div className="font-display text-lg font-bold text-[#E8EDF5] mt-0.5">{k.v}</div>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {met.confusion_matrix && (
                        <div className="border border-[#232E42] p-3 bg-[#121824]">
                          <div className="font-mono-tech text-[10px] font-bold uppercase text-[#97A4B9] mb-1">
                            CONFUSION MATRIX (HOLDOUT SPLIT)
                          </div>
                          <ConfusionHeatmap cm={met.confusion_matrix} />
                        </div>
                      )}
                      <div className="border border-[#232E42] p-3 bg-[#121824] flex flex-col justify-between space-y-3">
                        <div>
                          <div className="font-mono-tech text-[10px] font-bold uppercase text-[#97A4B9] mb-2">
                            PREDICTION DISTRIBUTION
                          </div>
                          <div className="space-y-1.5 font-mono-tech text-[11px]">
                            {Object.entries(met.classification_dist || {}).map(([cls, count]) => (
                              <div key={cls} className="flex justify-between border-b border-[#232E42] py-1">
                                <span>{cls}</span>
                                <span className="font-bold">{count} flows</span>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="p-2.5 bg-[#182030] border border-[#232E42] font-mono-tech text-[10px] text-[#97A4B9]">
                          <div><strong>NOTES:</strong> {met.notes}</div>
                          <div className="mt-1"><strong>TRAINED:</strong> {formatDateTime(m.trained_at)} // <strong>FEATURES:</strong> {m.feature_names.length}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </Panel>
            )
          })}
        </div>
      )}
    </div>
  )
}
