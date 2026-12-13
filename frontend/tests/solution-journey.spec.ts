import { test, expect, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function openSignals(page: Page) {
  await page.goto('/')
  await button(page, 'Use demo university').click()
  await button(page, 'Continue').click()
  await button(page, 'Connect demo database').click()
  await expect(page.getByRole('heading', { name: 'What needs my attention today?', exact: true })).toBeVisible()
}

// Journey A: one selected solution stays the subject of the whole test.
test('a selected solution opens its own step-by-step test and reports only that plan', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignals(page)
  await page.locator('.problem-row').filter({ hasText: 'Cancelled appointments could help students waiting' })
    .getByRole('button', { name: 'View solutions' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.solution-option').first()).toContainText('Reuse cancelled appointments')
  await dialog.locator('.solution-option').first().getByRole('button', { name: 'Explore this solution' }).click()

  await expect(page.getByRole('heading', { name: 'Make cancelled appointments useful again.' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'How this solution works' })).toContainText('Find an eligible waiting student')
  await expect(page.locator('.solution-why')).toContainText('advance cancellations')
  await expect(page.locator('.solution-why')).toContainText('Not every unused slot can be reused')

  const job = page.waitForRequest('**/api/simulations/jobs')
  await button(page, 'See how much this could help').click()
  const request = (await job).postDataJSON()
  expect(request.focus).toEqual({ temporary_staff: 0, expedite_intake: false, recover_slots: true, recovery_pct: 50 })

  const outcome = page.locator('.solution-outcome')
  await expect(outcome).toBeVisible({ timeout: 30000 })
  await expect(outcome.locator('.outcome-tested')).toContainText('Reuse cancelled appointments')
  await expect(outcome.locator('.outcome-tested')).not.toContainText('temporary staff')
  await expect(outcome.getByRole('heading', { name: 'Does this solution help enough?' })).toBeVisible()
  await expect(outcome).toContainText('Required checks')
  await expect(page.getByRole('heading', { name: 'Without this solution vs with this solution' })).toBeVisible()
})

// Journey B: staffing shows a different mechanism, a different plan and delay results.
test('temporary staffing keeps its own mechanism and reports the cost of waiting', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignals(page)
  await button(page, "Understand what’s happening").click()
  await expect(page.getByText('What could be contributing?')).toBeVisible()
  await button(page, 'Explore how we can help').click()
  const card = page.locator('.solution-option').filter({ hasText: 'Add temporary counsellors' })
  await card.getByRole('button', { name: 'Explore this solution' }).click()

  await expect(page.getByRole('heading', { name: 'Bring in appointment capacity while the backlog clears.' })).toBeVisible()
  await expect(page.getByLabel('Staffing rule')).toHaveValue('no_permanent')
  await expect(page.locator('.solution-mechanism')).toContainText('Each adds five weekday slots')

  const job = page.waitForRequest('**/api/simulations/jobs')
  await button(page, 'See how much this could help').click()
  expect((await job).postDataJSON().focus).toEqual({ temporary_staff: 4, expedite_intake: false, recover_slots: false })

  const outcome = page.locator('.solution-outcome')
  await expect(outcome).toBeVisible({ timeout: 30000 })
  await expect(outcome.locator('.outcome-tested')).toContainText('temporary staff')
  await expect(outcome.locator('.outcome-figures')).toContainText('Appointment slots offered')

  const timing = page.getByRole('region', { name: 'What happens if we delay?' })
  await timing.scrollIntoViewIfNeeded()
  await expect(timing.locator('.delay-summary')).toBeVisible({ timeout: 30000 })
  await expect(timing.locator('.delay-summary')).toContainText('Start as planned')
  await expect(timing.locator('.delay-summary')).toContainText('Wait 1 week')
  await expect(timing.locator('.delay-summary')).toContainText('No action')
})

// Mode B: the broad search stays available and is clearly separated from one solution.
test('compare all solutions runs the broad search without a selected intervention', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignals(page)
  await page.locator('.problem-row').filter({ hasText: 'Cancelled appointments could help students waiting' })
    .getByRole('button', { name: 'View solutions' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Compare all solutions for me' }).click()

  await expect(page.getByRole('heading', { name: 'What would you like AFTERIF to achieve?' })).toBeVisible()
  const job = page.waitForRequest('**/api/simulations/jobs')
  await button(page, 'Explore possible futures').click()
  expect((await job).postDataJSON().focus).toBeUndefined()
  await expect(page.locator('.decision-brief')).toBeVisible({ timeout: 40000 })
  await expect(page.getByRole('region', { name: 'Explore possible futures laboratory' })).toBeVisible()
})

// P0: a failed focused solution must not displace the best qualifying plan in the broad search.
test('the broad search presents the best qualifying plan, not the earlier failed solution', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignals(page)
  await button(page, "Understand what’s happening").click()
  await button(page, 'Explore how we can help').click()
  await page.locator('.solution-option').filter({ hasText: 'Reuse cancelled appointments' })
    .getByRole('button', { name: 'Explore this solution' }).click()
  await button(page, 'See how much this could help').click()
  const outcome = page.locator('.solution-outcome')
  await expect(outcome).toBeVisible({ timeout: 30000 })
  await expect(outcome).toContainText('Insufficient improvement')

  await outcome.getByRole('button', { name: /See all tested alternatives/ }).click()
  await expect(page.getByRole('heading', { name: 'What would you like AFTERIF to achieve?' })).toBeVisible()
  const job = page.waitForRequest('**/api/simulations/jobs')
  await button(page, 'Explore possible futures').click()
  expect((await job).postDataJSON().focus).toBeUndefined()

  const brief = page.locator('.decision-brief')
  await expect(brief).toBeVisible({ timeout: 45000 })
  await expect(brief.locator('[data-brief-title]')).toContainText('4 temporary staff + Reuse cancelled appointments')
  await expect(brief).toContainText('Eligible for local approval')
  await expect(brief.locator('[data-brief-title]')).not.toHaveText('Reuse cancelled appointments')
  // The earlier focused result stays available in the decision trail.
  await expect(page.getByRole('region', { name: 'Decision trail' })).toContainText('Reuse cancelled appointments')
})

// P0: a revised budget must mark the earlier result historical and block drafting.
test('a revised budget blocks drafting the earlier qualifying plan', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignals(page)
  await button(page, "Understand what’s happening").click()
  await button(page, 'Explore how we can help').click()
  await page.locator('.solution-option').filter({ hasText: 'Try staffing and rebooking together' })
    .getByRole('button', { name: 'Explore this solution' }).click()
  await button(page, 'See how much this could help').click()
  const outcome = page.locator('.solution-outcome')
  await expect(outcome).toBeVisible({ timeout: 30000 })
  await expect(outcome).toContainText('Qualifies')
  const draft = outcome.getByRole('button', { name: /Draft the action plan/ })
  await expect(draft).toBeEnabled()

  await page.getByLabel('Planning budget (INR)').fill('150000')
  await expect(outcome).toContainText('These figures used the earlier goal or limits')
  await expect(draft).toBeDisabled()
})

// Changing the selected solution must not leave the earlier result in place.
test('switching the selected solution clears the earlier result before a new test', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignals(page)
  await page.locator('.problem-row').filter({ hasText: 'Cancelled appointments could help students waiting' })
    .getByRole('button', { name: 'View solutions' }).click()
  await page.getByRole('dialog').locator('.solution-option').first().getByRole('button', { name: 'Explore this solution' }).click()
  await button(page, 'See how much this could help').click()
  await expect(page.locator('.solution-outcome')).toBeVisible({ timeout: 30000 })
  await page.locator('.solution-outcome').getByRole('button', { name: 'Compare with temporary staffing' }).click()
  await expect(page.getByRole('heading', { name: 'Bring in appointment capacity while the backlog clears.' })).toBeVisible()
  await expect(page.locator('.solution-outcome')).toHaveCount(0)
})

async function exploreReuse(page: Page) {
  await page.locator('.problem-row').filter({ hasText: 'Cancelled appointments could help students waiting' })
    .getByRole('button', { name: 'View solutions' }).click()
  await page.getByRole('dialog').locator('.solution-option').first().getByRole('button', { name: 'Explore this solution' }).click()
  await expect(page.getByRole('heading', { name: 'Make cancelled appointments useful again.' })).toBeVisible()
}

// P0: a deep search must test the recovery intensity the screen offered, not another level.
test('a deep focused test keeps the advertised recovery intensity', async ({ page }) => {
  test.setTimeout(90_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignals(page)
  await exploreReuse(page)
  await page.getByText('Advanced settings', { exact: true }).click()
  await page.getByLabel('Search depth').selectOption('deep')
  const job = page.waitForRequest('**/api/simulations/jobs')
  await button(page, 'See how much this could help').click()
  expect((await job).postDataJSON().focus).toMatchObject({ recover_slots: true, recovery_pct: 50 })
  const outcome = page.locator('.solution-outcome')
  await expect(outcome).toBeVisible({ timeout: 40000 })
  await expect(outcome.locator('.outcome-tested')).toContainText('Recover 50%')
  await expect(outcome.locator('.outcome-tested')).not.toContainText(/Recover (25|75)%/)
})

// P0: an earlier test opens with its own solution, settings and figures, never under another heading.
test('reopening an earlier test keeps its own solution, settings and result', async ({ page }) => {
  test.setTimeout(150_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignals(page)
  await exploreReuse(page)
  await button(page, 'See how much this could help').click()
  const outcome = page.locator('.solution-outcome')
  await expect(outcome).toBeVisible({ timeout: 30000 })
  await expect(outcome).toContainText('Insufficient improvement')

  await outcome.getByRole('button', { name: 'Compare with temporary staffing' }).click()
  await expect(page.getByRole('heading', { name: 'Bring in appointment capacity while the backlog clears.' })).toBeVisible()
  const allowStaff = page.getByRole('button', { name: 'Allow temporary staffing to test this solution' })
  if (await allowStaff.count()) await allowStaff.click()
  await button(page, 'See how much this could help').click()
  await expect(page.locator('.solution-outcome')).toBeVisible({ timeout: 30000 })
  await expect(page.locator('.solution-outcome')).toContainText('temporary staff')

  const trail = page.getByRole('region', { name: 'Decision trail' })
  await expect(trail.locator('li')).toHaveCount(2)
  await trail.locator('li').filter({ hasText: 'Reuse cancelled appointments' }).getByRole('button', { name: 'Reopen' }).click()

  const earlier = page.getByRole('region', { name: 'Earlier test result' })
  await expect(earlier.getByRole('heading', { name: 'Reuse cancelled appointments', exact: true })).toBeVisible()
  await expect(earlier).toContainText('Insufficient improvement')
  await expect(earlier).toContainText('Reduce the typical completed first-appointment wait to 20 days within 8 weeks')
  await expect(earlier).toContainText('Temporary counsellors')
  await expect(earlier).toContainText('Normal conditions · Demand +20%')
  await earlier.getByRole('button', { name: 'Recorded evidence' }).click()
  const drawer = page.getByRole('dialog', { name: 'Evidence receipts' })
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Escape')

  await earlier.getByRole('button', { name: 'Back to the current test' }).click()
  await expect(earlier).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Bring in appointment capacity while the backlog clears.' })).toBeVisible()
  await expect(page.locator('.solution-outcome')).toContainText('temporary staff')

  await trail.locator('li').filter({ hasText: 'Add temporary counsellors' }).getByRole('button', { name: 'Reopen' }).click()
  await expect(page.getByRole('region', { name: 'Earlier test result' })
    .getByRole('heading', { name: 'Add temporary counsellors', exact: true })).toBeVisible()
})

test('leaving the planning screen and returning keeps the selected test', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignals(page)
  await exploreReuse(page)
  await button(page, 'See how much this could help').click()
  const outcome = page.locator('.solution-outcome')
  await expect(outcome).toBeVisible({ timeout: 30000 })

  await page.getByRole('button', { name: 'Understand · Workspace', exact: true }).click()
  await page.getByRole('button', { name: 'Explore', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Make cancelled appointments useful again.' })).toBeVisible()
  await expect(page.locator('.solution-outcome')).toContainText('Reuse cancelled appointments')
  await expect(page.getByRole('region', { name: 'Decision trail' })).toContainText('Reuse cancelled appointments')
})

// Persistence: a refresh keeps the problem, solution, goal and budget in this tab.
test('a refresh restores the selected problem, solution, goal and budget', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignals(page)
  await exploreReuse(page)
  await page.getByLabel('Goal value (days)').fill('21')
  await page.getByLabel('Planning budget (INR)').fill('150000')
  await button(page, 'See how much this could help').click()
  await expect(page.locator('.solution-outcome')).toBeVisible({ timeout: 30000 })

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Make cancelled appointments useful again.' })).toBeVisible({ timeout: 15000 })
  await expect(page.getByLabel('Goal value (days)')).toHaveValue('21')
  await expect(page.getByLabel('Planning budget (INR)')).toHaveValue('150000')
  await expect(page.locator('.solution-origin')).toContainText('Cancelled appointments')
  await expect(page.locator('.solution-outcome')).toBeVisible({ timeout: 20000 })
})

// Persistence: a stored result from another dataset must not look current.
test('a saved result is dropped when the dataset changed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignals(page)
  await exploreReuse(page)
  await page.getByLabel('Goal value (days)').fill('21')
  await button(page, 'See how much this could help').click()
  await expect(page.locator('.solution-outcome')).toBeVisible({ timeout: 30000 })

  await page.route('**/api/simulations/results/*', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    body.run_meta.dataset_version = 'changed-dataset'
    await route.fulfill({ response, json: body })
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Make cancelled appointments useful again.' })).toBeVisible({ timeout: 15000 })
  await expect(page.getByLabel('Goal value (days)')).toHaveValue('21')
  await expect(page.locator('.solution-outcome')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Decision trail' })).toHaveCount(0)
})

// Persistence: the comparison mode and the earlier tests survive a refresh.
test('a refresh restores the comparison mode and the decision trail', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignals(page)
  await exploreReuse(page)
  await button(page, 'See how much this could help').click()
  const outcome = page.locator('.solution-outcome')
  await expect(outcome).toBeVisible({ timeout: 30000 })
  await outcome.getByRole('button', { name: /See all tested alternatives/ }).click()
  await expect(page.getByRole('heading', { name: 'What would you like AFTERIF to achieve?' })).toBeVisible()
  await button(page, 'Explore possible futures').click()
  await expect(page.locator('.decision-brief')).toBeVisible({ timeout: 45000 })
  // The earlier test entered the trail when it finished, before the broad run started.
  const trail = page.getByRole('region', { name: 'Decision trail' })
  await expect(trail).toContainText('Reuse cancelled appointments')
  await expect(trail).toContainText('Current test')

  await page.reload()
  await expect(page.getByRole('heading', { name: 'What would you like AFTERIF to achieve?' })).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('region', { name: 'Decision trail' })).toContainText('Reuse cancelled appointments')
  await expect(page.locator('.decision-brief')).toBeVisible({ timeout: 20000 })
})

