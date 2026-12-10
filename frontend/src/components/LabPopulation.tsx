import type { Department } from '../types'

export function Campus({ departments, populated, animate }: {
  departments: Department[]; populated: boolean; animate: boolean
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
    aria-label="Source departments feed one shared routine appointment queue">
    <ellipse cx="390" cy="174" rx="327" ry="142" className="campus-orbit" />
    <ellipse cx="390" cy="174" rx="261" ry="99" className="campus-orbit inner" />
    {nodes.map(({ id, x, y }) => <path key={id} d={`M${x} ${y} Q 245 ${y} 251 168`} className="campus-route" />)}
    <path d="M252 168H554" className="campus-spine" />
    {populated && nodes.flatMap(({ id, x, y }, nodeIndex) => Array.from({ length: 8 }, (_, index) => {
      const lane = (index % 4 - 1.5) * 6
      const position = .12 + (index % 5) * .14
      const intake = 168 + lane
      const path = `M${x} ${y} Q${237 + lane} ${y + lane} 253 ${intake} H 394 Q 426 ${intake} 452 ${160 + lane} L 551 ${160 + lane}`
      return <circle key={`${id}-${index}`} className="campus-agent" r={index % 4 === 0 ? 3.5 : 2.6}
        cx={animate ? 0 : x + (253 - x) * position} cy={animate ? 0 : y + (intake - y) * position + lane}>
        {animate && <animateMotion path={path} dur={`${2.55 + (nodeIndex % 4) * .18}s`}
          begin={`${-(index * .37 + nodeIndex * .13)}s`} repeatCount="indefinite" />}
      </circle>
    }))}
    {nodes.map(({ id, name, label, x, y }) => <g key={id}>
      <title>{name}</title>
      <circle cx={x} cy={y} r={10} className="campus-node-ring" />
      <circle cx={x} cy={y} r={4} className="campus-node" />
      <text x={x} y={y < 174 ? y - 19 : y + 23} textAnchor="middle" className="campus-label">{label}</text>
    </g>)}
    {[{ x: 253, title: 'Intake', icon: 'M-7 -5H7 M-7 0H7 M-7 5H2' },
      { x: 394, title: 'Waiting', icon: 'M0 -6V1L5 4 M0 -9 A10 10 0 1 0 0 11 A10 10 0 0 0 0 -9' },
      { x: 551, title: 'First appointment', icon: 'M-7 1L-2 6L7 -4' },
    ].map(({ x, title, icon }) => <g key={title} transform={`translate(${x} 168)`}>
      <rect x={-24} y={-22} width={48} height={44} rx={10} className="campus-core" />
      <path d={icon} className="campus-icon" />
      <text y={43} textAnchor="middle" className="campus-core-label">{title}</text>
    </g>)}
  </svg>
}

// A common pending scale makes the same dot density mean the same thing in every world.
const WAITING_MARKERS = 28
const FLOW_MARKERS = 10
const COMPLETION_MARKERS = 8

export function WorldPopulation({ share, completion, animate }: {
  share: number; completion: number | null; animate: boolean
}) {
  const waiting = Math.round(WAITING_MARKERS * share)
  const completed = Math.round(COMPLETION_MARKERS * (completion ?? 0) / 100)

  return <svg className="world-population" viewBox="0 0 324 126" aria-hidden="true" focusable="false">
    <rect className="world-field" x="1" y="1" width="322" height="124" rx="11" />
    <path className="world-field-guides" d="M1 32H323 M1 96H323 M108 1V125 M223 1V125" />
    <path className="world-track" d="M10 49L37 64 M11 80L37 64 H96M37 64H292 M254 54L264 64L254 74" />
    <circle className="world-gate" cx="37" cy="64" r="10" />
    <rect className="world-gate" x="82" y="52" width="24" height="24" rx="5" />
    <rect className="world-queue" x="120" y="36" width="96" height="56" rx="6" />
    <circle className="world-gate" cx="292" cy="64" r="13" />
    <path className="world-gate-icon" d="M90 61H98M90 66H98 M287 64L291 68L298 60" />
    {Array.from({ length: WAITING_MARKERS }, (_, index) =>
      <circle key={index} className="world-queue-dot" data-active={index < waiting}
        cx={203 - Math.floor(index / 4) * 12} cy={46 + (index % 4) * 11} r="3.4" />)}
    {completion !== null && Array.from({ length: COMPLETION_MARKERS }, (_, index) =>
      <circle key={index} className="world-completion-dot" data-active={index < completed}
        cx={277 + (index % 4) * 10} cy={41 + Math.floor(index / 4) * 47} r="3.3" />)}
    {Array.from({ length: FLOW_MARKERS }, (_, index) => {
      const lane = index % 2 === 0 ? 6 : -6
      const path = `M9 ${64 - 3 * lane} Q32 ${64 + lane} 55 ${64 + lane} H108 Q119 ${64 + lane} 126 99 H214 Q234 99 247 ${64 + lane} H310`
      return <circle key={index} className="world-flow-dot" r={index % 3 === 0 ? 3.5 : 2.7}
        cx={animate ? 0 : 14 + 32 * index} cy={animate ? 0 : (index >= 3 && index <= 6 ? 99 : 64 + lane)}>
        {animate && <animateMotion path={path} dur={`${2.9 + (index % 3) * .19}s`}
          begin={`${-.31 * index}s`} repeatCount="indefinite" />}
      </circle>
    })}
    <g className="world-field-labels" textAnchor="middle">
      <text x="37" y="21">Referral</text><text x="93" y="21">Intake</text>
      <text x="168" y="21">Waiting</text><text x="281" y="21">First visit</text>
    </g>
  </svg>
}
