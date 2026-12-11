import { expect, test } from '@playwright/test'
import { ACTS, ACT_STARTS, STRESS_REOPEN, campusRun, displayedQueue, locate, simulatedWeek } from '../src/components/campus/model'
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
  const run = campusRun(result)
  const [referenceCampus] = run.worlds
  const stressOpening = locate(ACT_STARTS[5])
  expect(simulatedWeek(stressOpening, run.horizon, !!run.stress)).toBe(0)
  expect(displayedQueue(run, referenceCampus, stressOpening.act, 0)).toBe(snapshot(result.baseline, 'high_demand', 0))
  const stressMidway = locate(ACT_STARTS[5] + ACTS[5].duration * (STRESS_REOPEN + .32))
  const midwayWeek = simulatedWeek(stressMidway, run.horizon, !!run.stress)
  expect(midwayWeek).toBeCloseTo(4)
  expect(displayedQueue(run, referenceCampus, stressMidway.act, 4)).toBe(snapshot(result.baseline, 'high_demand', 4))
  expect(displayedQueue(run, referenceCampus, stressMidway.act, 4.5)).toBeCloseTo(
    (snapshot(result.baseline, 'high_demand', 4) + snapshot(result.baseline, 'high_demand', 5)) / 2)
  const withStaffingShock = (plan: PlanResult): PlanResult => ({
    ...plan, scenarios: [...plan.scenarios, {
      ...plan.scenarios.find(({ name }) => name === 'normal')!, name: 'staff_shortage', target_fraction: 0,
    }],
  })
  const withBothShocks = campusRun({ ...result, baseline: withStaffingShock(result.baseline),
    candidates: result.candidates.map(withStaffingShock) })
  expect(withBothShocks.stress?.name).toBe('high_demand')
  const onlyStress = (plan: PlanResult) => ({ ...plan, scenarios: plan.scenarios.filter(({ name }) => name === 'high_demand') })
  expect(campusRun({ ...result, baseline: onlyStress(result.baseline), candidates: result.candidates.map(onlyStress) }).stress).toBeUndefined()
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
  await expect(explorer.getByRole('listitem').filter({ hasText: /^\d+ Qualifying$/ })).toHaveText(qualifyCount + ' Qualifying')
  await expect(explorer.getByRole('listitem').filter({ hasText: 'Excluded' })).toHaveText(result.rejected.length + ' Excluded')
  await expect(explorer.getByRole('listitem').filter({ hasText: 'Non-qualifying' }))
    .toHaveText((result.candidates.length - qualifyCount) + ' Non-qualifying')
  await expect(explorer.locator('.screening-marks > span')).toHaveCount(result.candidates.length + result.rejected.length + result.run_meta.feasible_untested)
  await expect(explorer.locator('.screening-conditions')).toContainText(result.baseline.scenarios.map(({ label }) => label).join(''))
  await expect(explorer.locator('.screening-world')).toHaveCount(3)
  await expect(explorer.locator('.screening-world').first()).toContainText(result.baseline.plan.label)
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
  const previousWeek = lab.getByRole('button', { name: 'Previous week' })
  const nextWeek = lab.getByRole('button', { name: 'Next week' })
  await week.press('Home')
  await expect(previousWeek).toBeDisabled()
  await expect(week).toHaveAttribute('aria-valuetext', 'Opening')
  await expect(baseline.locator('strong')).toHaveText('516')
  await expect(chart).toHaveAttribute('data-week', '0')
  await week.press('ArrowRight')
  await expect(chart).toHaveAttribute('data-week', '1')
  const normal = snapshot(result.baseline, 'normal', 1)
  await expect(baseline.locator('strong')).toHaveText(quantity.format(normal))
  await expect(baselinePoint).toHaveAttribute('data-pending', String(normal))
  await nextWeek.click()
  await expect(baselinePoint).toHaveAttribute('data-pending', String(snapshot(result.baseline, 'normal', 2)))
  await previousWeek.click()
  await expect(week).toHaveValue('1')
  await lab.getByRole('button', { name: 'Inspect No action', exact: true }).hover()
  await expect(baseline).toHaveAttribute('data-emphasized', 'true')

  const canvas = lab.locator('canvas')
  const normalImage = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  const normalScenario = lab.getByRole('radio', { name: 'Normal', exact: true })
  await normalScenario.press('ArrowRight')
  await expect(lab.getByRole('radio', { name: 'Demand +20%', exact: true })).toBeChecked()
  const stress = snapshot(result.baseline, 'high_demand', 1)
  expect(stress).not.toBe(normal)
  await expect(baseline.locator('strong')).toHaveText(quantity.format(stress))
  await expect(baselinePoint).toHaveAttribute('data-pending', String(stress))
  await expect(week).toHaveValue('1')
  expect(await canvas.evaluate((element: HTMLCanvasElement, earlier) => element.toDataURL() !== earlier, normalImage)).toBe(true)

  const options = lab.getByText('Comparison options', { exact: true })
  const alternativeSelect = lab.getByRole('combobox', { name: 'Alternative plan' })
  await expect(alternativeSelect).toBeHidden()
  await options.click()
  const previous = await alternativeSelect.inputValue()
  const alternative = result.candidates.find(({ plan }) => plan.id !== previous && plan.id !== result.qualifying_plan_id)
  if (!alternative) throw new Error('Expected a third evaluated intervention.')
  await alternativeSelect.selectOption(alternative.plan.id)
  const camera = lab.getByRole('combobox', { name: 'Campus view' })
  await camera.selectOption({ label: alternative.plan.label })
  await camera.press('Escape')
  await expect(alternativeSelect).toBeHidden()
  await expect(dialog).toBeVisible()
  const detail = lab.getByRole('region', { name: 'Campus details' })
  await expect(detail.getByRole('heading', { name: alternative.plan.label })).toBeVisible()
  const alternativePending = snapshot(alternative, 'high_demand', 1)
  await expect(counts.getByRole('listitem').filter({ hasText: alternative.plan.label }).locator('strong')).toHaveText(quantity.format(alternativePending))

  await lab.getByRole('button', { name: 'Reset to overview' }).click()
  await expect(inspect).toBeFocused()
  await inspect.click()
  await expect(week).toHaveValue(String(result.target.horizon_weeks))
  await expect(normalScenario).toBeChecked()
  await expect(nextWeek).toBeDisabled()
  await options.click()
  await alternativeSelect.selectOption(alternative.plan.id)
  await options.press('Escape')
  await lab.getByRole('button', { name: 'Inspect ' + alternative.plan.label, exact: true }).press('Enter')
  await detail.getByRole('button', { name: 'Open CrashTest' }).click()
  await expect(page.getByRole('region', { name: 'CrashTest results' }).locator('[data-crash-title]')).toHaveText(alternative.plan.label)
  await lab.getByRole('button', { name: 'Expand lab' }).click()
  await detail.getByRole('button', { name: 'Review decision brief' }).click()
  await expect(page.locator('[data-brief-title]')).toHaveText(alternative.plan.label)
  expect(modelRequests).toBe(1)
})
