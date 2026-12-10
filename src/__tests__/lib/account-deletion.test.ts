import { describe, it, expect, vi, beforeEach } from 'vitest'

const clearYjsIndexedDb = vi.fn<() => Promise<void>>()
vi.mock('@/hooks/useYjsDoc', () => ({
  clearYjsIndexedDb: () => clearYjsIndexedDb(),
}))

const { clearLocalAllotmentData } = await import('@/lib/account-deletion')

describe('clearLocalAllotmentData', () => {
  beforeEach(() => {
    localStorage.clear()
    clearYjsIndexedDb.mockReset()
    clearYjsIndexedDb.mockResolvedValue(undefined)
  })

  it('removes the live data, every backup copy and the cloud-lineage flags', async () => {
    localStorage.setItem('allotment-unified-data', '{"live":true}')
    localStorage.setItem('allotment-unified-data-backup-v22', '{"backup":true}')
    localStorage.setItem('allotment-unified-data-pre-import-1765000000000', '{"backup":true}')
    localStorage.setItem('bwp-yjs-synced-user_123', '{"adoptedAt":"2026-06-01T00:00:00Z"}')

    await clearLocalAllotmentData()

    expect(localStorage.length).toBe(0)
  })

  it('leaves unrelated preferences alone', async () => {
    localStorage.setItem('allotment-unified-data', '{}')
    localStorage.setItem('bonnie-wee-plot-tours', '{"seen":["today"]}')
    localStorage.setItem('install-prompt-state', '{}')

    await clearLocalAllotmentData()

    expect(localStorage.getItem('allotment-unified-data')).toBeNull()
    expect(localStorage.getItem('bonnie-wee-plot-tours')).not.toBeNull()
    expect(localStorage.getItem('install-prompt-state')).not.toBeNull()
  })

  it('drops the Yjs IndexedDB doc, which would otherwise restore the data on reload', async () => {
    await clearLocalAllotmentData()

    expect(clearYjsIndexedDb).toHaveBeenCalledTimes(1)
  })

  it('does not throw when the IndexedDB delete fails, so sign-out still runs', async () => {
    localStorage.setItem('allotment-unified-data', '{}')
    clearYjsIndexedDb.mockRejectedValue(new Error('blocked'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(clearLocalAllotmentData()).resolves.toBeUndefined()
    expect(localStorage.getItem('allotment-unified-data')).toBeNull()
    warn.mockRestore()
  })
})
