import { test, expect, type Page } from '@playwright/test'
import type { Briefing, DemoValidation, WindowResult } from '../src/types'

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
  await expect(page.getByText(/One-week mean absolute error/)).toBeVisible()
  await button(page, 'Proof').click()
  await expect(page.getByRole('heading', {name: 'Four-week queue outlook'})).toBeVisible()
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.getByRole('heading', {name: 'Signals', exact: true})).toBeVisible()
  await button(page, 'Demo controls').click()
  await button(page, 'Replay onboarding').click()
  await expect(page.getByLabel('University name')).toHaveValue('')
  expect(remote).toEqual([])
})

test('a source finding opens an offline investigation in its own scope', async ({page}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const {data} = await register(page)
  const signal = data.signals.find(s => s.id === 'source')!
  const detail = page.locator('.sig-detail').filter({hasText: signal.title})
  await detail.locator('summary').click()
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
  await expect(page.getByLabel('Target (days)', {exact: true})).toHaveValue(String(signal.context.target!.value))
})

test('the preventive goal is editable and timing uses the selected comparison', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'})
  await page.setViewportSize({width: 390, height: 844})
  const {data} = await register(page)
  const lead = data.signals[0]
  await expect(page.getByRole('heading', {name: lead.title})).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await button(page, 'Explore preventive interventions').click()
  await expect(page.getByLabel('Budget (INR)')).toHaveValue(String(lead.context.constraints.budget_inr))
  await page.getByLabel('Target (days)', {exact:true}).fill('21')
  const job = page.waitForRequest('**/api/simulations/jobs')
  await button(page, 'Test plans').click()
  const request = (await job).postDataJSON()
  expect(request.scope).toEqual(lead.context.scope)
  expect(request.target.value).toBe(21)
  const timing = page.waitForResponse('**/window?plan_id=*')
  await button(page, 'Compare intervention timing').click()
  const window = await (await timing).json() as WindowResult
  const section = page.getByRole('region', {name: 'Intervention Window'})
  await expect(section.getByRole('row')).toHaveCount(5)
  await section.getByRole('slider').press('Home')
  await expect(section.getByText('Pending · Week 0')).toBeVisible()
  await button(page, 'Demand sensitivity').click()
  await expect(section.getByRole('row')).toHaveCount(6)
  expect(window.timing[0].pending).toEqual(window.demand[2].pending)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})
