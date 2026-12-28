'use client'

import { useState, useMemo, useCallback, useEffect, useRef, Suspense } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'next/navigation'
import {
  AlertTriangle,
  Leaf,
  Loader2,
  Plus,
  Sprout
} from 'lucide-react'
import { getNextRotationGroup, getVegetablesForRotationGroup } from '@/lib/rotation'
import { RotationGroup } from '@/types/garden-planner'
import { NewPlanting, AreaSeason, GridPosition } from '@/types/unified-allotment'
import { useAllotment } from '@/hooks/useAllotment'
import { useBedDeepLink } from '@/hooks/allotment/useBedDeepLink'
import { SHOW_ROTATION_SUGGESTIONS } from '@/config/release-visibility'
import AllotmentGrid from '@/components/allotment/AllotmentGrid'
import Dialog, { ConfirmDialog } from '@/components/ui/Dialog'
import YearPicker from '@/components/allotment/YearPicker'
import EmptyBedsCard from '@/components/allotment/EmptyBedsCard'
import AutoRotateDialog from '@/components/allotment/AutoRotateDialog'
import { getPlanningGaps } from '@/lib/planning-gaps'
import LastSeasonPanel from '@/components/allotment/LastSeasonPanel'
import AddPlantingForm from '@/components/allotment/AddPlantingForm'
import AddAreaForm from '@/components/allotment/AddAreaForm'
import ItemDetailSwitcher from '@/components/allotment/details/ItemDetailSwitcher'
import PageTour from '@/components/onboarding/PageTour'

// Helper to get previous year's rotation group for an area
function getPreviousYearRotationGroup(
  areaId: string,
  currentYear: number,
  seasons: { year: number; areas: AreaSeason[] }[]
): RotationGroup | null {
  const lastYearSeason = seasons.find(s => s.year === currentYear - 1)
  const lastYearArea = lastYearSeason?.areas.find(a => a.areaId === areaId)
  return lastYearArea?.rotationGroup || null
}

function AllotmentPageContent() {
  const searchParams = useSearchParams()
  const bedIdFromQuery = searchParams.get('bed')
  // Future: plantingIdFromQuery could be used to highlight specific planting

  const {
    data,
    currentSeason,
    selectedYear,
    selectedBedId,
    selectedItemRef,
    isLoading,
    saveError,
    selectYear,
    getYears,
    selectItem,
    getAreaSeason,
    getPlantings,
    addPlanting,
    addPlantings,
    updatePlanting,
    removePlanting,
    createSeason,
    deleteSeason,
    clearSaveError,
    getAreaNotes,
    addAreaNote,
    updateAreaNote,
    removeAreaNote,
    updateRotationGroup,
    // v10 Area getters
    getArea,
    getAllAreas,
    addArea,
    updateArea,
    archiveArea,
    // v14 per-year position updates
    updateAreaSeasonPosition,
    // Care log / harvest operations (for permanent panels)
    getCareLogs,
    addCareLog,
    removeCareLog,
    logHarvest,
    getHarvestTotal,
  } = useAllotment()

  const [showAddDialog, setShowAddDialog] = useState(false)
  const [addDialogPrefilledPlantId, setAddDialogPrefilledPlantId] = useState<string | undefined>(undefined)
  const openAddDialog = useCallback((prefilledPlantId?: string) => {
    setAddDialogPrefilledPlantId(prefilledPlantId)
    setShowAddDialog(true)
  }, [])
  const closeAddDialog = useCallback(() => {
    setShowAddDialog(false)
    setAddDialogPrefilledPlantId(undefined)
  }, [])
  const [showAddAreaDialog, setShowAddAreaDialog] = useState(false)
  const [yearToDelete, setYearToDelete] = useState<number | null>(null)
  const [showAutoRotateDialog, setShowAutoRotateDialog] = useState(false)
  const [isCompact, setIsCompact] = useState(false)
  const [showSheet, setShowSheet] = useState(false)

  // Below Tailwind's `lg` there is no room beside the plot, so item details
  // open in a sheet instead of the sidebar.
  useEffect(() => {
    const check = () => {
      const compact = window.innerWidth < 1024
      setIsCompact(compact)
      if (!compact) setShowSheet(false)
    }
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  // One details panel, rendered into its own element. The sidebar and the sheet
  // take turns holding that element, so turning a tablet keeps a half-written
  // note or an open editor.
  const [detailsHost] = useState(() =>
    typeof document === 'undefined' ? null : document.createElement('div'))
  const holdDetails = useCallback((slot: HTMLDivElement | null) => {
    if (slot && detailsHost) slot.appendChild(detailsHost)
  }, [detailsHost])

  // Handle query parameters for deep linking from other pages — fires once
  // per query value so later resizes/mutations don't clobber the selection.
  const openMobileSheet = useCallback(() => setShowSheet(true), [])
  useBedDeepLink({
    bedIdFromQuery,
    isLoading,
    isMobile: isCompact,
    selectItem,
    onMobileArrival: openMobileSheet,
  })

  const currentYear = new Date().getFullYear()

  // ?year= opens a season, starting next year's if it is not there yet.
  const yearFromQuery = Number(searchParams.get('year'))
  const handledYearRef = useRef<number | null>(null)
  useEffect(() => {
    if (!yearFromQuery) {
      handledYearRef.current = null
      return
    }
    if (isLoading || handledYearRef.current === yearFromQuery) return
    handledYearRef.current = yearFromQuery
    if (getYears().includes(yearFromQuery)) {
      selectYear(yearFromQuery)
    } else if (yearFromQuery === new Date().getFullYear() + 1) {
      createSeason(yearFromQuery)
    }
    // Used once: a reload must not undo a later choice or bring back a deleted year
    const url = new URL(window.location.href)
    url.searchParams.delete('year')
    window.history.replaceState(null, '', url)
  }, [yearFromQuery, isLoading, getYears, selectYear, createSeason])

  const selectedPlantings = selectedBedId ? getPlantings(selectedBedId) : []

  // Stable reference so LastSeasonPanel's memoized evaluation only re-runs
  // when the underlying data changes (same pattern as useTodayData).
  const allAreas = useMemo(() => getAllAreas(), [getAllAreas])

  // Beds still to fill. Not shown for past years, nor once this year's
  // planting season is over (from September the focus is next year).
  const showGaps = selectedYear > currentYear ||
    (selectedYear === currentYear && new Date().getMonth() < 8)
  const gaps = useMemo(
    () => (data ? getPlanningGaps(data, selectedYear) : null),
    [data, selectedYear]
  )

  // Helper to get previous year rotation for current area
  const getPreviousRotation = useCallback((areaId: string): RotationGroup | null => {
    return getPreviousYearRotationGroup(areaId, selectedYear, data?.seasons || [])
  }, [selectedYear, data?.seasons])

  // v14: Handle grid position changes for per-year layouts (must be before early returns)
  const handlePositionChange = useCallback((areaId: string, position: GridPosition) => {
    updateAreaSeasonPosition(areaId, position)
  }, [updateAreaSeasonPosition])

  // Handle item selection - on mobile, also open the bottom sheet
  const handleItemSelect = useCallback((ref: { type: 'area' | 'bed' | 'permanent' | 'infrastructure'; id: string } | null) => {
    selectItem(ref)
    if (ref && isCompact) {
      setShowSheet(true)
    }
  }, [selectItem, isCompact])

  // Memoize auto-rotate info to avoid duplicate calculations (must be before early returns)
  const autoRotateInfo = useMemo(() => {
    if (!selectedBedId || !data) return null

    const previousYear = selectedYear - 1

    // Find previous year's season directly from data
    const previousSeason = data.seasons.find(s => s.year === previousYear)
    if (!previousSeason) return null

    const previousAreaSeason = previousSeason.areas.find((a: AreaSeason) => a.areaId === selectedBedId)
    if (!previousAreaSeason?.rotationGroup) return null

    const previousGroup = previousAreaSeason.rotationGroup
    const suggestedGroup = getNextRotationGroup(previousGroup)
    const suggestedVegetables = getVegetablesForRotationGroup(suggestedGroup)

    return {
      previousYear,
      previousGroup,
      suggestedGroup,
      suggestedVegetables,
    }
  }, [selectedBedId, selectedYear, data])

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen bg-zen-stone-50 zen-texture flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-zen-moss-600 animate-spin" />
      </div>
    )
  }

  const handleAddPlanting = (planting: NewPlanting) => {
    if (selectedBedId) {
      addPlanting(selectedBedId, planting)
    }
  }

  const handleDeletePlanting = (plantingId: string) => {
    if (selectedBedId) {
      removePlanting(selectedBedId, plantingId)
    }
  }

  const handleArchiveArea = (areaId: string) => {
    archiveArea(areaId)
    selectItem(null) // Clear selection after archiving
  }

  const handleAutoRotate = (addSuggestedVegetables: boolean) => {
    if (!selectedBedId || !autoRotateInfo) return

    // Update the bed's rotation group to the suggested one
    updateRotationGroup(selectedBedId, autoRotateInfo.suggestedGroup)

    // Optionally add suggested vegetables using batch operation
    if (addSuggestedVegetables && autoRotateInfo.suggestedVegetables.length > 0) {
      const newPlantings: NewPlanting[] = autoRotateInfo.suggestedVegetables
        .slice(0, 3)
        .map(vegId => ({ plantId: vegId }))
      addPlantings(selectedBedId, newPlantings)
    }

    setShowAutoRotateDialog(false)
  }

  const selectedArea = selectedItemRef ? getArea(selectedItemRef.id) : undefined

  const details = (
    <ItemDetailSwitcher
      selectedItemRef={selectedItemRef}
      getArea={getArea}
      getAreaSeason={getAreaSeason}
      getPlantings={getPlantings}
      getAreaNotes={getAreaNotes}
      getPreviousYearRotation={getPreviousRotation}
      getCareLogs={getCareLogs}
      getHarvestTotal={getHarvestTotal}
      selectedYear={selectedYear}
      varieties={data?.varieties || []}
      onAddPlanting={openAddDialog}
      onAddPlantingToArea={addPlanting}
      onDeletePlanting={handleDeletePlanting}
      onRemovePlantingFromArea={removePlanting}
      onUpdatePlanting={(plantingId, updates) => selectedBedId && updatePlanting(selectedBedId, plantingId, updates)}
      onAddNote={(note) => selectedBedId && addAreaNote(selectedBedId, note)}
      onUpdateNote={(noteId, updates) => selectedBedId && updateAreaNote(selectedBedId, noteId, updates)}
      onRemoveNote={(noteId) => selectedBedId && removeAreaNote(selectedBedId, noteId)}
      onUpdateRotation={(group) => selectedBedId && updateRotationGroup(selectedBedId, group)}
      onAutoRotate={() => setShowAutoRotateDialog(true)}
      onArchiveArea={handleArchiveArea}
      onUpdateArea={updateArea}
      onAddCareLog={addCareLog}
      onRemoveCareLog={removeCareLog}
      onLogHarvest={logHarvest}
    />
  )

  return (
    <div className="min-h-screen bg-zen-stone-50 zen-texture">
      <header className="max-w-6xl mx-auto px-4 pt-6 flex items-center justify-between gap-3">
        <h1 className="text-2xl text-zen-ink-900">Plot Layout</h1>
        <PageTour tourId="allotment" />
      </header>

      {/* Save Error Alert */}
      {saveError && (
        <div className="max-w-6xl mx-auto px-4 pt-4">
          <div
            className="zen-card p-4 border-zen-ume-200 bg-zen-ume-50 flex items-start gap-3"
            role="alert"
            aria-live="polite"
          >
            <AlertTriangle className="w-5 h-5 text-zen-ume-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-medium text-zen-ume-800">Failed to save changes</p>
              <p className="text-sm text-zen-ume-600 mt-1">{saveError}</p>
            </div>
            <button
              onClick={clearSaveError}
              className="p-1 text-zen-ume-400 hover:text-zen-ume-600 hover:bg-zen-ume-100 rounded-zen transition"
              aria-label="Dismiss error"
            >
              <span className="sr-only">Dismiss</span>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Season switcher */}
      <div className="max-w-6xl mx-auto px-4 py-4" data-tour="year-selector">
        <YearPicker
          years={getYears()}
          selectedYear={selectedYear}
          calendarYear={currentYear}
          onSelect={selectYear}
          onCreate={createSeason}
          onDelete={setYearToDelete}
        />

        {currentSeason?.notes && (
          <p className="text-center text-sm text-zen-stone-500 mt-2">{currentSeason.notes}</p>
        )}
      </div>

      {showGaps && gaps && gaps.emptyBeds.length > 0 && (
        <div className="max-w-6xl mx-auto px-4 py-2" data-tour="empty-beds">
          <EmptyBedsCard
            key={selectedYear}
            gaps={gaps}
            year={selectedYear}
            onAdd={(areaId, planting) => addPlanting(areaId, { ...planting, status: 'planned' })}
            onChoose={(areaId) => {
              selectItem({ type: 'bed', id: areaId })
              openAddDialog()
            }}
          />
        </div>
      )}

      {/* Last-season plan feedback (Season Observer Phase 3) — only when
          planning the current/next year with a previous season on record.
          The panel renders nothing when there are no actionable suggestions.
          Keyed by year so switching years remounts it with fresh weather and
          dismissal state instead of briefly showing the old year's. */}
      {selectedYear >= currentYear && (
        <LastSeasonPanel
          key={selectedYear}
          planYear={selectedYear}
          areas={allAreas}
          seasonRecord={data?.seasons.find(s => s.year === selectedYear - 1) ?? null}
          coordinates={data?.meta.coordinates}
          frostDates={data?.meta.frostDates}
        />
      )}

      <div className="max-w-6xl mx-auto px-4 py-2">
        <div className="flex flex-col lg:grid lg:grid-cols-3 gap-6">
          {/* Main Layout */}
          <div className="lg:col-span-2 w-full min-w-0" data-tour="plot-overview">
            <div className="zen-card p-3 sm:p-6">
              <h2 className="text-base sm:text-lg font-display text-zen-ink-700 flex items-center gap-2 mb-4">
                <Leaf className="w-5 h-5 text-zen-moss-600 flex-shrink-0" />
                <span className="truncate">Plot Overview - {selectedYear}</span>
              </h2>

              {allAreas.length === 0 ? (
                <div className="text-center py-10">
                  <Sprout className="w-10 h-10 text-zen-moss-400 mx-auto mb-3" aria-hidden="true" />
                  <p className="text-zen-ink-700 mb-1">Start with one bed.</p>
                  <p className="text-sm text-zen-stone-500 mb-4">You can move it and add more later.</p>
                  <button onClick={() => setShowAddAreaDialog(true)} className="zen-btn-primary">
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Add your first bed
                  </button>
                </div>
              ) : (
              /* The grid manages its own horizontal scroll so the layout
                 stays legible on mobile. */
              <AllotmentGrid
                onItemSelect={handleItemSelect}
                selectedItemRef={selectedItemRef}
                getPlantingsForBed={getPlantings}
                areas={allAreas}
                areaSeasons={currentSeason?.areas}
                selectedYear={selectedYear}
                onPositionChange={handlePositionChange}
                onAddArea={() => setShowAddAreaDialog(true)}
              />
              )}
            </div>
          </div>

          {/* Item details beside the plot; a sheet on narrower screens */}
          <div className="hidden lg:block lg:col-span-1 w-full" data-tour="item-detail">
            {!isCompact && <div ref={holdDetails} />}
          </div>
        </div>
      </div>

      {/* Item details on phones and tablets. First in the DOM of the dialogs
          here, so the ones it opens stack above it. */}
      <Dialog
        isOpen={isCompact && showSheet && !!selectedArea}
        onClose={() => setShowSheet(false)}
        title={selectedArea ? `${selectedArea.name} in ${selectedYear}` : ''}
        maxWidth="lg"
        variant="bottom-sheet"
        closeOnOutsideClick
      >
        <div ref={holdDetails} />
      </Dialog>
      {detailsHost && createPortal(details, detailsHost)}

      {/* Add Planting Dialog - Accessible */}
      <Dialog
        isOpen={showAddDialog}
        onClose={closeAddDialog}
        title="Add Planting"
        description="Add a new planting to this bed for the current season."
      >
        <AddPlantingForm
          onSubmit={(planting) => {
            handleAddPlanting(planting)
          }}
          onCancel={closeAddDialog}
          existingPlantings={selectedPlantings}
          selectedYear={selectedYear}
          varieties={data?.varieties || []}
          initialPlantId={addDialogPrefilledPlantId}
          areaId={selectedBedId ?? undefined}
        />
      </Dialog>

      {/* Add Area Dialog */}
      <Dialog
        isOpen={showAddAreaDialog}
        onClose={() => setShowAddAreaDialog(false)}
        title="Add New Area"
        description="Add a new bed, tree, or other area to your allotment."
        maxWidth="lg"
      >
        <AddAreaForm
          onSubmit={(area) => {
            addArea(area)
            setShowAddAreaDialog(false)
          }}
          onCancel={() => setShowAddAreaDialog(false)}
          existingAreas={allAreas}
        />
      </Dialog>

      {/* Delete Year Confirmation */}
      <ConfirmDialog
        isOpen={yearToDelete !== null}
        onClose={() => setYearToDelete(null)}
        onConfirm={() => {
          if (yearToDelete) {
            deleteSeason(yearToDelete)
            setYearToDelete(null)
          }
        }}
        title="Delete Year"
        message={`Are you sure you want to delete ${yearToDelete}? All plantings and notes for this year will be permanently deleted.`}
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
      />

      {SHOW_ROTATION_SUGGESTIONS && autoRotateInfo && selectedArea && (
        <AutoRotateDialog
          isOpen={showAutoRotateDialog}
          onClose={() => setShowAutoRotateDialog(false)}
          areaName={selectedArea.name}
          selectedYear={selectedYear}
          info={autoRotateInfo}
          onRotate={handleAutoRotate}
        />
      )}
    </div>
  )
}

export default function AllotmentPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-zen-stone-50 zen-texture flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-zen-moss-600 animate-spin" />
      </div>
    }>
      <AllotmentPageContent />
    </Suspense>
  )
}
