import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import type { Department } from '../../types'
import { FILM_END, PREVIEW_ENTRANCE_MS, locate, type CampusRun, type InspectionFrame } from './model'
import { campusPainter } from './site'

type DrawProps = {
  departments: Department[]
  run?: CampusRun
  time: RefObject<number>
  playing?: boolean
  mobileWorld?: number | null
  inspection?: InspectionFrame
  connection?: number
  previewPair?: boolean
  previewEntrance?: boolean
  exploring?: boolean
  onFrame?: (time: number) => void
}

export function CampusDrawing({ departments, run, time, playing, mobileWorld = null, inspection, previewPair, previewEntrance, exploring, connection, onFrame }: DrawProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const draw = useRef<(() => void) | null>(null)
  const layout = useRef({ run, mobileWorld, inspection, previewPair, previewEntrance, exploring, connection })

  useLayoutEffect(() => {
    const node = canvas.current!
    const context = node.getContext('2d')
    if (!context) return
    let paint: ReturnType<typeof campusPainter> | undefined
    let width = 0
    let height = 0
    draw.current = () => {
      if (width && height) paint?.({
        ...layout.current, width, height, cursor: locate(time.current),
        previewProgress: layout.current.previewEntrance ? time.current / PREVIEW_ENTRANCE_MS : undefined,
      })
    }
    const observer = new ResizeObserver(([entry]) => {
      const rect = entry.contentRect
      if (!(rect.width && rect.height)) return
      paint ??= campusPainter(context, departments)
      width = rect.width
      height = rect.height
      const dpr = Math.min(window.devicePixelRatio || 1, 1.65)
      node.width = Math.round(width * dpr)
      node.height = Math.round(height * dpr)
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      draw.current?.()
    })
    observer.observe(node)
    return () => { observer.disconnect(); draw.current = null }
  }, [departments, time])

  useLayoutEffect(() => {
    const wasExploring = layout.current.exploring
    layout.current = { run, mobileWorld, inspection, previewPair, previewEntrance, exploring, connection }
    if (!playing || wasExploring !== exploring) draw.current?.()
  })

  useEffect(() => {
    if (!playing) return
    const end = previewEntrance ? PREVIEW_ENTRANCE_MS : FILM_END
    const start = performance.now() - time.current
    let frame: number
    const tick = (now: number) => {
      time.current = Math.min(end, Math.max(0, now - start))
      draw.current?.()
      onFrame?.(time.current)
      if (time.current < end) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [onFrame, playing, previewEntrance, time])

  return <canvas ref={canvas} className="campus-drawing" data-model-plate aria-hidden="true" />
}
