/**
 * Structured console logging: timestamp, level, message and optional
 * metadata on one line. Debug lines are dropped in production.
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
}

function log(level: LogLevel, message: string, metadata?: Record<string, unknown>): void {
  const minLevel: LogLevel = process.env.NODE_ENV === 'production' ? 'info' : 'debug'
  if (LOG_LEVEL_PRIORITY[level] < LOG_LEVEL_PRIORITY[minLevel]) return

  let line = `[${new Date().toISOString()}] ${level.toUpperCase().padEnd(5)} ${message}`
  if (metadata && Object.keys(metadata).length > 0) {
    line += ` ${JSON.stringify(metadata)}`
  }
  console[level](line)
}

export const logger = {
  debug: (message: string, metadata?: Record<string, unknown>) => log('debug', message, metadata),
  info: (message: string, metadata?: Record<string, unknown>) => log('info', message, metadata),
  warn: (message: string, metadata?: Record<string, unknown>) => log('warn', message, metadata),
  error: (message: string, metadata?: Record<string, unknown>) => log('error', message, metadata),
}
