import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { Department } from '../../types'
import { BrandMark } from '../BrandMark'
import { CampusDrawing } from './CampusDrawing'

const PREVIEW_VISIT = 'afterif-campus-introduced'
let previewSeen = false

function firstPreview() {
  if (previewSeen) return false
  previewSeen = true
  try {
    if (localStorage.getItem(PREVIEW_VISIT)) return false
    localStorage.setItem(PREVIEW_VISIT, 'true')
  } catch {
    // The in-memory marker covers this page when storage is unavailable.
  }
  return true
}

export function CampusPreview({ departments, onOpen }: { departments: Department[]; onOpen: (source: HTMLElement | null) => void }) {
  const [paired, setPaired] = useState(false)
  const [visible, setVisible] = useState(false)
  const [entrance, setEntrance] = useState(false)
  const figure = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const time = useRef(0)

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const stop = () => { if (motion.matches) setEntrance(false) }
    motion.addEventListener('change', stop)
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < .2) return
      setEntrance(firstPreview() && !motion.matches)
      setVisible(true)
      observer.disconnect()
    }, { threshold: .2 })
    if (figure.current) observer.observe(figure.current)
    return () => {
      observer.disconnect()
      motion.removeEventListener('change', stop)
    }
  }, [])

  function switchView(next: boolean) {
    if (next === paired) return
    setEntrance(false)
    setPaired(next)
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      stage.current?.getAnimations().forEach((animation) => animation.cancel())
      stage.current?.animate([{ opacity: .77 }, { opacity: 1 }], { duration: 210, easing: 'ease-out' })
    }
  }

  return <figure ref={figure} className="future-mark" aria-label="Parallel Futures preview" data-entrance={entrance || undefined}>
    <div className="campus-preview-header">
      <b><BrandMark size={21} /> Parallel Futures</b>
      <button type="button" className="text-button" onClick={() => onOpen(stage.current?.querySelector<HTMLElement>('[data-model-plate]') ?? null)}>
        Compare plans <ArrowUpRight size={15} />
      </button>
    </div>
    <div className="campus-preview-stage" ref={stage} role="img"
      aria-label={paired ? 'Two illustrative copies of the same campus' : 'Isometric campus with a shared wellbeing centre'}>
      {visible && <CampusDrawing departments={departments} time={time} previewPair={paired}
        previewEntrance={entrance} playing={entrance} />}
    </div>
    <div className="campus-preview-controls" role="group" aria-label="Campus preview view">
      <button type="button" aria-pressed={!paired} onClick={() => switchView(false)}>Shared campus</button>
      <button type="button" aria-pressed={paired} onClick={() => switchView(true)}>Paired futures</button>
    </div>
    <figcaption>Each campus starts with the same waiting list so plans can be compared fairly.</figcaption>
  </figure>
}
