import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { fetchRemote, deleteRemote, deleteRemoteHistory } from '@/lib/supabase/sync'

/**
 * GET /api/account — Export user data (GDPR)
 */
export async function GET() {
  const { userId, getToken } = await auth()
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const token = await getToken({ template: 'supabase' })
    if (!token) {
      return NextResponse.json({ error: 'Failed to get auth token' }, { status: 500 })
    }

    const remote = await fetchRemote(token, userId)
    if (!remote) {
      return NextResponse.json({ error: 'No data found' }, { status: 404 })
    }

    return NextResponse.json(remote.data, {
      headers: {
        'Content-Disposition': 'attachment; filename="bonnie-wee-plot-export.json"',
        // Personal data export — make sure no intermediary caches it
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    console.error('[/api/account] Export failed:', err)
    return NextResponse.json({ error: 'Export failed' }, { status: 500 })
  }
}

/**
 * DELETE /api/account — Delete user data (GDPR)
 *
 * Removes the live allotment row and every archived snapshot of it. Both
 * deletes are idempotent, so a failure part-way answers 500 and the user can
 * simply retry.
 *
 * Not removed here:
 * - the `ai_usage` counter: it holds no allotment data, and letting a user
 *   delete it would reset their free-tier AI quota on demand;
 * - the Clerk user itself: needs a server-side Clerk secret and a product
 *   decision (the UI signs the user out; the account can be deleted from the
 *   Clerk dashboard or profile page).
 */
export async function DELETE() {
  const { userId, getToken } = await auth()
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const token = await getToken({ template: 'supabase' })
    if (!token) {
      return NextResponse.json({ error: 'Failed to get auth token' }, { status: 500 })
    }

    await deleteRemote(token, userId)
    await deleteRemoteHistory(token, userId)
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[/api/account] Deletion failed:', err)
    return NextResponse.json({ error: 'Deletion failed' }, { status: 500 })
  }
}
