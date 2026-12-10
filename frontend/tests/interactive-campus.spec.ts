import { expect, test } from '@playwright/test'
import type { PlanResult, Simulation } from '../src/types'

const quantity = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 })

function snapshot(plan: PlanResult, scenario: string, week: number) {
  const point = plan.scenarios.find(({ name }) => name === scenario)?.queue?.find((item) => item.week === week)
  if (!point) throw new Error('Expected a modeled queue snapshot at week ' + week)
  return point.pending
}

test('inspect saved scenarios and alternative campuses without another model run', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1366, height: 768 })
  let modelRequests = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/api\/simulations\/(preview|jobs)$/.test(request.url())) modelRequests++
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Parallel Futures', exact: true }).click()
  const saved = page.waitForResponse((response) => response.ok() && /\/api\/simulations\/results\//.test(response.url()))
  await page.getByRole('button', { name: 'Explore Futures' }).click()
  const result = await (await saved).json() as Simulation
  expect(result.run_meta.actual_runs).toBe(158)
  const lab = page.getByRole('region', { name: 'Parallel Futures laboratory' })
  await lab.getByRole('button', { name: 'Expand lab' }).click()

  const search = lab.getByRole('button', { name: 'Future Explorer', exact: true })
  await search.click()
  const explorer = lab.getByRole('region', { name: 'Future Explorer', exact: true })
  await expect(explorer.locator('dd')).toHaveText([
    String(result.run_meta.candidates_tested), String(result.baseline.scenarios.length),
    String(result.run_meta.futures), '158',
  ])
  const qualifyCount = result.candidates.filter(({ eligible }) => eligible).length
  await expect(explorer.getByRole('listitem').filter({ hasText: 'Qualifying' })).toHaveText(qualifyCount + ' Qualifying')
  await expect(explorer.getByRole('listitem').filter({ hasText: 'Excluded' })).toHaveText(result.rejected.length + ' Excluded')
  await search.click()
  await expect(explorer).toBeHidden()

  const inspect = lab.getByRole('button', { name: 'Inspect futures' })
  await inspect.click()
  const week = lab.getByRole('slider', { name: 'Simulation week' })
  await expect(week).toBeFocused()
  const dialog = page.getByRole('dialog', { name: 'Expanded Parallel Futures lab' })
  await expect.poll(() => dialog.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1)
  const counts = lab.getByRole('list', { name: 'Queue by campus' })
  const baseline = counts.getByRole('listitem').filter({ hasText: 'No action' })
  const chart = lab.locator('.inspection-chart')
  const baselinePoint = chart.locator('[data-plan="' + result.baseline.plan.id + '"]')
  await week.press('Home')
  await expect(week).toHaveAttribute('aria-valuetext', 'Opening')
  await expect(baseline.locator('strong')).toHaveText('516')
  await expect(chart).toHaveAttribute('data-week', '0')
  await week.press('ArrowRight')
  await expect(chart).toHaveAttribute('data-week', '1')
  const normal = snapshot(result.baseline, 'normal', 1)
  await expect(baseline.locator('strong')).toHaveText(quantity.format(normal))
  await expect(baselinePoint).toHaveAttribute('data-pending', String(normal))

  const canvas = lab.locator('canvas')
  const normalImage = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  await lab.getByRole('combobox', { name: 'Scenario', exact: true }).selectOption('high_demand')
  const stress = snapshot(result.baseline, 'high_demand', 1)
  expect(stress).not.toBe(normal)
  await expect(baseline.locator('strong')).toHaveText(quantity.format(stress))
  await expect(baselinePoint).toHaveAttribute('data-pending', String(stress))
  await expect(week).toHaveValue('1')
  expect(await canvas.evaluate((element: HTMLCanvasElement, earlier) => element.toDataURL() !== earlier, normalImage)).toBe(true)

  const alternativeSelect = lab.getByRole('combobox', { name: 'Alternative plan' })
  const previous = await alternativeSelect.inputValue()
  const alternative = result.candidates.find(({ plan }) => plan.id !== previous && plan.id !== result.qualifying_plan_id)
  if (!alternative) throw new Error('Expected a third evaluated intervention.')
  await alternativeSelect.selectOption(alternative.plan.id)
  const camera = lab.getByRole('combobox', { name: 'Campus view' })
  await camera.selectOption({ label: alternative.plan.label })
  const detail = lab.getByRole('region', { name: 'Campus details' })
  await expect(detail.getByRole('heading', { name: alternative.plan.label })).toBeVisible()
  const alternativePending = snapshot(alternative, 'high_demand', 1)
  await expect(counts.getByRole('listitem').filter({ hasText: alternative.plan.label }).locator('strong')).toHaveText(quantity.format(alternativePending))

  await lab.getByRole('button', { name: 'Reset to overview' }).click()
  await expect(inspect).toBeFocused()
  await inspect.click()
  await expect(week).toHaveValue(String(result.target.horizon_weeks))
  await expect(lab.getByRole('combobox', { name: 'Scenario', exact: true })).toHaveValue('normal')
  await alternativeSelect.selectOption(alternative.plan.id)
  await camera.selectOption({ label: alternative.plan.label })
  await detail.getByRole('button', { name: 'Open CrashTest' }).click()
  await expect(page.getByRole('region', { name: 'CrashTest results' }).locator('[data-crash-title]')).toHaveText(alternative.plan.label)
  await lab.getByRole('button', { name: 'Expand lab' }).click()
  await detail.getByRole('button', { name: 'Review decision brief' }).click()
  await expect(page.locator('[data-brief-title]')).toHaveText(alternative.plan.label)
  expect(modelRequests).toBe(1)
})
