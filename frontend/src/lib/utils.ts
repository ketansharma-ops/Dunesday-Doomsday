import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString([], {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
}

export function severityStyle(sev: string): { bg: string; text: string; border: string; label: string } {
  switch ((sev || '').toLowerCase()) {
    case 'critical':
      return { bg: 'bg-[#FBEAEA]', text: 'text-[#8F1D1D]', border: 'border-[#E2B4B4]', label: 'CRITICAL' }
    case 'high':
      return { bg: 'bg-[#FEF0E6]', text: 'text-[#9A3A06]', border: 'border-[#EFC6A8]', label: 'HIGH' }
    case 'medium':
      return { bg: 'bg-[#FCF4D9]', text: 'text-[#7D5300]', border: 'border-[#E6CE82]', label: 'MEDIUM' }
    case 'low':
      return { bg: 'bg-[#FAF5C2]', text: 'text-[#4D4500]', border: 'border-[#DCD276]', label: 'LOW' }
    case 'isolated':
      return { bg: 'bg-[#171716]', text: 'text-[#F2DC00]', border: 'border-[#171716]', label: 'ISOLATED' }
    case 'healthy':
    case 'nominal':
    case 'contained':
    case 'resolved':
      return { bg: 'bg-[#E9F4EE]', text: 'text-[#185835]', border: 'border-[#B5D7C4]', label: (sev || 'NORMAL').toUpperCase() }
    default:
      return { bg: 'bg-[#EFEFE9]', text: 'text-[#3F3F3B]', border: 'border-[#D1D0C8]', label: (sev || 'NORMAL').toUpperCase() }
  }
}
