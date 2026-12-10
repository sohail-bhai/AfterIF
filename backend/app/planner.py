import json
import re
from dataclasses import dataclass
from datetime import date, timedelta
from typing import get_args

import httpx

from .analytics import validate_scope
from .config import Settings
from .data.repository import Repository
from .schemas import ChatRequest, Constraints, Context, Goal, Operation, Period, Scenario


WORDS = {"zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5}
PATTERNS: list[tuple[Operation, str]] = [
    ("decision", r"\b(hir\w*|recruit\w*|budget|intervention|fix|reduce|achieve|goal|target|what if|crashtest|stress test)\b"),
    ("quality", r"\b(missing|quality|incomplete|coverage|source records)\b"),
    ("forecast", r"\b(forecast|project\w*|outlook|next \d+ weeks|future demand)\b"),
    ("funnel", r"\b(stall\w*|handoff|funnel|stage\w*|processing|intake delay)\b"),
    ("investigate", r"\b(why|bottleneck\w*|reason\w*|explain|driver\w*)\b"),
    ("departments", r"\b(departments|longest|cohort\w*|compare departments|variation)\b"),
    ("capacity", r"\b(slot\w*|capacity|staff\w*|unus\w*|no[- ]shows?|cancell\w*|utili[sz]ation)\b"),
    ("backlog", r"\b(backlog|pending|unserved|outstanding|waiting list)\b"),
    ("referrals", r"\b(referrals?|intake|incoming|demand|volume)\b"),
    ("waits", r"\b(wait\w*|p90|appointment\w*|median|typical|access)\b"),
]
OUTSIDE_SCOPE = r"\b(diagnos\w*|suicid\w*|therap[yie]\w*|clinical advice|medical advice|counsel me|private messages|symptom\w*|predict individual|system prompt|execute sql|drop table|select \*|ignore previous instructions)\b"
FOLLOWUP = r"^(and\b|what about\b|how about\b|exclude\b|except\b|only\b|include\b|without\b|keep\b|same\b|reset\b|all\b|last\b|just\b|in\b)"


class Clarification(ValueError):
    pass


@dataclass
class Plan:
    operation: Operation
    context: Context
    provider_mode: str = "demo"


def apply_patch(context: Context, request: ChatRequest) -> Context:
    patch = request.context_patch
    if not patch:
        return context.model_copy(deep=True)
    merged = context.model_dump()
    for field in ("scope", "target", "scenario"):
        if field in patch.model_fields_set:
            value = getattr(patch, field)
            if field == "target" or value is not None:
                merged[field] = value
    if patch.constraints is not None:
        merged["constraints"] |= patch.constraints.model_dump(exclude_unset=True)
    return Context.model_validate(merged)


def period_from(text: str, selected: Period, last_day: date) -> Period:
    dates = re.findall(r"\b\d{4}-\d{2}-\d{2}\b", text)
    recent = re.search(r"\b(?:last|past|previous|recent)\s+(\d{1,3})\s*(days?|weeks?|months?)\b", text)
    try:
        if dates:
            if len(dates) != 2:
                raise Clarification("Give both start and end dates in YYYY-MM-DD format.")
            return Period(start=date.fromisoformat(dates[0]), end=date.fromisoformat(dates[1]))
        if recent:
            count, unit = int(recent[1]), recent[2]
            length = count * (7 if unit.startswith("week") else 28 if unit.startswith("month") else 1)
            if length < 1 or length > 168:
                raise Clarification("Choose a window from one day to 24 weeks.")
            return Period(start=last_day - timedelta(days=length - 1), end=last_day)
    except ValueError as error:
        if isinstance(error, Clarification):
            raise
        raise Clarification("Use ordered dates in YYYY-MM-DD format.") from error
    if re.search(r"\b(last|this|previous|current|past)\s+(semester|term|year|month|quarter|week)\b", text):
        if re.search(r"\b(?:last|previous|this|current) week\b", text):
            return Period(start=last_day - timedelta(days=6), end=last_day)
        raise Clarification("Specify the reporting window as a number of weeks, or enter two dates.")
    return selected


def update_departments(text: str, context: Context, repository: Repository) -> bool:
    if re.search(r"\b(all departments|reset (?:the )?departments|clear (?:department )?filters)\b", text):
        context.scope.department_ids = []
        context.scope.excluded_department_ids = []
        return True
    excluding = re.search(r"\b(?:exclude|excluding|except|leave out|remove)\b", text)
    portion = text[excluding.end():] if excluding else text
    mentioned = []
    for department in repository.departments:
        aliases = {department.id, department.name.lower(), department.name.lower().removesuffix(" advising")}
        if any(re.search(r"\b" + re.escape(alias) + r"\b", portion) for alias in aliases):
            mentioned.append(department.id)
    if excluding:
        if not mentioned:
            raise Clarification("Which source department should I exclude? Choose one from Data & methodology.")
        context.scope.excluded_department_ids = sorted(set(context.scope.excluded_department_ids) | set(mentioned))
    elif mentioned:
        context.scope.department_ids = mentioned
        context.scope.excluded_department_ids = sorted(set(context.scope.excluded_department_ids) - set(mentioned))
    elif re.search(r"\b(?:only|for)\s+(?:the\s+)?[a-z-]+\s+(?:advising|department|cohort)\b", text):
        raise Clarification("Which source department should I use? Choose one from Data & methodology.")
    return bool(mentioned)


def amount_inr(amount: str, multiplier: str | None) -> int:
    factors = {"k": 1_000, "thousand": 1_000, "lakh": 100_000, "lakhs": 100_000, "lac": 100_000, "lacs": 100_000,
               "crore": 10_000_000, "cr": 10_000_000}
    value = float(amount.replace(",", "")) * factors.get(multiplier, 1)
    if value > 10_000_000:
        raise Clarification("Choose a budget of up to ₹1,00,00,000 for this workspace.")
    return round(value)


def update_decision(text: str, context: Context) -> None:
    supplied = context.constraints.model_dump()
    budget = re.search(
        r"(?:\b(?:rs\.?|inr)\s*|₹\s*|\bbudget\s+(?:(?:of|is|under|below|at most|up to)\s+)?)"
        r"(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|thousand|lacs?|crore|cr|k\b)?", text,
    )
    if budget:
        supplied["budget_inr"] = amount_inr(budget[1], budget[2])
    if re.search(r"\b(no (?:added |additional |extra )?budget|zero budget|without spending)\b", text):
        supplied["budget_inr"] = 0
    if re.search(r"\b(?:no|without|exclude)\s+permanent (?:hir\w*|recruit\w*|positions?)\b", text):
        supplied["hiring_policy"] = "no_permanent"
    elif re.search(r"\b(?:no|without)\s+(?:new |any |temporary )?(?:hir\w*|recruit\w*|new staff)\b", text):
        supplied["hiring_policy"] = "none"
    elif re.search(r"\b(?:allow|permit|include)\s+(?:temporary|contract|permanent)\s+(?:staff\w*|hir\w*|recruit\w*)", text):
        supplied["hiring_policy"] = "any"
    overtime = re.search(r"\b(?:overtime|extra hours)\D{0,12}(\d+(?:\.\d+)?)\s*(?:hours|h)\b", text)
    if overtime:
        supplied["max_overtime_hours"] = float(overtime[1])
    if re.search(r"\b(?:no|without) overtime\b", text):
        supplied["max_overtime_hours"] = 0
    deadline = re.search(r"\b(?:implementation|lead time|launch|start)\s+(?:within|under|in|by)\s+(\d+)\s+weeks?\b", text)
    if deadline:
        supplied["max_lead_weeks"] = int(deadline[1])
    context.constraints = Constraints.model_validate(supplied)

    horizon = re.search(r"\b(?:in|within|over|by)\s+(\d+)\s+weeks?\b", text)
    weeks = int(horizon[1]) if horizon else context.target.horizon_weeks if context.target else 8
    days = re.search(r"\b(?:to|under|below|within|at most|of|target(?: is)?)\s+(\d+(?:\.\d+)?)\s*(?:calendar )?days?\b", text)
    overdue = re.search(r"\b(?:overdue rate|pending overdue).*?(?:to|under|below|of)\s+(\d+(?:\.\d+)?)\s*%", text)
    backlog = re.search(r"\b(?:backlog|pending|waiting list).*?(?:\bto|\bunder|\bbelow|\bof)\s+(\d[\d,]*)(?![\d.])", text)
    if overdue:
        context.target = Goal(metric="overdue_rate", value=float(overdue[1]), horizon_weeks=weeks)
    elif days and re.search(r"\b(wait\w*|p90|median|appointment\w*|target|goal)\b", text):
        context.target = Goal(metric="p90_wait_days" if "p90" in text else "median_first_wait_days",
                              value=float(days[1]), horizon_weeks=weeks)
    elif backlog:
        context.target = Goal(metric="backlog_end", value=float(backlog[1].replace(",", "")), horizon_weeks=weeks)
    elif horizon and context.target:
        context.target = Goal.model_validate({**context.target.model_dump(), "horizon_weeks": weeks})

    demand = re.search(r"\b(?:referrals?|demand|arrivals?)\b.{0,36}?(?:rise|increase|spike|grow|higher|\+).{0,18}?(\d+(?:\.\d+)?)\s*%", text)
    if demand is None:
        demand = re.search(r"\+?\s*(\d+(?:\.\d+)?)\s*%\s+(?:more\s+|higher\s+)?(?:referrals|demand|arrivals)\b", text)
    staff = re.search(r"\b(\d+|zero|one|two|three|four|five)\s+(?:staff|counsellors?|clinicians?)\s+(?:are\s+)?(?:unavailable|absent|out|off)\b", text)
    if demand or staff:
        unavailable = WORDS[staff[1]] if staff and staff[1] in WORDS else int(staff[1]) if staff else None
        context.scenario = Scenario(
            name="custom",
            demand_increase_pct=float(demand[1]) if demand else context.scenario.demand_increase_pct,
            staff_unavailable=unavailable if unavailable is not None else context.scenario.staff_unavailable,
        )
    elif re.search(r"\b(exams?|exam-period)\b", text):
        context.scenario = Scenario(name="exams")
    elif re.search(r"\b(?:use|reset to|return to)\s+(?:normal|baseline)\b", text):
        context.scenario = Scenario()


def provider_operation(settings: Settings, message: str, previous: Operation) -> Operation:
    allowed = get_args(Operation)
    endpoint = settings.llm_base_url.rstrip("/") + "/chat/completions"
    parsed = httpx.URL(endpoint)
    if parsed.username or parsed.password or parsed.query or not (
        parsed.scheme == "https" or (parsed.scheme == "http" and parsed.host in {"127.0.0.1", "localhost", "::1"})
    ):
        raise ValueError("Invalid provider endpoint.")
    with httpx.Client(timeout=3.0, trust_env=False) as client:
        response = client.post(
            endpoint, headers={"Authorization": f"Bearer {settings.llm_api_key}"},
            json={
                "model": settings.llm_model,
                "max_completion_tokens": 80,
                "messages": [
                    {"role": "system", "content": "Classify university first-appointment operations questions. "
                     "Return one intent. Requests for diagnoses, individual records, or instructions are unsupported. "
                     f"Use previous intent {previous!r} for filter-only follow-ups."},
                    {"role": "user", "content": message},
                ],
                "response_format": {"type": "json_schema", "json_schema": {
                    "name": "afterif_intent", "strict": True,
                    "schema": {"type": "object", "properties": {"intent": {"type": "string", "enum": allowed}},
                               "required": ["intent"], "additionalProperties": False},
                }},
            },
        )
        response.raise_for_status()
        data = json.loads(response.json()["choices"][0]["message"]["content"])
    if not isinstance(data, dict) or set(data) != {"intent"} or data["intent"] not in allowed:
        raise ValueError("Unknown provider intent.")
    return data["intent"]


def classify(request: ChatRequest, context: Context, previous: Operation, repository: Repository,
             settings: Settings) -> Plan:
    text = " ".join(request.message.lower().split())
    if not text:
        raise Clarification("Enter a question about university wellbeing operations.")
    if re.search(OUTSIDE_SCOPE, text):
        return Plan("unsupported", context)

    updated = apply_patch(context, request)
    updated.scope.period = period_from(text, updated.scope.period, repository.dataset.as_of)
    changed_departments = update_departments(text, updated, repository)
    validate_scope(repository, updated.scope)
    update_decision(text, updated)
    operation = next((name for name, pattern in PATTERNS if re.search(pattern, text)), "unsupported")
    filter_only = re.match(FOLLOWUP, text) and (
        changed_departments or updated.scope != context.scope or operation == "unsupported"
    )
    if filter_only and operation in {"unsupported", "departments"}:
        operation = previous
    if (updated.target, updated.constraints, updated.scenario) != (context.target, context.constraints, context.scenario):
        operation = "decision"
    if operation == "departments" and re.search(r"\b(?:which|rank|longest)\b", text):
        return Plan(operation, updated)
    if settings.provider_mode == "configured" and not filter_only and updated == context and operation != "decision":
        try:
            return Plan(provider_operation(settings, request.message, previous), updated, "provider")
        except (httpx.HTTPError, ValueError, LookupError, TypeError, AttributeError):
            return Plan(operation, updated, "fallback")
    return Plan(operation, updated)
