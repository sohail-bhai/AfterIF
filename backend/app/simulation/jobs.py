import logging
from concurrent.futures import ThreadPoolExecutor
from threading import Event, Lock
from time import perf_counter
from uuid import uuid4

from pydantic import BaseModel

from ..data.repository import Repository
from .compare import Cancelled, TimeBudgetReached, Work, compare, store_result
from .contracts import JobStatus


logger = logging.getLogger("afterif.jobs")
ACTIVE = {"queued", "running"}


class CacheEntry(BaseModel):
    result_id: str
    runs: int


class Busy(ValueError):
    pass


class LocalJobs:
    def __init__(self, repository: Repository):
        self.repository = repository
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="afterif-futures")
        self.lock = Lock()
        self.live: dict[str, Event] = {}
        for owner, payload in repository.interrupted_jobs():
            status = JobStatus.model_validate(payload)
            status.status = "failed"
            status.error = "The local server restarted. Start a new run with the same seed to reproduce it."
            self.save(owner, status)

    def save(self, owner: str, job: JobStatus) -> None:
        self.repository.save("job", job.id, owner, job)

    def get(self, owner: str, id: str) -> JobStatus | None:
        payload = self.repository.get("job", id, owner)
        return JobStatus.model_validate(payload) if payload else None

    def cache_id(self, work: Work, owner: str) -> str:
        return f"{owner}-{work.input_hash}"

    def submit(self, owner: str, work: Work) -> JobStatus:
        with self.lock:
            status = JobStatus(id=f"job-{uuid4().hex}", status="queued", input_hash=work.input_hash,
                               total_planned=work.planned_runs, candidate_plans=len(work.plans),
                               static_rejections=len(work.rejected), screening_futures=work.screening_futures)
            entry = self.repository.get("simulation_cache", self.cache_id(work, owner), owner)
            if entry:
                status.status = "complete"
                status.result_id = entry["result_id"]
                status.processed = entry["runs"]
                status.cache_hit = True
                self.save(owner, status)
                return status
            if self.live:
                raise Busy("One Parallel Futures run is active. Wait for it to finish or cancel the current run.")
            cancelled = Event()
            self.live[status.id] = cancelled
            self.save(owner, status)
            self.executor.submit(self.run, owner, status.model_copy(), work, cancelled)
            return status

    def run(self, owner: str, status: JobStatus, work: Work, cancelled: Event) -> None:
        started = perf_counter()
        last_update = started

        def progress(count: int) -> None:
            nonlocal last_update
            status.processed = count
            now = perf_counter()
            if now - last_update >= .12:
                status.elapsed_ms = round((now - started) * 1000)
                self.save(owner, status)
                last_update = now

        try:
            status.status = "running"
            self.save(owner, status)
            result = compare(self.repository, work, progress=progress, cancelled=cancelled.is_set)
            with self.lock:
                if cancelled.is_set():
                    raise Cancelled
                store_result(self.repository, owner, result)
                status.result_id = result.id
                status.status = result.run_meta.status
                if status.status == "complete":
                    self.repository.save("simulation_cache", self.cache_id(work, owner), owner,
                                         CacheEntry(result_id=result.id, runs=status.processed))
                status.elapsed_ms = round((perf_counter() - started) * 1000)
                self.save(owner, status)
        except Cancelled:
            status.status = "cancelled"
        except (ValueError, TimeBudgetReached):
            status.status = "failed"
            status.error = "The run could not complete its baseline. Check the scope or use fewer futures."
        except Exception:
            logger.exception("Simulation job %s failed", status.id)
            status.status = "failed"
            status.result_id = None
            status.error = "The local calculation failed. Try the preview or start a new run."
        finally:
            with self.lock:
                try:
                    if status.status in {"failed", "cancelled"}:
                        status.elapsed_ms = round((perf_counter() - started) * 1000)
                        self.save(owner, status)
                finally:
                    self.live.pop(status.id, None)

    def cancel(self, owner: str, id: str) -> JobStatus | None:
        with self.lock:
            status = self.get(owner, id)
            if status and status.status in ACTIVE and id in self.live:
                self.live[id].set()
            return status

    def close(self):
        with self.lock:
            for cancellation in self.live.values():
                cancellation.set()
        self.executor.shutdown(wait=True)
