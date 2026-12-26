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
      return { bg: 'bg-[#2C1219]', text: 'text-[#FDA4AF]', border: 'border-[#6A2232]', label: 'CRITICAL' }
    case 'high':
      return { bg: 'bg-[#2B1B11]', text: 'text-[#FDBA74]', border: 'border-[#6B3A1D]', label: 'HIGH' }
    case 'medium':
      return { bg: 'bg-[#292110]', text: 'text-[#FCD34D]', border: 'border-[#634B16]', label: 'MEDIUM' }
    case 'low':
      return { bg: 'bg-[#0E2C36]', text: 'text-[#67E8F9]', border: 'border-[#1B5364]', label: 'LOW' }
    case 'isolated':
      return { bg: 'bg-[#0E2C36]', text: 'text-[#22D3EE]', border: 'border-[#22D3EE]/60', label: 'ISOLATED' }
    case 'healthy':
    case 'nominal':
    case 'contained':
    case 'resolved':
      return { bg: 'bg-[#0D2820]', text: 'text-[#6EE7B7]', border: 'border-[#1D5A47]', label: (sev || 'NORMAL').toUpperCase() }
    default:
      return { bg: 'bg-[#182030]', text: 'text-[#97A4B9]', border: 'border-[#31405A]', label: (sev || 'NORMAL').toUpperCase() }
  }
}
