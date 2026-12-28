import { test, expect, type Page } from '@playwright/test'
import { clearYjsIdbOnFirstLoad } from './utils/storage'
import { CURRENT_SCHEMA_VERSION, STORAGE_KEY } from '@/types/unified-allotment'

const thisYear = new Date().getFullYear()
const nextYear = thisYear + 1
const lastYear = thisYear - 1

/** An established plot: five seasons on record, two beds, one variety. */
async function seedEstablishedPlot(page: Page) {
  await page.addInitScript(({ version, storageKey, year }) => {
    if (localStorage.getItem(storageKey)) return
    const now = new Date().toISOString()
    const season = (y: number, areas: unknown[] = []) => ({
      year: y, status: y === year ? 'current' : 'historical', areas, createdAt: now, updatedAt: now,
    })
    localStorage.setItem(storageKey, JSON.stringify({
      version,
      meta: { name: 'My Allotment', setupCompleted: true, createdAt: now, updatedAt: now },
      layout: {
        areas: ['A', 'B'].map((n, i) => ({
          id: `bed-${n.toLowerCase()}`, name: `Bed ${n}`, kind: 'rotation-bed', canHavePlantings: true,
          gridPosition: { x: i * 3, y: 0, w: 2, h: 2 },
        })),
      },
      seasons: [
        season(year, [{ areaId: 'bed-a', rotationGroup: 'legumes', plantings: [{ id: 'p-now', plantId: 'peas' }] }]),
        season(year - 1, [{ areaId: 'bed-a', plantings: [{ id: 'p-last', plantId: 'kale' }] }]),
        season(year - 2), season(year - 3), season(year - 4),
      ],
      currentYear: year,
      maintenanceTasks: [],
      gardenEvents: [],
      varieties: [{ id: 'v1', plantId: 'peas', name: 'Kelvedon Wonder', seedsByYear: { [year]: 'have' } }],
    }))
    localStorage.setItem('bonnie-wee-plot-tours',
      JSON.stringify({ disabled: true, completed: [], dismissed: [], pageVisits: {} }))
  }, { version: CURRENT_SCHEMA_VERSION, storageKey: STORAGE_KEY, year: thisYear })
}

test.describe('Planning next year', () => {
  test.use({ viewport: { width: 375, height: 667 } })

  test.beforeEach(async ({ page }) => {
    await clearYjsIdbOnFirstLoad(page)
    await seedEstablishedPlot(page)
  })

  test('is one visible tap on a phone, however many seasons there are', async ({ page }) => {
    await page.goto('/allotment')
    const plan = page.getByRole('button', { name: `Plan ${nextYear}` })
    await expect(plan).toBeInViewport({ ratio: 1 })
    await plan.click()

    await expect(page.getByRole('button', { name: String(nextYear), exact: true })).toBeVisible()
    await expect(page.locator('[data-tour="empty-beds"]')).toContainText('Bed A')
    await expect(plan).toBeHidden()
  })

  test('leaves the log on this year', async ({ page }) => {
    await page.goto('/allotment')
    await page.getByRole('button', { name: `Plan ${nextYear}` }).click()
    await expect(page.getByRole('button', { name: String(nextYear), exact: true })).toBeVisible()

    await page.getByRole('navigation', { name: 'Sections' }).filter({ visible: true })
      .getByRole('link', { name: 'Log', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Quick Log' })).toBeVisible()
    await page.getByRole('button', { name: /Bed A/ }).click()
    await page.getByRole('button', { name: 'Note', exact: true }).click()
    await expect(page.getByRole('button', { name: /^Pea/ })).toBeVisible()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: /logged in Bed A/i })).toBeVisible()
  })

  test('a backdated entry goes into the season it happened in', async ({ page }) => {
    await page.goto('/log')
    await page.getByRole('button', { name: /Bed A/ }).click()
    await page.getByRole('button', { name: 'Note', exact: true }).click()
    await page.getByLabel('When').fill(`${lastYear}-06-15`)

    // Last year's crop is offered, not this year's
    await expect(page.getByRole('button', { name: /^Kale/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Pea/ })).toBeHidden()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: /logged in Bed A/i })).toBeVisible()

    // Read the document back: the confirmation alone says nothing about the year
    const logged = await page.evaluate(() =>
      window.__bwpTest?.snapshot()?.seasons
        .filter(s => s.areas.some(a => a.careLogs?.length))
        .map(s => s.year))
    expect(logged).toEqual([lastYear])
  })

  test('a date before the first season is refused, not moved', async ({ page }) => {
    await page.goto('/log')
    await page.getByRole('button', { name: /Bed A/ }).click()
    await page.getByRole('button', { name: 'Note', exact: true }).click()
    await page.getByLabel('When').fill(`${thisYear - 6}-06-15`)
    await expect(page.getByText(`There are no records for ${thisYear - 6}`)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  })

  test('a year link is used once, so a later choice survives a reload', async ({ page }) => {
    await page.goto(`/allotment?year=${nextYear}`)
    await expect(page.getByRole('button', { name: String(nextYear), exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page).toHaveURL(/\/allotment$/)
    await page.getByRole('button', { name: String(thisYear), exact: true }).click()
    await page.reload()
    await expect(page.getByRole('button', { name: String(thisYear), exact: true })).toHaveAttribute('aria-pressed', 'true')
  })

  test('tapping outside closes the bed sheet', async ({ page }) => {
    await page.goto('/allotment')
    await page.locator('[class*="react-grid-item"]').first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.mouse.click(180, 20)
    await expect(page.getByRole('dialog')).toBeHidden()
  })

  test('turning a tablet keeps a half-written note', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 })
    await page.goto('/allotment')
    const bedA = page.locator('[class*="react-grid-item"]').first()
    const note = page.getByPlaceholder('Enter your note...')
    await bedA.click()
    await page.getByRole('button', { name: 'Add note' }).click()
    await note.fill('Slugs by the path')

    await page.setViewportSize({ width: 1024, height: 768 })
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(note).toHaveValue('Slugs by the path')

    await page.setViewportSize({ width: 768, height: 1024 })
    await expect(note).toBeHidden()
    await bedA.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(note).toHaveValue('Slugs by the path')
  })

  test('Escape closes the planting, not the bed sheet under it', async ({ page }) => {
    await page.goto('/allotment')
    await page.locator('[class*="react-grid-item"]').first().click()
    const sheet = page.getByRole('dialog', { name: /Bed A in/ })
    await sheet.getByRole('button', { name: /View details for Pea/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(2)
    // An edit re-renders the page beneath, which re-registers both key handlers
    await page.getByRole('dialog').last().getByRole('tab', { name: 'Dates' }).click()
    await page.getByLabel('Sow Method').selectOption({ index: 1 })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await expect(sheet).toBeVisible()
  })

  test('This Month opens this year\'s beds while next year is being planned', async ({ page }) => {
    await page.goto('/allotment')
    await page.getByRole('button', { name: `Plan ${nextYear}` }).click()
    await expect(page.getByRole('button', { name: String(nextYear), exact: true })).toHaveAttribute('aria-pressed', 'true')

    await page.goto('/this-month')
    await page.getByRole('link', { name: 'View All' }).click()
    await expect(page.getByRole('button', { name: String(thisYear), exact: true })).toHaveAttribute('aria-pressed', 'true')
  })

  test('brings this year\'s seeds over in one tap', async ({ page }) => {
    await page.goto(`/seeds?year=${nextYear}`)
    await page.getByRole('button', { name: 'Bring over 1 variety' }).click()
    await page.getByRole('button', { name: 'Expand all' }).click()
    await expect(page.getByText('Kelvedon Wonder')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Need', exact: true })).toBeVisible()

    // Still there without the link, before the season itself is started
    await page.goto('/seeds')
    await expect(page.getByRole('button', { name: String(nextYear), exact: true })).toBeVisible()
  })
})
