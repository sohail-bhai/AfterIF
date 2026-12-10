import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, GitFork } from 'lucide-react'
import type { Department } from '../../types'
import { CampusDrawing } from './CampusDrawing'

export function CampusPreview({ departments, onOpen }: { departments: Department[]; onOpen: () => void }) {
  const [paired, setPaired] = useState(false)
  const [visible, setVisible] = useState(false)
  const figure = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const time = useRef(0)

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect() }
    })
    if (figure.current) observer.observe(figure.current)
    return () => observer.disconnect()
  }, [])

  function switchView(next: boolean) {
    if (next === paired) return
    setPaired(next)
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      stage.current?.getAnimations().forEach((animation) => animation.cancel())
      stage.current?.animate([{ opacity: .77 }, { opacity: 1 }], { duration: 210, easing: 'ease-out' })
    }
  }

  return <figure ref={figure} className="future-mark" aria-label="Parallel Futures preview">
    <div className="campus-preview-header">
      <b><GitFork size={17} aria-hidden="true" /> Parallel Futures</b>
      <button type="button" className="text-button" onClick={onOpen}>Open simulation lab <ArrowUpRight size={15} /></button>
    </div>
    <div className="campus-preview-stage" ref={stage} role="img"
      aria-label={paired ? 'Two illustrative copies of the same campus' : 'Isometric campus with a shared wellbeing centre'}>
      {visible && <CampusDrawing departments={departments} time={time} previewPair={paired} />}
    </div>
    <div className="campus-preview-controls" role="group" aria-label="Campus preview view">
      <button type="button" aria-pressed={!paired} onClick={() => switchView(false)}>Shared campus</button>
      <button type="button" aria-pressed={paired} onClick={() => switchView(true)}>Paired futures</button>
    </div>
    <figcaption>Illustrative campus · compare decisions from the same opening queue</figcaption>
  </figure>
}
