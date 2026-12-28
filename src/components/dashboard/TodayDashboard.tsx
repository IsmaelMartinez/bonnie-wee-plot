'use client'

import { useMemo } from 'react'
import { useTodayData } from '@/hooks/useTodayData'
import { useAllotment } from '@/hooks/useAllotment'
import { getCurrentSeason, getSeasonalTheme, SEASON_NAMES } from '@/lib/seasonal-theme'
import { isFrostTender } from '@/lib/hardiness'
import { getVegetableById } from '@/lib/vegetable-database'
import { getSeasonFocus } from '@/lib/season-focus'
import { inferStatusFromDates } from '@/lib/planting-utils'
import SeasonCard from './SeasonCard'
import TaskList from './TaskList'
import SeasonFocusCard from './SeasonFocusCard'
import CompostAlerts from './CompostAlerts'
import LocationPromptBanner from './LocationPromptBanner'
import WeatherStrip from './WeatherStrip'
import FrostWarningBanner, { FrostAffectedArea } from './FrostWarningBanner'
import AitorOptInBanner from './AitorOptInBanner'
import OnboardingWizard from '@/components/onboarding/OnboardingWizard'
import PageTour from '@/components/onboarding/PageTour'
import SignInPrompt from '@/components/auth/SignInPrompt'
import { useOptionalAuth } from '@/hooks/useOptionalAuth'
import { useAitorChat } from '@/contexts/AitorChatContext'

function LoadingSkeleton() {
  return (
    <div className="space-y-8 animate-pulse">
      {/* Season card skeleton */}
      <div className="zen-card p-8 h-40" />

      {/* Season focus skeleton */}
      <div className="zen-card h-56" />

      {/* Content grid skeleton */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="zen-card h-48" />
        <div className="zen-card h-48" />
      </div>
    </div>
  )
}

export default function TodayDashboard() {
  const {
    currentMonth,
    currentYear,
    seasonalPhase,
    customTasks,
    maintenanceTasks,
    generatedTasks,
    dismissedTasks,
    ownFeedContext,
    rainfall,
    hasCoordinates,
    isLoading,
    showOnboarding,
    completeOnboarding,
    onAddCustomTask,
    onToggleCustomTask,
    onUpdateCustomTask,
    onRemoveCustomTask,
    onDismissTask,
    onCompleteTask,
    onRestoreTask,
    onRequestLocation,
  } = useTodayData()

  const hasWaterTasks = generatedTasks.some((t) => t.generatedType === 'water')
  const showLocationPrompt = !hasCoordinates && hasWaterTasks

  // Frost banner: tonight's forecast minimum + tender plantings in current season.
  const { data, currentSeason, updateMeta } = useAllotment({ season: 'calendar' })
  const { isSignedIn } = useOptionalAuth()
  const { openChat } = useAitorChat()
  const showAitorOptIn =
    isSignedIn &&
    data?.meta?.aiAdvisorEnabled !== true &&
    !data?.meta?.aiAdvisorPromptDismissedAt
  // Use local calendar day (en-CA gives YYYY-MM-DD) so the dismiss key rolls
  // over at the user's local midnight, not UTC midnight. Matches the
  // todayLocal() helper in useTodayData.ts.
  const todayIso = new Date().toLocaleDateString('en-CA')
  const tonightMinC = rainfall?.forecast?.[0]?.tempMinC ?? Infinity
  const layoutAreas = data?.layout.areas ?? []
  const affectedAreas: FrostAffectedArea[] = []
  if (tonightMinC <= 0 && currentSeason) {
    for (const areaSeason of currentSeason.areas || []) {
      const tenderNames: string[] = []
      for (const planting of areaSeason.plantings || []) {
        // Legacy statusless plantings without dates are still unsown (v20 leaves them undefined).
        const status = planting.status ?? inferStatusFromDates(planting)
        if (status === 'removed' || status === 'harvested' || status === 'planned') continue
        if (planting.endedOn && planting.endedOn.slice(0, 10) <= todayIso) continue
        const veg = getVegetableById(planting.plantId)
        if (veg && isFrostTender(veg.hardiness)) {
          tenderNames.push(veg.name)
        }
      }
      if (tenderNames.length > 0) {
        const layoutArea = layoutAreas.find((a) => a.id === areaSeason.areaId)
        affectedAreas.push({
          areaId: areaSeason.areaId,
          areaName: layoutArea?.name ?? areaSeason.areaId,
          plantNames: Array.from(new Set(tenderNames)),
        })
      }
    }
  }

  const focus = useMemo(
    () => (data ? getSeasonFocus(data, currentMonth, currentYear) : null),
    [data, currentMonth, currentYear]
  )

  const season = getCurrentSeason(currentMonth - 1) // useTodayData returns 1-indexed month
  const theme = getSeasonalTheme(season)
  const seasonName = SEASON_NAMES[season]

  const handleOnboardingComplete = () => {
    completeOnboarding()
  }

  if (isLoading) {
    return (
      <div className={`zen-page ${theme.bgPage} zen-texture`}>
        <div className="container mx-auto px-4 py-10 max-w-4xl">
          <LoadingSkeleton />
        </div>
      </div>
    )
  }

  return (
    <div className={`zen-page ${theme.bgPage} zen-texture`}>
      <div className="relative container mx-auto px-4 py-6 max-w-4xl">
        {/* Header */}
        <header className="mb-6">
          <div className="flex items-baseline justify-between gap-3 mb-2">
            <div className="flex items-baseline gap-3">
              <h1 className="text-zen-ink-900">Today</h1>
              <span className="text-zen-stone-400 text-lg font-display">
                {seasonName.romaji}
              </span>
            </div>
            {!showOnboarding && <PageTour tourId="today" />}
          </div>
        </header>

        <div className="space-y-6">
          {/* Season Card - Hero element */}
          <SeasonCard
            seasonalPhase={seasonalPhase}
            currentMonth={currentMonth}
            season={season}
            theme={theme}
          />

          {/* What to concentrate on at this time of year */}
          {focus && <SeasonFocusCard focus={focus} />}

          {/* One-time Aitor opt-in banner for signed-in users. */}
          {showAitorOptIn && (
            <AitorOptInBanner
              onEnable={() => {
                updateMeta({
                  aiAdvisorEnabled: true,
                  aiAdvisorPromptDismissedAt: new Date().toISOString(),
                })
                openChat()
              }}
              onDismiss={() =>
                updateMeta({ aiAdvisorPromptDismissedAt: new Date().toISOString() })
              }
            />
          )}

          {/* Optional banner: ask for location only when watering tasks exist
              and we don't yet have coordinates for rainfall lookup. */}
          {showLocationPrompt && (
            <LocationPromptBanner onRequestLocation={onRequestLocation} />
          )}

          {/* Frost warning: tonight's forecast min ≤ 0 °C and at least one tender crop active. */}
          <FrostWarningBanner
            forecastMinC={tonightMinC}
            affectedAreas={affectedAreas}
            todayIso={todayIso}
          />

          {/* Forecast strip (today / tomorrow / +1) when we have rich data,
              otherwise fall back to the rainfall summary line. */}
          {rainfall && hasCoordinates && rainfall.forecast && (
            <WeatherStrip forecast={rainfall.forecast} />
          )}
          {rainfall && hasCoordinates && !rainfall.forecast && (
            <div className="text-xs text-zen-stone-500 -mt-4">
              Rainfall: {rainfall.past3DaysMm.toFixed(1)}mm last 3 days
              {rainfall.todayMm > 0 && `, ${rainfall.todayMm.toFixed(1)}mm forecast today`}
            </div>
          )}

          {/* Tasks - full width, includes harvest and sow tasks via status filtering */}
          <TaskList
            customTasks={customTasks}
            tasks={maintenanceTasks}
            generatedTasks={generatedTasks}
            dismissedTasks={dismissedTasks}
            ownFeedContext={ownFeedContext}
            theme={theme}
            onAddCustomTask={onAddCustomTask}
            onToggleCustomTask={onToggleCustomTask}
            onUpdateCustomTask={onUpdateCustomTask}
            onRemoveCustomTask={onRemoveCustomTask}
            onDismissTask={onDismissTask}
            onCompleteTask={onCompleteTask}
            onRestoreTask={onRestoreTask}
          />

          {/* Compost Alerts */}
          <CompostAlerts />

          {/* Sign-in prompt for anonymous users */}
          <SignInPrompt />
        </div>

        {/* Footer */}
        <footer className="mt-16 pt-8 border-t border-zen-stone-200 text-center">
          <p className="text-sm text-zen-stone-400">
            Tailored for Scottish gardens
          </p>
        </footer>
      </div>

      {/* Onboarding Wizard - shown only on first visit */}
      <OnboardingWizard
        isOpen={showOnboarding}
        onComplete={handleOnboardingComplete}
      />
    </div>
  )
}
