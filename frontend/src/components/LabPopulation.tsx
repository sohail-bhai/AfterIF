import type { CSSProperties } from 'react'
import type { Department } from '../types'

export function Campus({ departments, populated, animate, assembling = false }: {
  departments: Department[]; populated: boolean; animate: boolean; assembling?: boolean
}) {
  const nodes = departments.map((department, index) => {
    const angle = index * Math.PI * 2 / departments.length - Math.PI / 2
    return {
      ...department,
      x: 390 + Math.cos(angle) * 303,
      y: 174 + Math.sin(angle) * 119,
      label: department.name.replace(' Advising', '').replace(' Student Support', ''),
    }
  })
  return <svg className="campus-map" viewBox="0 0 780 350" role="img"
    aria-label="Source departments feed one shared routine appointment queue" data-motion data-assemble={assembling}>
    <ellipse cx="390" cy="174" rx="327" ry="142" className="campus-orbit" />
    <ellipse cx="390" cy="174" rx="261" ry="99" className="campus-orbit inner" />
    {nodes.map(({ id, x, y }, index) => <path key={id} d={`M${x} ${y} Q 245 ${y} 251 168`}
      className="campus-route" pathLength={1} style={{ '--node-delay': index * 42 + 'ms' } as CSSProperties} />)}
    <path d="M252 168H554" className="campus-spine" />
    {populated && nodes.flatMap(({ id, x, y }, nodeIndex) => Array.from({ length: 8 }, (_, index) => {
      const lane = (index % 4 - 1.5) * 6
      const position = .12 + (index % 5) * .14
      const intake = 168 + lane
      const path = `M${x} ${y} Q${237 + lane} ${y + lane} 253 ${intake} H 394 Q 426 ${intake} 452 ${160 + lane} L 551 ${160 + lane}`
      return <circle key={`${id}-${index}`} className="campus-agent" r={index % 4 === 0 ? 3.5 : 2.6}
        style={{ '--pop-delay': (index % 5) * 70 + nodeIndex % 3 * 40 + 'ms' } as CSSProperties}
        data-flowing={animate} cx={animate ? 0 : x + (253 - x) * position} cy={animate ? 0 : y + (intake - y) * position + lane}>
        {animate && <animateMotion path={path} dur={`${2.55 + (nodeIndex % 4) * .18}s`}
          begin={`${-(index * .37 + nodeIndex * .13)}s`} repeatCount="indefinite" />}
      </circle>
    }))}
    {nodes.map(({ id, name, label, x, y }, index) => <g key={id} className="campus-department"
      style={{ '--node-delay': index * 42 + 'ms' } as CSSProperties}>
      <title>{name}</title>
      <circle cx={x} cy={y} r={10} className="campus-node-ring" />
      <circle cx={x} cy={y} r={4} className="campus-node" />
      <text x={x} y={y < 174 ? y - 19 : y + 23} textAnchor="middle" className="campus-label">{label}</text>
    </g>)}
    {[{ x: 253, title: 'Intake', icon: 'M-7 -5H7 M-7 0H7 M-7 5H2' },
      { x: 394, title: 'Waiting', icon: 'M0 -6V1L5 4 M0 -9 A10 10 0 1 0 0 11 A10 10 0 0 0 0 -9' },
      { x: 551, title: 'First visit', icon: 'M-7 1L-2 6L7 -4' },
    ].map(({ x, title, icon }) => <g key={title} transform={`translate(${x} 168)`}>
      <rect x={-24} y={-22} width={48} height={44} rx={10} className="campus-core" />
      <path d={icon} className="campus-icon" />
      <text y={43} textAnchor="middle" className="campus-core-label">{title}</text>
    </g>)}
  </svg>
}

const WAITING_MARKERS = 28
const FLOW_MARKERS = 10
const COMPLETION_MARKERS = 8
const REFERRAL_NODES = [
  [22, 48], [48, 43], [69, 54], [28, 69], [55, 69], [17, 92],
  [44, 91], [66, 92], [28, 117], [52, 120], [75, 112], [40, 137],
]

export function WorldPopulation({ share, completion, animate }: {
  share: number; completion: number | null; animate: boolean
}) {
  // All worlds use the same scale for pending referrals.
  const waiting = Math.round(WAITING_MARKERS * share)
  const completed = Math.round(COMPLETION_MARKERS * (completion ?? 0) / 100)

  return <svg className="world-population" viewBox="0 0 328 162" aria-hidden="true" focusable="false" data-motion>
    <rect className="world-field" x="1" y="1" width="326" height="160" rx="8" />
    <path className="world-field-guides" d="M1 28H327 M1 140H327 M118 1V161 M227 1V161" />
    {REFERRAL_NODES.map(([x, y]) => <path key={x + ':' + y} className="world-source-route"
      d={'M' + x + ' ' + y + ' Q89 ' + y + ' 103 85'} />)}
    {REFERRAL_NODES.map(([x, y]) => <circle key={x + ':' + y} className="world-source-node" cx={x} cy={y} r="3.2" />)}
    <path className="world-track" d="M104 85H292 M262 51Q283 51 288 85Q283 121 262 121 M286 85H319" />
    <rect className="world-gate" x="91" y="73" width="24" height="24" rx="5" />
    <rect className="world-queue" x="128" y="45" width="92" height="82" rx="5" />
    <circle className="world-gate" cx="288" cy="85" r="14" />
    <path className="world-gate-icon" d="M99 82H107M99 88H107 M282 85L287 90L295 80" />
    {Array.from({ length: WAITING_MARKERS }, (_, index) =>
      <circle key={index} className="world-queue-dot" data-active={index < waiting}
        cx={208 - Math.floor(index / 4) * 11} cy={60 + (index % 4) * 16} r="3.7" />)}
    {completion !== null && Array.from({ length: COMPLETION_MARKERS }, (_, index) =>
      <circle key={index} className="world-completion-dot" data-active={index < completed}
        cx={257 + (index % 4) * 14} cy={52 + Math.floor(index / 4) * 68} r="3.6" />)}
    {Array.from({ length: FLOW_MARKERS }, (_, index) => {
      const [x, y] = REFERRAL_NODES[index]
      const lane = index % 2 === 0 ? 7 : -7
      const path = 'M' + x + ' ' + y + ' Q86 ' + y + ' 102 ' + (85 + lane) +
        ' H114Q122 ' + (85 + lane) + ' 125 133 H220Q240 133 255 ' + (85 + lane) + ' H316'
      return <circle key={index} className="world-flow-dot" r={index % 3 === 0 ? 3.2 : 2.4}
        cx={animate ? 0 : 15 + 32 * index} cy={animate ? 0 : (index >= 4 && index <= 6 ? 133 : 85 + lane)}>
        {animate && <animateMotion path={path} dur={(2.65 + (index % 3) * .24) + 's'}
          begin={(-.29 * index) + 's'} repeatCount="indefinite" />}
      </circle>
    })}
    <g className="world-field-labels" textAnchor="middle">
      <text x="43" y="19">Referrals</text><text x="101" y="19">Intake</text>
      <text x="174" y="19">Waiting</text><text x="279" y="19">First visit</text>
    </g>
  </svg>
}
