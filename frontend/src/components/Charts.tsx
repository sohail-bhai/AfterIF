import { useId, useState } from 'react'
import { ChartNoAxesCombined, List, ReceiptText } from 'lucide-react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { number, printDate } from '../api'
import type { Chart } from '../types'

const COLORS = ['#23785c', '#a3583e', '#647d54', '#4b655b']
const KIND = { synthetic_observed: 'Synthetic records', projection: 'Modeled projection', simulation: 'Simulation' }
const TOOLTIP = { borderRadius: 8, border: '1px solid #d9e4d9', background: '#fff', boxShadow: '0 5px 18px #193c301f', fontSize: 13 }

type Props = { chart: Chart; openEvidence: (ids: string[]) => void; highlighted?: boolean }

export function ChartCard({ chart, openEvidence, highlighted }: Props) {
  const [table, setTable] = useState(false)
  const gradient = useId().replace(/[^a-zA-Z0-9]/g, '')
  const plotSeries = chart.series.filter((series) => !['visits', 'n', 'overdue'].includes(series.key))
  const hasData = chart.rows.some((row) => plotSeries.some(({ key }) => typeof row[key] === 'number'))
  const horizontal = chart.orientation === 'horizontal' || chart.id.endsWith('department-waits') ||
    chart.type === 'funnel' || chart.id.endsWith('capacity')
  const isLine = chart.type === 'line'
  const useTable = table || chart.type === 'table'
  const height = horizontal ? Math.max(180, chart.rows.length * (chart.id === 'department-waits' ? 29 : 37) + 32) : 230
  const tick = { fill: '#52655b', fontSize: 12 }
  const firstSeries = plotSeries[0]?.key
  const peak = isLine && firstSeries && chart.rows.length > 3 ? chart.rows.reduce<{ x: string | number; y: number } | undefined>((best, row) => {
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
              <i style={{ background: COLORS[index] }} />{series.label}
            </span>)}
          </div>
          <div className="chart-plot" style={{ height }}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              {isLine ? (
                <AreaChart data={chart.rows} margin={{ top: 20, right: 21, bottom: 0, left: -14 }}>
                  <defs>
                    <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={COLORS[0]} stopOpacity={0.18} />
                      <stop offset="100%" stopColor={COLORS[0]} stopOpacity={0.035} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#e6ebe6" strokeDasharray="3 4" />
                  <XAxis dataKey={chart.x_key} axisLine={false} tickLine={false} tick={tick} tickMargin={10} minTickGap={15} />
                  <YAxis axisLine={false} tickLine={false} tick={tick} tickMargin={6} tickCount={5} />
                  <Tooltip contentStyle={TOOLTIP} cursor={{ stroke: '#a9bfb0' }} />
                  {plotSeries.map((series, index) => <Area key={series.key} className="timeline-series" type="monotone" dataKey={series.key}
                    name={series.label} isAnimationActive={false} strokeWidth={index === 0 ? 2.6 : 1.9}
                    strokeDasharray={index === 0 ? undefined : '5 4'} stroke={COLORS[index]}
                    fill={index === 0 ? 'url(#' + gradient + ')' : 'transparent'} activeDot={{ r: 4 }} />)}
                  {peak && <ReferenceDot x={peak.x} y={peak.y} r={4} fill={COLORS[0]} stroke="#fff"
                    label={{ value: number.format(peak.y), position: 'top', fill: '#3a5b4a', fontSize: 11 }} />}
                </AreaChart>
              ) : (
                <BarChart data={chart.rows} layout={horizontal ? 'vertical' : 'horizontal'} barGap={3}
                  margin={{ top: 3, right: 12, bottom: 0, left: horizontal ? 3 : -14 }}>
                  <CartesianGrid vertical={horizontal} horizontal={!horizontal} stroke="#e6ebe6" strokeDasharray="3 4" />
                  <XAxis type={horizontal ? 'number' : 'category'} dataKey={horizontal ? undefined : chart.x_key}
                    axisLine={false} tickLine={false} tick={tick} tickMargin={8} />
                  <YAxis type={horizontal ? 'category' : 'number'} dataKey={horizontal ? chart.x_key : undefined}
                    axisLine={false} tickLine={false} tick={tick} width={horizontal ? 125 : 42} />
                  <Tooltip cursor={{ fill: '#edf2eb' }} contentStyle={TOOLTIP} />
                  {plotSeries.map((series, index) => <Bar key={series.key} dataKey={series.key} name={series.label}
                    fill={COLORS[index]} isAnimationActive={false} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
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
