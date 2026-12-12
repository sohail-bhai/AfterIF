import { alpha, campusPaint as paint } from '../../theme'
import type { Department, Outcome, Plan } from '../../types'
import { ACT_STARTS, STRESS_REOPEN, compactChoice, displayedQueue, playbackSample, simulatedWeek,
  type CampusRun, type Cursor, type InspectionFrame } from './model'

type Point = readonly [number, number]
type Building = { id: string; x: number; y: number; w: number; d: number; h: number; finish: keyof typeof FINISH; roof?: 'tower' | 'court' | 'ridge' }

const FINISH = paint.materials
const BUILDINGS: Building[] = [
  { id: 'academic', x: 112, y: 34, w: 119, d: 61, h: 46, finish: 'chalk', roof: 'court' },
  { id: 'accessibility', x: 325, y: 137, w: 77, d: 54, h: 27, finish: 'porcelain' },
  { id: 'arts', x: 38, y: 145, w: 104, d: 85, h: 36, finish: 'brick', roof: 'ridge' },
  { id: 'business', x: 256, y: 35, w: 92, d: 77, h: 67, finish: 'chalk', roof: 'tower' },
  { id: 'careers', x: 432, y: 300, w: 88, d: 48, h: 37, finish: 'chalk' },
  { id: 'engineering', x: 299, y: 374, w: 105, d: 53, h: 42, finish: 'dark', roof: 'ridge' },
  { id: 'finance', x: 432, y: 159, w: 89, d: 65, h: 46, finish: 'porcelain', roof: 'tower' },
  { id: 'housing', x: 56, y: 353, w: 68, d: 67, h: 52, finish: 'brick', roof: 'ridge' },
  { id: 'international', x: 154, y: 360, w: 102, d: 55, h: 39, finish: 'chalk', roof: 'court' },
  { id: 'science', x: 406, y: 41, w: 102, d: 83, h: 55, finish: 'dark', roof: 'ridge' },
  { id: 'services', x: 60, y: 265, w: 102, d: 55, h: 28, finish: 'porcelain', roof: 'court' },
  { id: 'wellbeing', x: 226, y: 211, w: 115, d: 75, h: 52, finish: 'clinic', roof: 'court' },
]
const facilities = BUILDINGS.slice().sort((a, b) => a.x + a.w + a.y + a.d - b.x - b.w - b.y - b.d)
const courtyardBack = facilities.filter(({ y }) => y < 300)
const courtyardFront = facilities.filter(({ y }) => y >= 300)
const CLINIC: Point = [269, 296]
const INTAKE: Point = [181, 261]
const QUEUE_ENTRY: Point = [196, 331]
const SITE: Point[] = [[22, 0], [539, 0], [560, 21], [560, 411], [514, 460], [25, 460], [0, 435], [0, 22]]
const walks: Point[][] = [
  [[55, 118], [365, 118], [365, 334], [459, 334]],
  [[183, 68], [183, 328], [521, 328]],
  [[91, 327], [182, 327], [182, 432], [481, 432]],
  [[365, 202], [481, 202], [481, 312]],
  [[181, 261], [181, 312], [288, 312], [288, 285]],
]
const MARKERS = 42
const CACHED_W = 1000
const CACHED_H = 565
const CACHED_CENTER: Point = [500, 287]
const finishLight = alpha(paint.highlights, .36)
const finishDark = alpha(paint.shadow, .36)
const castShadow = alpha(paint.shadow, .58)
const platformShadow = alpha(paint.shadow, .29)
const planGrid = alpha(paint.geometry, .13)
const planStroke = alpha(paint.geometry, .58)
const windowShade = alpha(paint.shadow, .68)
const windowLight = alpha(paint.highlights, .57)
const waitingWash = alpha(paint.waiting, .15)
const pressureWash = alpha(paint.overflow, .49)
const pressureEdge = alpha(paint.overflow, .86)
const entryWash = alpha(paint.referral, .58)
const labelSurface = paint.shadow
const guideAccent = alpha(paint.waiting, .78)
const clinicWash = alpha(paint.waiting, .24)
const clinicEdge = alpha(paint.waiting, .68)
const staffingWash = alpha(paint.materials.annexOpen[0], .23)
const appointmentGuide = alpha(paint.slotBooked, .74)

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t) }
const project = (x: number, y: number, z = 0): Point => [(x - y - 50) * .866, (x + y - 520) * .463 - z]
const depth = (point: Point) => point[0] + point[1]
const operationsCentre = project(282, 321)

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
  line(ctx, [e, a, b], finishLight, 1.1)
  line(ctx, [e, c, b], finishDark, .85)
}

function building(ctx: CanvasRenderingContext2D, b: Building, amount: number) {
  if (amount < .014) return
  const { x, y, w, d, finish } = b
  const h = b.h * amount
  groundRect(ctx, x + 10, y + 12, w + 6, d + 7, castShadow)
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
      line(ctx, [project(x + i, y + d, z), project(x + i + 5, y + d, z)], windowShade, 2.9)
    }
    for (let i = 9; i < d - 6; i += 13) {
      line(ctx, [project(x + w, y + i, z), project(x + w, y + i + 5, z)], windowLight, 2.2)
    }
  }
  if (finish === 'clinic') {
    const skylight = h + 8
    block(ctx, x + 42, y + 39, w - 52, 19, 4, FINISH.clinic, skylight)
    for (let tile = 49; tile < w - 10; tile += 12) {
      line(ctx, [project(x + tile, y + 41, skylight + 4), project(x + tile, y + 56, skylight + 4)], paint.label, 1.4)
    }
    block(ctx, x + 33, y + d, 36, 13, 7, FINISH.clinic)
    line(ctx, [project(x + 35, y + d + 13, 7), project(x + 67, y + d + 13, 7)], paint.highlights, 2.1)
    const middle = project(x + w / 2, y + d, h * .73)
    line(ctx, [[middle[0] - 9, middle[1]], [middle[0] + 9, middle[1]]], paint.highlights, 3.5)
    line(ctx, [[middle[0], middle[1] - 9], [middle[0], middle[1] + 9]], paint.highlights, 3.5)
  }
}

function base(ctx: CanvasRenderingContext2D) {
  const surface = SITE.map(([x, y]) => project(x, y))
  const ledge = SITE.map(([x, y]) => project(x, y, -13))
  shape(ctx, surface.map(([x, y]) => [x + 12, y + 24]), platformShadow)
  for (let i = 2; i < SITE.length - 1; i++) {
    shape(ctx, [surface[i], surface[i + 1], ledge[i + 1], ledge[i]], i < 5 ? FINISH.deck[1] : FINISH.deck[2])
  }
  shape(ctx, surface, paint.terrain, paint.geometry)
  line(ctx, surface.slice(2, -1).map(([x, y]) => [x, y + 5]), finishLight, 1.05)
  groundRect(ctx, 28, 24, 502, 406, paint.paved, planStroke)
  for (let x = 54; x < 533; x += 30) line(ctx, [project(x, 25), project(x, 428)], planGrid, .85)
  for (let y = 48; y < 430; y += 30) line(ctx, [project(28, y), project(529, y)], planGrid, .85)
  for (const walk of walks) {
    line(ctx, walk.map(([x, y]) => project(x, y)), paint.walkEdge, 17)
    line(ctx, walk.map(([x, y]) => project(x, y)), paint.walk, 10)
    line(ctx, walk.map(([x, y]) => project(x, y)), paint.walkDetail, 1.2)
  }
  groundRect(ctx, 192, 295, 145, 58, paint.court, paint.geometry)
  for (let y = 300; y <= 350; y += 10) line(ctx, [project(197, y), project(332, y)], planStroke, 1.4)
  groundRect(ctx, 217, 136, 92, 57, paint.court, paint.walk)
  groundRect(ctx, 223, 142, 79, 45, paint.infield, paint.walkDetail)
  line(ctx, [project(263, 142), project(263, 187)], paint.geometry, .85)
  groundRect(ctx, 353, 232, 60, 67, paint.court, paint.walk)
  for (let i = 0; i < 4; i++) groundRect(ctx, 361 + i * 12, 244, 8, 35, paint.terrain)
  const trees: Point[] = [[31, 144], [46, 246], [50, 337], [144, 351], [171, 216], [212, 153], [292, 194],
    [371, 66], [379, 102], [526, 149], [510, 255], [492, 258], [465, 258], [444, 262], [426, 366], [282, 405], [121, 113]]
  for (const [x, y] of trees) {
    const [sx, sy] = project(x, y)
    ctx.fillStyle = paint.landscapeShade
    ctx.beginPath()
    ctx.ellipse(sx + 2, sy + 1, 8, 4, 0, 0, Math.PI * 2)
    ctx.fill()
    shape(ctx, [[sx - 7, sy - 7], [sx - 2, sy - 17], [sx + 6, sy - 12], [sx + 8, sy - 5], [sx, sy - 2]], paint.landscape)
    shape(ctx, [[sx - 7, sy - 7], [sx - 2, sy - 17], [sx + 2, sy - 12], [sx, sy - 2]], paint.landscapeLight)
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
  return [[x, y], [x, y < 220 ? y + 14 : y - 11], [183, y < 220 ? y + 14 : y - 11], INTAKE, [181, 312], QUEUE_ENTRY]
}

const routes = BUILDINGS.map(route)
function track(points: Point[]) {
  const projected = points.map(([x, y]) => project(x, y, 2))
  const stops = [0]
  for (let i = 1; i < projected.length; i++) {
    stops.push(stops[i - 1] + Math.hypot(projected[i][0] - projected[i - 1][0], projected[i][1] - projected[i - 1][1]))
  }
  return { points: projected, stops, distance: stops[stops.length - 1] }
}

type Track = ReturnType<typeof track>
const referralTracks = routes.map(track)
const queueTrack = track([
  CLINIC, [269, 302], [213, 302], [200, 310], [214, 318], [322, 318],
  [333, 326], [322, 334], [273, 334], [266, 429], [281, 444], [436, 444],
])
const appointmentTrack = track([CLINIC, [319, 293], [338, 301], [412, 301], [414, 350], [428, 362], [510, 362]])
const recoveryTrack = track([[483, 414], [429, 414], [418, 399], [406, 349], [402, 319], [370, 319], [339, 308], [287, 299]])
const perimeter = [...SITE, SITE[0]].map(([x, y]) => project(x, y))
const walkers = Array.from({ length: MARKERS }, (_, i) => ({
  path: referralTracks[(i * 7) % referralTracks.length], offset: (i * .6180339) % 1, pace: .18 + (i % 9) * .018,
}))

function along(path: Track, fraction: number): Point {
  const distance = path.distance * clamp(fraction)
  for (let i = 1; i < path.stops.length; i++) {
    const end = path.stops[i]
    const start = path.stops[i - 1]
    if (end < distance || end === start) continue
    const t = (distance - start) / (end - start)
    return [lerp(path.points[i - 1][0], path.points[i][0], t), lerp(path.points[i - 1][1], path.points[i][1], t)]
  }
  return path.points[path.points.length - 1]
}

function ribbon(ctx: CanvasRenderingContext2D, path: Track, from: number, to: number, fill: string, width: number) {
  if (to <= from) return
  ctx.beginPath()
  ctx.moveTo(...along(path, from))
  for (let i = 1; i < path.stops.length - 1; i++) {
    if (path.stops[i] > from * path.distance && path.stops[i] < to * path.distance) ctx.lineTo(...path.points[i])
  }
  ctx.lineTo(...along(path, to))
  ctx.strokeStyle = fill
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.stroke()
}

function dot(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, color: string) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

function student(ctx: CanvasRenderingContext2D, [x, y]: Point, color: string, size: number) {
  dot(ctx, [x + 1, y], 3.8 * size, castShadow)
  ctx.fillStyle = color
  ctx.fillRect(x - 2.5 * size, y - 6.5 * size, 5 * size, 6.5 * size)
  dot(ctx, [x, y - 8.3 * size], 2.65 * size, paint.highlights)
}

function referralFlow(ctx: CanvasRenderingContext2D, cursor: Cursor, amount: number) {
  const opacity = ctx.globalAlpha
  const flowing = MARKERS * clamp(amount)
  const elapsed = Math.max(0, (cursor.time - ACT_STARTS[1]) / 1000)
  for (let i = 0; i < flowing; i++) {
    const walker = walkers[i]
    const phase = (walker.offset + elapsed * walker.pace) % 1
    ctx.globalAlpha = opacity * clamp(flowing - i) * Math.sin(phase * Math.PI)
    student(ctx, along(walker.path, phase), paint.referral, i % 4 === 0 ? 1.18 : .87)
  }
  ctx.globalAlpha = opacity
}

function queueFloor(ctx: CanvasRenderingContext2D, opening: number, emphasis = 0) {
  groundRect(ctx, 188, 290, 154, 63, waitingWash, planStroke)
  ribbon(ctx, queueTrack, 0, opening, paint.shadow, 26 + 12 * emphasis)
  ribbon(ctx, queueTrack, 0, opening, planStroke, 21 + 12 * emphasis)
  ribbon(ctx, queueTrack, 0, opening, paint.queueFloor, 16 + 12 * emphasis)
}

function waitingQueue(ctx: CanvasRenderingContext2D, density: number, opening: number, elapsedWeeks: number, throughput: number, emphasis = 0) {
  const opacity = ctx.globalAlpha
  const fill = clamp(density)
  const pressure = ease((fill - opening) * 3)
  if (pressure > 0) {
    ctx.globalAlpha = opacity * pressure
    groundRect(ctx, 189, 293, 152, 60, pressureWash, pressureEdge)
    ctx.globalAlpha = opacity
  }
  const width = 12 * emphasis
  ribbon(ctx, queueTrack, 0, fill, paint.shadow, 28 + width)
  ribbon(ctx, queueTrack, 0, fill, paint.waiting, 20 + width)
  ribbon(ctx, queueTrack, opening, fill, paint.overflowEdge, 29 + width)
  ribbon(ctx, queueTrack, opening, fill, paint.overflow, 22 + width)

  const crowd = 39
  const visible = fill * crowd
  const step = (elapsedWeeks * clamp(throughput) * 1.9) % 1
  for (let i = 0; i < visible + step; i++) {
    const offset = i + .35 - step
    if (offset <= 0 || offset >= visible) continue
    const position = offset / crowd
    ctx.globalAlpha = opacity * Math.min(clamp(offset * 2), clamp((visible - offset) * 1.8))
    student(ctx, along(queueTrack, position), position > opening ? paint.overflowPerson : paint.queuePerson, .86 + .49 * emphasis)
  }
  ctx.globalAlpha = opacity
}

function appointmentWalk(ctx: CanvasRenderingContext2D, served: number, time: number) {
  ribbon(ctx, appointmentTrack, 0, 1, paint.walkEdge, 16)
  ribbon(ctx, appointmentTrack, 0, 1, appointmentGuide, 4)
  const opacity = ctx.globalAlpha
  const traffic = clamp(served) * 11
  for (let i = 0; i < traffic; i++) {
    const progress = (i * .157 + time * .53) % 1
    ctx.globalAlpha = opacity * clamp(traffic - i) * Math.sin(progress * Math.PI)
    student(ctx, along(appointmentTrack, progress), paint.highlights, .96)
  }
  ctx.globalAlpha = opacity
}

function appointmentBays(ctx: CanvasRenderingContext2D, slots: number, unused: number, emphasis = 0) {
  const opacity = ctx.globalAlpha
  const count = 12
  const staffed = clamp(slots) * count
  const booked = Math.max(0, staffed - clamp(unused) * count)
  block(ctx, 423 - 9 * emphasis, 366, 102 + 24 * emphasis, 43 + 4 * emphasis, 3, FINISH.deck)
  for (let i = 0; i < count; i++) {
    const x = 429 - 9 * emphasis + (i % 6) * (15 + 4 * emphasis)
    const y = 372 + Math.floor(i / 6) * (17 + 2 * emphasis)
    const w = 12 + 4 * emphasis
    const d = 13 + 2 * emphasis
    groundRect(ctx, x, y, w, d, paint.slotDark)
    ctx.globalAlpha = opacity * clamp(staffed - i)
    groundRect(ctx, x, y, w, d, paint.slotOpen, paint.slotOutline)
    ctx.globalAlpha = opacity * clamp(booked - i)
    if (booked > i) block(ctx, x, y, w, d, 4 + 2 * emphasis, FINISH.booked)
    ctx.globalAlpha = opacity
  }
}

function activate(ctx: CanvasRenderingContext2D, plan: Plan, t: number, week: number) {
  const opacity = ctx.globalAlpha
  if (plan.temporary_staff) {
    const open = ease(week - (plan.staffing_lead_weeks ?? plan.lead_weeks))
    const height = 36 * t
    groundRect(ctx, 341, 230, 77, 58, staffingWash, paint.geometry)
    block(ctx, 346, 234, 67, 50, height, FINISH.annexClosed, 1)
    if (open > .01) {
      ctx.globalAlpha = opacity * open
      block(ctx, 346, 234, 67, 50, height, FINISH.annexOpen, 1)
      ctx.globalAlpha = opacity
    }
    line(ctx, [project(352, 272, height), project(406, 272, height)], open > .5 ? paint.highlights : paint.geometry, 4)
    for (let i = 0; i < Math.min(plan.temporary_staff, 12); i++) {
      dot(ctx, project(356 + 10 * (i % 5), 258 - 9 * Math.floor(i / 5), height + 2), 4.4, open > .5 ? paint.highlights : paint.geometry)
    }
  }
  if (plan.expedite_intake) {
    line(ctx, [project(151, 245), project(...INTAKE), project(200, 283), project(...CLINIC)], paint.referral, 4 * t)
    dot(ctx, project(...INTAKE, 4), 6, paint.referral)
  }
}

function slotRecovery(ctx: CanvasRenderingContext2D, setup: number, week: number, time: number) {
  const open = ease(week - 1)
  const opacity = ctx.globalAlpha
  ribbon(ctx, recoveryTrack, 0, setup, paint.walkEdge, 13)
  ribbon(ctx, recoveryTrack, 0, setup, paint.walkDetail, 4)
  if (open > .01) {
    ctx.globalAlpha = opacity * open
    ribbon(ctx, recoveryTrack, 0, 1, paint.recovery, 7)
    const position = (time * .8) % 1
    ribbon(ctx, recoveryTrack, Math.max(0, position - .15), position, paint.recoveryLight, 10)
    ctx.globalAlpha = opacity
  }
  block(ctx, 478, 407, 20, 18, 8 * setup, open > .5 ? FINISH.annexOpen : FINISH.annexClosed)
  const mark = project(488, 416, 8 * setup + .6)
  line(ctx, [[mark[0] + 4, mark[1] - 4], [mark[0] - 3, mark[1] - 4],
    [mark[0] - 6, mark[1]], [mark[0] - 3, mark[1] + 4]], paint.waiting, 3.2)
}

type ScreeningStatus = 'qualified' | 'failed'

function siteLighting(ctx: CanvasRenderingContext2D, amount: number, status: ScreeningStatus | undefined, screen: number) {
  const opacity = ctx.globalAlpha
  ctx.globalAlpha = opacity * amount
  groundRect(ctx, 211, 199, 145, 97, clinicWash, clinicEdge)
  if (status) {
    ctx.save()
    ctx.globalAlpha = opacity * screen
    if (status === 'failed') ctx.setLineDash([9, 7])
    line(ctx, perimeter, status === 'qualified' ? paint.qualified : paint.caution, 4.6)
    ctx.restore()
  }
  ctx.globalAlpha = opacity
}

function wellbeingLabel(ctx: CanvasRenderingContext2D, scale: number, status?: ScreeningStatus, failedCheck?: string) {
  const [x, roof] = project(286, 248, 74)
  const y = roof - 27
  const fontSize = Math.max(15, 12.4 / scale)
  ctx.textAlign = 'center'
  ctx.font = '650 ' + fontSize + 'px Inter Variable, sans-serif'
  const label = status === 'qualified' ? 'Qualified plan' : failedCheck && status === 'failed' ? failedCheck + ' check failed' : 'Wellbeing centre'
  const width = ctx.measureText(label).width + (status ? fontSize * 1.3 : 0) + 20
  line(ctx, [[x, roof + 8], [x, y + 3]], guideAccent, 2.8)
  dot(ctx, [x, roof + 8], 6, paint.waiting)
  dot(ctx, [x, roof + 8], 2.4, paint.shadow)
  ctx.fillStyle = labelSurface
  ctx.fillRect(x - width / 2, y - fontSize - 2, width, fontSize + 9)
  ctx.fillStyle = paint.label
  ctx.fillText(label, x + (status ? fontSize * .58 : 0), y)
  if (status) {
    const markX = x - width / 2 + 10 + fontSize * .40
    const markY = y - fontSize * .34
    const unit = fontSize * .40
    if (status === 'qualified') {
      dot(ctx, [markX, markY], unit, paint.qualified)
      line(ctx, [[markX - unit * .47, markY], [markX - unit * .12, markY + unit * .34],
        [markX + unit * .5, markY - unit * .36]], paint.shadow, 2)
    } else {
      shape(ctx, [[markX, markY - unit], [markX + unit, markY + unit], [markX - unit, markY + unit]], paint.caution)
      line(ctx, [[markX, markY - unit * .30], [markX, markY + unit * .30]], paint.overflowPerson, 2.4)
      dot(ctx, [markX, markY + unit * .64], 1.2, paint.overflowPerson)
    }
  }
}

function overlayRoutes(ctx: CanvasRenderingContext2D, t: number) {
  for (let i = 0; i < routes.length; i++) {
    if (t * routes.length < i) break
    line(ctx, routes[i].slice(0, 4).map(([x, y]) => project(x, y)), entryWash, 2)
  }
  line(ctx, [project(...INTAKE), project(181, 312), project(288, 312), project(...CLINIC)], guideAccent, 2.6)
  dot(ctx, project(...INTAKE, 2), 4.5, paint.referral)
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
    if (b.id === 'wellbeing') continue
    const tag = departments.find(({ id }) => id === b.id)?.name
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
    ctx.strokeStyle = paint.shadow
    ctx.strokeText(tag, x, y)
    ctx.fillStyle = b.id === 'wellbeing' ? paint.waiting : paint.label
    ctx.fillText(tag, x, y)
  }
  ctx.globalAlpha = oldAlpha
}

type PaintOptions = {
  width: number
  height: number
  cursor: Cursor
  run?: CampusRun
  mobileWorld: number | null
  inspection?: InspectionFrame
  previewPair?: boolean
  previewProgress?: number
  connection?: number
  exploring?: boolean
}

let terrainTile: HTMLCanvasElement | undefined
let structureTile: HTMLCanvasElement | undefined
let courtyardTiles: { back: HTMLCanvasElement; front: HTMLCanvasElement; centre: HTMLCanvasElement } | undefined

function buildingTile() {
  return structureTile ??= makeTile((target) => {
    for (const b of facilities) building(target, b, 1)
  })
}

function courtyardLayers() {
  return courtyardTiles ??= {
    back: makeTile((target) => courtyardBack.forEach((b) => building(target, b, 1))),
    front: makeTile((target) => courtyardFront.forEach((b) => building(target, b, 1))),
    centre: makeTile((target) => facilities.filter(({ id }) => id === 'wellbeing').forEach((b) => building(target, b, 1))),
  }
}

export type CampusSnapshot = {
  outcome: Pick<Outcome, 'pending' | 'available_slots' | 'unused_slots'>
  opening: number | null
  horizon: number
  maximumPending: number
  maximumSlots: number
}

const thumbnails = new Map<string, string>()

export function campusThumbnail(plan?: Plan, snapshot?: CampusSnapshot, framing?: 'wellbeing') {
  const closeUp = !!snapshot || framing === 'wellbeing'
  const key = [closeUp, plan && Math.min(plan.temporary_staff, 12), plan?.expedite_intake, plan?.recover_slots].join(':')
  const cached = !snapshot && thumbnails.get(key)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = closeUp ? 560 : 280
  canvas.height = closeUp ? 336 : 168
  const ctx = canvas.getContext('2d')
  if (!ctx) return undefined
  const scale = closeUp ? .67 : .275
  ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2 - 2)
  if (closeUp) ctx.translate(-operationsCentre[0] * .52, -operationsCentre[1] * .62)
  ctx.globalAlpha = closeUp ? .62 : 1
  image(ctx, terrainTile ??= makeTile(base))
  const layers = closeUp ? courtyardLayers() : undefined
  image(ctx, layers?.back ?? buildingTile())
  ctx.globalAlpha = 1
  if (layers) image(ctx, layers.centre)
  if (snapshot) {
    const opening = (snapshot.opening ?? snapshot.maximumPending) / snapshot.maximumPending
    queueFloor(ctx, opening, 1)
    waitingQueue(ctx, snapshot.outcome.pending / snapshot.maximumPending, opening, 0, 0, 1)
    appointmentWalk(ctx, 0, 0)
  }
  if (plan) {
    activate(ctx, plan, 1, snapshot?.horizon ?? 0)
    if (plan.recover_slots) slotRecovery(ctx, 1, snapshot?.horizon ?? 0, 0)
  }
  if (layers) {
    ctx.globalAlpha = .54
    image(ctx, layers.front)
    ctx.globalAlpha = 1
  }
  if (snapshot) appointmentBays(ctx, snapshot.outcome.available_slots / snapshot.maximumSlots, snapshot.outcome.unused_slots / snapshot.maximumSlots, 1)
  const url = canvas.toDataURL()
  if (!snapshot) thumbnails.set(key, url)
  return url
}

export function campusPainter(ctx: CanvasRenderingContext2D, departments: Department[]) {
  const terrain = terrainTile ??= makeTile(base)
  const structures = buildingTile()
  return ({ width, height, cursor, run, mobileWorld, inspection, previewPair, previewProgress, exploring, connection }: PaintOptions) => {
    ctx.clearRect(0, 0, width, height)
    const { act, fraction } = cursor
    if (exploring) return
    const film = !!run && !inspection
    const operations = film ? act === 4 ? ease(fraction / .24) : act === 5 ? 1 : act === 6 ? 1 - ease(fraction / .65) : 0 : 0
    const mobile = width < 660
    const worlds = inspection?.worlds.length ?? run?.worlds.length ?? (previewPair ? 2 : 1)
    const branching = !!previewPair || !!inspection || film && act >= 2
    const fork = previewPair || inspection ? 1 : act < 2 ? 0 : act === 2 ? ease((fraction - .05) / .85) : 1
    const solo = !!inspection && (mobile || inspection.focus !== null)
    const choiceIndex = run?.worlds.findIndex(({ plan }) => plan === run.choice) ?? -1
    const compactIndex = mobileWorld ?? Math.max(0, choiceIndex)
    const soloIndex = inspection?.focus ?? Math.min(compactIndex, worlds - 1)
    const focus = film && act === 7 && choiceIndex >= 0 && (!mobile || compactIndex === choiceIndex) ? ease(fraction / .94) : 0
    const large = Math.min(width * (mobile ? film ? .925 : .96 : film ? .82 : .69) / 880, height * (film ? .95 : .90) / 495)
    const paired = Math.min((width - 30) / worlds / (film ? 870 : 865), height * (film ? .77 : inspection ? .73 : .68) / 495)
    const centerX = width / 2
    const centerY = height * (inspection && !solo ? .51 : film ? mobile ? .445 : .555 : .55)
    const spacing = (width - 28) / worlds
    const mapX = (index: number) => centerX + (index - (worlds - 1) / 2) * spacing * fork
    const mapY = (index: number) => centerY + (index % 2 ? -12 : 5) * fork
    const approach = film ? .91 + .09 * ease(cursor.time / ACT_STARTS[2]) : 1
    const sceneScale = solo ? large : lerp(large * approach, paired, fork)
    const compactZoom = act === 2 ? mobileWorld === null ? 0 : fork : act === 3 ? ease(fraction / .43) : 1
    const mobileFocus = film && mobile && branching ? compactZoom : 0
    const compactPan = mobileWorld === null ? ease(compactChoice(cursor)) : 1
    const detailed = Math.min(large * 1.22, (width - 27) / 880, height * .98 / 495)
    const cameraScale = lerp(lerp(sceneScale, large, mobileFocus), detailed, focus)
    const scale = cameraScale * (1 + (mobile ? .19 : .43) * operations)
    const zoom = cameraScale / sceneScale
    const cameraX = lerp(lerp(centerX, lerp(mapX(0), mapX(compactIndex), compactPan), mobileFocus), mapX(choiceIndex), focus)
    const cameraY = lerp(lerp(centerY, lerp(mapY(0), mapY(compactIndex), compactPan), mobileFocus), mapY(choiceIndex), focus)
    const screen = film ? act === 6 ? ease(fraction / .59) : act > 6 ? 1 : 0 : 0
    const seconds = cursor.time / 1000
    if (branching && !solo && worlds > 1 && mobileFocus < .96) {
      ctx.save()
      ctx.globalAlpha = fork * (1 - focus) * (1 - mobileFocus) * (1 - operations * .88)
      line(ctx, [[centerX, height * .11], [centerX, height * .18]], paint.waiting, 1.7)
      for (let i = 0; i < worlds; i++) {
        const end = centerX + (mapX(i) - cameraX) * zoom
        const junction = centerX + (end - centerX) * .34
        line(ctx, [[centerX, height * .18], [junction, height * .27], [end, height * .27], [end, height * .40]], guideAccent, 1.4)
        dot(ctx, [end, height * .27], 3, paint.waiting)
      }
      ctx.restore()
    }

    const week = run ? simulatedWeek(cursor, run.horizon, !!run.stress) : 0
    const reopen = film && run?.stress && act === 5 ? 1 - ease(fraction / STRESS_REOPEN) : 0
    const operationsWeek = inspection?.week ?? lerp(week, run?.horizon ?? week, reopen)
    function island(index: number) {
      const world = run?.worlds[index]
      const examined = inspection?.worlds[index]
      if (solo && index !== soloIndex) return
      const fadeOthers = choiceIndex === index ? 1 : 1 - focus * .93
      const opacity = (index === 0 ? 1 : ease((fork - .10) / .65)) * fadeOthers
      const x = solo ? centerX : centerX + (mapX(index) - cameraX) * zoom
      const y = solo ? centerY : centerY + (mapY(index) - cameraY) * zoom
      if (scale <= 0 || opacity < .02 || x + scale * 460 < 0 || x - scale * 460 > width) return
      ctx.save()
      if (operations > 0 && !mobile && branching && worlds > 1) {
        const cell = spacing * zoom
        ctx.beginPath()
        ctx.rect(x - cell / 2 + 3, 0, cell - 6, height)
        ctx.clip()
      }
      ctx.globalAlpha = opacity
      ctx.translate(x, y)
      ctx.scale(scale, scale)
      ctx.translate(-operationsCentre[0] * operations, -operationsCentre[1] * operations)
      const build = previewProgress === undefined ? 1 : ease((previewProgress - .13) / .65)
      ctx.globalAlpha = opacity * ease(.16 + build * 2) * (1 - operations * .48)
      image(ctx, terrain)
      if (build < .985) {
        ctx.globalAlpha = opacity * (1 - build)
        const boundary = SITE.map(([x, y]) => project(x, y))
        line(ctx, [...boundary, boundary[0]], paint.geometry, 1.5)
        for (let n = 25; n < 535; n += 29) line(ctx, [project(n, 8), project(n, 438)], planStroke, 1)
        for (let n = 25; n < 438; n += 29) line(ctx, [project(8, n), project(535, n)], planStroke, 1)
      }
      ctx.globalAlpha = opacity
      const failedCheck = index > 0 ? world?.failed[0]?.name : undefined
      const qualified = index > 0 && world?.plan.eligible && run?.result.run_meta.status === 'complete'
      const status: ScreeningStatus | undefined = screen > .02 ? qualified ? 'qualified' : failedCheck ? 'failed' : undefined : undefined
      if (run) siteLighting(ctx, film ? .66 + .34 * Math.max(focus, operations) : .72, status, screen)

      if (previewProgress !== undefined && previewProgress < .86) {
        ctx.globalAlpha = opacity * ease(previewProgress * 6) * (1 - ease((previewProgress - .4) / .46))
        overlayRoutes(ctx, ease(previewProgress * 2.7))
        ctx.globalAlpha = opacity
      } else if (run && act >= 1) {
        ctx.globalAlpha = opacity * (1 - .75 * operations)
        overlayRoutes(ctx, act === 1 ? fraction * 1.9 : 1)
        ctx.globalAlpha = opacity
      }
      const sample = inspection ? examined?.sample : run && world ? playbackSample(run, world, act) : undefined
      const attendance = film && act < 3 ? run?.reference?.outcome : sample?.outcome
      const arrival = inspection || act > 1 ? 1 : act === 1 ? ease(fraction * 1.45) : 0
      if (run && arrival > 0 && attendance) {
        const arrivals = lerp(attendance.arrivals, world?.reference?.outcome.arrivals ?? attendance.arrivals, reopen)
        referralFlow(ctx, cursor, arrival * arrivals / run.maximumArrivals * lerp(1, .78, fork) * (1 - .72 * operations))
      }
      const courtyard = run && world && arrival > 0 ? courtyardLayers() : undefined
      if (build < .985) {
        for (const [i, b] of facilities.entries()) building(ctx, b, ease((build - i * .038) / .44))
      } else {
        ctx.globalAlpha = opacity * (1 - operations * .67)
        image(ctx, courtyard?.back ?? structures)
        if (courtyard && operations > 0) {
          ctx.globalAlpha = opacity * operations
          image(ctx, courtyard.centre)
        }
        ctx.globalAlpha = opacity
      }
      if (run && world && courtyard) {
        const cap = inspection?.maximum ?? run.maximum
        const opening = (run.opening ?? cap) / cap
        const pending = inspection ? examined?.pending ?? null : displayedQueue(run, world, act, week)
        const referenceEnd = reopen > 0 ? displayedQueue(run, world, 4, run.horizon) : null
        const visualPending = referenceEnd === null || pending === null ? pending : lerp(pending, referenceEnd, reopen)
        ctx.globalAlpha = opacity * arrival
        queueFloor(ctx, opening, operations)
        const activation = inspection || act > 3 ? 1 : act === 3 ? ease(fraction / .88) : 0
        const referenceOutcome = film && act <= 3 ? run.reference?.outcome : world.reference?.outcome
        const referenceMix = film && act <= 3 ? 1 - activation : reopen
        const throughput = attendance ? lerp(attendance.served, referenceOutcome?.served ?? attendance.served, referenceMix) / run.maximumSlots : 0
        if (visualPending !== null) waitingQueue(ctx, visualPending / cap * arrival, opening, inspection ? 0 : operationsWeek, throughput, operations)
        if (attendance) {
          const traffic = inspection ? throughput : throughput * ease(operationsWeek * 2)
          appointmentWalk(ctx, traffic, inspection ? 0 : seconds)
        }
        const plan = examined?.plan.plan ?? world.plan.plan
        if (activation > 0 && index > 0) {
          ctx.globalAlpha = opacity * activation
          activate(ctx, plan, activation, operationsWeek)
          if (plan.recover_slots) slotRecovery(ctx, activation, operationsWeek, inspection ? .83 : seconds)
        }
        ctx.globalAlpha = opacity * (1 - operations * .68)
        image(ctx, courtyard.front)
        ctx.globalAlpha = opacity
        if (attendance) {
          const slots = lerp(attendance.available_slots, referenceOutcome?.available_slots ?? attendance.available_slots, referenceMix)
          const unused = lerp(attendance.unused_slots, referenceOutcome?.unused_slots ?? attendance.unused_slots, referenceMix)
          ctx.globalAlpha = opacity * arrival
          appointmentBays(ctx, slots / run.maximumSlots, unused / run.maximumSlots, operations)
          ctx.globalAlpha = opacity
        }
      }
      if (connection !== undefined) {
        const hub = project(285, 246, 80)
        for (const [i, b] of BUILDINGS.entries()) {
          const start = project(b.x + b.w / 2, b.y + b.d / 2, b.h + (b.roof === 'tower' ? 48 : 22))
          const progress = clamp((connection - i * .026) / .64)
          const active = progress > 0
          const point = (t: number): Point => [lerp(start[0], hub[0], t), lerp(start[1], hub[1], t) - Math.sin(t * Math.PI) * 36]
          if (active) {
            const path = Array.from({length: 25}, (_, index) => point(index / 24 * ease(progress * 2)))
            line(ctx, path, '#253c85', 5)
            line(ctx, path, '#9acfff', 2.5)
            if (progress < 1) dot(ctx, point(ease(progress)), 5.5, '#fff')
          }
          dot(ctx, start, 10, active ? '#244ddc' : '#344153')
          dot(ctx, start, 5, active ? '#c5eaff' : '#fff')
        }
        if (connection > .4) {
          dot(ctx, hub, 14, '#2148ce')
          dot(ctx, hub, 8, '#fff')
        }
      }
      if (run || !previewPair) {
        if (previewProgress !== undefined) ctx.globalAlpha = opacity * ease((previewProgress - .62) / .32)
        wellbeingLabel(ctx, scale, screen > .45 ? status : undefined, failedCheck)
      }
      if (film && !branching) drawNames(ctx, departments, act === 0 ? fraction * 1.65 : 1, scale)
      ctx.restore()
    }

    if (branching) {
      for (let i = 0; i < worlds; i++) if (i !== choiceIndex) island(i)
      if (choiceIndex >= 0) island(choiceIndex)
    } else island(0)
  }
}
