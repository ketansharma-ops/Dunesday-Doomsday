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
      return { bg: 'bg-[#B91C1C]', text: 'text-white', border: 'border-[#B91C1C]', label: 'CRITICAL' }
    case 'high':
      return { bg: 'bg-[#C2410C]', text: 'text-white', border: 'border-[#C2410C]', label: 'HIGH' }
    case 'medium':
      return { bg: 'bg-[#B45309]', text: 'text-white', border: 'border-[#B45309]', label: 'MEDIUM' }
    case 'low':
      return { bg: 'bg-[#FFF700]', text: 'text-[#171717]', border: 'border-[#171717]', label: 'LOW' }
    case 'isolated':
      return { bg: 'bg-[#171717]', text: 'text-[#FFF700]', border: 'border-[#FFF700]', label: 'ISOLATED' }
    default:
      return { bg: 'bg-[#DDDDDA]', text: 'text-[#171717]', border: 'border-[#51514F]', label: (sev || 'NORMAL').toUpperCase() }
  }
}
