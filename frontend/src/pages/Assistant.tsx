import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Bot, Send } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { Badge, Button, Input, Panel, PanelHeader, SectionHeader } from '@/components/ui/primitives'

interface AssistantResp {
  answer: string
  engine: string
  intent: string
  evidence: Array<Record<string, unknown>>
  suggested_questions: string[]
  timestamp: string
}

interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  engine?: string
  intent?: string
  evidence?: Array<Record<string, unknown>>
}

const PROMPTS = [
  'What are the current critical threats?',
  'Which device has the highest risk?',
  'Why was this device flagged?',
  'Summarize the latest incidents.',
  'Which devices communicated with the suspicious device?',
  'What happens if I isolate the highest risk device?',
  'Generate a security summary.',
]

export default function Assistant() {
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      engine: 'rule_grounded',
      intent: 'ready',
      text: 'DOOMSDAY Security Assistant online. Every answer is retrieved directly from PostgreSQL telemetry, threat detections, and incident logs. No external API key required.',
    },
  ])

  const askMut = useMutation({
    mutationFn: (query: string) =>
      apiFetch<AssistantResp>('/api/assistant/query', {
        method: 'POST',
        body: JSON.stringify({ query }),
      }),
    onSuccess: (res) => {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: res.answer, engine: res.engine, intent: res.intent, evidence: res.evidence },
      ])
    },
    onError: (err: Error) => {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: `Query error: ${err.message}`, intent: 'error' },
      ])
    },
  })

  const submitQuery = (q: string) => {
    const trimmed = q.trim()
    if (!trimmed) return
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }])
    setInput('')
    askMut.mutate(trimmed)
  }

  return (
    <div className="max-w-[1400px] mx-auto space-y-5">
      <SectionHeader
        index="08"
        title="AI Security Assistant"
        subtitle="Evidence-grounded analyst assistant. Never fabricates IPs, threats, or model metrics — optionally upgrades prose when OPENAI_API_KEY is set."
      />

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Suggested Prompts */}
        <Panel>
          <PanelHeader index="Q" title="Quick Queries" dark />
          <div className="p-3 space-y-2">
            {PROMPTS.map((q) => (
              <button
                key={q}
                onClick={() => submitQuery(q)}
                disabled={askMut.isPending}
                className="w-full text-left p-2.5 border border-[#CEDDF2] bg-[#E2EAF5] hover:bg-[#1657D7] text-xs font-medium cursor-pointer transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        </Panel>

        {/* Conversation Console */}
        <Panel className="lg:col-span-3 flex flex-col h-[580px]">
          <PanelHeader index="AI" title="Verified Telemetry Console" subtitle="Evidence cards attached to every response" />
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#E2EAF5]">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] p-3.5 border border-[#CEDDF2] ${
                    m.role === 'user' ? 'bg-[#0F254A] text-white' : 'bg-white text-[#0F254A]'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1 font-mono-tech text-[9px] uppercase">
                    {m.role === 'assistant' && <Bot className="w-3 h-3" />}
                    <span className="font-bold">{m.role === 'user' ? 'ANALYST' : 'DOOMSDAY ASSISTANT'}</span>
                    {m.engine && (
                      <Badge className="bg-[#DBECFE] text-[#1657D7] border-[#B7D7FE] py-0 text-[8px]">
                        {m.engine.toUpperCase()}
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs whitespace-pre-line leading-relaxed">{m.text}</div>
                  {m.evidence && m.evidence.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-[#CEDDF2] space-y-1">
                      <div className="font-mono-tech text-[9px] font-bold text-[#3E5775]">
                        VERIFIED EVIDENCE ({m.evidence.length})
                      </div>
                      <pre className="p-2 bg-[#E2EAF5] border border-[#CEDDF2] font-mono-tech text-[10px] overflow-x-auto max-h-40">
                        {JSON.stringify(m.evidence, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {askMut.isPending && (
              <div className="font-mono-tech text-xs text-[#3E5775]">Querying backend evidence...</div>
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              submitQuery(input)
            }}
            className="p-3 bg-white border-t border-[#CEDDF2] flex gap-2"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask e.g. 'Why was 10.0.1.66 flagged?'"
              className="flex-1"
            />
            <Button type="submit" variant="default" disabled={askMut.isPending || !input.trim()}>
              <Send className="w-3.5 h-3.5" /> Query
            </Button>
          </form>
        </Panel>
      </div>
    </div>
  )
}
