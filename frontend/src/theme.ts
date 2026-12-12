export const colors = {
  canvas: '#f7f7f5',
  surface: '#ffffff',
  'surface-muted': '#f0f2f5',
  ink: '#151922',
  muted: '#596273',
  border: '#dee2e9',
  'border-strong': '#a7b1c2',
  'field-border': '#8490a5',
  primary: '#3454d1',
  'primary-hover': '#2944b8',
  'primary-soft': '#eef1fc',
  'primary-line': '#bdcaf3',
  rail: '#202631',
  'rail-hover': '#2c3545',
  'rail-active': '#303d58',
  'lab-bg': '#111722',
  'lab-surface': '#192231',
  'lab-elevated': '#253143',
  'lab-border': '#39475c',
  'lab-ink': '#edf1f7',
  'lab-muted': '#a5b0c3',
  'lab-accent': '#a8bfff',
  'lab-accent-surface': '#2c3c61',
  slate: '#617188',
  'slate-light': '#93a2ba',
  'series-secondary': '#277587',
  'series-secondary-light': '#88c8d9',
  copper: '#a5452d',
  'copper-soft': '#f7e9e3',
  'copper-light': '#f0ad95',
  'copper-mark': '#cc7e64',
  amber: '#835a18',
  'amber-soft': '#f8efd9',
  'amber-light': '#e9c38a',
  success: '#236b50',
  'success-soft': '#e8f3ee',
  'success-light': '#a2d5bb',
  'model-paper': '#e8edf4',
  'model-rule': '#bac7d7',
  'model-referrals': '#9ed6e5',
  'model-waiting': '#b1c9f6',
  'model-booked': '#e4ebf1',
  'model-open': '#a0d3bd',
  'model-staffing': '#b2c8de',
  'model-recovery': '#efe0b7',
} as const

export const branchPath = 'M5 16h8m0 0 8-8h6m-14 8h14m-14 0 8 8h6'

export function installTheme() {
  const style = document.documentElement.style
  for (const [role, color] of Object.entries(colors)) style.setProperty('--' + role, color)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors.canvas)
  const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="${colors.primary}"/><path d="${branchPath}" fill="none" stroke="${colors.surface}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  document.querySelector('link[rel="icon"]')?.setAttribute('href', 'data:image/svg+xml,' + encodeURIComponent(favicon))
}

type Material = readonly [roof: string, front: string, side: string]

const materials = {
  chalk: ['#e0d8c7', '#b0aea6', '#7b838e'],
  porcelain: ['#dce5ee', '#aab6c1', '#6c7e92'],
  brick: ['#be9784', '#917263', '#654e4a'],
  dark: ['#909cab', '#677586', '#49586b'],
  clinic: ['#91aaf3', '#4d66a9', '#304575'],
  booked: [colors['model-booked'], '#9baac0', '#52647a'],
  annexClosed: ['#8898b3', '#5b6f93', '#465975'],
  annexOpen: [colors['model-staffing'], '#849cc2', '#59729e'],
  deck: ['#596576', '#394452', '#293545'],
} as const satisfies Record<string, Material>

export const campusPaint = {
  materials,
  terrain: '#505e6c',
  paved: '#626f7b',
  walkEdge: '#333f50',
  walk: '#8996a8',
  walkDetail: '#aab6c7',
  court: '#455468',
  infield: '#748089',
  landscape: '#78848c',
  landscapeLight: '#a8b0b1',
  landscapeShade: '#3f4c59',
  shadow: colors['lab-bg'],
  geometry: colors['model-rule'],
  highlights: colors['lab-ink'],
  label: colors['lab-ink'],
  referral: colors['model-referrals'],
  queueFloor: '#415166',
  queuePerson: '#364b70',
  waiting: colors['model-waiting'],
  overflow: colors['copper-light'],
  overflowPerson: '#713723',
  overflowEdge: '#633a31',
  slotDark: '#35445b',
  slotOpen: '#304a46',
  slotOutline: colors['model-open'],
  slotBooked: colors['model-booked'],
  recovery: colors['model-recovery'],
  recoveryLight: '#fff0ce',
  caution: colors['amber-light'],
  qualified: colors['success-light'],
} as const

export function alpha(hex: string, opacity: number) {
  return hex + Math.round(255 * opacity).toString(16).padStart(2, '0')
}
