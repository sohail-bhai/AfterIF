
import { FileText, Printer, ShieldCheck } from 'lucide-react'
import { number, printDate } from '../api'
import { ChartCard } from './Charts'
import type { Overview } from '../types'

type Props = {
  overview: Overview
  openEvidence: (ids: string[]) => void
}

export function Reports({ overview, openEvidence }: Props) {
  const observedMetrics = overview.metrics

  return (
    <div className="reports-page">
      <section className="card info-card reports-heading">
        <div className="card-top">
          <div>
            <h2>Wellbeing impact report</h2>
            <p>
              Reporting period: {printDate(overview.scope.period.start)}
              {' – '}
              {printDate(overview.scope.period.end, true)}
            </p>
          </div>
          <button
            type="button"
            className="button primary"
            onClick={() => window.print()}
          >
            <Printer size={16} />
            Print report
          </button>
        </div>

        <p>
          A summary of student wellbeing service performance,
          based on the currently selected reporting scope.
        </p>
      </section>

      <section>
        <div className="card-top">
          <div>
            <h2>Impact overview</h2>
            <p className="subtle">
              Metrics from the current workspace dataset.
            </p>
          </div>
          <span className="pill demo-pill">Synthetic observed data</span>
        </div>

        <div className="metrics">
          {observedMetrics.map((metric) => (
            <article className="card metric" key={metric.id}>
              <div className="metric-top">
                <h3>{metric.label}</h3>
                <ShieldCheck size={17} />
              </div>

              <div className="metric-value">
                {metric.value === null
                  ? 'Unavailable'
                  : number.format(metric.value)}
                {metric.value !== null && (
                  <span>{metric.unit}</span>
                )}
              </div>

              <p>{metric.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section>
        <div className="card-top">
          <div>
            <h2>Wellbeing trends</h2>
            <p className="subtle">
              Historical charts from the selected reporting period.
            </p>
          </div>
        </div>

        <div className="reports-charts">
          {overview.charts.map((chart) => (
            <ChartCard
              key={chart.id}
              chart={chart}
              openEvidence={openEvidence}
            />
          ))}
        </div>
      </section>

      <section className="card info-card">
        <div className="card-top">
          <div>
            <h2>Evidence and data quality</h2>
            <p className="subtle">
              Information supporting this report.
            </p>
          </div>
          <FileText size={20} />
        </div>

        <p>
          Dataset version: {overview.dataset.version}
        </p>
        <p>
          Evidence records available: {overview.evidence.length}
        </p>
        <p>
          Dataset content hash: {overview.dataset.content_hash}
        </p>

        {overview.evidence.length > 0 && (
          <button
            type="button"
            className="text-button"
            onClick={() => openEvidence(
              overview.evidence.map((item) => item.id)
            )}
          >
            View report evidence
          </button>
        )}

        <p className="subtle">
          This report uses the current workspace's synthetic dataset.
          Charts are labelled by data type. Modeled projections and
          simulations are not reported as achieved outcomes.
        </p>
      </section>
    </div>
  )
}
