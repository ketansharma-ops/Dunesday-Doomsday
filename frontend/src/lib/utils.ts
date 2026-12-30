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
      return { bg: 'bg-[#FEE4E2]', text: 'text-[#912018]', border: 'border-[#FDA29B]', label: 'CRITICAL' }
    case 'high':
      return { bg: 'bg-[#FEF0E6]', text: 'text-[#9A3412]', border: 'border-[#FDBA74]', label: 'HIGH' }
    case 'medium':
      return { bg: 'bg-[#FEF0C7]', text: 'text-[#854D0E]', border: 'border-[#FCD34D]', label: 'MEDIUM' }
    case 'low':
      return { bg: 'bg-[#DBECFE]', text: 'text-[#1657D7]', border: 'border-[#B7D7FE]', label: 'LOW' }
    case 'isolated':
      return { bg: 'bg-[#0F254A]', text: 'text-[#B7D7FE]', border: 'border-[#1657D7]', label: 'ISOLATED' }
    case 'healthy':
    case 'nominal':
    case 'contained':
    case 'resolved':
      return { bg: 'bg-[#ECFDF3]', text: 'text-[#065F46]', border: 'border-[#86EFAC]', label: (sev || 'NORMAL').toUpperCase() }
    default:
      return { bg: 'bg-[#E2EAF5]', text: 'text-[#3E5775]', border: 'border-[#ACBED2]', label: (sev || 'NORMAL').toUpperCase() }
  }
}
