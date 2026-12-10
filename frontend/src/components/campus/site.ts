import type { Department, Plan } from '../../types'
import { BRANCH_SEARCH_END, finalQueue, queueAt, simulatedWeek, type CampusRun, type Cursor, type InspectionFrame } from './model'

type Point = readonly [number, number]
type Building = { id: string; x: number; y: number; w: number; d: number; h: number; finish: keyof typeof FINISH; roof?: 'tower' | 'court' | 'ridge' }

const FINISH = {
  chalk: ['#d5d1b7', '#9e9c83', '#777f6b'],
  mint: ['#9fb9a1', '#789484', '#536f65'],
  brick: ['#c99f7c', '#9f755e', '#735443'],
  dark: ['#9aab99', '#687e73', '#476159'],
  clinic: ['#c8e7b8', '#719b79', '#4c7460'],
} as const
const BUILDINGS: Building[] = [
  { id: 'academic', x: 112, y: 34, w: 119, d: 61, h: 46, finish: 'chalk', roof: 'court' },
  { id: 'accessibility', x: 325, y: 137, w: 77, d: 54, h: 27, finish: 'mint' },
  { id: 'arts', x: 38, y: 145, w: 104, d: 85, h: 36, finish: 'brick', roof: 'ridge' },
  { id: 'business', x: 256, y: 35, w: 92, d: 77, h: 67, finish: 'chalk', roof: 'tower' },
  { id: 'careers', x: 432, y: 300, w: 88, d: 48, h: 37, finish: 'chalk' },
  { id: 'engineering', x: 299, y: 374, w: 105, d: 53, h: 42, finish: 'dark', roof: 'ridge' },
  { id: 'finance', x: 432, y: 159, w: 89, d: 65, h: 46, finish: 'mint', roof: 'tower' },
  { id: 'housing', x: 56, y: 353, w: 68, d: 67, h: 52, finish: 'brick', roof: 'ridge' },
  { id: 'international', x: 154, y: 360, w: 102, d: 55, h: 39, finish: 'chalk', roof: 'court' },
  { id: 'science', x: 406, y: 41, w: 102, d: 83, h: 55, finish: 'dark', roof: 'ridge' },
  { id: 'services', x: 60, y: 265, w: 102, d: 55, h: 28, finish: 'mint', roof: 'court' },
  { id: 'wellbeing', x: 226, y: 211, w: 115, d: 75, h: 52, finish: 'clinic', roof: 'court' },
]
const facilities = BUILDINGS.slice().sort((a, b) => a.x + a.w + a.y + a.d - b.x - b.w - b.y - b.d)
const CLINIC: Point = [269, 296]
const INTAKE: Point = [181, 261]
const QUEUE_START: Point = [201, 312]
const SITE: Point[] = [[22, 0], [539, 0], [560, 21], [560, 411], [514, 460], [25, 460], [0, 435], [0, 22]]
const walks: Point[][] = [
  [[55, 118], [365, 118], [365, 334], [459, 334]],
  [[183, 68], [183, 328], [521, 328]],
  [[91, 327], [182, 327], [182, 432], [481, 432]],
  [[365, 202], [481, 202], [481, 312]],
  [[181, 261], [181, 312], [288, 312], [288, 285]],
]
const seats = Array.from({ length: 60 }, (_, i): Point => [
  QUEUE_START[0] + (i % 12) * 11,
  QUEUE_START[1] - 7 + Math.floor(i / 12) * 10,
])
const MARKERS = 46
const CACHED_W = 1000
const CACHED_H = 565
const CACHED_CENTER: Point = [500, 287]
const OCHRE = '#efac79'
const ACID = '#d9f9ac'
const MINT = '#85deba'

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t) }
const project = (x: number, y: number, z = 0): Point => [(x - y - 50) * .866, (x + y - 520) * .463 - z]
const depth = (point: Point) => point[0] + point[1]

function shape(ctx: CanvasRenderingContext2D, points: readonly Point[], fill: string, edge?: string) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (const point of points.slice(1)) ctx.lineTo(...point)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = 1; ctx.stroke() }
}

function line(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, width: number) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (const point of points.slice(1)) ctx.lineTo(...point)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.stroke()
}

function groundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, d: number, fill: string, edge?: string) {
  shape(ctx, [project(x, y), project(x + w, y), project(x + w, y + d), project(x, y + d)], fill, edge)
}

function block(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, d: number, h: number,
  finish: readonly [string, string, string], z = 0) {
  const [roof, front, side] = finish
  const a = project(x, y, z + h)
  const b = project(x + w, y, z + h)
  const c = project(x + w, y + d, z + h)
  const e = project(x, y + d, z + h)
  shape(ctx, [e, c, project(x + w, y + d, z), project(x, y + d, z)], front)
  shape(ctx, [b, c, project(x + w, y + d, z), project(x + w, y, z)], side)
  shape(ctx, [a, b, c, e], roof)
  line(ctx, [e, a, b], '#eff9df47', 1.1)
  line(ctx, [e, c, b], '#161f1c52', .85)
}

function building(ctx: CanvasRenderingContext2D, b: Building, amount: number) {
  if (amount < .014) return
  const { x, y, w, d, finish } = b
  const h = b.h * amount
  groundRect(ctx, x + 9, y + 10, w + 5, d + 5, '#0d1b18a0')
  block(ctx, x - 4, y - 4, w + 8, d + 8, 4, FINISH.dark)
  block(ctx, x, y, w, d, h, FINISH[finish], 4)
  if (h < 14) return
  if (b.roof === 'tower') {
    block(ctx, x + 8, y + 6, w * .62, d * .59, 21 * amount, FINISH[finish], h + 4)
    block(ctx, x + 17, y + 13, 19, 19, 5 * amount, FINISH.dark, h + 25 * amount)
  } else if (b.roof === 'ridge') {
    for (let i = 0; i < 3; i++) block(ctx, x + 8 + i * (w - 12) / 3, y + 7, (w - 17) / 4, d - 15, 9 * amount, FINISH[finish], h + 4)
  } else if (b.roof === 'court') {
    block(ctx, x + 7, y + 7, w - 14, d - 14, 2, FINISH.dark, h + 4)
    block(ctx, x + 8, y + 8, w - 16, d * .37, 7 * amount, FINISH[finish], h + 6)
    block(ctx, x + 8, y + d * .4, w * .23, d * .48, 7 * amount, FINISH[finish], h + 6)
  } else {
    block(ctx, x + w * .34, y + d * .31, w * .29, d * .26, 7 * amount, FINISH.dark, h + 4)
  }
  const floors = h > 43 ? 3 : 2
  for (let floor = 1; floor <= floors; floor++) {
    const z = floor / (floors + 1) * h + 4
    for (let i = 9; i < w - 6; i += 12) {
      const entrance = finish === 'clinic' && Math.abs(i - w * .48) < 20 && floor === 1
      if (entrance) continue
      line(ctx, [project(x + i, y + d, z), project(x + i + 5, y + d, z)], '#253b37b3', 2.9)
    }
    for (let i = 9; i < d - 6; i += 13) {
      line(ctx, [project(x + w, y + i, z), project(x + w, y + i + 5, z)], '#c3dbb08a', 2.2)
    }
  }
  if (finish === 'clinic') {
    block(ctx, x + 31, y + d - 1, 36, 9, 6, FINISH.clinic)
    const middle = project(x + w / 2, y + d, h * .74)
    line(ctx, [[middle[0] - 9, middle[1]], [middle[0] + 9, middle[1]]], '#edf9dc', 3.5)
    line(ctx, [[middle[0], middle[1] - 9], [middle[0], middle[1] + 9]], '#edf9dc', 3.5)
  }
}

function base(ctx: CanvasRenderingContext2D) {
  const surface = SITE.map(([x, y]) => project(x, y))
  const ledge = SITE.map(([x, y]) => project(x, y, -13))
  shape(ctx, surface.map(([x, y]) => [x + 13, y + 23]), '#080e0dc7')
  for (let i = 2; i < SITE.length - 1; i++) {
    shape(ctx, [surface[i], surface[i + 1], ledge[i + 1], ledge[i]], i < 5 ? '#526358' : '#41564c')
  }
  shape(ctx, surface, '#3d5349', '#8ca696')
  groundRect(ctx, 28, 24, 502, 406, '#465b4f', '#86a79645')
  for (let x = 54; x < 533; x += 30) line(ctx, [project(x, 25), project(x, 428)], '#94b3a01c', .85)
  for (let y = 48; y < 430; y += 30) line(ctx, [project(28, y), project(529, y)], '#94b3a01c', .85)
  for (const walk of walks) {
    line(ctx, walk.map(([x, y]) => project(x, y)), '#2a423a', 17)
    line(ctx, walk.map(([x, y]) => project(x, y)), '#8a9e85', 10)
    line(ctx, walk.map(([x, y]) => project(x, y)), '#a0ad90', 1.2)
  }
  groundRect(ctx, 192, 295, 145, 58, '#32483f', '#a5bb9a')
  for (let y = 300; y <= 350; y += 10) line(ctx, [project(197, y), project(332, y)], '#97ad9752', 1.4)
  groundRect(ctx, 217, 136, 92, 57, '#344e40', '#7e9d84')
  groundRect(ctx, 223, 142, 79, 45, '#456d55', '#91b594')
  line(ctx, [project(263, 142), project(263, 187)], '#aec4a4', .85)
  groundRect(ctx, 353, 232, 60, 67, '#374d43', '#80948b')
  for (let i = 0; i < 4; i++) groundRect(ctx, 361 + i * 12, 244, 8, 35, '#596f62')
  const trees: Point[] = [[31, 144], [46, 246], [50, 337], [144, 351], [171, 216], [212, 153], [292, 194],
    [371, 66], [379, 102], [526, 149], [510, 255], [492, 258], [465, 258], [444, 262], [426, 366], [282, 405], [121, 113]]
  for (const [x, y] of trees) {
    const [sx, sy] = project(x, y)
    ctx.fillStyle = '#243a32'
    ctx.beginPath()
    ctx.ellipse(sx + 2, sy + 1, 8, 4, 0, 0, Math.PI * 2)
    ctx.fill()
    shape(ctx, [[sx - 7, sy - 7], [sx - 2, sy - 17], [sx + 6, sy - 12], [sx + 8, sy - 5], [sx, sy - 2]], '#658d68')
    shape(ctx, [[sx - 7, sy - 7], [sx - 2, sy - 17], [sx + 2, sy - 12], [sx, sy - 2]], '#8aa881')
  }
}

function makeTile(draw: (ctx: CanvasRenderingContext2D) => void) {
  const tile = document.createElement('canvas')
  const quality = 1.34
  tile.width = Math.round(CACHED_W * quality)
  tile.height = Math.round(CACHED_H * quality)
  const ctx = tile.getContext('2d')!
  ctx.setTransform(quality, 0, 0, quality, CACHED_CENTER[0] * quality, CACHED_CENTER[1] * quality)
  draw(ctx)
  return tile
}

function image(ctx: CanvasRenderingContext2D, texture: HTMLCanvasElement) {
  ctx.drawImage(texture, -CACHED_CENTER[0], -CACHED_CENTER[1], CACHED_W, CACHED_H)
}

function route(source: Building): Point[] {
  const x = source.x + source.w * .48
  const y = source.y + source.d + 8
  return [[x, y], [x, y < 220 ? y + 14 : y - 11], [183, y < 220 ? y + 14 : y - 11], INTAKE, [181, 312], QUEUE_START, CLINIC]
}

const routes = BUILDINGS.map(route)
const walkers = Array.from({ length: MARKERS }, (_, i) => {
  const points = routes[(i * 7) % routes.length]
  const lengths = points.slice(1).map(([x, y], index) => Math.hypot(x - points[index][0], y - points[index][1]))
  return { points, lengths, distance: lengths.reduce((sum, n) => sum + n, 0), offset: (i * .6180339) % 1, pace: .11 + (i % 9) * .011 }
})

function along(walker: typeof walkers[number], fraction: number) {
  let distance = walker.distance * fraction
  for (let i = 0; i < walker.lengths.length; i++) {
    const length = walker.lengths[i]
    if (distance <= length && length > 0) {
      const t = distance / length
      return project(lerp(walker.points[i][0], walker.points[i + 1][0], t),
        lerp(walker.points[i][1], walker.points[i + 1][1], t), 3)
    }
    distance -= length
  }
  return project(...CLINIC, 3)
}

function dot(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, color: string) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

function referralFlow(ctx: CanvasRenderingContext2D, cursor: Cursor, amount: number) {
  const opacity = ctx.globalAlpha
  const flowing = Math.floor(MARKERS * amount)
  for (let i = 0; i < flowing; i++) {
    const walker = walkers[i]
    const path = (walker.offset + cursor.time / 1000 * walker.pace) % 1
    const at = along(walker, path)
    ctx.globalAlpha = opacity * (.64 + .36 * Math.sin(path * Math.PI))
    dot(ctx, at, i % 4 === 0 ? 3.6 : 2.55, i % 4 === 0 ? '#e5fae6' : MINT)
  }
  ctx.globalAlpha = opacity
}

function waitingQueue(ctx: CanvasRenderingContext2D, density: number, pressure: boolean) {
  const opacity = ctx.globalAlpha
  const visible = clamp(density) * seats.length
  if (visible > 0) groundRect(ctx, 194, 298, 138, 53, pressure ? '#9f5d4244' : '#a8c27135')
  for (let i = 0; i < visible; i++) {
    ctx.globalAlpha = opacity * clamp(visible - i)
    const marker = project(...seats[i], 5)
    dot(ctx, marker, 5.6, pressure ? '#38221c' : '#253729')
    dot(ctx, marker, 4.35, pressure ? OCHRE : ACID)
  }
  ctx.globalAlpha = opacity
}

function activate(ctx: CanvasRenderingContext2D, plan: Plan, t: number, week: number | undefined) {
  if (plan.temporary_staff && (week === undefined || week > (plan.staffing_lead_weeks ?? plan.lead_weeks))) {
    groundRect(ctx, 341, 230, 73, 58, '#60c49853', '#95d9b0')
    block(ctx, 346, 234, 63, 50, 28 * t, ['#9fedc0', '#4b9c7c', '#306653'], 1)
    for (let i = 0; i < Math.min(plan.temporary_staff, 12); i++) {
      dot(ctx, project(355 + 9 * (i % 5), 266 - 8 * Math.floor(i / 5), 30 * t), 4.5, '#eeffe1')
    }
  }
  // The simulator enables cancellation recovery after the first week.
  if (plan.recover_slots && (week === undefined || week > 1)) for (let i = 0; i < 4; i++) {
    const x = 345 + i * 17
    groundRect(ctx, x, 292, 13, 20, '#d8efa5', '#f0ffcd')
    line(ctx, [project(x + 3, 301), project(x + 6, 306), project(x + 10, 298)], '#385f38', 2.0)
  }
  if (plan.expedite_intake) {
    line(ctx, [project(151, 245), project(...INTAKE), project(200, 283), project(...CLINIC)], '#9be6da', 4 * t)
    dot(ctx, project(...INTAKE, 4), 6, MINT)
  }
}

function wellbeingLabel(ctx: CanvasRenderingContext2D, scale: number) {
  const [x, roof] = project(286, 248, 74)
  const y = roof - 27
  const fontSize = Math.max(14, 11 / scale)
  ctx.textAlign = 'center'
  ctx.font = '650 ' + fontSize + 'px Inter Variable, sans-serif'
  const width = ctx.measureText('Wellbeing centre').width + 20
  line(ctx, [[x, roof + 8], [x, y + 3]], '#cdeab6d9', 2)
  dot(ctx, [x, roof + 8], 4, ACID)
  ctx.fillStyle = '#15221cf2'
  ctx.fillRect(x - width / 2, y - fontSize - 2, width, fontSize + 9)
  ctx.fillStyle = '#e6f5d3'
  ctx.fillText('Wellbeing centre', x, y)
}

function drawSearchSpace(ctx: CanvasRenderingContext2D, width: number, height: number, groups: CampusRun['searchGroups'], opacity: number) {
  if (opacity < .025) return
  const clusters = groups.filter(({ marks }) => marks.length)
  ctx.save()
  ctx.globalAlpha = opacity
  const origin: Point = [width / 2, height * .31]
  const span = width * .84 / Math.max(1, clusters.length)
  const narrow = width < 660
  for (const [index, { color, marks }] of clusters.entries()) {
    const center = width * .08 + span * (index + .5)
    const top = height * .53
    const columns = Math.min(narrow ? 7 : 13, Math.ceil(Math.sqrt(marks.length * 2)))
    const spacing = Math.min(span / (columns + 2), narrow ? 10 : 17, height * .37 / Math.ceil(marks.length / columns))
    const radius = Math.min(narrow ? 2.6 : 4, spacing * .34)
    line(ctx, [origin, [center, height * .41], [center, top - 9]], '#94b29db3', 1.3)
    marks.forEach((featured, i) => {
      const row = Math.floor(i / columns)
      const count = Math.min(columns, marks.length - row * columns)
      const point: Point = [center + ((i % columns) - (count - 1) / 2) * spacing, top + row * spacing]
      if (featured) {
        dot(ctx, point, radius + 3.2, '#e7f3ce')
        dot(ctx, point, radius + 1.9, '#263a31')
      }
      dot(ctx, point, radius, color)
    })
  }
  ctx.restore()
}

function overlayRoutes(ctx: CanvasRenderingContext2D, t: number) {
  for (let i = 0; i < routes.length; i++) {
    if (t * routes.length < i) break
    line(ctx, routes[i].slice(0, 4).map(([x, y]) => project(x, y)), '#b5e5b580', 2)
  }
  line(ctx, [project(...INTAKE), project(181, 312), project(288, 312), project(...CLINIC)], '#e1f7beaa', 2.6)
  dot(ctx, project(...INTAKE, 2), 4.5, MINT)
}

function drawNames(ctx: CanvasRenderingContext2D, departments: Department[], amount: number, scale: number) {
  if (scale < .49) return
  const placed: { x: number; y: number; w: number }[] = []
  ctx.textAlign = 'center'
  ctx.font = '560 ' + (scale < .74 ? 16 : 14) + 'px Inter Variable, sans-serif'
  const oldAlpha = ctx.globalAlpha
  const sorted = [...facilities].sort((a, b) => +(b.id === 'wellbeing') - +(a.id === 'wellbeing') ||
    depth([a.x, a.y]) - depth([b.x, b.y]))
  for (const [i, b] of sorted.entries()) {
    const tag = b.id === 'wellbeing' ? 'Wellbeing centre' : departments.find(({ id }) => id === b.id)?.name
      .replace(' Advising', '').replace(' Student Support', '')
    if (!tag) continue
    const visibility = ease((amount - i * .048) / .18)
    if (visibility === 0) continue
    const [x, y] = project(b.x + b.w / 2, b.y + 4, b.h + (b.roof === 'tower' ? 42 : 25))
    const w = ctx.measureText(tag).width / 2 + 5
    if (placed.some((p) => Math.abs(y - p.y) < 20 && Math.abs(x - p.x) < w + p.w)) continue
    placed.push({ x, y, w })
    ctx.globalAlpha = oldAlpha * visibility
    ctx.lineWidth = 5
    ctx.strokeStyle = '#141c19'
    ctx.strokeText(tag, x, y)
    ctx.fillStyle = b.id === 'wellbeing' ? ACID : '#f0f3df'
    ctx.fillText(tag, x, y)
  }
  ctx.globalAlpha = oldAlpha
}

type PaintOptions = {
  width: number
  height: number
  cursor: Cursor
  run?: CampusRun
  mobileWorld: number
  inspection?: InspectionFrame
  previewPair?: boolean
  exploring?: boolean
}

let terrainTile: HTMLCanvasElement | undefined
let structureTile: HTMLCanvasElement | undefined

export function campusPainter(ctx: CanvasRenderingContext2D, departments: Department[]) {
  const terrain = terrainTile ??= makeTile(base)
  const structures = structureTile ??= makeTile((target) => {
    for (const b of facilities) building(target, b, 1)
  })
  return ({ width, height, cursor, run, mobileWorld, inspection, previewPair, exploring }: PaintOptions) => {
    ctx.clearRect(0, 0, width, height)
    const { act, fraction } = cursor
    if (exploring && run) {
      drawSearchSpace(ctx, width, height, run.searchGroups, 1)
      return
    }
    const searchOpacity = run && !inspection && act === 2 ?
      ease(fraction / .13) * (1 - ease((fraction - .33) / (BRANCH_SEARCH_END - .33))) : 0
    const mobile = width < 660
    const worlds = inspection?.worlds.length ?? run?.worlds.length ?? (previewPair ? 2 : 1)
    const branching = !!previewPair || !!inspection || !!run && act >= 2
    const fork = previewPair || inspection ? 1 : act < 2 ? 0 : act === 2 ? ease((fraction - .26) / .67) : 1
    const solo = !!inspection && (mobile || inspection.focus !== null)
    const soloIndex = inspection?.focus ?? Math.min(mobileWorld, worlds - 1)
    const narrowPlayback = mobile && !previewPair
    const choiceIndex = run?.worlds.findIndex(({ plan }) => plan === run.choice) ?? -1
    const focus = !inspection && act === 7 && choiceIndex >= 0 ? ease(fraction / .85) : 0
    const large = Math.min(width * (mobile ? .96 : .69) / 880, height * .9 / 495)
    const paired = narrowPlayback ? large : Math.min((width - 30) / worlds / 865, height * (inspection ? .73 : .68) / 495)
    const centerX = width / 2
    const centerY = height * (inspection && !solo ? .51 : .55)
    if (branching && !solo && !narrowPlayback && worlds > 1) {
      const spacing = (width - 28) / worlds
      ctx.save()
      ctx.globalAlpha = fork * (1 - focus * .87)
      ctx.setLineDash([2, 5])
      for (let i = 0; i < worlds; i++) {
        const x = centerX + (i - (worlds - 1) / 2) * spacing
        const end = lerp(centerX, x, fork)
        line(ctx, [[centerX, height * .11], [centerX, height * .16], [end, height * .24], [end, height * .34]], '#a3c1977d', 1)
        dot(ctx, [end, height * .24], 2.3, ACID)
      }
      ctx.restore()
    }

    function island(index: number) {
      const world = run?.worlds[index]
      const examined = inspection?.worlds[index]
      if (solo && index !== soloIndex) return
      const shift = index - (worlds - 1) / 2
      const selected = choiceIndex === index
      const current = index === mobileWorld
      const fadeOthers = selected ? 1 : 1 - focus * .83
      const worldOpacity = !inspection && act >= 6 && index > 0 && world?.failed.length && (!selected || act === 6) ? .47 : 1
      const opacity = (index === 0 || narrowPlayback ? 1 : Math.max(.025, fork)) * fadeOthers * worldOpacity * (1 - searchOpacity * .76)
      const targetX = narrowPlayback ? centerX + (index - mobileWorld) * width * .97 : centerX + shift * (width - 28) / worlds
      const targetY = centerY + (index % 2 ? -12 : 5)
      const x = solo ? centerX : lerp(lerp(centerX, targetX, fork), centerX, selected ? focus : 0)
      const y = solo ? centerY : lerp(lerp(centerY, targetY, fork), height * .55, selected ? focus : 0)
      const scale = solo ? large : lerp(lerp(large, paired, fork), Math.min(large, paired * 1.36), !mobile && selected ? focus : 0)
      if (scale <= 0 || opacity < .03 || (!solo && narrowPlayback && !current && fork > .82)) return
      ctx.save()
      ctx.globalAlpha = opacity
      ctx.translate(x, y)
      ctx.scale(scale, scale)
      const build = !run ? 1 : act === 0 ? ease(fraction * 1.35) : 1
      ctx.globalAlpha = opacity * ease(.16 + build * 2)
      image(ctx, terrain)
      if (build < .985) {
        ctx.globalAlpha = opacity * (1 - build)
        const boundary = SITE.map(([x, y]) => project(x, y))
        line(ctx, [...boundary, boundary[0]], '#b3dac0', 1.5)
        for (let n = 25; n < 535; n += 29) line(ctx, [project(n, 8), project(n, 438)], '#b3dac08f', 1)
        for (let n = 25; n < 438; n += 29) line(ctx, [project(8, n), project(535, n)], '#b3dac08f', 1)
      }
      ctx.globalAlpha = opacity

      if (act >= 1) overlayRoutes(ctx, act === 1 ? fraction * 1.9 : 1)
      let activation = 0
      let density = 0
      let pressured = false
      if (inspection && examined) {
        activation = index > 0 && inspection.week > 0 ? 1 : 0
        density = (examined.pending ?? 0) / inspection.maximum
        pressured = examined.pending !== null && inspection.opening !== null && examined.pending > inspection.opening
        if (examined.pending !== null) referralFlow(ctx, cursor, .48)
      } else if (run && world && act >= 1) {
        const week = simulatedWeek(cursor, run.horizon)
        const steady = act < 4 ? run.opening : act === 4 ?
          (week === run.horizon ? finalQueue(world.reference, run.horizon) : queueAt(world.reference?.queue, week, run.opening)) :
          finalQueue(world.reference, run.horizon)
        const stressed = finalQueue(world.stress, run.horizon)
        const blend = act === 5 ? ease(fraction * 1.54) : act > 5 ? 1 : 0
        const pending = act >= 5 && run.stress ?
          (steady !== null && stressed !== null ? lerp(steady, stressed, blend) : stressed) : steady
        const arrival = act === 1 ? ease((fraction - .1) * 1.3) : 1
        pressured = pending !== null && run.opening !== null && pending > run.opening
        activation = act >= 3 && index > 0 ? act === 3 ? ease(fraction) : 1 : 0
        density = (pending ?? 0) / run.maximum * arrival
        referralFlow(ctx, cursor, arrival * (branching ? .62 : 1))
      }
      if (build < .985) {
        for (const [i, b] of facilities.entries()) building(ctx, b, ease((build - i * .038) / .44))
      } else image(ctx, structures)
      if (density) waitingQueue(ctx, density, pressured)
      const plan = examined?.plan.plan ?? world?.plan.plan
      if (activation > 0 && plan) activate(ctx, plan, activation, inspection?.week)
      if (inspection || act === 3 || (act === 7 && index === choiceIndex) || (!run && !previewPair)) wellbeingLabel(ctx, scale)
      if (!branching && run) drawNames(ctx, departments, act === 0 ? fraction * 1.4 : 1, scale)
      ctx.restore()
    }

    if (branching) {
      for (let i = 0; i < worlds; i++) if (i !== choiceIndex) island(i)
      if (choiceIndex >= 0) island(choiceIndex)
    } else island(0)
    if (run) drawSearchSpace(ctx, width, height, run.searchGroups, searchOpacity)
  }
}
