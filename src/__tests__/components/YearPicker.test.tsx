import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import YearPicker, { getMissingPastYear } from '@/components/allotment/YearPicker'

function setup(years: number[], selectedYear = years[0]) {
  const handlers = { onSelect: vi.fn(), onCreate: vi.fn(), onDelete: vi.fn() }
  render(<YearPicker years={years} selectedYear={selectedYear} calendarYear={2026} {...handlers} />)
  return handlers
}

describe('YearPicker', () => {
  it('offers next year outside the scrolling year list', () => {
    const { onCreate } = setup([2026, 2025, 2024, 2023])
    const plan = screen.getByRole('button', { name: 'Plan 2027' })
    expect(screen.getByRole('group', { name: 'Season' })).not.toContainElement(plan)
    fireEvent.click(plan)
    expect(onCreate).toHaveBeenCalledWith(2027)
  })

  it('stops offering next year once it exists, rather than the year after', () => {
    setup([2027, 2026], 2027)
    expect(screen.queryByRole('button', { name: /^Plan/ })).toBeNull()
  })

  it('deletes only the selected year, and never the last one', () => {
    const { onDelete } = setup([2027, 2026], 2027)
    fireEvent.click(screen.getByRole('button', { name: 'Delete 2027' }))
    expect(onDelete).toHaveBeenCalledWith(2027)
  })

  it('hides delete when there is a single year', () => {
    setup([2026])
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull()
  })

  it('fills holes in past years before going further back', () => {
    expect(getMissingPastYear([2026, 2024], 2026)).toBe(2025)
    expect(getMissingPastYear([2026, 2025], 2026)).toBe(2024)
  })
})
