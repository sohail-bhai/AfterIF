import { useId, useState } from 'react'
import { Check, GitFork } from 'lucide-react'
import type { ToolStep } from '../types'

const TOOLS: Record<string, [string, string]> = {
  interpret_question: ['Question and scope', 'Validated the question and scope'],
  provider_tool_selection: ['Structured request', 'Received a structured tool request'],
  investigate_access: ['Access records', 'Checked referrals, delays and capacity'],
  compare_periods: ['Reporting periods', 'Compared reporting windows'],
  forecast_demand: ['Demand outlook', 'Evaluated the demand outlook'],
  compose_investigation: ['Evidence synthesis', 'Assembled the answer from evidence'],
  refine_context: ['Reporting scope', 'Updated the reporting scope or plan constraints'],
  inspect_comparison: ['Modeled outcomes', 'Read the selected simulation results'],
  preview_interventions: ['Intervention preview', 'Calculated the intervention preview'],
}

function node(step: ToolStep) {
  const title = step.tool.replace(/^measure_/, '').replaceAll('_', ' ') || 'data check'
  return TOOLS[step.tool] ?? [title[0].toUpperCase() + title.slice(1), 'Measured ' + title]
}

export function InvestigationMap({ steps, pending }: { steps: ToolStep[]; pending: boolean }) {
  const [inspecting, setInspecting] = useState<number | null>(null)
  const detail = useId()
  const selected = inspecting === null ? undefined : steps[inspecting]
  return <section className="investigation-map" data-working={pending || undefined}
    aria-label={pending ? 'Investigation in progress' : 'Completed investigation steps'}>
    <div className="trace-line">
      <div className="trace-root"><GitFork size={16} /><b>Investigation</b></div>
      {steps.length ? <>
        <svg className="trace-connector" viewBox="0 0 75 56" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 28H75" />
          {steps.length > 1 && <path d="M28 28C44 28 44 11 58 11H75M28 28C44 28 44 45 58 45H75" />}
        </svg>
        <ol className="trace-nodes">
          {steps.map((step, index) => <li key={step.tool + index}>
            <button type="button" aria-expanded={inspecting === index} aria-controls={detail}
              aria-label={node(step)[1]} onClick={() => setInspecting(inspecting === index ? null : index)}>
              <Check size={13} /><span>{node(step)[0]}</span>
            </button><span className="sr-only">{node(step)[1]}</span>
          </li>)}
        </ol>
      </> : <span role="status" className="trace-wait"><span className="spinner" /> Checking the service records…</span>}
    </div>
    <p id={detail} className="trace-detail" hidden={!selected}>
      {selected && <><b>{node(selected)[1]}</b><span>{selected.elapsed_ms} ms</span></>}
    </p>
  </section>
}
