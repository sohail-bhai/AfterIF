import { openWorkspace } from './openWorkspace'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { number } from '../src/api'
import { nonDominated } from '../src/components/DecisionFrontier'
import type { Constraints, Goal, Job, Scenario, Scope, Simulation } from '../src/types'

type RunInput = { target: Goal; constraints: Constraints; scope: Scope; scenario_set: Scenario[]; seed: number }

test('the cost-outcome frontier retains exact ties and removes strictly worse options', () => {
  const point = (id: string, cost: number, value: number) => ({ id, plan: { modeled_cost_inr: cost }, value })
  const points = [point('low cost', 20, 32), point('tie', 20, 32), point('slower', 20, 34),
    point('dearer', 21, 32), point('faster', 23, 30), point('slower and dearer', 25, 31)]
  expect(nonDominated(points).map(({ id }) => id)).toEqual(['low cost', 'tie', 'faster'])
})

function captureRun(page: Page, cached = false) {
  const submitted = page.waitForResponse((response) => response.request().method() === 'POST' &&
    response.url().endsWith('/api/simulations/jobs'))
  const completed = page.waitForResponse((response) => response.ok() && /\/api\/simulations\/results\//.test(response.url()))
  return async () => {
    const response = await submitted
    expect(response.ok()).toBe(true)
    const job = await response.json() as Job
    const input = response.request().postDataJSON() as RunInput
    const result = await (await completed).json() as Simulation
    expect(job.cache_hit).toBe(cached)
    expect(result.run_meta.input_hash).toBe(job.input_hash)
    expect(result.run_meta.status).toBe('complete')
    expect(result.run_meta.actual_runs).toBeGreaterThan(0)
    return { input, result, job }
  }
}

async function prepare(page: Page, days = '20') {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openWorkspace(page)
  await page.getByRole('button', { name: 'Why are first appointments taking so long?', exact: true }).click()
  await page.getByRole('button', { name: 'Set a service goal', exact: true }).click()
  await page.getByLabel('Goal value (days)', { exact: true }).fill(days)
  const save = captureRun(page)
  await page.getByRole('button', { name: 'Explore possible futures', exact: true }).click()
  const previous = await save()
  const lab = page.getByRole('region', { name: 'Explore possible futures laboratory' })
  if (previous.result.candidates.filter(({ eligible }) => eligible).length > 1) {
    await lab.getByRole('button', { name: 'Compare the plans', exact: true }).click()
    await lab.getByRole('navigation', { name: 'Playback stages' }).getByRole('button', { name: 'Decide', exact: true }).click()
  }
  await lab.getByRole('button', { name: 'Review the result', exact: true }).click()
  const brief = page.getByRole('region', { name: 'Recommended intervention' })
  await expect(brief.getByRole('button', { name: 'Draft action plan' })).toBeEnabled()
  const plan = previous.result.candidates.find(({ plan }) => plan.id === previous.result.qualifying_plan_id)!
  expect(plan.eligible).toBe(true)
  return { previous, plan, brief, lab }
}

async function openChallenge(page: Page, brief: Locator, assumption: string) {
  await brief.getByRole('button', { name: 'Challenge this decision' }).press('Enter')
  const editor = page.getByRole('dialog', { name: 'Challenge this decision' })
  await editor.getByRole('radio', { name: assumption, exact: true }).check()
  return editor
}

test('a lower budget preserves the previous decision and can qualify a different plan', async ({ page }) => {
  const { previous, plan, brief } = await prepare(page, '40')
  const budget = page.getByLabel('Planning budget (INR)', { exact: true })
  await budget.fill('185000')
  await expect(page.getByRole('region', { name: 'Previous decision brief' }).getByText('Needs a new test')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Draft action plan' })).toHaveCount(0)
  await budget.fill('200000')

  const editor = await openChallenge(page, brief, 'Reduce the available budget')
  await expect(editor.getByText('₹2,00,000', { exact: true })).toBeVisible()
  const revisedBudget = editor.getByLabel('New budget (₹)', { exact: true })
  await revisedBudget.fill('200000')
  expect(await revisedBudget.evaluate((field: HTMLInputElement) => field.validity.rangeOverflow)).toBe(true)
  await revisedBudget.fill('185000')
  const save = captureRun(page)
  const summary = page.getByRole('region', { name: 'Decision challenge' })

  let releaseSubmission: () => void = () => {}
  const pendingSubmission = new Promise<void>((resolve) => { releaseSubmission = resolve })
  await page.route('**/api/simulations/jobs', async (route) => {
    await pendingSubmission
    await route.continue()
  }, { times: 1 })
  try {
    await editor.getByRole('button', { name: 'Retest plans' }).click()
    await expect(editor).toBeHidden()
    await expect(summary.getByRole('status')).toHaveText('Testing updated assumptions')
    await expect(summary.getByRole('heading', { name: plan.plan.label })).toBeVisible()
    await expect(summary.getByRole('progressbar', { name: 'Updated test progress' })).toBeVisible()
    await expect(summary.locator('.challenge-campus:not([data-template])')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Draft action plan' })).toHaveCount(0)
  } finally {
    releaseSubmission()
  }
  const updated = await save()
  expect(updated.input).toEqual({ ...previous.input, constraints: { ...previous.input.constraints, budget_inr: 185000 } })
  expect(updated.result.id).not.toBe(previous.result.id)
  expect(updated.result.run_meta.opening_pending).toBe(previous.result.run_meta.opening_pending)
  const next = updated.result.candidates.find(({ plan }) => plan.id === updated.result.qualifying_plan_id)!
  expect(next.plan.id).not.toBe(plan.plan.id)
  expect(updated.result.rejected.find((rejected) => rejected.plan.id === plan.plan.id)?.reasons[0]).toContain('budget')
  await expect(summary.getByRole('status')).toHaveText('A different plan qualifies')
  await expect(summary.locator('.challenge-campus:not([data-template])')).toHaveCount(2)
  await expect(summary).toContainText(next.plan.label)
  const passing = updated.result.candidates.filter(({ eligible }) => eligible)
  await summary.getByText(passing.length + ' plans passed the updated checks', { exact: true }).click()
  for (const { plan } of passing) await expect(summary.getByRole('listitem').getByText(plan.label, { exact: true })).toBeVisible()
  await expect(summary.getByText(/newly ruled out/)).toBeVisible()
  await summary.getByRole('button', { name: 'View comparison evidence' }).click()
  const evidence = page.getByRole('dialog', { name: 'Evidence receipts' })
  await expect(evidence).toBeVisible()
  await evidence.getByRole('button', { name: 'Close evidence receipts' }).click()

  await page.reload()
  await page.getByRole('button', { name: 'Explore', exact: true }).click()
  await expect(summary.getByRole('status')).toHaveText('A different plan qualifies')
  await expect(summary.getByLabel('Previous and updated projections')).toBeVisible()
  await expect(budget).toHaveValue('185000')
  await expect(page.getByRole('region', { name: 'Recommended intervention' }).getByRole('heading', { name: next.plan.label })).toBeVisible()
})

test('the default budget challenge withholds approval and preserves a review-only draft', async ({ page }) => {
  const { previous, plan, brief } = await prepare(page)
  await expect(page.getByLabel('Time to meet the goal (weeks)')).toHaveValue('8')
  await expect(page.getByLabel('Planning budget (INR)')).toHaveValue('200000')
  const editor = await openChallenge(page, brief, 'Reduce the available budget')
  await editor.getByLabel('New budget (₹)').fill('185000')
  const save = captureRun(page)
  await editor.getByRole('button', { name: 'Retest plans' }).click()
  const updated = await save()
  expect(updated.input).toEqual({ ...previous.input, constraints: { ...previous.input.constraints, budget_inr: 185000 } })
  expect(updated.result.qualifying_plan_id).toBeNull()
  expect(updated.result.run_meta.opening_pending).toBe(516)
  expect(updated.result.rejected.some(({ plan: rejected }) => rejected.id === plan.plan.id)).toBe(true)

  const challenge = page.getByRole('region', { name: 'Decision challenge' })
  await expect(challenge.getByRole('status')).toHaveText('No plan qualifies')
  await expect(challenge.getByText('Ruled out by the updated limits')).toBeVisible()
  await expect(challenge.getByText('Closest tested plan — not recommended', { exact: true })).toBeVisible()
  await expect(challenge.getByLabel('Previous and updated projections')).toContainText('₹14,250 less')
  await expect(challenge.getByLabel('Previous and updated projections')).toContainText('0.8 days longer')
  const withheld = page.getByRole('region', { name: 'No plan qualified' })
  const checks = withheld.getByRole('region', { name: 'Why approval is withheld' })
  await expect(checks.getByRole('heading', { name: 'Demand and staffing changes' })).toBeVisible()
  await expect(withheld.getByText('Closest tested plan — not recommended', { exact: true })).toBeVisible()
  await expect(withheld.getByText('Selected intervention', { exact: true })).toHaveCount(0)
  await expect(withheld.locator('.brief-improvement')).toHaveCount(0)
  await checks.getByRole('button', { name: 'Save review draft' }).click()
  const drawer = page.getByRole('dialog', { name: 'Review-only draft' })
  await expect(drawer.getByText('Approval is unavailable for this run.', { exact: false })).toBeVisible()
  await drawer.getByRole('button', { name: 'Save local draft' }).click()
  await expect(page.getByRole('button', { name: 'Approve in demo' })).toBeDisabled()
})

test('Decision Rescue connects the budget exclusion to a real recovery run and reuses an exact match', async ({ page }) => {
  const { previous, plan, brief } = await prepare(page)
  let submissions = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/simulations/jobs')) submissions += 1
  })
  const summary = page.getByRole('region', { name: 'Decision challenge' })
  const rescue = summary.getByRole('region', { name: 'Find a way forward' })
  const frontier = summary.getByRole('region', { name: 'Intervention frontier' })
  const assessed = frontier.getByRole('article', { name: 'Candidate details' })

  async function reduceBudget(cached: boolean) {
    const editor = await openChallenge(page, brief, 'Reduce the available budget')
    await editor.getByLabel('New budget (₹)').fill('185000')
    const collect = captureRun(page, cached)
    await editor.getByRole('button', { name: 'Retest plans' }).click()
    const run = await collect()
    await expect(summary.getByRole('status')).toHaveText('No plan qualifies')
    expect(run.result.qualifying_plan_id).toBeNull()
    return run
  }

  const tighter = await reduceBudget(false)
  await summary.getByRole('button', { name: 'Find a way forward' }).click()
  await expect(rescue.getByText('₹7,250 more')).toBeVisible()
  const quote = rescue.locator('.rescue-option').filter({ hasText: 'Previously validated plan' })
  await expect(quote.getByText('₹1,92,250', { exact: true })).toBeVisible()
  await expect(rescue.getByRole('radio')).toHaveCount(4)
  await expect(rescue.getByRole('button', { name: 'Run with these changes' })).toBeDisabled()
  await quote.getByRole('button', { name: 'Find on frontier' }).click()
  await expect(assessed.getByRole('heading', { name: plan.plan.label })).toBeVisible()
  await expect(assessed.getByText('Excluded before testing', { exact: true })).toBeVisible()
  await expect(frontier.locator('.frontier-exclusions [data-status="excluded"]')).toHaveCount(tighter.result.rejected.length)
  await expect(frontier.locator('.frontier-field [data-status="excluded"]')).toHaveCount(0)
  await expect(frontier.locator('.frontier-field [data-frontier]')).not.toHaveCount(0)
  await assessed.getByText('Earlier validated projection').click()
  await expect(assessed.getByText('18.5 days', { exact: true })).toBeVisible()
  await frontier.getByRole('button', { name: /^No action ·/ }).click()
  await expect(assessed.getByRole('heading', { name: 'No action' })).toBeVisible()
  await frontier.getByLabel('Inspect a plan').selectOption(tighter.result.closest_plan_id!)
  await expect(assessed.getByText(/Demand and staffing changes · Failed/)).toBeVisible()
  await assessed.getByText('Waiting outcomes and resilience').click()
  await expect(assessed.getByText('Completed first visits over 21 days')).toBeVisible()
  expect(submissions).toBe(1)

  await quote.getByRole('radio').check()
  const collect = captureRun(page)
  await rescue.getByRole('button', { name: 'Run with these changes' }).click()
  const recovered = await collect()
  expect(recovered.input).toEqual({ ...previous.input, constraints: { ...previous.input.constraints, budget_inr: 192250 } })
  expect(recovered.result.qualifying_plan_id).toBe(plan.plan.id)
  expect(recovered.result.run_meta.opening_pending).toBe(516)
  await expect(summary.getByText('Back in the tested set', { exact: true })).toBeVisible()
  await expect(summary.getByRole('status')).toHaveText('A plan qualifies in the recovery test')
  await expect(page.getByRole('button', { name: 'Approve in demo' })).toHaveCount(0)

  await reduceBudget(true)
  await summary.getByRole('button', { name: 'Find a way forward' }).click()
  await rescue.locator('.rescue-option').filter({ hasText: 'Previously validated plan' }).getByRole('radio').check()
  const reuse = captureRun(page, true)
  await rescue.getByRole('button', { name: 'Run with these changes' }).click()
  expect((await reuse()).result.id).toBe(recovered.result.id)
  await expect(summary.getByText('Reused the saved result for these exact settings.')).toBeVisible()
  await expect(summary.getByRole('status')).toHaveText('A plan qualifies in the recovery test')
  expect(submissions).toBe(4)
})

test('the linked frontier previews affordability and restores the inspected campus only after a budget test', async ({ page }) => {
  const { previous, plan, brief } = await prepare(page)
  let submissions = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/simulations/jobs')) submissions += 1
  })
  const editor = await openChallenge(page, brief, 'Reduce the available budget')
  await editor.getByLabel('New budget (₹)').fill('185000')
  const collectTighter = captureRun(page)
  await editor.getByRole('button', { name: 'Retest plans' }).click()
  const tighter = await collectTighter()
  expect(tighter.result.qualifying_plan_id).toBeNull()
  const summary = page.getByRole('region', { name: 'Decision challenge' })
  await expect(summary.getByRole('status')).toHaveText('No plan qualifies')
  await summary.getByRole('button', { name: 'Compare cost and impact' }).click()
  const frontier = summary.getByRole('region', { name: 'Intervention frontier' })
  const field = frontier.getByRole('group', { name: 'Plot of cost and selected outcome' }).locator('.frontier-field')
  const rail = frontier.getByLabel('Plans with recorded cost only')
  const picker = frontier.getByLabel('Inspect a plan')
  const campus = frontier.getByRole('region', { name: 'Wellbeing centre comparison' })
  const noAction = campus.getByRole('figure', { name: 'No action' })
  const inspected = campus.getByRole('figure', { name: 'Inspected plan' })
  const condition = campus.getByLabel('Campus condition')
  const button = frontier.getByRole('button', { name: 'Test this budget' })
  const budget = frontier.getByRole('spinbutton', { name: 'Preview budget (₹)' })
  const slider = frontier.getByRole('slider', { name: 'Drag the budget line' })
  const returnedLabel = /^4 temporary staff \+ Reuse cancelled appointments ·/

  await expect(condition).toHaveValue('high_demand')
  const closest = tighter.result.candidates.find(({ plan }) => plan.id === tighter.result.closest_plan_id)!
  const demand = closest.scenarios.find(({ name }) => name === 'high_demand')!
  await expect(inspected.locator('dd').first()).toHaveText(number.format(demand.outcome.pending))
  await expect(frontier.getByText(/Demand and staffing changes · Failed/)).toBeVisible()
  await field.getByRole('button', { name: /^No action ·/ }).click()
  await expect(picker).toHaveValue(tighter.result.baseline.plan.id)
  await expect(inspected).toHaveCount(0)
  await rail.getByRole('button', { name: returnedLabel }).click()
  await expect(picker).toHaveValue(plan.plan.id)
  await expect(inspected.getByText('Layout only')).toBeVisible()
  await expect(inspected.locator('dd')).toHaveCount(0)
  await expect(frontier.getByText(/Modeled cost exceeds/)).toBeVisible()
  await condition.selectOption('normal')
  const normal = tighter.result.baseline.scenarios.find(({ name }) => name === 'normal')!
  await expect(noAction.locator('dd').first()).toHaveText(number.format(normal.outcome.pending))

  await expect(button).toBeDisabled()
  await slider.press('ArrowRight')
  await expect(budget).toHaveValue('185001')
  await expect(field.locator('.frontier-budget[data-preview]')).toHaveCount(1)
  await frontier.getByRole('button', { name: 'Reset preview' }).click()
  await slider.scrollIntoViewIfNeeded()
  const box = (await slider.boundingBox())!
  const maximum = Number(await slider.getAttribute('max'))
  const grip = box.x + 14 + (box.width - 28) * 185000 / maximum
  await page.mouse.move(grip, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(grip + 22, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(budget).not.toHaveValue('185000')
  await budget.fill('185000.5')
  await expect(button).toBeDisabled()
  await frontier.getByRole('button', { name: /^Preview plan cost/ }).click()
  await expect(budget).toHaveValue('192250')
  await expect(frontier.getByText('This plan’s cost fits the preview cap.')).toBeVisible()
  await expect(rail.getByRole('button', { name: returnedLabel })).toHaveAttribute('data-status', 'excluded')
  await expect(field.getByRole('button', { name: returnedLabel })).toHaveCount(0)
  await budget.press('Enter')
  expect(submissions).toBe(1)

  const collectRecovered = captureRun(page)
  let releaseSubmission: () => void = () => {}
  const pendingSubmission = new Promise<void>((resolve) => { releaseSubmission = resolve })
  await page.route('**/api/simulations/jobs', async (route) => {
    await pendingSubmission
    await route.continue()
  }, { times: 1 })
  try {
    await button.press('Enter')
    await expect(summary.getByRole('status')).toHaveText('Testing updated assumptions')
    await expect(summary.getByRole('progressbar', { name: 'Updated test progress' })).toBeVisible()
    await expect(field.getByRole('button', { name: returnedLabel })).toHaveCount(0)
  } finally {
    releaseSubmission()
  }
  const recovered = await collectRecovered()
  expect(submissions).toBe(2)
  expect(recovered.input).toEqual({ ...tighter.input, constraints: { ...tighter.input.constraints, budget_inr: 192250 } })
  expect(recovered.result.qualifying_plan_id).toBe(plan.plan.id)
  await expect(summary.getByRole('status')).toHaveText('A plan qualifies at the new budget')
  await expect(frontier).toBeFocused()
  await expect(picker).toHaveValue(plan.plan.id)
  await expect(condition).toHaveValue('normal')
  await expect(field.getByRole('button', { name: returnedLabel })).toHaveAttribute('data-status', 'qualified')
  await expect(field.getByRole('button', { name: returnedLabel })).toHaveAttribute('data-returned', 'true')
  await expect(rail.getByRole('button', { name: returnedLabel })).toHaveCount(0)
  const projection = recovered.result.candidates.find((candidate) => candidate.plan.id === plan.plan.id)!
  await expect(inspected.locator('dd').first()).toHaveText(number.format(projection.scenarios.find(({ name }) => name === 'normal')!.outcome.pending))
  await expect(page.getByRole('button', { name: 'Approve in demo' })).toHaveCount(0)

  await page.reload()
  await page.getByRole('button', { name: 'Explore', exact: true }).click()
  await expect(picker).toHaveValue(plan.plan.id)
  await expect(condition).toHaveValue('normal')
  await expect(budget).toHaveValue('192250')
  await budget.fill('200000')
  const collectCached = captureRun(page, true)
  await button.click()
  expect((await collectCached()).result.id).toBe(previous.result.id)
  await expect(picker).toHaveValue(plan.plan.id)
  await expect(budget).toHaveValue('200000')
  await expect(summary.getByText('Reused the saved result for these exact settings.')).toBeVisible()
  expect(submissions).toBe(3)
})

for (const change of [
  { action: 'Prohibit additional staffing', input: undefined, expected: (request: RunInput) => ({
    ...request, constraints: { ...request.constraints, hiring_policy: 'none' },
  }) },
  { action: 'Set a more ambitious goal', input: { label: 'New target (days)', value: '10' }, expected: (request: RunInput) => ({
    ...request, target: { ...request.target, value: 10 },
  }) },
]) {
  test(change.action + ' withholds stale approval and retests the same starting conditions', async ({ page }) => {
    const { previous, plan, brief } = await prepare(page)
    if (change.input) await page.getByLabel('Goal value (days)', { exact: true }).fill('10')
    else await page.getByLabel('Staffing rule', { exact: true }).selectOption('none')
    await expect(page.getByRole('region', { name: 'Previous decision brief' }).getByText('Needs a new test')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Draft action plan' })).toHaveCount(0)
    if (change.input) await page.getByLabel('Goal value (days)', { exact: true }).fill('20')
    else await page.getByLabel('Staffing rule', { exact: true }).selectOption('no_permanent')

    const editor = await openChallenge(page, brief, change.action)
    if (change.input) await editor.getByLabel(change.input.label, { exact: true }).fill(change.input.value)
    const save = captureRun(page)
    await editor.getByRole('button', { name: 'Retest plans' }).click()
    const updated = await save()
    expect(updated.input).toEqual(change.expected(previous.input))
    expect(updated.job.input_hash).not.toBe(previous.job.input_hash)
    expect(updated.result.run_meta.opening_pending).toBe(516)
    expect(updated.result.qualifying_plan_id).toBeNull()
    const comparison = page.getByRole('region', { name: 'Decision challenge' })
    await expect(comparison.getByRole('status')).toHaveText('No plan qualifies')
    await expect(comparison.getByRole('heading', { name: plan.plan.label })).toBeVisible()
    if (change.input) {
      expect(updated.result.rejected.map(({ plan }) => plan.id)).toEqual(previous.result.rejected.map(({ plan }) => plan.id))
    } else {
      const excluded = updated.result.rejected.find((rejected) => rejected.plan.id === plan.plan.id)!
      expect(excluded.reasons[0]).toContain('temporary staff')
      await comparison.getByText(/newly ruled out/).click()
      await expect(comparison.getByText(excluded.reasons[0], { exact: true }).first()).toBeVisible()
    }
    await expect(page.getByRole('region', { name: 'No plan qualified' }).getByRole('button', { name: 'Edit goal and limits' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Draft action plan' })).toHaveCount(0)
  })
}

for (const scenario of [
  { action: 'Increase referral demand', field: 'Demand increase (%)', value: '40', demand: 40, shortage: 0 },
  { action: 'Introduce a staff shortage', field: 'Staff unavailable', value: '2', demand: 0, shortage: 2 },
]) {
  test(scenario.action + ' adds one modeled stress without changing the other inputs', async ({ page }) => {
    const { previous, brief } = await prepare(page)
    const editor = await openChallenge(page, brief, scenario.action)
    await editor.getByLabel(scenario.field, { exact: true }).fill(scenario.value)
    const save = captureRun(page)
    await editor.getByRole('button', { name: 'Retest plans' }).click()
    const updated = await save()
    expect(updated.input).toEqual({ ...previous.input, scenario_set: [
      ...previous.input.scenario_set, { name: 'custom', demand_increase_pct: scenario.demand, staff_unavailable: scenario.shortage },
    ] })
    expect(updated.job.input_hash).not.toBe(previous.job.input_hash)
    expect(updated.result.baseline.scenarios.map(({ name }) => name)).toEqual(['normal', 'high_demand', 'custom'])
    const summary = page.getByRole('region', { name: 'Decision challenge' })
    await expect(summary.getByRole('status')).toHaveText(/qualifies/)
    await expect(summary.getByLabel('Previous and updated projections')).toBeVisible()
  })
}

test('empty budget means no cap and zero budget means zero funding across charts, rescue and challenges', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openWorkspace(page)
  await page.getByRole('button', { name: 'Explore', exact: true }).click()
  const goal = page.getByLabel('Goal value (days)', { exact: true })
  const budget = page.getByLabel('Planning budget (INR)', { exact: true })
  await goal.fill('10')
  await budget.fill('')
  await expect(page.getByText('Planning budget · no cap')).toBeVisible()

  const saveUnlimited = captureRun(page)
  await page.getByRole('button', { name: 'Explore possible futures', exact: true }).click()
  const unlimited = await saveUnlimited()
  expect(unlimited.input.constraints.budget_inr).toBeNull()
  expect(unlimited.result.rejected).toHaveLength(0)

  const lab = page.getByRole('region', { name: 'Explore possible futures laboratory' })
  await lab.getByRole('button', { name: 'Review the result', exact: true }).click()
  const brief = page.getByRole('region', { name: 'No plan qualified' })
  await expect(brief.getByText('No budget cap', { exact: true })).toBeVisible()

  const rescuePromise = page.waitForResponse((response) => response.url().endsWith('/rescue'))
  await brief.getByRole('button', { name: 'Find a way forward' }).click()
  const rescueData = await (await rescuePromise).json() as { effective_budget_inr: number | null; options: { kind: string }[] }
  expect(rescueData.effective_budget_inr).toBeNull()
  expect(rescueData.options.some((item) => item.kind === 'budget')).toBe(false)

  await brief.getByRole('button', { name: 'Compare cost and impact' }).click()
  const frontier = page.getByRole('region', { name: 'Intervention frontier' })
  await expect(frontier.getByText('No budget cap', { exact: true })).toBeVisible()
  await expect(frontier.locator('.frontier-budget')).toHaveCount(0)

  await goal.fill('40')
  const saveUnlimitedQualifies = captureRun(page)
  await page.getByRole('button', { name: 'Explore possible futures', exact: true }).click()
  await saveUnlimitedQualifies()
  await lab.getByRole('button', { name: 'Compare the plans', exact: true }).click()
  await lab.getByRole('navigation', { name: 'Playback stages' }).getByRole('button', { name: 'Decide', exact: true }).click()
  await lab.getByRole('button', { name: 'Review the result', exact: true }).click()
  const editor = await openChallenge(page, page.getByRole('region', { name: 'Recommended intervention' }), 'Reduce the available budget')
  await expect(editor.getByText('No cap', { exact: true })).toBeVisible()
  await editor.getByRole('button', { name: 'Close challenge' }).click()

  await goal.fill('20')
  await budget.fill('0')
  const saveZero = captureRun(page)
  await page.getByRole('button', { name: 'Explore possible futures', exact: true }).click()
  const zero = await saveZero()
  expect(zero.input.constraints.budget_inr).toBe(0)
  expect(zero.result.candidates).toHaveLength(0)
  expect(zero.result.rejected).toHaveLength(19)

  await lab.getByRole('button', { name: 'Review the result', exact: true }).click()
  const zeroBrief = page.getByRole('region', { name: 'No plans tested' })
  await expect(zeroBrief.getByText('₹0 budget', { exact: true })).toBeVisible()
  const zeroRescuePromise = page.waitForResponse((response) => response.url().endsWith('/rescue'))
  await zeroBrief.getByRole('button', { name: 'Find a way forward' }).click()
  const zeroRescue = await (await zeroRescuePromise).json() as { effective_budget_inr: number | null; options: { kind: string; value: number }[] }
  expect(zeroRescue.effective_budget_inr).toBe(0)
  expect(zeroRescue.options.find((item) => item.kind === 'budget')?.value).toBe(14250)
  await expect(zeroBrief.getByRole('region', { name: 'Find a way forward' }).getByText('₹14,250 more')).toBeVisible()
})
