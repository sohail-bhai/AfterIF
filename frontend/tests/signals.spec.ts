import { test, expect, type Page } from '@playwright/test'
import type { Briefing, DemoValidation, WindowResult } from '../src/types'
import { modeled, solutions } from '../src/components/solutions'

const button = (page: Page, name: string) => page.getByRole('button', {name, exact: true})

async function register(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Register your university' })).toBeVisible()
  await expect(button(page, 'Continue')).toBeDisabled()
  await button(page, 'Use demo university').click()
  await expect(page.getByLabel('University name')).toHaveValue('Alderbridge University')
  await expect(page.getByLabel('Primary leadership role')).toHaveValue('Head of Student Wellbeing')
  await expect(page.getByText('12 selected')).toBeVisible()
  await button(page, 'Continue').click()
  const validation = page.waitForResponse('**/api/demo/validation')
  const analysis = page.waitForResponse('**/api/signals')
  await button(page, 'Connect demo database').click()
  const report = await (await validation).json() as DemoValidation
  expect(report.sources).toHaveLength(12)
  expect(report.referrals).toBe(report.sources.reduce((n, source) => n + source.count, 0))
  expect(report.missing_processing).toBeGreaterThan(0)
  const data = await (await analysis).json() as Briefing
  return { data, report }
}

test('animated registration, validation and automatic discovery persist locally and can replay', async ({page}) => {
  const remote: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).hostname !== '127.0.0.1') remote.push(request.url())
  })
  const {data, report} = await register(page)
  await expect(page.getByText(new RegExp(report.version))).toBeVisible()
  await expect(page.getByLabel('Completed analysis replay')).toBeVisible()
  await button(page, 'Skip to Signals').click()
  await expect(page.getByRole('heading', {name: data.signals[0].title})).toBeVisible()
  await button(page, 'Demand vs visits').click()
  await expect(page.getByText(/forecast was off by an average/)).toBeVisible()
  await button(page, 'Proof').click()
  await expect(page.getByRole('heading', {name: 'Four-week queue outlook'})).toBeVisible()
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.getByRole('heading', {name: 'What needs my attention today?', exact: true})).toBeVisible()
  await button(page, 'Demo controls').click()
  await button(page, 'Replay onboarding').click()
  await expect(page.getByLabel('University name')).toHaveValue('')
  expect(remote).toEqual([])
})

test('a source finding opens an offline investigation in its own scope', async ({page}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const {data} = await register(page)
  const signal = data.signals.find(s => s.id === 'source')!
  const row = page.locator('.problem-row').filter({hasText: signal.title})
  await row.getByRole('button', {name: 'View solutions'}).click()
  const detail = page.getByRole('dialog', {name: signal.title})
  await expect(detail.getByText('Needs human review').first()).toBeVisible()
  await detail.getByText('Why these options?').click()
  const chat = page.waitForResponse('**/api/chat')
  await detail.getByRole('button', {name: 'Investigate this pattern'}).click()
  const answer = await (await chat).json()
  expect(answer.provider_mode).toBe('demo')
  expect(answer.context.scope).toEqual(signal.context.scope)
  await button(page, 'Signal evidence').click()
  await expect(page.getByRole('heading', {name: 'Completed pathways'}).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'Explore preventive interventions').click()
  await expect(page.locator('.plan-header')).toContainText(signal.scope_label)
  await expect(page.getByLabel('Goal value (days)', {exact: true})).toHaveValue(String(signal.context.target!.value))
})

test('the preventive goal is editable and timing uses the selected comparison', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'})
  await page.setViewportSize({width: 390, height: 844})
  const {data} = await register(page)
  const lead = data.signals[0]
  await expect(page.getByRole('heading', {name: lead.title})).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  const queue = lead.measures.find(m => m.label === 'Still waiting')!
  await expect(page.locator('.sig-lead article')).toContainText(`grew from ${queue.previous} to ${queue.current} referrals`)
  await button(page, 'Understand what’s happening').click()
  await expect(page.getByText('What could be contributing?')).toBeVisible()
  const factors = page.locator('.factor-branches')
  await factors.getByRole('button', {name: /Advance cancellations/}).click()
  await expect(page.getByRole('dialog').locator('section[aria-live]')).toContainText(data.signals.find(s => s.id === 'capacity')!.title)
  await button(page, 'Explore how we can help').click()
  const option = page.getByRole('dialog').locator('.solution-option').filter({hasText: 'Try staffing and rebooking together'})
  await option.getByRole('button', {name: 'Explore this solution'}).click()
  await expect(page.getByRole('heading', {name: 'Add capacity and recover unused slots together.'})).toBeVisible()
  await expect(page.getByLabel('Planning budget (INR)')).toHaveValue(String(lead.context.constraints.budget_inr))
  await page.getByLabel('Goal value (days)').fill('21')
  await button(page, 'Open decision thread').click()
  await expect(page.locator('#decision-thread')).toContainText('21 days')
  await expect(page.locator('#decision-thread')).toContainText('₹2,00,000')
  await page.keyboard.press('Escape')
  const job = page.waitForRequest('**/api/simulations/jobs')
  const timing = page.waitForResponse('**/window?plan_id=*')
  await button(page, 'See how much this could help').click()
  const request = (await job).postDataJSON()
  expect(request.scope).toEqual(lead.context.scope)
  expect(request.target.value).toBe(21)
  expect(request.focus).toEqual({temporary_staff: 4, expedite_intake: false, recover_slots: true, recovery_pct: 50})
  const outcome = page.locator('.solution-outcome')
  await expect(outcome).toBeVisible({timeout: 30000})
  await expect(outcome.locator('.outcome-tested')).toContainText('4 temporary staff + Reuse cancelled appointments')
  const section = page.getByRole('region', {name: 'What happens if we delay?'})
  await section.scrollIntoViewIfNeeded()
  const window = await (await timing).json() as WindowResult
  await expect(section.locator('.delay-summary dd b')).toHaveText(window.timing.map(row => Math.round(row.outcome.pending).toLocaleString('en-US')))
  await expect(section.getByRole('slider')).toBeHidden()
  await section.getByText('Explore the timeline and demand tests').click()
  await section.getByText('See all calculated outcomes').click()
  await expect(section.getByRole('row')).toHaveCount(5)
  await section.getByRole('slider').press('Home')
  await expect(section.getByText('Pending · Week 0')).toBeVisible()
  await button(page, 'What if more students need help?').click()
  await expect(section.getByRole('row')).toHaveCount(6)
  expect(window.timing[0].pending).toEqual(window.demand[2].pending)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('suggestions distinguish booking delays, early processing and potential slot reuse', async ({request}) => {
  const data: Briefing = await (await request.get('/api/signals')).json()
  const capacity = data.signals.find(s => s.id === 'capacity')!
  expect(solutions(capacity)).toEqual(['reuse', 'list', 'contact'])
  expect(solutions(capacity).filter(modeled)).toEqual(['reuse'])
  const stage = data.signals.find(s => s.id === 'intake')!
  const forStage = (label: string) => solutions({...stage, measures: [{...stage.measures[0], label}]})
  expect(forStage('Ready to booking')).toEqual(['booking', 'reuse'])
  expect(forStage('Booking to first visit')).toEqual(['contact', 'reuse'])
  expect(forStage('Received to processed')).toEqual(['handoff', 'intake'])
})
