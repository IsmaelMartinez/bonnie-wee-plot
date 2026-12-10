import { STORAGE_KEY_ALLOTMENT } from '@/lib/storage-keys'
import { clearYjsIndexedDb } from '@/hooks/useYjsDoc'

/** Per-user "this device has adopted the cloud Yjs doc" flags (useCloudSync). */
const YJS_LINEAGE_PREFIX = 'bwp-yjs-synced-'

/**
 * Remove every local copy of the allotment after an account deletion.
 *
 * The live key alone is not enough: schema-migration backups
 * (`<key>-backup-v<N>`) and pre-import backups (`<key>-pre-import-<ts>`) are
 * full copies under the same prefix, and the Yjs IndexedDB doc would bring
 * the data straight back on the next page load. The cloud-lineage flags go
 * too, so a later sign-in on this device starts clean.
 *
 * Best-effort by design: the server-side deletion has already happened, and
 * a storage error here must not stop the sign-out that follows.
 */
export async function clearLocalAllotmentData(): Promise<void> {
  try {
    const doomed: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key) continue
      if (key.startsWith(STORAGE_KEY_ALLOTMENT) || key.startsWith(YJS_LINEAGE_PREFIX)) {
        doomed.push(key)
      }
    }
    for (const key of doomed) localStorage.removeItem(key)
  } catch (err) {
    console.warn('[account-deletion] Failed to clear localStorage:', err)
  }

  try {
    await clearYjsIndexedDb()
  } catch (err) {
    console.warn('[account-deletion] Failed to clear Yjs IndexedDB:', err)
  }
}
