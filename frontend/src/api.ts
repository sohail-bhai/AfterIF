export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.message ?? 'The local AFTERIF server could not complete your request.')
  }
  return response.json()
}

export const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 })
export const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

export function printDate(iso: string, long = false) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: long ? 'numeric' : undefined, timeZone: 'UTC',
  }).format(new Date(iso))
}

export function todayISO() {
  const now = new Date()
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
}
