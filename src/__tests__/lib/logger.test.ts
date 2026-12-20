import { describe, it, expect, vi, afterEach } from 'vitest'
import { logger } from '@/lib/logger'

describe('logger', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it.each([
    ['debug', 'DEBUG'],
    ['info', 'INFO'],
    ['warn', 'WARN'],
    ['error', 'ERROR'],
  ] as const)('writes %s lines to console.%s with the level and message', (level, label) => {
    const spy = vi.spyOn(console, level).mockImplementation(() => {})

    logger[level](`${level} message`)

    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0]).toContain(label)
    expect(spy.mock.calls[0][0]).toContain(`${level} message`)
  })

  it('appends metadata as JSON', () => {
    const spy = vi.spyOn(console, 'info').mockImplementation(() => {})

    logger.info('test', { key: 'value' })

    expect(spy.mock.calls[0][0]).toContain('{"key":"value"}')
  })

  it('omits empty metadata', () => {
    const spy = vi.spyOn(console, 'info').mockImplementation(() => {})

    logger.info('plain', {})

    expect(spy.mock.calls[0][0]).toMatch(/plain$/)
  })

  it('drops debug lines in production but keeps info', () => {
    vi.stubEnv('NODE_ENV', 'production')
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {})
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    logger.debug('hidden')
    logger.info('shown')

    expect(debug).not.toHaveBeenCalled()
    expect(info).toHaveBeenCalledTimes(1)
  })
})
