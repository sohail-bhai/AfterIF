import re
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from threading import Lock
from urllib.parse import urlparse
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .analyst import analyze
from .analytics import Analytics, MIN_SAMPLE, finding, numeric, week_scope
from .config import APP_VERSION, ROOT, Settings, load_settings
from .data.repository import Repository
from .planner import Clarification, classify
from .schemas import (
    ChatAnswer, ChatRequest, Context, Conversation, Evidence, Exchange, Key, Overview, Period, ToolStep,
)
from .simulation.compare import ACTIONS, TimeBudgetReached, compare, prepare, store_result
from .simulation.contracts import PreviewRequest
from .simulation.jobs import LocalJobs
from .simulation.routes import router as simulation_routes


LOCAL_HOSTS = ["127.0.0.1", "localhost", "testserver"]
SESSION_COOKIE = "afterif_workspace"
SUGGESTIONS = [
    "Why are first appointments taking so long?",
    "Which departments wait the longest?",
    "Where do referrals stall?",
    "How many slots go unused?",
]


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    conversation_lock = Lock()

    @asynccontextmanager
    async def startup(app: FastAPI):
        app.state.repository = Repository(settings.db_path)
        app.state.jobs = LocalJobs(app.state.repository)
        try:
            yield
        finally:
            app.state.jobs.close()

    app = FastAPI(title="AFTERIF", version=APP_VERSION, lifespan=startup)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=LOCAL_HOSTS)
    app.include_router(simulation_routes)

    def repository(request: Request) -> Repository:
        return request.app.state.repository

    def error_response(request: Request, status: int, code: str, message: str):
        return JSONResponse(
            status_code=status,
            content={"code": code, "message": message, "request_id": request.state.request_id},
        )

    @app.middleware("http")
    async def workspace(request: Request, call_next):
        request.state.request_id = uuid4().hex
        if not request.url.path.startswith("/api/"):
            return await call_next(request)
        session = request.cookies.get(SESSION_COOKIE, "")
        is_new = re.fullmatch(r"[0-9a-f]{32}", session) is None
        request.state.owner = uuid4().hex if is_new else session
        if request.method == "POST":
            origin = request.headers.get("origin")
            if origin and urlparse(origin).netloc != request.headers.get("host"):
                return error_response(request, 403, "ORIGIN_DENIED", "Open the local AFTERIF workspace to continue.")
            content_length = request.headers.get("content-length", "")
            if not content_length.isdecimal():
                return error_response(request, 411, "LENGTH_REQUIRED", "Send a bounded JSON request.")
            if len(content_length) > 5 or int(content_length) > 24_000:
                return error_response(request, 413, "REQUEST_TOO_LARGE", "Shorten the submitted payload.")
        response = await call_next(request)
        if is_new:
            response.set_cookie(SESSION_COOKIE, request.state.owner, httponly=True, samesite="strict",
                                secure=request.url.scheme == "https", max_age=30 * 24 * 3600)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Request-Id"] = request.state.request_id
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, error: RequestValidationError):
        fields = ", ".join(dict.fromkeys(".".join(str(part) for part in item["loc"]) for item in error.errors()))
        return error_response(request, 422, "INVALID_INPUT", f"Check these inputs and try again. {fields}")

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, error: StarletteHTTPException):
        if request.url.path.startswith("/api/"):
            return error_response(request, error.status_code, f"HTTP_{error.status_code}", str(error.detail))
        return JSONResponse(status_code=error.status_code, content={"detail": error.detail})

    @app.get("/api/health")
    def health(request: Request):
        data = repository(request).dataset
        return {"status": "ok", "app_version": APP_VERSION, "dataset_version": data.version,
                "provider_mode": settings.provider_mode, "simulation_available": True}

    @app.get("/api/metadata")
    def metadata(request: Request):
        repo = repository(request)
        return {"dataset": repo.dataset, "departments": repo.departments, "minimum_cohort_n": MIN_SAMPLE,
                "supported_questions": SUGGESTIONS, "workspace": "Alderbridge University",
                "service_scope": "Routine first appointments", "intervention_catalogue": ACTIONS}

    @app.get("/api/overview", response_model=Overview)
    def overview(request: Request, start: date | None = Query(default=None, alias="from"),
                 end: date | None = Query(default=None, alias="to"), department_id: Key | None = None,
                 weeks: int = Query(default=8, ge=1, le=24)):
        repo = repository(request)
        try:
            scope = week_scope(end or repo.dataset.as_of, weeks)
            if start:
                scope.period = Period(start=start, end=scope.period.end)
            if department_id:
                scope.department_ids = [department_id]
            result = Analytics(repo, scope).overview()
        except ValueError:
            raise HTTPException(422, "Choose a valid department and dates within the published history.")
        repo.save_batch("evidence", request.state.owner, ((item.id, item) for item in result.evidence))
        return result

    @app.get("/api/evidence/{id}", response_model=Evidence)
    def evidence(request: Request, id: Key):
        stored = repository(request).get("evidence", id, request.state.owner)
        if stored is None:
            raise HTTPException(404, "This receipt is unavailable in the current workspace.")
        return stored

    @app.get("/api/conversations/{id}", response_model=Conversation)
    def conversation(request: Request, id: Key):
        stored = repository(request).get("conversation", id, request.state.owner)
        if stored is None:
            raise HTTPException(404, "This conversation is unavailable in the current workspace.")
        return stored

    @app.post("/api/chat", response_model=ChatAnswer)
    def chat(request: Request, payload: ChatRequest):
        repo = repository(request)
        owner = request.state.owner
        with conversation_lock:
            if payload.conversation_id:
                stored = repo.get("conversation", payload.conversation_id, owner)
                if stored is None:
                    raise HTTPException(404, "This conversation is unavailable in the current workspace.")
                log = Conversation.model_validate(stored)
            else:
                ctx = Context(scope=week_scope(repo.dataset.as_of), baseline_version=repo.dataset.version)
                log = Conversation(id=f"co-{uuid4().hex}", context=ctx)

            def answer(**kwargs) -> ChatAnswer:
                defaults = {"provider_mode": "demo", "status": "needs_clarification", "intent": log.intent,
                            "context": log.context, "suggested_followups": SUGGESTIONS}
                defaults.update(kwargs)
                return ChatAnswer(conversation_id=log.id, message_id=f"msg-{uuid4().hex}", **defaults)

            try:
                start_time = datetime.now(timezone.utc)
                plan = classify(payload, log.context, log.intent, repo, settings)
            except Clarification as error:
                result = answer(summary=str(error))
            except ValueError:
                result = answer(summary="Check the date range, department, target or constraints. Targets support up to 12 weeks.")
            else:
                planner_ms = round((datetime.now(timezone.utc) - start_time).total_seconds() * 1000)
                steps = [ToolStep(tool="interpret_question", elapsed_ms=planner_ms)]
                if plan.operation == "unsupported":
                    result = answer(summary="Ask about routine first-appointment access, referrals, backlog, capacity or an operational plan.",
                                    provider_mode=plan.provider_mode, intent=plan.operation, tool_trace=steps)
                else:
                    start_time = datetime.now(timezone.utc)
                    analysis = Analytics(repo, plan.context.scope)
                    report = analyze(plan.operation, analysis, plan.context, payload.message)
                    steps.append(ToolStep(tool=plan.operation, elapsed_ms=round(
                        (datetime.now(timezone.utc) - start_time).total_seconds() * 1000)))
                    comparison = None
                    if plan.operation == "decision" and plan.context.target:
                        started = datetime.now(timezone.utc)
                        preview_request = PreviewRequest(
                            target=plan.context.target, scope=plan.context.scope, constraints=plan.context.constraints,
                            scenario=plan.context.scenario, baseline_version=plan.context.baseline_version,
                        )
                        try:
                            comparison = compare(repo, prepare(repo, preview_request), timeout=5)
                        except (ValueError, TimeBudgetReached):
                            report.limitations.append(
                                "A preview needs at least four weeks of history and a selected reporting cohort."
                            )
                        else:
                            store_result(repo, owner, comparison)
                            steps.append(ToolStep(tool="preview_interventions", elapsed_ms=round(
                                (datetime.now(timezone.utc) - started).total_seconds() * 1000)))
                            report.summary = (
                                "At least one tested action reached the goal and service safeguards in this preview. "
                                "Use Parallel Futures to test resilience before deciding."
                                if any(item.target_fraction for item in comparison.candidates) else
                                "The tested actions did not reach the goal and service safeguards in this preview. "
                                "Open the comparison to review their projected outcomes."
                            )
                            top = next(iter(comparison.candidates), None)
                            if top:
                                top_proof = next(item for item in comparison.evidence if item.id in top.evidence_ids)
                                report.findings.insert(0, finding(
                                    top_proof, f"{top.plan.label} ranked highest in the preview with "
                                    f"{numeric(top.outcome.pending)} projected pending referrals at horizon end.",
                                    projection=True,
                                ))
                            if comparison.reverse:
                                guide = comparison.reverse
                                reverse_proof = next(item for item in comparison.evidence if item.id in guide.evidence_ids)
                                report.findings.insert(0, finding(
                                    reverse_proof, f"Under constant flows, about {guide.required_weekly} first visits per week "
                                    f"would be required, or {guide.additional_weekly} more than the recent rate.",
                                    projection=True,
                                ))
                    result = answer(
                        provider_mode=plan.provider_mode, status="ok" if report.findings else "insufficient_data",
                        intent=plan.operation, context=plan.context, summary=report.summary,
                        findings=report.findings, charts=report.charts,
                        evidence=[*analysis.evidence, *(comparison.evidence if comparison else [])],
                        limitations=report.limitations, simulation_offer=plan.operation == "decision",
                        preview_result_id=comparison.id if comparison else None,
                        tool_trace=steps,
                    )
                    log.context, log.intent = plan.context, plan.operation
            log.exchanges = [*log.exchanges[-23:], Exchange(question=payload.message, answer=result)]
            repo.save_batch("evidence", owner, ((item.id, item) for item in result.evidence))
            repo.save("conversation", log.id, owner, log)
            return result

    dist = ROOT / "frontend" / "dist"
    if dist.is_dir():
        app.mount("/", StaticFiles(directory=dist, html=True), name="web")
    return app


app = create_app()
