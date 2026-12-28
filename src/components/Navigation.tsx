'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Pencil, LogIn, Settings } from 'lucide-react'
import { UserButton } from '@clerk/nextjs'
import { useOptionalAuth, clerkAvailable } from '@/hooks/useOptionalAuth'
import { getSeasonalPhase } from '@/lib/seasons'
import { useAllotment } from '@/hooks/useAllotment'
import { NAV_SECTIONS, findSection, isPageActive } from '@/config/navigation'
import SyncStatusIcon from './auth/SyncStatusIcon'
import type { SyncStatus } from '@/types/storage'

function NavAuthSection({
  isSignedIn,
  syncStatus,
  syncError,
}: {
  isSignedIn: boolean
  syncStatus: SyncStatus
  syncError: string | null
}) {
  return isSignedIn ? (
    <div className="flex items-center gap-2">
      <SyncStatusIcon syncStatus={syncStatus} syncError={syncError} />
      <UserButton />
    </div>
  ) : (
    <Link
      href="/sign-in"
      className="flex items-center gap-1.5 px-3 min-h-[44px] rounded-zen text-sm font-medium text-zen-ink-600 hover:text-zen-ink-800 hover:bg-zen-stone-50 transition-colors"
    >
      <LogIn className="w-4 h-4" />
      Sign in
    </Link>
  )
}

export default function Navigation() {
  const [isEditingName, setIsEditingName] = useState(false)
  const [nameInput, setNameInput] = useState('')
  const pathname = usePathname()
  const { data, updateMeta, syncStatus, syncError } = useAllotment()
  const { isSignedIn } = useOptionalAuth()

  const handleStartEditName = () => {
    setNameInput(data?.meta.name || 'My Allotment')
    setIsEditingName(true)
  }

  const handleSaveName = () => {
    const trimmedName = nameInput.trim()
    if (trimmedName && trimmedName !== data?.meta.name) {
      updateMeta({ name: trimmedName })
    }
    setIsEditingName(false)
  }

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSaveName()
    } else if (e.key === 'Escape') {
      setIsEditingName(false)
    }
  }

  const seasonalPhase = getSeasonalPhase(new Date().getMonth())

  const activeSection = findSection(pathname)

  return (
    <header className="bg-white border-b border-zen-stone-200">
      <div className="container mx-auto px-4">
        <nav className="flex items-center justify-between h-16" role="navigation" aria-label="Main navigation">
          {/* Logo and Allotment Name */}
          <div className="flex items-center gap-1 min-w-0">
            {isEditingName ? (
              <>
                <span className="text-2xl" aria-hidden="true">
                  {seasonalPhase.emoji}
                </span>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onBlur={handleSaveName}
                  onKeyDown={handleNameKeyDown}
                  className="font-display text-xl tracking-tight text-zen-ink-800 border-b-2 border-zen-moss-500 bg-transparent outline-none px-1 w-full max-w-[200px] min-w-0 ml-1"
                  autoFocus
                  aria-label="Allotment name"
                />
              </>
            ) : (
              <>
                <Link
                  href="/"
                  className="flex items-center gap-2 text-zen-ink-800 hover:text-zen-ink-900 transition-colors"
                >
                  <span className="text-2xl" aria-hidden="true">
                    {seasonalPhase.emoji}
                  </span>
                  <span className="font-display text-xl tracking-tight">
                    {data?.meta.name || 'My Allotment'}
                  </span>
                </Link>
                <button
                  onClick={handleStartEditName}
                  className="p-1.5 text-zen-stone-400 hover:text-zen-moss-600 transition-colors rounded-zen hover:bg-zen-stone-50"
                  title="Edit allotment name"
                  aria-label="Edit allotment name"
                >
                  <Pencil className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <div className="hidden md:flex items-center gap-1 mr-2">
              {NAV_SECTIONS.map(section => {
                const active = section === activeSection
                return (
                  <Link
                    key={section.href}
                    href={section.href}
                    aria-current={active ? 'true' : undefined}
                    className={`flex items-center gap-2 px-3 min-h-[44px] rounded-zen text-sm font-medium transition-colors ${
                      active
                        ? 'bg-zen-moss-50 text-zen-moss-700'
                        : 'text-zen-ink-600 hover:text-zen-ink-800 hover:bg-zen-stone-50'
                    }`}
                  >
                    <section.icon className="w-4 h-4" aria-hidden="true" />
                    {section.label}
                  </Link>
                )
              })}
            </div>

            {clerkAvailable && (
              <NavAuthSection isSignedIn={isSignedIn} syncStatus={syncStatus} syncError={syncError} />
            )}
            <Link
              href="/settings"
              aria-label="Settings"
              aria-current={pathname === '/settings' ? 'page' : undefined}
              className={`p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-zen transition-colors ${
                pathname === '/settings'
                  ? 'bg-zen-moss-50 text-zen-moss-700'
                  : 'text-zen-ink-600 hover:bg-zen-stone-50'
              }`}
            >
              <Settings className="w-5 h-5" aria-hidden="true" />
            </Link>
          </div>
        </nav>
      </div>

      {/* Pages within the current section */}
      {activeSection && (
        <nav className="border-t border-zen-stone-100" aria-label={`${activeSection.label} pages`}>
          <div className="container mx-auto px-4 flex justify-center gap-1">
            {activeSection.pages.map(page => {
              const active = isPageActive(page.href, pathname)
              return (
                <Link
                  key={page.href}
                  href={page.href}
                  aria-current={active ? 'page' : undefined}
                  className={`px-4 min-h-[44px] flex items-center text-sm font-medium border-b-2 transition-colors ${
                    active
                      ? 'border-zen-moss-600 text-zen-moss-700'
                      : 'border-transparent text-zen-ink-600 hover:text-zen-ink-800'
                  }`}
                >
                  {page.label}
                </Link>
              )
            })}
          </div>
        </nav>
      )}

      {/* Sections as a thumb-reach bar on phones */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-zen-stone-200"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Sections"
      >
        <div className="grid grid-cols-4">
          {NAV_SECTIONS.map(section => {
            const active = section === activeSection
            return (
              <Link
                key={section.href}
                href={section.href}
                aria-current={active ? 'true' : undefined}
                className={`h-16 flex flex-col items-center justify-center gap-1 text-xs font-medium ${
                  active ? 'text-zen-moss-700' : 'text-zen-ink-600'
                }`}
              >
                <section.icon className="w-5 h-5" aria-hidden="true" />
                {section.label}
              </Link>
            )
          })}
        </div>
      </nav>
    </header>
  )
}
