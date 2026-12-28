import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useTodayData } from '@/hooks/useTodayData'
import { SEASONAL_PHASES } from '@/lib/seasons'

// Mock useAllotment hook
vi.mock('@/hooks/useAllotment', () => ({
  useAllotment: vi.fn()
}))

// Mock task-generator
vi.mock('@/lib/task-generator', () => ({
  generateTasksForMonth: vi.fn().mockReturnValue([])
}))

import { useAllotment } from '@/hooks/useAllotment'
import { generateTasksForMonth, type GeneratedTask } from '@/lib/task-generator'

const mockUseAllotment = useAllotment as ReturnType<typeof vi.fn>

describe('useTodayData', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    // Set a fixed date for consistent tests (July = month 7)
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2025, 6, 15)) // July 15, 2025
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const defaultMock = {
    data: null,
    currentSeason: null,
    isLoading: false,
    getCustomTasks: () => [],
    addCustomTask: vi.fn(),
    toggleCustomTask: vi.fn(),
    updateCustomTask: vi.fn(),
    removeCustomTask: vi.fn(),
    getTasksForMonth: () => [],
    getAllAreas: () => [],
  }

  it('should return current month based on system date', () => {
    mockUseAllotment.mockReturnValue(defaultMock)

    const { result } = renderHook(() => useTodayData())

    expect(result.current.currentMonth).toBe(7) // July
  })

  it('moves on to the new month and year while the page stays open', () => {
    vi.setSystemTime(new Date(2025, 11, 31, 22))
    mockUseAllotment.mockReturnValue({ ...defaultMock, getTasksForMonth: () => [], getAllAreas: () => [], data: { meta: {}, seasons: [], varieties: [] } })
    vi.mocked(generateTasksForMonth).mockReturnValue([{ id: 't1' }] as GeneratedTask[])
    const { result, rerender } = renderHook(() => useTodayData())
    act(() => result.current.onDismissTask('t1'))
    expect(result.current.dismissedTasks).toHaveLength(1)

    vi.setSystemTime(new Date(2026, 0, 1, 9))
    rerender()
    expect(result.current.currentMonth).toBe(1)
    expect(result.current.currentYear).toBe(2026)
    expect(result.current.dismissedTasks).toHaveLength(0)
    vi.mocked(generateTasksForMonth).mockReturnValue([])
  })

  it('should return correct seasonal phase for current month', () => {
    mockUseAllotment.mockReturnValue(defaultMock)

    const { result } = renderHook(() => useTodayData())

    // July is month index 6 (0-indexed)
    expect(result.current.seasonalPhase).toEqual(SEASONAL_PHASES[6])
    expect(result.current.seasonalPhase.name).toBe('Midsummer')
  })

  it('should return maintenance tasks for current month', () => {
    const mockTasks = [
      { id: '1', plantingId: 'apple', type: 'prune' as const, month: 7, description: 'Summer prune' }
    ]

    mockUseAllotment.mockReturnValue({
      ...defaultMock,
      data: { layout: { areas: [] } },
      currentSeason: { areas: [] },
      getTasksForMonth: vi.fn().mockReturnValue(mockTasks),
    })

    const { result } = renderHook(() => useTodayData())

    expect(result.current.maintenanceTasks).toEqual(mockTasks)
  })

  it('should return isLoading state from useAllotment', () => {
    mockUseAllotment.mockReturnValue({
      ...defaultMock,
      isLoading: true,
    })

    const { result } = renderHook(() => useTodayData())

    expect(result.current.isLoading).toBe(true)
  })
})
