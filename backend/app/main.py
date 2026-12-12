import re
from contextlib import asynccontextmanager
from datetime import date
from threading import Lock
from urllib.parse import urlparse
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .analytics import Analytics, MIN_SAMPLE, week_scope
from .config import APP_VERSION, ROOT, Settings, load_settings
from .connection import Connection, validate_demo
from .signals import Briefing, discover
from .data.repository import Repository
from .investigation import Progress, answer_question
from .schemas import (
    ChatAnswer, ChatRequest, Context, Conversation, Evidence, Exchange, Key, Overview, Period, ToolStep,
)
from .simulation.compare import ACTIONS
from .simulation.contracts import SimulationResult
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
    conversation_locks = tuple(Lock() for _ in range(32))
    progress = Progress()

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
        if is_new or getattr(request.state, "reset_workspace", False):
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

    @app.post("/api/workspace/reset")
    def reset_workspace(request: Request):
        request.state.owner = uuid4().hex
        request.state.reset_workspace = True
        return {"status": "ok"}

    @app.get("/api/metadata")
    def metadata(request: Request):
        repo = repository(request)
        return {"dataset": repo.dataset, "departments": repo.departments, "minimum_cohort_n": MIN_SAMPLE,
                "supported_questions": SUGGESTIONS, "workspace": "Alderbridge University",
                "service_scope": "Routine first appointments", "intervention_catalogue": ACTIONS}

    @app.get("/api/demo/validation", response_model=Connection)
    def validation(request: Request):
        repo = repository(request)
        try:
            report = validate_demo(repo)
        except ValueError as exc:
            raise HTTPException(409, str(exc))
        repo.save("evidence", report.receipt.id, request.state.owner, report.receipt)
        return report

    @app.get("/api/signals", response_model=Briefing)
    def signals(request: Request, as_of: date | None = None):
        repo = repository(request)
        try:
            if as_of is None or as_of == repo.dataset.as_of:
                validate_demo(repo)
        except ValueError as exc:
            raise HTTPException(409, str(exc))
        try:
            result = discover(repo, as_of or repo.dataset.as_of)
        except ValueError as exc:
            raise HTTPException(422, str(exc))
        repo.save_batch("evidence", request.state.owner, ((item.id, item) for item in result.evidence))
        return result

    @app.get("/api/overview", response_model=Overview)
    def overview(request: Request, start: date | None = Query(default=None, alias="from"),
                 end: date | None = Query(default=None, alias="to"), department_id: list[Key] | None = Query(default=None, max_length=12),
                 weeks: int = Query(default=8, ge=1, le=24)):
        repo = repository(request)
        try:
            scope = week_scope(end or repo.dataset.as_of, weeks)
            if start:
                scope.period = Period(start=start, end=scope.period.end)
            if department_id:
                scope.department_ids = list(dict.fromkeys(department_id))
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

    @app.get("/api/chat/progress/{id}", response_model=list[ToolStep])
    def chat_progress(request: Request, id: Key):
        return progress.read(request.state.owner, id)

    @app.post("/api/chat", response_model=ChatAnswer)
    def chat(request: Request, payload: ChatRequest):
        repo = repository(request)
        owner = request.state.owner
        signal = None
        if payload.signal_id:
            if payload.conversation_id or payload.simulation_result_id or payload.context_patch:
                raise HTTPException(422, "Start a signal investigation with its original scope.")
            briefing = discover(repo, repo.dataset.as_of)
            signal = next((s for s in briefing.signals + briefing.related if s.id == payload.signal_id), None)
            if not signal or signal.question != payload.message:
                raise HTTPException(409, "This finding changed. Refresh Signals to start again.")
        with conversation_locks[hash(payload.conversation_id or owner) % len(conversation_locks)]:
            if payload.conversation_id:
                stored = repo.get("conversation", payload.conversation_id, owner)
                if stored is None:
                    raise HTTPException(404, "This conversation is unavailable in the current workspace.")
                log = Conversation.model_validate(stored)
            else:
                ctx = signal.context if signal else Context(scope=week_scope(repo.dataset.as_of), baseline_version=repo.dataset.version)
                log = Conversation(id=f"co-{uuid4().hex}", context=ctx)

            simulation_id = payload.simulation_result_id or log.simulation_result_id
            simulation = repo.get("simulation", simulation_id, owner) if simulation_id else None
            if payload.simulation_result_id and simulation is None:
                raise HTTPException(404, "This comparison is unavailable in the current workspace.")
            selected = SimulationResult.model_validate(simulation) if simulation else None
            if simulation:
                log.simulation_result_id = simulation_id
            if payload.simulation_result_id and selected and selected.planning_context:
                log.context = selected.planning_context
            result = answer_question(
                repo, settings, log, payload, owner, progress, f"msg-{uuid4().hex}", SUGGESTIONS, selected,
            )
            if signal and result.status == "ok":
                result.summary = signal.summary
                result.summary_evidence_ids = signal.evidence_ids
                result.evidence.extend(e for e in briefing.evidence if e.id in signal.evidence_ids)
                result.limitations.append(signal.limitation)
            log.exchanges = [*log.exchanges[-23:], Exchange(question=payload.message, answer=result)]
            repo.save_batch("evidence", owner, ((item.id, item) for item in result.evidence))
            repo.save("conversation", log.id, owner, log)
            return result

    dist = ROOT / "frontend" / "dist"
    if dist.is_dir():
        app.mount("/", StaticFiles(directory=dist, html=True), name="web")
    return app


app = create_app()
