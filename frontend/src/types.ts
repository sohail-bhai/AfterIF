export type Row = Record<string, string | number | null>
export type DataKind = 'synthetic_observed' | 'projection' | 'simulation'
export type Period = { start: string; end: string }
export type Scope = { period: Period; department_ids: string[]; excluded_department_ids: string[] }
export type Dataset = { version: string; content_hash: string; seed: number; history_start: string; as_of: string }
export type Department = { id: string; name: string; source_system: string; source_schema: number }
export type Health = {
  status: 'ok'
  app_version: string
  provider_mode: 'demo' | 'configured'
  simulation_available: boolean
}
export type Metadata = {
  dataset: Dataset
  workspace: string
  departments: Department[]
  minimum_cohort_n: number
  service_scope: string
  supported_questions: string[]
}

export type Evidence = {
  id: string
  metric_id: string
  title: string
  value: unknown
  unit: string
  scope: Scope
  source_tables: string[]
  sample_n: number | null
  missing_n: number | null
  definition: string
  formula: string
  query_id: string
  dataset_version: string
  generated_at: string
  data_kind: DataKind
  limitations: string[]
}

export type Chart = {
  id: string
  type: 'line' | 'bar' | 'funnel' | 'histogram' | 'table'
  title: string
  x_key: string
  series: { key: string; label: string; unit: string }[]
  rows: Row[]
  evidence_ids: string[]
  period: Period
  data_kind: DataKind
  notes: string[]
  orientation?: 'horizontal' | 'vertical' | null
}

export type Overview = {
  dataset: Dataset
  scope: Scope
  scenario_anchors: { value: string; label: string }[]
  metrics: { id: string; label: string; value: number | null; unit: string; detail: string; evidence_ids: string[] }[]
  charts: Chart[]
  evidence: Evidence[]
}

export type GoalMetric = 'median_first_wait_days' | 'backlog_end' | 'p90_wait_days' | 'overdue_rate'
export type DecisionObjective = 'robust' | 'minimum_cost' | 'best_outcome' | 'least_added_capacity'
export type Goal = { metric: GoalMetric; value: number; horizon_weeks: number }
export type Constraints = {
  budget_inr: number | null
  hiring_policy: 'no_permanent' | 'none' | 'any' | null
  max_lead_weeks: number | null
  max_overtime_hours: number | null
  max_temporary_staff?: number | null
}
export type ScenarioName = 'normal' | 'high_demand' | 'exams' | 'staff_shortage' | 'combined' | 'custom'
export type Scenario = { name: ScenarioName; demand_increase_pct: number; staff_unavailable: number }
export type Context = {
  scope: Scope
  baseline_version: string
  target: Goal | null
  constraints: Constraints
  scenario: Scenario
  objective?: DecisionObjective
}
export type Finding = { text: string; type: 'observed' | 'projected' | 'hypothesis'; evidence_ids: string[] }
export type ToolStep = { tool: string; status: 'complete'; elapsed_ms: number }
export type Answer = {
  conversation_id: string
  message_id: string
  provider_mode: 'demo' | 'provider' | 'fallback'
  status: 'ok' | 'needs_clarification' | 'insufficient_data'
  intent: string
  context: Context
  summary: string
  summary_evidence_ids?: string[]
  findings: Finding[]
  charts: Chart[]
  evidence: Evidence[]
  limitations: string[]
  suggested_followups: string[]
  next_steps?: Finding[]
  simulation_offer: boolean
  preview_result_id: string | null
  referenced_simulation_id?: string | null
  tool_trace: ToolStep[]
}
export type Signal = {
  id: string
  title: string
  scope_label: string
  summary: string
  consequence: string
  limitation: string
  action: string
  question: string
  rule: string
  measures: { label: string; previous: number; current: number; unit: string }[]
  evidence_ids: string[]
  context: Context
  related: string[]
}
export type SignalWeek = { end: string; referrals: number; attended: number; pending: number; slots: number; ready: number }
export type Briefing = {
  version: string
  content_hash: string
  as_of: string
  period: Period | null
  previous: Period | null
  history: SignalWeek[]
  signals: Signal[]
  related: Signal[]
  evidence: Evidence[]
  outlook: { demand: number[]; pending: number[]; error: number; watch: number; crossing: string | null; evidence_ids: string[] } | null
  note: string
}
export type DemoValidation = {
  version: string
  tables: string[]
  weeks: number
  referrals: number
  appointments: number
  slots: number
  missing_processing: number
  incomplete_paths: number
  sources: { department: string; schema_id: number; system: string; count: number; mapped: boolean }[]
  receipt: Evidence
}

export type Exchange = { question: string; answer: Answer }
export type Conversation = { id: string; context: Context; exchanges: Exchange[] }

export type Plan = {
  id: string
  label: string
  temporary_staff: number
  expedite_intake: boolean
  recover_slots: boolean
  modeled_cost_inr: number
  lead_weeks: number
  intake_reduction_pct?: number | null
  recovery_pct?: number | null
  staffing_lead_weeks?: number
}
export type PlanFocus = {
  temporary_staff: number
  expedite_intake: boolean
  recover_slots: boolean
  /** The exact catalogue intensity the screen offered. Without it a deep search may test another level. */
  intake_reduction_pct?: number | null
  recovery_pct?: number | null
  plan_id?: string | null
}
export type QueuePoint = { week: number; pending: number; p10: number | null; p90: number | null }
export type Outcome = {
  arrivals: number
  served: number
  pending: number
  pending_over_21: number
  pending_p90_days: number | null
  mean_wait_days: number | null
  median_wait_days: number | null
  p90_wait_days: number | null
  final_four_week_median_days: number | null
  final_four_week_p90_days: number | null
  completed_over_21: number
  completion_rate: number
  overdue_rate: number
  available_slots: number
  unused_slots: number
  utilization_pct: number | null
}
export type Guardrail = {
  name: 'Effectiveness' | 'Feasibility' | 'Equity' | 'Resilience' | 'Evidence'
  status: 'pass' | 'fail' | 'not_assessed'
  threshold: string
  explanation: string
  evidence_ids: string[]
}
export type PlanResult = {
  plan: Plan
  outcome: Outcome
  scenarios: {
    name: ScenarioName; label: string; samples: number; target_fraction: number; outcome: Outcome; queue?: QueuePoint[]
    demand_increase_pct?: number | null; staff_unavailable?: number | null
  }[]
  target_fraction: number
  worst_overdue_rate: number
  final_median_band: [number | null, number | null]
  guardrails: Guardrail[]
  cohorts: {
    department: string
    label: string
    status: Guardrail['status']
    largest_p90_increase_days: number | null
    largest_completion_drop_pp: number | null
    largest_overdue_increase_pp: number | null
    paired_runs?: number | null
    baseline_p90_days?: number | null
    plan_p90_days?: number | null
  }[]
  eligible: boolean
  evidence_ids: string[]
  added_weekly_slots?: number | null
}
export type ComparisonRow = {
  label: string
  outcome: Outcome
  pending: number[]
  attainment: number
  qualified: boolean | null
  failed: string[]
  cost: number
  active_weeks: number
}

export type WindowResult = {
  timing: ComparisonRow[]
  demand: ComparisonRow[]
  samples: number
  evidence: Evidence
}

export type Simulation = {
  id: string
  target: Goal
  baseline: PlanResult
  candidates: PlanResult[]
  rejected: { plan: Plan; reasons: string[] }[]
  qualifying_plan_id: string | null
  assumptions: string[]
  validation: string
  reverse: {
    required_weekly: number
    additional_weekly: number
    historic_weekly: number
    intake_weekly: number
    opening_pending: number
    evidence_ids: string[]
  } | null
  evidence: Evidence[]
  run_meta: {
    model_version: string
    dataset_version: string
    input_hash: string
    seed: number
    futures: number
    actual_runs: number
    planned_runs: number
    catalogue_size: number
    candidates_tested: number
    feasible_untested: number
    elapsed_ms: number
    mode: 'preview' | 'parallel'
    status: 'complete' | 'partial'
    search_depth?: 'quick' | 'standard' | 'deep' | null
    opening_pending?: number | null
    max_referrals_per_future?: number | null
    screening_futures?: number | null
    validation_futures?: number | null
  }
  projected_start: string
  projected_end: string
  focus_plan_id?: string | null
  planning_context?: Context | null
  objective?: DecisionObjective
  closest_plan_id?: string | null
}
export type RescueOption = {
  kind: 'budget' | 'timeline' | 'goal' | 'staffing'
  value: number | null
  plan_id: string | null
  repriced_cost_inr: number | null
  validated_before: boolean
  evidence_ids: string[]
  explanation: string
  tradeoff: string
}
export type RescueOptions = { effective_budget_inr: number | null; options: RescueOption[] }
export type Job = {
  id: string
  status: 'queued' | 'running' | 'complete' | 'partial' | 'cancelled' | 'failed'
  input_hash: string
  processed: number
  total_planned: number
  elapsed_ms: number
  result_id: string | null
  error: string | null
  cache_hit: boolean
  candidate_plans?: number | null
  static_rejections?: number | null
  screening_futures?: number | null
}
export type Decision = {
  id: string
  state: 'draft' | 'approved'
  request: { result_id: string; plan_id: string; owner_role: string; review_date: string; rationale: string; constraints?: Constraints | null }
  plan: PlanResult
  baseline: Outcome
  target: Goal
  assumptions: string[]
  evidence: Evidence[]
  model_version: string
  dataset_version: string
  actions: string[]
  contingency: string
  created_at: string
  approved_at: string | null
  followup: 'Awaiting follow-up data'
}
