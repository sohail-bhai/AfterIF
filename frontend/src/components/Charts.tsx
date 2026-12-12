import { useState } from 'react'
import { ChartNoAxesCombined, List, ReceiptText } from 'lucide-react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { number, printDate } from '../api'
import { colors } from '../theme'
import type { Chart } from '../types'

const SERIES = [colors.primary, colors.slate, colors['series-secondary'], colors.ink]
const linePatterns = [undefined, '6 4', '2 3', '8 3 2 3']
const KIND = { synthetic_observed: 'Synthetic records', projection: 'Modeled projection', simulation: 'Simulation' }
const TOOLTIP = { borderRadius: 4, border: '1px solid ' + colors.border, background: colors.surface, color: colors.ink,
  boxShadow: 'var(--shadow)', fontSize: 13 }

function seriesColor(key: string, index: number) {
  if (/overdue|over_21|unused|shortfall|failed/.test(key)) return colors.copper
  if (/baseline|reference/.test(key)) return colors.slate
  return SERIES[index % SERIES.length]
}

type Props = { chart: Chart; openEvidence: (ids: string[]) => void; highlighted?: boolean }

export function ChartCard({ chart, openEvidence, highlighted }: Props) {
  const [table, setTable] = useState(false)
  const plotSeries = chart.series.filter((series) => !['visits', 'n', 'overdue'].includes(series.key))
  const hasData = chart.rows.some((row) => plotSeries.some(({ key }) => typeof row[key] === 'number'))
  const horizontal = chart.orientation === 'horizontal' || chart.id.endsWith('department-waits') ||
    chart.type === 'funnel' || chart.id.endsWith('capacity')
  const isLine = chart.type === 'line'
  const useTable = table || chart.type === 'table'
  const height = horizontal ? Math.max(180, chart.rows.length * (chart.id === 'department-waits' ? 29 : 37) + 32) : 230
  const tick = { fill: colors.muted, fontSize: 12 }
  const firstSeries = plotSeries[0]?.key
  const observedDemand = isLine && chart.data_kind === 'synthetic_observed' && chart.id.endsWith('weekly-activity')
  const gap = observedDemand ? chart.rows.reduce<{ x: string; referrals: number; visits: number; difference: number } | null>((best, row) => {
    const x = row[chart.x_key]
    if (typeof x !== 'string' || typeof row.referrals !== 'number' || typeof row.attended !== 'number') return best
    const difference = row.referrals - row.attended
    return difference > (best?.difference ?? 0) ? { x, referrals: row.referrals, visits: row.attended, difference } : best
  }, null) : null
  const peak = !gap && isLine && firstSeries && chart.rows.length > 3 ? chart.rows.reduce<{ x: string | number; y: number } | undefined>((best, row) => {
    const x = row[chart.x_key]
    const y = row[firstSeries]
    return x !== null && typeof y === 'number' && (!best || y > best.y) ? { x, y } : best
  }, undefined) : undefined

  return (
    <section className="card chart-card" aria-label={chart.title} data-highlighted={highlighted || undefined}>
      <div className="card-top">
        <div>
          <h2>{chart.title}</h2>
          <p className="subtle">{KIND[chart.data_kind]} · {printDate(chart.period.start)}–{printDate(chart.period.end, true)}</p>
        </div>
        <div className="toggles">
          {chart.type !== 'table' && <button type="button" className="icon-button" aria-label={table ? 'Show chart' : 'Show accessible table'}
            aria-pressed={table} title={table ? 'Show chart' : 'Show table'} onClick={() => setTable(!table)}>
            {table ? <ChartNoAxesCombined size={17} /> : <List size={17} />}
          </button>}
          <button className="text-button chart-proof" onClick={() => openEvidence(chart.evidence_ids)}>
            <ReceiptText size={16} /> <span>Proof</span>
          </button>
        </div>
      </div>
      {useTable ? (
        <div className="table-scroll"><table>
          <caption className="sr-only">{chart.title}</caption>
          <thead><tr><th scope="col">{isLine ? 'Week of' : 'Group'}</th>
            {chart.series.map((series) => <th key={series.key} scope="col">{series.label} ({series.unit})</th>)}
          </tr></thead>
          <tbody>{chart.rows.map((row, index) => <tr key={index}>
            <th scope="row">{row[chart.x_key] ?? '—'}</th>
            {chart.series.map(({ key }) => <td key={key}>
              {typeof row[key] === 'number' ? number.format(row[key]) : row[key] ?? 'Unavailable'}
            </td>)}
          </tr>)}</tbody>
        </table></div>
      ) : !hasData ? (
        <div className="chart-empty">Measurements are unavailable for this scope.</div>
      ) : (
        <>
          <div className="chart-legend">
            {plotSeries.map((series, index) => <span key={series.key}>
              <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true">
                {isLine ? <path d="M1 5h16" stroke={seriesColor(series.key, index)} strokeWidth={2.3}
                  strokeDasharray={linePatterns[index % linePatterns.length]} /> :
                  <rect x={3} y={1} width={12} height={8} fill={seriesColor(series.key, index)} />}
              </svg>{series.label}
            </span>)}
            {gap && <p className="chart-annotation"><i aria-hidden="true" /> <span><strong>{number.format(gap.difference)} more referrals than first appointments</strong> in the week of {gap.x}</span></p>}
          </div>
          <div className="chart-plot" style={{ height }}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              {isLine ? (
                <AreaChart data={chart.rows} margin={{ top: 20, right: 21, bottom: 0, left: -14 }}>
                  <CartesianGrid vertical={false} stroke={colors.border} />
                  <XAxis dataKey={chart.x_key} axisLine={false} tickLine={false} tick={tick} tickMargin={10} minTickGap={15} />
                  <YAxis axisLine={false} tickLine={false} tick={tick} tickMargin={6} tickCount={5} />
                  <Tooltip contentStyle={TOOLTIP} itemStyle={{ color: colors.ink }} cursor={{ stroke: colors['border-strong'] }} />
                  {plotSeries.map((series, index) => <Area key={series.key} className="timeline-series" type="monotone" dataKey={series.key}
                    name={series.label} isAnimationActive={false} strokeWidth={index === 0 ? 2.6 : 1.9}
                    strokeDasharray={linePatterns[index % linePatterns.length]} stroke={seriesColor(series.key, index)}
                    fill={index === 0 ? seriesColor(series.key, index) : 'none'} fillOpacity={.07} activeDot={{ r: 4 }} />)}
                  {peak && firstSeries && <ReferenceDot x={peak.x} y={peak.y} r={4} fill={seriesColor(firstSeries, 0)} stroke={colors.surface}
                    label={{ value: number.format(peak.y), position: 'top', fill: colors.ink, fontSize: 11 }} />}
                  {gap && <ReferenceLine segment={[{ x: gap.x, y: gap.visits }, { x: gap.x, y: gap.referrals }]}
                    stroke={colors.copper} strokeWidth={2.5} />}
                </AreaChart>
              ) : (
                <BarChart data={chart.rows} layout={horizontal ? 'vertical' : 'horizontal'} barGap={3}
                  margin={{ top: 3, right: 12, bottom: 0, left: horizontal ? 3 : -14 }}>
                  <CartesianGrid vertical={horizontal} horizontal={!horizontal} stroke={colors.border} />
                  <XAxis type={horizontal ? 'number' : 'category'} dataKey={horizontal ? undefined : chart.x_key}
                    axisLine={false} tickLine={false} tick={tick} tickMargin={8} />
                  <YAxis type={horizontal ? 'category' : 'number'} dataKey={horizontal ? chart.x_key : undefined}
                    axisLine={false} tickLine={false} tick={tick} width={horizontal ? 125 : 42} />
                  <Tooltip cursor={{ fill: colors['surface-muted'] }} contentStyle={TOOLTIP} itemStyle={{ color: colors.ink }} />
                  {plotSeries.map((series, index) => <Bar key={series.key} dataKey={series.key} name={series.label}
                    fill={seriesColor(series.key, index)} isAnimationActive={false} radius={horizontal ? [0, 2, 2, 0] : [2, 2, 0, 0]}
                    maxBarSize={horizontal ? 12 : 42} />)}
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </>
      )}
      {chart.notes.length > 0 && <p className="chart-note">{chart.notes.join(' ')}</p>}
    </section>
  )
}
