import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as Dialog from '@radix-ui/react-dialog'
import {
  Activity,
  ArrowRight,
  Bot,
  Cpu,
  FlaskConical,
  HelpCircle,
  LayoutDashboard,
  Network,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Siren,
  X,
} from 'lucide-react'
import { Badge, Button, Input } from '@/components/ui/primitives'

interface HelpGuideModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDismissRemember: (dontAutoShow: boolean) => void
}

const FEATURES = [
  {
    num: '01',
    title: 'Overview',
    to: '/',
    icon: LayoutDashboard,
    where: 'Command Center Home',
    brief: 'Real-time security score, critical incidents, traffic volume, risk breakdown, and a one-click demo attack trigger.',
    tag: 'START HERE',
  },
  {
    num: '02',
    title: 'Monitoring',
    to: '/monitoring',
    icon: Activity,
    where: 'Packet Stream',
    brief: 'Start/stop Scapy live capture or Simulation Mode. Filter virtualized packet metadata by IP, port, protocol, or suspicious flag.',
    tag: 'COLLECT',
  },
  {
    num: '03',
    title: 'Network Map',
    to: '/network-map',
    icon: Network,
    where: 'Interactive Topology',
    brief: 'Visual graph of hosts and attack edges. Click any node to inspect traffic, peer links, and isolate or release devices.',
    tag: 'VISUALIZE',
  },
  {
    num: '04',
    title: 'Threat Intel',
    to: '/threats',
    icon: ShieldAlert,
    where: 'Detection Ledger + XAI',
    brief: 'Every flagged event with triggered rules, Isolation Forest anomaly score, Random Forest probabilities, and CSV export.',
    tag: 'EXPLAIN',
  },
  {
    num: '05',
    title: 'Incidents',
    to: '/incidents',
    icon: Siren,
    where: 'Triage Workspace',
    brief: 'Related threats grouped into incidents. Update status, persist analyst notes, isolate source IPs, and download reports.',
    tag: 'INVESTIGATE',
  },
  {
    num: '06',
    title: 'Response Center',
    to: '/response',
    icon: ShieldCheck,
    where: 'Containment & Audit',
    brief: 'Prioritized recommendations, simulated IP blocking/isolation, live-mode safety guard, and before-vs-after risk drops.',
    tag: 'CONTAIN',
  },
  {
    num: '07',
    title: 'Simulation Lab',
    to: '/simulation',
    icon: FlaskConical,
    where: 'Digital Twin',
    brief: '12-host virtual subnet. Add/remove devices, launch controlled attacks, and run NetworkX What-If impact comparisons.',
    tag: 'EXPERIMENT',
  },
  {
    num: '08',
    title: 'AI Assistant',
    to: '/assistant',
    icon: Bot,
    where: 'Evidence-Grounded Q&A',
    brief: 'Ask plain-English questions about live threats, risky hosts, and containment impact. Backed strictly by real DB records.',
    tag: 'ASK',
  },
  {
    num: '09',
    title: 'Model Analytics',
    to: '/models',
    icon: Cpu,
    where: 'ML Evaluation',
    brief: 'Inspect real accuracy, precision, recall, F1, false-positive rate, latency, confusion matrices, and retrain models.',
    tag: 'EVALUATE',
  },
  {
    num: '10',
    title: 'Settings',
    to: '/settings',
    icon: Settings,
    where: 'Rules & System Audit',
    brief: 'Tune detection rule thresholds or toggle rules live without restarting. View runtime config and audit trail.',
    tag: 'CONFIGURE',
  },
]

const FAQS = [
  {
    q: 'How is Live Mode different from Simulation Mode?',
    a: 'Both send metadata into the exact same detection pipeline and database. Live Mode captures packet headers on your NIC with Scapy (payloads are never stored). Simulation Mode generates controlled traffic across a 12-host virtual subnet so everything works anywhere with zero drivers.',
  },
  {
    q: 'Will DOOMSDAY automatically block my real devices?',
    a: 'No. Live network mode is strictly recommendation-only by default. Automated isolation and IP blocking only execute inside Simulation Mode unless explicitly authorized.',
  },
  {
    q: 'How is the 0–100 Risk Score calculated?',
    a: 'The Detection Fusion Engine combines three signals: configurable Rule hits (R-001–R-006), Isolation Forest unsupervised anomaly score, and Random Forest attack classification confidence, plus a repeat-offender bonus.',
  },
  {
    q: 'Does the AI Assistant require a paid API key?',
    a: 'No. It runs a built-in evidence-grounded query engine directly against PostgreSQL. Setting OPENAI_API_KEY is completely optional for richer natural-language phrasing.',
  },
  {
    q: 'Where do the ML accuracy numbers come from?',
    a: 'All metrics on Model Analytics are measured on a 25% stratified holdout split. When no external CIC-IDS CSV is placed in backend/data/, it trains on a clearly labeled local benchmark dataset.',
  },
]

export function HelpGuideModal({ open, onOpenChange, onDismissRemember }: HelpGuideModalProps) {
  const navigate = useNavigate()
  const [tab, setTab] = useState<'quickstart' | 'features' | 'faq'>('quickstart')
  const [search, setSearch] = useState('')
  const [dontShowAgain, setDontShowAgain] = useState(false)

  const filteredFeatures = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return FEATURES
    return FEATURES.filter(
      (f) =>
        f.title.toLowerCase().includes(q) ||
        f.brief.toLowerCase().includes(q) ||
        f.tag.toLowerCase().includes(q) ||
        f.where.toLowerCase().includes(q) ||
        f.num.includes(q)
    )
  }, [search])

  const jumpTo = (to: string) => {
    onDismissRemember(dontShowAgain)
    onOpenChange(false)
    navigate(to)
  }

  const handleClose = () => {
    onDismissRemember(dontShowAgain)
    onOpenChange(false)
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onDismissRemember(dontShowAgain)
        onOpenChange(next)
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#0A1A36]/75" />
        <Dialog.Content
          aria-describedby="doomsday-help-desc"
          className="fixed left-1/2 top-1/2 z-50 w-[94vw] max-w-[920px] max-h-[88vh] -translate-x-1/2 -translate-y-1/2 bg-[#E2EAF5] border border-[#ACBED2] flex flex-col focus:outline-none"
        >
          {/* Modal Header */}
          <div className="bg-[#0F254A] text-white px-5 py-3.5 border-b border-[#1E3B69] flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 bg-[#1657D7] text-white flex items-center justify-center shrink-0">
                <HelpCircle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-mono-tech text-[10px] text-[#B7D7FE] tracking-widest uppercase">
                  DOOMSDAY // FIELD GUIDE
                </div>
                <Dialog.Title className="font-display font-bold text-lg uppercase leading-tight truncate">
                  How This Platform Works
                </Dialog.Title>
              </div>
            </div>
            <button
              onClick={handleClose}
              aria-label="Close help guide"
              className="h-8 w-8 border border-[#3E5775] text-[#CEDDF2] hover:bg-[#1657D7] hover:text-white hover:border-[#1657D7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B7D7FE] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <Dialog.Description id="doomsday-help-desc" className="sr-only">
            Quick overview of how DOOMSDAY works, a compact directory of all 10 features, and frequently asked questions.
          </Dialog.Description>

          {/* Industrial Tab Strip — crisp underline instead of full neon bar */}
          <div className="flex border-b border-[#CEDDF2] bg-white shrink-0">
            {[
              { id: 'quickstart' as const, num: '01', label: 'How It Works' },
              { id: 'features' as const, num: '02', label: 'Feature Map (10)' },
              { id: 'faq' as const, num: '03', label: 'Modes & FAQ' },
            ].map((t) => {
              const active = tab === t.id
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`flex-1 py-2.5 px-3 font-mono-tech text-[11px] font-bold uppercase tracking-wider border-r border-[#CEDDF2] last:border-r-0 border-b-[3px] flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#DBECFE]/40 text-[#0F254A] border-b-[#1657D7]'
                      : 'bg-white text-[#3E5775] border-b-transparent hover:bg-[#E2EAF5] hover:text-[#0F254A]'
                  }`}
                >
                  <span className={active ? 'text-[#1657D7]' : 'opacity-60'}>{t.num}</span>
                  <span className="truncate">{t.label}</span>
                </button>
              )
            })}
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-5">
            {tab === 'quickstart' && (
              <div className="space-y-5">
                {/* 3-stage pipeline summary */}
                <div>
                  <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#3E5775] mb-2">
                    CORE PIPELINE — 3 STAGES
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {[
                      {
                        step: 'STAGE 01',
                        title: 'See the Threat',
                        body: 'Capture real packet headers via Scapy (Live Mode) or generate controlled subnet traffic in Simulation Lab.',
                        accent: 'bg-white',
                      },
                      {
                        step: 'STAGE 02',
                        title: 'Understand the Attack',
                        body: 'Every flow runs through 3 detectors: Rule Engine, Isolation Forest, and Random Forest — fused into a 0–100 Risk Score.',
                        accent: 'bg-[#1657D7]/35',
                      },
                      {
                        step: 'STAGE 03',
                        title: 'Contain the Damage',
                        body: 'Correlated incidents open automatically. Inspect evidence, ask the AI Assistant, and simulate isolation with full audit logs.',
                        accent: 'bg-[#0F254A] text-white',
                      },
                    ].map((s) => (
                      <div key={s.step} className={`p-3.5 border border-[#CEDDF2] ${s.accent}`}>
                        <div className={`font-mono-tech text-[10px] font-bold ${s.accent.includes('bg-[#0F254A]') ? 'text-[#1657D7]' : 'text-[#3E5775]'}`}>
                          {s.step}
                        </div>
                        <div className="font-display font-bold text-base uppercase mt-1">{s.title}</div>
                        <p className={`text-xs mt-1 leading-relaxed ${s.accent.includes('bg-[#0F254A]') ? 'text-[#E3EEFF]' : 'text-[#3E5775]'}`}>
                          {s.body}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Guided 60-second demo */}
                <div className="border border-[#ACBED2] bg-white">
                  <div className="px-3.5 py-2 bg-[#E2EAF5] border-b border-[#CEDDF2] flex items-center justify-between">
                    <span className="font-display font-bold text-xs uppercase tracking-wider">
                      Try It in 60 Seconds — “The Compromised Device”
                    </span>
                    <Badge className="bg-[#DBECFE] text-[#1657D7] border-[#B7D7FE]">GUIDED</Badge>
                  </div>
                  <div className="divide-y divide-[#E2EAF5]">
                    {[
                      { n: '1', text: 'Trigger a controlled port scan from Simulation Lab (or Overview → Trigger Demo Attack).', to: '/simulation', cta: 'Simulation Lab' },
                      { n: '2', text: 'See why it was flagged (Rules + Isolation Forest + Random Forest) in Threat Intel.', to: '/threats', cta: 'Threat Intel' },
                      { n: '3', text: 'Ask the AI Assistant: "Why was this device flagged?" for DB-backed evidence.', to: '/assistant', cta: 'AI Assistant' },
                      { n: '4', text: 'Inspect the red attack path and click Isolate Device in Network Map or Response Center.', to: '/network-map', cta: 'Network Map' },
                    ].map((row) => (
                      <div key={row.n} className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 text-xs">
                          <span className="w-5 h-5 bg-[#0F254A] text-[#B7D7FE] font-mono-tech text-[10px] font-bold flex items-center justify-center shrink-0">
                            {row.n}
                          </span>
                          <span>{row.text}</span>
                        </div>
                        <Button variant="outline" size="sm" onClick={() => jumpTo(row.to)} className="shrink-0">
                          {row.cta} <ArrowRight className="w-3 h-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'features' && (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#3E5775] absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    placeholder="Filter features (e.g. topology, ML, rules, simulate, isolate)..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-9 h-9"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {filteredFeatures.map((f) => {
                    const Icon = f.icon
                    return (
                      <div key={f.num} className="p-3 bg-white border border-[#CEDDF2] flex flex-col justify-between hover:bg-[#1657D7]/10 transition-colors">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono-tech text-[10px] font-bold bg-[#0F254A] text-[#B7D7FE] px-1.5 py-0.5">
                                {f.num}
                              </span>
                              <Icon className="w-3.5 h-3.5 text-[#0F254A]" />
                              <span className="font-display font-bold text-sm uppercase">{f.title}</span>
                            </div>
                            <Badge className="bg-[#E2EAF5] text-[#3E5775] border-[#CEDDF2] text-[9px]">{f.tag}</Badge>
                          </div>
                          <div className="font-mono-tech text-[9px] text-[#3E5775] uppercase mt-1">{f.where}</div>
                          <p className="text-[11px] text-[#0F254A] mt-1 leading-relaxed">{f.brief}</p>
                        </div>
                        <button
                          onClick={() => jumpTo(f.to)}
                          className="mt-2.5 pt-2 border-t border-[#CEDDF2] font-mono-tech text-[10px] font-bold uppercase text-[#0F254A] hover:underline flex items-center gap-1 cursor-pointer w-fit"
                        >
                          Open {f.title} <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {tab === 'faq' && (
              <div className="space-y-2.5">
                {FAQS.map((item, idx) => (
                  <div key={idx} className="p-3.5 bg-white border border-[#CEDDF2]">
                    <div className="flex items-start gap-2.5">
                      <span className="font-mono-tech text-[10px] font-bold bg-[#1657D7] text-white border border-[#CEDDF2] px-1.5 py-0.5 shrink-0 mt-0.5">
                        Q{idx + 1}
                      </span>
                      <div>
                        <div className="font-display font-bold text-sm text-[#0F254A]">{item.q}</div>
                        <p className="text-xs text-[#3E5775] mt-1 leading-relaxed">{item.a}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer Bar */}
          <div className="px-5 py-3 bg-white border-t border-[#CEDDF2] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <label className="flex items-center gap-2 font-mono-tech text-[11px] text-[#3E5775] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
                className="accent-[#1657D7] w-3.5 h-3.5"
              />
              <span>Don&apos;t show automatically on next visit</span>
            </label>
            <div className="flex items-center gap-2 justify-end">
              <span className="hidden md:inline font-mono-tech text-[10px] text-[#3E5775]">
                Reopen anytime via <strong className="text-[#0F254A]">? GUIDE</strong> in header
              </span>
              <Button variant="default" size="sm" onClick={handleClose}>
                Got It — Enter SOC
              </Button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
