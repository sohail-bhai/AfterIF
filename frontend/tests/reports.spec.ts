import { openWorkspace } from './openWorkspace'
import { expect, test } from '@playwright/test'

test('reports use the selected scope and print the report without navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    window.print = () => { document.documentElement.dataset.reportPrintRequested = 'true' }
  })
  await openWorkspace(page)
  await page.getByRole('button', { name: 'More tools' }).click()
  await page.getByRole('button', { name: 'Reports', exact: true }).click()
  const report = page.getByRole('article', { name: 'Wellbeing service report' })
  await expect(report.getByText('Synthetic observed data')).toBeVisible()
  await expect(report.getByText('12 Oct 2026 to 6 Dec 2026', { exact: true })).toBeVisible()

  const filters = report.getByRole('group', { name: 'Report filters' })
  await filters.getByRole('combobox', { name: 'Reporting window' }).selectOption('4')
  await expect(report.getByText('9 Nov 2026 to 6 Dec 2026', { exact: true })).toBeVisible()
  await filters.getByRole('combobox', { name: 'Source department' }).selectOption('arts')
  await expect(report.locator('.report-context dd').getByText('Arts Advising', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)

  await report.getByRole('button', { name: 'Open evidence for Median first wait' }).click()
  const receipt = page.getByRole('dialog', { name: 'Evidence receipts' })
  await expect(receipt.getByRole('heading', { name: 'First-appointment wait' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(receipt).toHaveCount(0)

  const print = report.getByRole('button', { name: 'Print report' })
  await print.click()
  await expect(page.locator('html')).toHaveAttribute('data-report-print-requested', 'true')
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden()
  await expect(filters).toBeHidden()
  await expect(print).toBeHidden()
  await expect(report.getByRole('heading', { name: 'Wellbeing service report' })).toBeVisible()
  await expect(report.getByRole('region', { name: 'Service trends' })).toBeVisible()
  await expect(report.getByText('Dataset version', { exact: true })).toBeVisible()
})
