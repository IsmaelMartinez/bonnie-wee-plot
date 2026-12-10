import { NextResponse } from 'next/server'
import packageJson from '../../../../package.json'
import { checkDependencies } from '@/lib/health-check'

/**
 * Health check endpoint for uptime monitoring (e.g., UptimeRobot)
 *
 * Returns:
 * - status: "healthy" or "unhealthy"
 * - timestamp: ISO 8601 timestamp
 * - version: App version from package.json
 * - redis: "ok" or "unavailable" (keeps Upstash free tier alive)
 * - supabase: "ok" or "unavailable" (keeps Supabase free tier from pausing)
 *
 * Dependency pings are informational: the app itself is healthy even when a
 * free-tier backend is down, so they never flip the status to unhealthy.
 * They are cached briefly (see checkDependencies); `timestamp` is always now.
 */
export async function GET() {
  try {
    const { redis: redisStatus, supabase: supabaseStatus } = await checkDependencies()

    const response = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: packageJson.version,
      redis: redisStatus,
      supabase: supabaseStatus,
    }

    return NextResponse.json(response, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    })
  } catch (error) {
    return NextResponse.json(
      {
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      {
        status: 503,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    )
  }
}
