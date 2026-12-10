import { expect, test } from '@playwright/test'

test('jump from a scoped finding to its supporting chart and keep the proof receipt', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Why are first appointments taking so long?' }).click()
  await page.getByRole('button', { name: 'View chart for finding 2' }).press('Enter')
  const chart = page.getByRole('region', { name: 'Demand vs. first appointments' })
  await expect(chart.locator('..')).toBeFocused()
  await expect(chart).toHaveCSS('box-shadow', /inset/)
  await page.getByRole('button', { name: 'Open evidence for finding 2' }).click()
  await expect(page.getByRole('dialog', { name: 'Evidence receipts' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Ask a follow-up' }).press('Enter')
  await expect(page.getByRole('textbox', { name: 'Ask an operations question' })).toBeFocused()
})
