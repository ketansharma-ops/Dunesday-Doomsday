import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getWsUrl } from '@/lib/api'
import { useAppStore } from '@/store/useAppStore'

/**
 * Connects to backend WebSocket stream and batches React Query invalidations
 * so rapid packet bursts never thrash the DOM.
 */
export function useLiveStream() {
  const queryClient = useQueryClient()
  const setWsConnected = useAppStore((s) => s.setWsConnected)
  const pushNotification = useAppStore((s) => s.pushNotification)
  const pendingRef = useRef<Set<string>>(new Set())
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    let ws: WebSocket | null = null
    let closed = false
    let reconnectTimer: number | null = null

    const scheduleFlush = () => {
      if (timerRef.current !== null) return
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        if (useAppStore.getState().displayPaused) {
          pendingRef.current.clear()
          return
        }
        const keys = Array.from(pendingRef.current)
        pendingRef.current.clear()
        for (const k of keys) {
          queryClient.invalidateQueries({ queryKey: [k] })
        }
      }, 650)
    }

    const connect = () => {
      if (closed) return
      try {
        ws = new WebSocket(getWsUrl())
      } catch {
        reconnectTimer = window.setTimeout(connect, 4000)
        return
      }

      ws.onopen = () => {
        setWsConnected(true)
      }

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)
          const list = msg.type === 'batch' && Array.isArray(msg.messages) ? msg.messages : [msg]
          for (const item of list) {
            if (item.type === 'events') {
              pendingRef.current.add('events')
              pendingRef.current.add('analytics')
              pendingRef.current.add('devices')
            } else if (item.type === 'threats') {
              pendingRef.current.add('threats')
              pendingRef.current.add('analytics')
              pendingRef.current.add('devices')
              pendingRef.current.add('topology')
              const arr = Array.isArray(item.data) ? item.data : []
              if (arr.length > 0) {
                const top = arr[0]
                pushNotification({
                  type: 'threat',
                  title: `${top.threat_category} (${String(top.severity).toUpperCase()})`,
                  detail: `${top.src_ip} → ${top.dst_ip} | Risk ${top.risk_score}`,
                  severity: top.severity,
                })
              }
            } else if (item.type === 'incidents' || item.type === 'incident_update') {
              pendingRef.current.add('incidents')
              pendingRef.current.add('analytics')
              if (item.type === 'incidents' && Array.isArray(item.data) && item.data[0]) {
                pushNotification({
                  type: 'incident',
                  title: `Incident ${item.data[0].incident_uid}`,
                  detail: item.data[0].title,
                  severity: item.data[0].severity,
                })
              }
            } else if (item.type === 'response_action') {
              pendingRef.current.add('responses')
              pendingRef.current.add('devices')
              pendingRef.current.add('topology')
              pendingRef.current.add('incidents')
              pendingRef.current.add('analytics')
              if (item.data?.target_ip) {
                pushNotification({
                  type: 'response',
                  title: `Containment: ${item.data.target_ip}`,
                  detail: `Risk ${item.data.risk_before} → ${item.data.risk_after}`,
                })
              }
            } else if (item.type === 'simulation_status' || item.type === 'simulation_reset' || item.type === 'scenario_complete') {
              pendingRef.current.add('simulation')
              pendingRef.current.add('topology')
              pendingRef.current.add('analytics')
              pendingRef.current.add('devices')
              pendingRef.current.add('threats')
              pendingRef.current.add('incidents')
              pendingRef.current.add('events')
            } else if (item.type === 'monitoring_status') {
              pendingRef.current.add('system')
              pendingRef.current.add('monitoring')
            }
          }
          if (pendingRef.current.size > 0) scheduleFlush()
        } catch {
          // ignore malformed frame
        }
      }

      ws.onclose = () => {
        setWsConnected(false)
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 3500)
        }
      }
      ws.onerror = () => {
        ws?.close()
      }
    }

    connect()
    return () => {
      closed = true
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      ws?.close()
      setWsConnected(false)
    }
  }, [queryClient, setWsConnected, pushNotification])
}
