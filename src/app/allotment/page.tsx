'use client'

import { useState, useMemo, useCallback, useEffect, Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  Map,
  AlertTriangle,
  Leaf,
  Loader2,
  TreeDeciduous,
  Sprout
} from 'lucide-react'
import { getVegetableName } from '@/lib/vegetable-database'
import { getNextRotationGroup, ROTATION_GROUP_DISPLAY, getVegetablesForRotationGroup } from '@/lib/rotation'
import { RotationGroup } from '@/types/garden-planner'
import { NewPlanting, AreaSeason, GridPosition } from '@/types/unified-allotment'
import { useAllotment } from '@/hooks/useAllotment'
import { useBedDeepLink } from '@/hooks/allotment/useBedDeepLink'
import { ArrowRight } from 'lucide-react'
import { SHOW_ROTATION_SUGGESTIONS } from '@/config/release-visibility'
import AllotmentGrid from '@/components/allotment/AllotmentGrid'
import Dialog, { ConfirmDialog } from '@/components/ui/Dialog'
import YearPicker from '@/components/allotment/YearPicker'
import SeasonStatusWidget from '@/components/allotment/SeasonStatusWidget'
import LastSeasonPanel from '@/components/allotment/LastSeasonPanel'
import AddPlantingForm from '@/components/allotment/AddPlantingForm'
import AddAreaForm from '@/components/allotment/AddAreaForm'
import EditAreaForm from '@/components/allotment/EditAreaForm'
import ItemDetailSwitcher from '@/components/allotment/details/ItemDetailSwitcher'
import MobileAreaBottomSheet from '@/components/allotment/MobileAreaBottomSheet'
import MobileFloatingActions from '@/components/allotment/MobileFloatingActions'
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
    getRotationBeds,
    getPerennialBeds,
    clearSaveError,
    getAreaNotes,
    addAreaNote,
    updateAreaNote,
    removeAreaNote,
    updateRotationGroup,
    // v10 Area getters
    getArea,
    getAreasByKind,
    getAllAreas,
    addArea,
    updateArea,
    archiveArea,
    // Variety operations
    getVarietiesForYear,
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
  const [showEditAreaDialog, setShowEditAreaDialog] = useState(false)
  const [yearToDelete, setYearToDelete] = useState<number | null>(null)
  const [showAutoRotateDialog, setShowAutoRotateDialog] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [showMobileSheet, setShowMobileSheet] = useState(false)

  // Detect mobile viewport
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768)
    }
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  // Handle query parameters for deep linking from other pages — fires once
  // per query value so later resizes/mutations don't clobber the selection.
  const openMobileSheet = useCallback(() => setShowMobileSheet(true), [])
  useBedDeepLink({
    bedIdFromQuery,
    isLoading,
    isMobile,
    selectItem,
    onMobileArrival: openMobileSheet,
  })

  const currentYear = new Date().getFullYear()

  const selectedPlantings = selectedBedId ? getPlantings(selectedBedId) : []

  // Stable reference so LastSeasonPanel's memoized evaluation only re-runs
  // when the underlying data changes (same pattern as useTodayData).
  const allAreas = useMemo(() => getAllAreas(), [getAllAreas])

  // Quick stats for empty state
  const quickStats = useMemo(() => ({
    rotationBeds: getRotationBeds().length,
    perennialBeds: getPerennialBeds().length,
    permanentPlantings: getAreasByKind('tree').length + getAreasByKind('berry').length,
  }), [getRotationBeds, getPerennialBeds, getAreasByKind])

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
    if (ref && isMobile) {
      setShowMobileSheet(true)
    }
  }, [selectItem, isMobile])

  // Close mobile sheet and clear selection
  const handleCloseMobileSheet = useCallback(() => {
    setShowMobileSheet(false)
  }, [])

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

  return (
    <div className="min-h-screen bg-zen-stone-50 zen-texture">
      {/* Header */}
      <header className="bg-white border-b border-zen-stone-200 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Map className="w-7 h-7 text-zen-moss-600 flex-shrink-0" />
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-display text-zen-ink-800 truncate">
                  Plot Layout
                </h1>
                <p className="text-xs text-zen-stone-500 truncate">{data?.meta.location || 'Edinburgh, Scotland'}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0 w-full sm:w-auto overflow-x-auto">
              <Link
                href="/seeds"
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-zen-ink-600 hover:bg-zen-stone-100 rounded-zen transition whitespace-nowrap"
              >
                <Sprout className="w-4 h-4" />
                <span className="hidden sm:inline">Seeds</span>
              </Link>
              <Link
                href="/this-month"
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-zen-ink-600 hover:bg-zen-stone-100 rounded-zen transition whitespace-nowrap"
              >
                <TreeDeciduous className="w-4 h-4" />
                <span className="hidden sm:inline">Care</span>
              </Link>
              <PageTour tourId="allotment" />
            </div>
          </div>
        </div>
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

      {/* Season Status Widget */}
      <div className="max-w-6xl mx-auto px-4 py-2" data-tour="season-status">
        <SeasonStatusWidget
          bedsNeedingRotation={getRotationBeds().filter(b => getPlantings(b.id).length === 0).length}
          totalRotationBeds={getRotationBeds().length}
          varietiesCount={getVarietiesForYear(selectedYear - 1).length}
        />
      </div>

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

              {/* Spatial Grid Layout — the grid manages its own horizontal
                  scroll so the layout stays legible on mobile. */}
              <AllotmentGrid
                onItemSelect={handleItemSelect}
                selectedItemRef={selectedItemRef}
                getPlantingsForBed={getPlantings}
                areas={getAllAreas()}
                areaSeasons={currentSeason?.areas}
                selectedYear={selectedYear}
                onPositionChange={handlePositionChange}
                onAddArea={() => setShowAddAreaDialog(true)}
              />
            </div>
          </div>

          {/* Sidebar - Item Details (hidden on mobile) */}
          <div className="hidden lg:block lg:col-span-1 w-full" data-tour="item-detail">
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
              quickStats={quickStats}
            />
          </div>
        </div>
      </div>

      {/* Add Planting Dialog - Accessible */}
      {(() => {
        const selectedArea = selectedBedId ? getArea(selectedBedId) : null
        return (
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
              initialCategoryFilter={selectedArea?.kind === 'berry' ? 'berries' : 'all'}
              initialPlantId={addDialogPrefilledPlantId}
              areaId={selectedBedId ?? undefined}
            />
          </Dialog>
        )
      })()}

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
          existingAreas={getAllAreas()}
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

      {/* Mobile Floating Actions */}
      {isMobile && (
        <MobileFloatingActions
          onAddArea={() => setShowAddAreaDialog(true)}
          onAddPlanting={selectedBedId ? () => openAddDialog() : undefined}
          hasSelectedArea={!!selectedBedId}
        />
      )}

      {/* Mobile Area Bottom Sheet */}
      {isMobile && showMobileSheet && selectedItemRef && (
        <MobileAreaBottomSheet
          selectedItemRef={selectedItemRef}
          getArea={getArea}
          getAreaSeason={getAreaSeason}
          getPlantings={getPlantings}
          getAreaNotes={getAreaNotes}
          getPreviousYearRotation={getPreviousRotation}
          selectedYear={selectedYear}
          varieties={data?.varieties || []}
          onAddPlanting={openAddDialog}
          onDeletePlanting={handleDeletePlanting}
          onUpdatePlanting={(plantingId, updates) => selectedBedId && updatePlanting(selectedBedId, plantingId, updates)}
          onAddNote={(note) => selectedBedId && addAreaNote(selectedBedId, note)}
          onUpdateNote={(noteId, updates) => selectedBedId && updateAreaNote(selectedBedId, noteId, updates)}
          onRemoveNote={(noteId) => selectedBedId && removeAreaNote(selectedBedId, noteId)}
          onUpdateRotation={(group) => selectedBedId && updateRotationGroup(selectedBedId, group)}
          onAutoRotate={() => setShowAutoRotateDialog(true)}
          onEditArea={() => setShowEditAreaDialog(true)}
          onArchiveArea={handleArchiveArea}
          onClose={handleCloseMobileSheet}
        />
      )}

      {/* Edit Area Dialog (for mobile) */}
      {selectedBedId && (() => {
        const areaToEdit = getArea(selectedBedId)
        if (!areaToEdit) return null
        return (
          <Dialog
            isOpen={showEditAreaDialog}
            onClose={() => setShowEditAreaDialog(false)}
            title="Edit Area"
            description="Update the details for this area."
            maxWidth="lg"
          >
            <EditAreaForm
              area={areaToEdit}
              onSubmit={(areaId, updates) => {
                updateArea(areaId, updates)
                setShowEditAreaDialog(false)
              }}
              onCancel={() => setShowEditAreaDialog(false)}
            />
          </Dialog>
        )
      })()}

      {/* Auto-rotate Dialog */}
      {SHOW_ROTATION_SUGGESTIONS && autoRotateInfo && selectedBedId && (() => {
        const areaData = getArea(selectedBedId)
        if (!areaData) return null

        const previousDisplay = ROTATION_GROUP_DISPLAY[autoRotateInfo.previousGroup]
        const suggestedDisplay = ROTATION_GROUP_DISPLAY[autoRotateInfo.suggestedGroup]
        const suggestedVegNames = autoRotateInfo.suggestedVegetables
          .slice(0, 3)
          .map(id => getVegetableName(id))
          .filter(Boolean)

        return (
          <Dialog
            isOpen={showAutoRotateDialog}
            onClose={() => setShowAutoRotateDialog(false)}
            title="Auto-rotate Bed for Soil Health"
            description={`Rotate ${areaData.name} to maintain healthy soil and prevent disease buildup.`}
          >
            <div className="space-y-4">
              {/* Rotation Flow */}
              <div className="bg-zen-moss-50 border border-zen-moss-200 rounded-zen p-4">
                <div className="flex items-center justify-center gap-4">
                  <div className="text-center">
                    <div className="text-2xl mb-1">{previousDisplay?.emoji}</div>
                    <div className="text-sm font-medium text-zen-ink-700">{previousDisplay?.name}</div>
                    <div className="text-xs text-zen-stone-500">{autoRotateInfo.previousYear}</div>
                  </div>
                  <ArrowRight className="w-6 h-6 text-zen-moss-600" />
                  <div className="text-center">
                    <div className="text-2xl mb-1">{suggestedDisplay?.emoji}</div>
                    <div className="text-sm font-medium text-zen-moss-700">{suggestedDisplay?.name}</div>
                    <div className="text-xs text-zen-moss-600">{selectedYear}</div>
                  </div>
                </div>
              </div>

              {/* Why this matters */}
              <div className="text-sm text-zen-stone-600">
                <p className="font-medium text-zen-ink-700 mb-1">Why rotate?</p>
                <p>
                  Crop rotation prevents soil nutrient depletion and reduces pest and disease buildup.
                  Each plant family uses different nutrients and attracts different pests.
                </p>
              </div>

              {/* Suggested vegetables preview */}
              {suggestedVegNames.length > 0 && (
                <div>
                  <p className="text-sm font-medium text-zen-ink-700 mb-2">
                    Suggested {suggestedDisplay?.name.toLowerCase()} to plant:
                  </p>
                  <div className="bg-zen-stone-50 rounded-zen p-3 space-y-1">
                    {suggestedVegNames.map((name, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-sm text-zen-ink-700">
                        <span className="text-zen-stone-400">•</span>
                        <span>{name}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-zen-stone-500 mt-2">
                    You can add these automatically or choose your own later.
                  </p>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-col gap-2 pt-2">
                <button
                  onClick={() => handleAutoRotate(true)}
                  className="zen-btn-primary w-full"
                >
                  Rotate & Add Suggested Plants
                </button>
                <button
                  onClick={() => handleAutoRotate(false)}
                  className="zen-btn-secondary w-full"
                >
                  Just Rotate (I&apos;ll add plants myself)
                </button>
                <button
                  onClick={() => setShowAutoRotateDialog(false)}
                  className="w-full px-4 py-2 text-zen-stone-600 hover:text-zen-ink-800 transition text-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          </Dialog>
        )
      })()}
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
