import { useEffect, useRef } from 'react'
import { Database, ReceiptText, X } from 'lucide-react'
import { api, number, printDate } from '../api'
import type { Evidence } from '../types'

export async function getEvidence(ids: string[]): Promise<Evidence[]> {
  return Promise.all(ids.map((id) => api<Evidence>('/evidence/' + id)))
}

export function EvidenceDrawer({ evidence, onClose }: { evidence: Evidence[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  return (
    <dialog ref={dialog} className="drawer" aria-labelledby="evidence-title"
      onClose={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="drawer-content">
        <div className="drawer-header">
          <div className="section-marker"><ReceiptText size={18} /> <h2 id="evidence-title">Evidence receipts</h2></div>
          <button className="icon-button" aria-label="Close evidence receipts" onClick={() => dialog.current?.close()}><X size={20} /></button>
        </div>
        {evidence.map((item) => (
          <article className="receipt" key={item.id}>
            <span className="pill"><Database size={13} />{item.data_kind.replaceAll('_', ' ')}</span>
            <h3>{item.title}</h3>
            <p>{item.definition}</p>
            <dl className="receipt-fields">
              <div><dt>Period</dt><dd>{printDate(item.scope.period.start)}–{printDate(item.scope.period.end, true)}</dd></div>
              <div><dt>Sample size</dt><dd>{item.sample_n === null ? 'Suppressed' : number.format(item.sample_n)}</dd></div>
              <div><dt>Missing records</dt><dd>{item.missing_n === null ? 'Unavailable' : number.format(item.missing_n)}</dd></div>
              <div><dt>Dataset</dt><dd>{item.dataset_version}</dd></div>
              <div><dt>Units</dt><dd>{item.unit}</dd></div>
              <div><dt>Sources</dt><dd>{item.source_tables.join(', ')}</dd></div>
              <div><dt>Department filters</dt><dd>{item.scope.department_ids.join(', ') || 'All departments'}
                {item.scope.excluded_department_ids.length > 0 && ' except ' + item.scope.excluded_department_ids.join(', ')}</dd></div>
              <div><dt>Generated</dt><dd>{new Date(item.generated_at).toLocaleString()}</dd></div>
            </dl>
            <div className="formula"><b>Calculation</b><p>{item.formula}</p><code>{item.query_id}</code></div>
            <details><summary>View calculated result</summary><pre>{JSON.stringify(item.value, null, 2)}</pre></details>
            {item.limitations.length > 0 && <ul>{item.limitations.map((note) => <li key={note}>{note}</li>)}</ul>}
          </article>
        ))}
      </div>
    </dialog>
  )
}
