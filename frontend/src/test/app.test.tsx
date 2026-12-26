import { describe, expect, it } from 'vitest'
import { formatBytes, severityStyle } from '@/lib/utils'

describe('DOOMSDAY frontend utilities', () => {
  it('formats byte counts cleanly', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(1048576)).toBe('1.0 MB')
  })

  it('maps severity tokens deterministically', () => {
    expect(severityStyle('critical').label).toBe('CRITICAL')
    expect(severityStyle('isolated').bg).toContain('#171717')
    expect(severityStyle('low').bg).toContain('#FFF700')
    expect(severityStyle('normal').label).toBe('NORMAL')
  })
})
