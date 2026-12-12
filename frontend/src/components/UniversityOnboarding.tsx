import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Database, Landmark, SkipForward } from 'lucide-react'
import { api, number, printDate } from '../api'
import { BrandMark } from './BrandMark'
import { EvidenceDrawer } from './Evidence'
import { CampusDrawing } from './campus/CampusDrawing'
import type { Briefing, DemoValidation, Metadata, SignalWeek } from '../types'

export const PROFILE = 'afterif-profile-v1'
export type Profile = { name: string; type: string; role: string; sources: string[] }
const empty = { name: '', type: '', role: '', sources: [] }
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function loadProfile(): Profile | null {
  try {
    const value = JSON.parse(localStorage.getItem(PROFILE) ?? 'null')
    return typeof value?.name === 'string' && value.name.trim() && value.type && value.role &&
      Array.isArray(value.sources) && value.sources.length ? value : null
  } catch {
    return null
  }
}

const channels: [keyof Omit<SignalWeek, 'end'>, string][] = [
  ['referrals', 'Referrals'], ['ready', 'Ready for booking'], ['slots', 'Scheduled slots'], ['attended', 'First visits'],
]

function PatternDiscovery({ data }: { data: Briefing }) {
  const flow = [...data.signals, ...data.related].find(s => s.id === 'flow')
  const connected = data.signals.find(s => s.related.length)
  return <div className="pattern-film" aria-label="Completed analysis replay">
    <p>Analysis replay · {data.history.length} weeks of synthetic history</p>
    {channels.map(([key, title], index) => {
      const values = data.history.map(w => w[key])
      const max = Math.max(...values, 1)
      return <div className="pattern-lane" key={key}>
        <b>{title}</b><div>{values.map((v, i) => <i key={i}
          data-gap={!!flow && key === 'referrals' && i >= 8 && v > data.history[i].attended || undefined}
          style={{height: v / max * 100 + '%', animationDelay: (index * 180 + i * 55) + 'ms'}}/>)}</div>
        <span>{number.format(values.reduce((sum, v) => sum + v, 0))}</span>
      </div>
    })}
    {flow && <p className="pattern-gap">Highlighted weeks show more arrivals than first visits.</p>}
    <div className="pattern-join"><BrandMark size={42}/><div>
      {connected && <small>{connected.related.length} related patterns</small>}{data.signals.slice(0, 2).map(s =>
      <p key={s.id}>{s.title}</p>)}{!data.signals.length && <p>{data.note || 'No findings met the thresholds'}</p>}</div></div>
  </div>
}

function ValidationResults({ report, onToggle }: { report: DemoValidation; onToggle?: (open: boolean) => void }) {
  return <div className="source-checks">
    <p><Check size={17}/> {report.sources.length} departments · {report.weeks} weeks · {report.version}</p>
    <dl>{[
      ['New referrals', report.referrals], ['Appointment records', report.appointments],
      ['Scheduled slots', report.slots], ['Ready referrals missing processing dates', report.missing_processing],
      ['Incomplete or unordered completed paths', report.incomplete_paths],
    ].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{number.format(Number(count))}</dd></div>)}</dl>
    <details onToggle={event => onToggle?.(event.currentTarget.open)}><summary>Tables and schema mappings</summary><p>{report.tables.join(', ')}</p>
      {report.sources.map(s => <p key={s.department}>{s.system} · Schema {s.schema_id} → {s.count} referrals</p>)}</details>
  </div>
}

export function ConnectionDetails() {
  const [report, setReport] = useState<DemoValidation>()
  const [error, setError] = useState('')
  const [proof, setProof] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    api<DemoValidation>('/demo/validation', { signal: controller.signal }).then(setReport).catch(reason => {
      if (!controller.signal.aborted) setError(reason.message)
    })
    return () => controller.abort()
  }, [])
  if (error) return <p role="alert">{error}</p>
  if (!report) return <p role="status">Checking local records…</p>
  return <>
    <ValidationResults report={report}/>
    <button className="text-button" onClick={() => setProof(true)}>Connection evidence</button>
    {proof && <EvidenceDrawer evidence={[report.receipt]} onClose={() => setProof(false)}/>}
  </>
}

export function UniversityOnboarding({ metadata, onDone }: {
  metadata: Metadata; onDone: (profile: Profile, data: Briefing) => void
}) {
  const [profile, setProfile] = useState<Profile>(empty)
  const [filling, setFilling] = useState(false)
  const [step, setStep] = useState<'register' | 'connect' | 'discover'>('register')
  const [report, setReport] = useState<DemoValidation>()
  const [brief, setBrief] = useState<Briefing>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(0)
  const [skip, setSkip] = useState(false)
  const [paused, setPaused] = useState(false)
  const clock = useRef(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const complete = useRef(onDone)
  complete.current = onDone
  const demo = { name: metadata.workspace, role: 'Head of Student Wellbeing', type: 'University',
    sources: metadata.departments.map(d => d.id) }
  const valid = !!(profile.name.trim() && profile.type && profile.role && profile.sources.length)

  useEffect(() => {
    if (!filling) return
    const start = performance.now()
    let frame: number
    const tick = (now: number) => {
      const t = reduceMotion() ? 2000 : now - start
      setProfile({ name: demo.name.slice(0, Math.ceil(t / 32)), type: t > 580 ? demo.type : '',
        role: t > 800 ? demo.role : '', sources: demo.sources.slice(0, Math.max(0, Math.floor((t - 710) / 57))) })
      if (t < 1450) frame = requestAnimationFrame(tick)
      else setFilling(false)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [filling, metadata])

  useEffect(() => {
    if (step === 'register') return
    heading.current?.focus({preventScroll: true})
    window.scrollTo(0, 0)
  }, [step])

  useEffect(() => {
    if (!report || step !== 'connect') return
    let frame: number
    const start = performance.now()
    const tick = (now: number) => {
      const t = skip || reduceMotion() ? 1 : Math.min(1, (now - start) / 3200)
      setProgress(t)
      if (t < 1) frame = requestAnimationFrame(tick)
      else setStep('discover')
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [report, step, skip])

  useEffect(() => {
    if (!brief || step !== 'discover' || (paused && !skip)) return
    const timer = setTimeout(() => complete.current(profile, brief), skip || reduceMotion() ? 0 : 4250)
    return () => clearTimeout(timer)
  }, [brief, step, skip, profile, paused])

  async function connect() {
    setLoading(true)
    setError('')
    try {
      const validation = await api<DemoValidation>('/demo/validation')
      setReport(validation)
      const result = await api<Briefing>('/signals')
      if (result.content_hash !== metadata.dataset.content_hash || result.as_of !== metadata.dataset.as_of) {
        throw new Error('The demo dataset changed. Reload the page to reconnect.')
      }
      setBrief(result)
    } catch (reason) {
      setError((reason as Error).message)
      setStep('connect')
      setReport(undefined)
      setProgress(0)
    } finally {
      setLoading(false)
    }
  }

  function update(patch: Partial<Profile>) {
    setFilling(false)
    setProfile({ ...profile, ...patch })
  }

  return <main className="university" data-step={step}>
    <header><strong><BrandMark size={30}/> AFTERIF</strong><span>Local demo · Synthetic records</span></header>
    <div className="uni-layout">
      <section className="uni-content">
        <span className="sig-kicker">Student wellbeing intelligence</span>
        <h1 tabIndex={-1} ref={heading}>{step === 'register' ? 'Register your university' :
          step === 'connect' ? 'Connect your university database' : 'Discovering emerging patterns'}</h1>
        {step === 'register' ? <form onSubmit={event => {
          event.preventDefault()
          if (valid && !filling) setStep('connect')
        }}>
          <button type="button" className="button primary demo-fill" onClick={() => {
            if (filling || reduceMotion()) { setFilling(false); setProfile(demo) }
            else { clock.current = 0; setFilling(true) }
          }}><Landmark size={19}/> {filling ? 'Finish autofill' : 'Use demo university'} <ArrowRight size={17}/></button>
          <label>University name<input required maxLength={90} value={profile.name} placeholder="Enter university name"
            onChange={e => update({ name: e.target.value })}/></label>
          <label>Institution type<select required value={profile.type} onChange={e => update({type: e.target.value})}>
            <option value="">Select institution type</option><option>University</option><option>College</option><option>Institute</option></select></label>
          <label>Primary leadership role<select required value={profile.role} onChange={e => update({role: e.target.value})}>
            <option value="">Select leadership role</option><option>Head of Student Wellbeing</option><option>Wellbeing Operations Lead</option></select></label>
          <details className="uni-sources"><summary>Source departments <span>{profile.sources.length} selected</span></summary>
            <p>Profile preferences only. Analysis covers the entire Alderbridge demo pool.</p>
            {metadata.departments.map(d => <label key={d.id}><input type="checkbox" checked={profile.sources.includes(d.id)}
              onChange={e => update({sources: e.target.checked ? [...profile.sources, d.id] : profile.sources.filter(id => id !== d.id)})}/>{d.name}</label>)}
          </details>
          <button className="button secondary uni-continue" disabled={!valid || filling}>Continue <ArrowRight size={16}/></button>
        </form> : <>
          <p>{step === 'connect' ? 'Alderbridge’s local SQLite demo brings departmental referrals into one shared counselling service.' :
            'Comparing consecutive eight-week periods for changes in access, capacity and demand.'}</p>
          {report && <div className="uni-validation"><ValidationResults report={report} onToggle={setPaused}/></div>}
          {error && <p role="alert">{error}</p>}
          {!loading && !report && <div className="sig-actions">
            <button className="button primary" onClick={connect}><Database size={18}/>Connect demo database</button>
            <button className="text-button" onClick={() => setStep('register')}>Back</button>
          </div>}
          {loading && <p role="status">{report ? 'Analyzing operational history…' : 'Checking SQLite records…'}</p>}
          {report && !skip && <button className="text-button" onClick={() => setSkip(true)}><SkipForward size={16}/> Skip to Signals</button>}
        </>}
      </section>
      <section className="uni-preview" aria-label="University profile">
        <div className="uni-caption"><b>{profile.name || 'University profile'}</b>
          <span>{[profile.type, profile.role].filter(Boolean).join(' · ') || 'Routine first appointments'}</span></div>
        <div className="uni-scene">
          <CampusDrawing departments={metadata.departments} time={clock} playing={filling}
            previewEntrance={filling} connection={step === 'register' ? undefined : progress}/>
        </div>
        {step === 'discover' && brief ? <PatternDiscovery data={brief}/> :
          <div className="uni-map">
            <span>{step === 'register' ? 'Alderbridge demo campus' : report ? 'Validated sources · Representative flow' : 'Disconnected sources'}</span>
            <div>{metadata.departments.map((d,i) => <span key={d.id}
              data-active={step === 'register' ? profile.sources.includes(d.id) : !!report && progress > i * .026}>{d.name}</span>)}</div>
            {report && <p className="uni-schema">Schemas {[...new Set(report.sources.map(s => s.schema_id))].sort().join(' · ')} <BrandMark/> Shared referral records</p>}
          </div>}
      </section>
    </div>
    <footer>Team 74 · Track 05 <span>Reporting through {printDate(metadata.dataset.as_of, true)}</span></footer>
  </main>
}
