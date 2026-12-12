import { ArrowUpRight, Printer, ReceiptText } from 'lucide-react'
import type { ReactNode } from 'react'
import { number, printDate } from '../api'
import type { Department, Overview } from '../types'
import { ChartCard } from './Charts'
import '../reports.css'

type ReportsProps = {
  overview: Overview
  workspace: string
  departments: Department[]
  scopeControls: ReactNode
  status: 'ready' | 'updating' | 'error'
  openEvidence: (ids: string[]) => void
}

export function Reports({ overview, workspace, departments, scopeControls, status, openEvidence }: ReportsProps) {
  const { scope, dataset, metrics, charts, evidence } = overview
  const departmentName = (id: string) => departments.find((item) => item.id === id)?.name ?? id
  const included = scope.department_ids.map(departmentName).join(', ') || 'All departments'
  const excluded = scope.excluded_department_ids.map(departmentName).join(', ')

  return <article className="reports-page" aria-labelledby="report-title">
    <header className="report-header">
      <div>
        <p className="report-workspace">{workspace}</p>
        <h1 id="report-title">Wellbeing service report</h1>
        <p>Requests, waiting times and first visits in the synthetic service records.</p>
      </div>
      <button type="button" className="button primary" onClick={() => window.print()} disabled={status !== 'ready'}>
        <Printer size={17} aria-hidden="true" /> Print report
      </button>
    </header>

    <div className="report-scope">
      <dl className="report-context">
        <div><dt>Reporting period</dt><dd>{printDate(scope.period.start, true)} to {printDate(scope.period.end, true)}</dd></div>
        <div><dt>Department scope</dt><dd>{included}{excluded && <> except {excluded}</>}</dd></div>
      </dl>
      <div className="report-controls" role="group" aria-label="Report filters">{scopeControls}</div>
      {status === 'updating' && <p className="report-status" role="status">Updating report…</p>}
    </div>

    <section className="report-section" aria-labelledby="report-performance">
      <div className="report-section-heading">
        <h2 id="report-performance">Service performance</h2>
        <span className="report-source">Synthetic observed data</span>
      </div>
      <dl className="report-metrics">
        {metrics.map((metric) => <div className="report-metric" key={metric.id}>
          <dt>{metric.label}</dt>
          <dd className="report-measure">
            {metric.value === null ? <span>Unavailable</span> :
              <><strong>{number.format(metric.value)}</strong> <span>{metric.unit}</span></>}
          </dd>
          <dd className="report-metric-note">{metric.detail}</dd>
          {metric.evidence_ids.length > 0 && <dd>
            <button type="button" className="text-button report-proof" aria-label={'Open evidence for ' + metric.label}
              onClick={() => openEvidence(metric.evidence_ids)}>
              Proof <ArrowUpRight size={14} aria-hidden="true" />
            </button>
          </dd>}
        </div>)}
      </dl>
    </section>

    {charts.length > 0 && <section className="report-section" aria-labelledby="report-trends">
      <h2 id="report-trends">Service trends</h2>
      <div className="report-charts">
        {charts.map((chart) => <ChartCard key={chart.id} chart={chart} openEvidence={openEvidence} />)}
      </div>
    </section>}

    <section className="report-section report-provenance" aria-labelledby="report-evidence">
      <div className="report-section-heading">
        <h2 id="report-evidence">Evidence and data quality</h2>
        {evidence.length > 0 && <button type="button" className="button secondary"
          onClick={() => openEvidence(evidence.map((item) => item.id))}>
          <ReceiptText size={16} aria-hidden="true" /> View report evidence
        </button>}
      </div>
      <dl className="report-context">
        <div><dt>Dataset version</dt><dd>{dataset.version}</dd></div>
        <div><dt>Evidence receipts</dt><dd>{number.format(evidence.length)}</dd></div>
        <div className="report-hash"><dt>Dataset content hash</dt><dd><code>{dataset.content_hash}</code></dd></div>
      </dl>
      <p>Evidence receipts record the source tables, calculation and limitations for each measurement.</p>
    </section>
  </article>
}
