import { describe, it, expect } from 'vitest'
import { findSection, isPageActive, NAV_SECTIONS } from '@/config/navigation'

describe('navigation', () => {
  it('lists every page once and lands each section on its first page', () => {
    const hrefs = NAV_SECTIONS.flatMap(s => s.pages.map(p => p.href))
    expect(new Set(hrefs).size).toBe(hrefs.length)
    for (const section of NAV_SECTIONS) expect(section.href).toBe(section.pages[0].href)
  })

  it('matches sub-pages without treating every page as Today', () => {
    expect(findSection('/')?.label).toBe('Today')
    expect(findSection('/plants/kale')?.label).toBe('Guide')
    expect(findSection('/log/import')?.label).toBe('Log')
    expect(findSection('/settings')).toBeUndefined()
    expect(isPageActive('/', '/seeds')).toBe(false)
    expect(isPageActive('/log', '/logout')).toBe(false)
  })
})
