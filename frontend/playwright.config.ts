import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'

const frontend = fileURLToPath(new URL('.', import.meta.url))
const project = resolve(frontend, '..')
const scratch = mkdtempSync(join(tmpdir(), 'afterif-e2e-'))
const python = process.env.AFTERIF_TEST_PYTHON ?? (process.platform === 'win32'
  ? join(project, '.venv', 'Scripts', 'python.exe') : join(project, '.venv', 'bin', 'python'))
const baseURL = 'http://127.0.0.1:8787'

export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  workers: 1,
  use: {
    baseURL,
    channel: process.env.AFTERIF_E2E_CHANNEL,
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: '"' + python + '" -m uvicorn app.main:app --host 127.0.0.1 --port 8787',
    cwd: join(project, 'backend'),
    url: baseURL + '/api/health',
    reuseExistingServer: false,
    env: {
      AFTERIF_DB: join(scratch, 'demo.sqlite3'),
      AFTERIF_LLM_BASE_URL: '', AFTERIF_LLM_MODEL: '', AFTERIF_LLM_API_KEY: '',
    },
  },
})
