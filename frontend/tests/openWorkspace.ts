import { expect, type Page } from '@playwright/test'

export async function openWorkspace(page: Page, url = '/') {
  await page.goto(url)
  const motion = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: 'Use demo university' }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Connect demo database' }).click()
  await expect(page.getByRole('heading', { name: 'What needs my attention today?', exact: true })).toBeVisible()
  await page.emulateMedia({ reducedMotion: motion ? 'reduce' : 'no-preference' })
  await page.getByRole('button', { name: 'Understand · Workspace', exact: true }).click()
}
