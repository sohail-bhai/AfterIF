import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import type { Department } from '../../types'
import { FILM_END, locate, type CampusRun, type InspectionFrame } from './model'
import { campusPainter } from './site'

type DrawProps = {
  departments: Department[]
  run?: CampusRun
  time: RefObject<number>
  playing?: boolean
  mobileWorld?: number
  inspection?: InspectionFrame
  previewPair?: boolean
  exploring?: boolean
  onFrame?: (time: number) => void
}

export function CampusDrawing({ departments, run, time, playing, mobileWorld = 0, inspection, previewPair, exploring, onFrame }: DrawProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const draw = useRef<(() => void) | null>(null)
  const layout = useRef({ run, mobileWorld, inspection, previewPair, exploring })

  useLayoutEffect(() => {
    const node = canvas.current!
    const context = node.getContext('2d')
    if (!context) return
    let paint: ReturnType<typeof campusPainter> | undefined
    let width = 0
    let height = 0
    draw.current = () => {
      if (width && height) paint?.({ ...layout.current, width, height, cursor: locate(time.current) })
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
    layout.current = { run, mobileWorld, inspection, previewPair, exploring }
    if (!playing) draw.current?.()
  })

  useEffect(() => {
    if (!playing) return
    const start = performance.now() - time.current
    let frame: number
    const tick = (now: number) => {
      time.current = Math.min(FILM_END, Math.max(0, now - start))
      draw.current?.()
      onFrame?.(time.current)
      if (time.current < FILM_END) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [onFrame, playing, time])

  return <canvas ref={canvas} className="campus-drawing" aria-hidden="true" />
}
