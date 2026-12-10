import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

async function capture(page: Page, name: string) {
  const folder = process.env.AFTERIF_CAPTURE_DIR
  if (folder) await page.screenshot({ path: join(folder, name + '.png'), animations: 'disabled' })
}

test('evidence-led investigation, paired stress tests, and persistent local approval', async ({ page }) => {
  const browserErrors: string[] = []
  const remoteRequests: string[] = []
  page.on('pageerror', (error) => browserErrors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') browserErrors.push(message.text()) })
  page.on('request', (request) => {
    if (!new URL(request.url()).hostname.match(/^(127\.0\.0\.1|localhost)$/)) remoteRequests.push(request.url())
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Wellbeing intelligence' })).toBeVisible()
  await expect(page.getByText('Synthetic demo data')).toBeVisible()
  await expect(page.getByText('Demo mode · limited supported intents')).toBeVisible()
  await expect(page.getByText('108 pending over 21 days')).toBeVisible()
  const trend = page.getByRole('region', { name: 'Demand vs. first appointments' })
  await expect(trend.locator('svg.recharts-surface')).toBeVisible()
  await capture(page, 'workspace')
  await trend.getByRole('button', { name: 'Show accessible table' }).click()
  await expect(trend.getByRole('table')).toBeVisible()
  await trend.getByRole('button', { name: 'Proof' }).click()
  const drawer = page.getByRole('dialog', { name: 'Evidence receipts' })
  await expect(drawer.getByText('Weekly referral and first-appointment counts')).toBeVisible()
  await expect(drawer.getByText('Calculation')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)

  await page.getByRole('button', { name: 'Why are first appointments taking so long?' }).click()
  await expect(page.getByText('The median first wait was 21 days', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Open evidence for finding 1' }).click()
  await expect(drawer.getByRole('heading', { name: 'First-appointment wait' })).toBeVisible()
  await page.keyboard.press('Escape')

  const composer = page.getByRole('textbox', { name: 'Ask an operations question' })
  await composer.fill('Can we reduce typical waiting time to 10 days in 8 weeks, with a budget of Rs 200,000 and no permanent hiring?')
  await composer.press('Enter')
  await page.getByRole('button', { name: 'Compare interventions' }).click()
  await expect(page.getByRole('heading', { name: 'Intervention comparison' })).toBeVisible()
  await expect(page.getByText('The tested options fell short of the guarded goal in this preview.')).toBeVisible()
  await expect(page.getByLabel('Target (days)', { exact: true })).toHaveValue('10')
  await expect(page.getByLabel('Budget (INR)')).toHaveValue('200000')
  await page.getByRole('button', { name: 'Break my decision' }).click()
  await expect(page.getByLabel('Custom demand increase (%)')).toHaveValue('20')
  await expect(page.getByRole('row', { name: /Custom stress/ })).toBeVisible()

  await page.getByLabel('Target (days)', { exact: true }).fill('35')
  await page.getByText('Parallel Futures settings', { exact: true }).click()
  for (const label of ['Exam-period spike', 'Two staff unavailable', 'Combined demand and staffing shock', 'Custom stress']) {
    await page.getByRole('checkbox', { name: label, exact: true }).uncheck()
  }
  await page.getByRole('button', { name: 'Run Parallel Futures' }).click()
  await expect(page.getByText('158 of 158 plan–future runs')).toBeVisible()
  await expect(page.getByText('passed the operational gates and independent seed check.', { exact: false })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'CrashTest', exact: true })).toBeVisible()
  await capture(page, 'parallel-futures')
  await page.getByRole('button', { name: 'Draft action plan' }).click()
  const draft = page.getByRole('dialog', { name: 'Draft action plan' })
  await expect(draft.getByLabel('Responsible university role')).toHaveValue('Wellbeing Operations Lead')
  await draft.getByRole('button', { name: 'Save local draft' }).click()
  await page.getByRole('button', { name: 'Approve in demo' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Approved locally' })).toBeVisible()
  await expect(page.getByText('Awaiting follow-up data')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Decisions', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Approved locally' })).toBeVisible()
  expect(browserErrors).toEqual([])
  expect(remoteRequests).toEqual([])
})

for (const width of [1024, 390]) {
  test('workspace fits a ' + width + 'px viewport', async ({ page }) => {
    await page.setViewportSize({ width, height: 880 })
    await page.goto('/')
    await expect(page.getByRole('region', { name: 'Demand vs. first appointments' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Conversation', exact: true })).toBeVisible()
    const size = await page.evaluate(() => ({ view: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }))
    expect(size.scroll).toBeLessThanOrEqual(size.view)
    await capture(page, 'workspace-' + width)
  })
}

test('multi-measure investigation opens the evidence canvas and carries a comparison back into chat', async ({ page }) => {
  await page.goto('/')
  const composer = page.getByRole('textbox', { name: 'Ask an operations question' })
  await expect(composer).toBeInViewport()
  await composer.fill('Compare referrals and backlog from the last four weeks with the previous four weeks.')
  await composer.press('Enter')
  const referral = page.getByRole('region', { name: 'New referrals across comparable periods' })
  await expect(referral).toBeVisible()
  await expect(page.getByRole('region', { name: 'Pending referrals across comparable periods' })).toBeVisible()
  await referral.getByRole('button', { name: 'Proof' }).click()
  const drawer = page.getByRole('dialog', { name: 'Evidence receipts' })
  await expect(drawer.getByText('The same measure calculated over each equal-length window.')).toBeVisible()
  await page.keyboard.press('Escape')

  await composer.fill('Can we reduce the median first wait to 18 days in 8 weeks with a budget under ₹1 lakh?')
  await composer.press('Enter')
  await page.getByRole('button', { name: 'Compare interventions' }).last().click()
  await expect(page.getByLabel('Budget (INR)')).toHaveValue('100000')
  await page.getByRole('button', { name: 'Ask about this comparison' }).click()
  await expect(page.getByText(/Effectiveness · (pass|fail)/).last()).toBeVisible()
  await expect(page.getByLabel('Conversation context').getByText(/Budget/)).toBeVisible()
})

test('Deep search renders the actual paired queue and search counts', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Parallel Futures', exact: true }).click()
  await page.getByText('Parallel Futures settings', { exact: true }).click()
  await page.getByLabel('Search depth').selectOption('deep')
  await page.getByLabel('Candidate cap').fill('24')
  await page.getByLabel('Samples per scenario').fill('2')
  await page.getByRole('button', { name: 'Run Parallel Futures' }).click()
  await expect(page.getByText('265 of 265 plan–future runs')).toBeVisible()
  await expect(page.getByText('24 selected plans', { exact: false })).toBeVisible()
  await expect(page.getByText('Common opening queue')).toBeVisible()
  await page.getByLabel('Future scenario').selectOption('combined')
  const chart = page.getByRole('region', { name: 'Pending referrals across the horizon' })
  await chart.getByRole('button', { name: 'Show accessible table' }).click()
  const table = chart.getByRole('table')
  await expect(table.getByRole('row', { name: /Opening.*516/ })).toBeVisible()
  await expect(table.getByRole('row', { name: /Week 8/ })).toBeVisible()
})
