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
  expect(request.focus).toEqual({ temporary_staff: 0, expedite_intake: false, recover_slots: true })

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

  await expect(page.getByRole('heading', { name: 'Set a goal and limits' })).toBeVisible()
  const job = page.waitForRequest('**/api/simulations/jobs')
  await button(page, 'Explore possible futures').click()
  expect((await job).postDataJSON().focus).toBeUndefined()
  await expect(page.locator('.decision-brief')).toBeVisible({ timeout: 40000 })
  await expect(page.getByRole('region', { name: 'Explore possible futures laboratory' })).toBeVisible()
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
