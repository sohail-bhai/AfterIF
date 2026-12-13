import { useEffect, useRef } from 'react'
import { Database, ReceiptText, X } from 'lucide-react'
import { api, number, printDate } from '../api'
import type { Evidence } from '../types'

export async function getEvidence(ids: string[]): Promise<Evidence[]> {
  return Promise.all(Array.from(new Set(ids), (id) => api<Evidence>('/evidence/' + id)))
}

const KIND = { synthetic_observed: 'Synthetic records', projection: 'Modeled projection', simulation: 'Simulation' }

export function EvidenceDrawer({ evidence, onClose }: { evidence: Evidence[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  return (
    <dialog ref={dialog} className="drawer evidence-drawer" aria-labelledby="evidence-title"
      onClose={onClose} onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close() }}>
      <div className="drawer-content">
        <div className="drawer-header">
          <div className="section-marker"><ReceiptText size={18} /> <h2 id="evidence-title">Evidence receipts</h2></div>
          <button className="icon-button" aria-label="Close evidence receipts" onClick={() => dialog.current?.close()}><X size={20} /></button>
        </div>
        {evidence.map((item) => (
          <article className="receipt" key={item.id}>
            <header className="receipt-heading">
              <span className="pill" data-kind={item.data_kind}><Database size={14} />{KIND[item.data_kind]}</span>
              <h3>{item.title}</h3><p>{item.definition}</p>
            </header>
            <h4>Reporting scope</h4>
            <dl className="receipt-fields">
              <div><dt>Period</dt><dd>{printDate(item.scope.period.start)}–{printDate(item.scope.period.end, true)}</dd></div>
              <div><dt>Sample size</dt><dd>{item.sample_n === null ? 'Suppressed' : number.format(item.sample_n)}</dd></div>
              <div><dt>Missing records</dt><dd>{item.missing_n === null ? 'Unavailable' : number.format(item.missing_n)}</dd></div>
              <div><dt>Units</dt><dd>{item.unit}</dd></div>
              <div><dt>Department filters</dt><dd>{item.scope.department_ids.join(', ') || 'All departments'}
                {item.scope.excluded_department_ids.length > 0 && ' except ' + item.scope.excluded_department_ids.join(', ')}</dd></div>
            </dl>
            <details><summary>Sources and calculation</summary>
            <dl className="receipt-fields">
              <div className="receipt-tables"><dt>Source tables</dt><dd>{item.source_tables.join(', ')}</dd></div>
              <div><dt>Dataset</dt><dd>{item.dataset_version}</dd></div>
              <div><dt>Generated</dt><dd>{new Date(item.generated_at).toLocaleString()}</dd></div>
            </dl>
            <div className="formula"><h4>Calculation</h4><p>{item.formula}</p><code>{item.query_id}</code></div></details>
            <details><summary>View calculated result</summary><pre>{JSON.stringify(item.value, null, 2)}</pre></details>
            {item.limitations.length > 0 && <div className="receipt-limitations"><h4>Limitations</h4>
              <ul>{item.limitations.map((note) => <li key={note}>{note}</li>)}</ul></div>}
          </article>
        ))}
      </div>
    </dialog>
  )
}
