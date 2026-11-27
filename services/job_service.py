"""
Background analysis jobs and server-side conversations.

Each chat turn is a job: it's stored in SQLite, run on a worker thread, and
reports per-agent progress as it goes. The browser can close, reload or
reconnect; progress and results are read back from the database.

Workers run inside the API process. On startup, jobs left queued/running by
a previous process are marked interrupted.
"""

import json
import sqlite3
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from config.settings import settings
from services.auth_service import DB_PATH
from services.chat_payload import build_payload
from services.conversation_store import conversation_store
from services.graph_service import graph_service
from services.portfolio_analysis import analyze_portfolio, is_portfolio_query
from utils.logger import logger

ACTIVE = ("queued", "running")
TERMINAL = ("succeeded", "failed", "cancelled")

# Display labels for graph nodes; nodes not listed (workflow containers) aren't shown.
STAGE_LABELS = {
    "IntentAgent": "Understanding the query",
    "PlannerAgent": "Planning the workflow",
    "ResolverAgent": "Resolving companies and tickers",
    "NewsAgent": "Researching recent news",
    "FinanceAgent": "Analyzing financial data",
    "TechnicalAgent": "Analyzing price trends",
    "AggregatorAgent": "Combining research",
    "RiskAgent": "Assessing risks",
    "RecommendationAgent": "Forming the agent view",
    "ReportAgent": "Writing the report",
    "ComparisonAgent": "Comparing companies",
    "PortfolioMetrics": "Valuing holdings",
    "PortfolioAgent": "Analyzing the portfolio",
}


class JobError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _now() -> int:
    return int(time.time() * 1000)


def title_from_query(query: str) -> str:
    clean = " ".join(query.split())
    return clean if len(clean) <= 60 else clean[:57] + "…"


class JobService:

    def __init__(self, db_path: Path = DB_PATH):
        self._db_path = db_path
        self._executor = ThreadPoolExecutor(max_workers=settings.JOB_WORKERS, thread_name_prefix="analysis")
        self._init_db()
        self._recover()

    # ----------------------------------
    # Database
    # ----------------------------------

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self._db_path, timeout=10)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        with self._connect() as conn:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS conversations (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                )
                """
            )
            conn.execute("CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations (user_id, updated_at DESC)")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS analysis_jobs (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    query TEXT NOT NULL,
                    status TEXT NOT NULL,
                    stages TEXT NOT NULL DEFAULT '[]',
                    result TEXT,
                    error TEXT,
                    cancel_requested INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL,
                    started_at INTEGER,
                    finished_at INTEGER,
                    updated_at INTEGER NOT NULL
                )
                """
            )
            conn.execute("CREATE INDEX IF NOT EXISTS idx_jobs_conversation ON analysis_jobs (conversation_id, created_at)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_jobs_user_status ON analysis_jobs (user_id, status)")

    def _recover(self):
        """Jobs from a previous process can't be resumed."""
        with self._connect() as conn:
            cursor = conn.execute(
                "UPDATE analysis_jobs SET status = 'failed', error = ?, finished_at = ?, updated_at = ? "
                "WHERE status IN ('queued', 'running')",
                ("Interrupted because the server restarted. Retry to run it again.", _now(), _now()),
            )
        if cursor.rowcount:
            logger.warning("Marked %s interrupted jobs as failed", cursor.rowcount)

    @staticmethod
    def _job_dict(row: sqlite3.Row, include_result: bool = True) -> dict:
        job = {
            "id": row["id"],
            "conversation_id": row["conversation_id"],
            "query": row["query"],
            "status": row["status"],
            "stages": json.loads(row["stages"] or "[]"),
            "error": row["error"],
            "cancel_requested": bool(row["cancel_requested"]),
            "created_at": row["created_at"],
            "started_at": row["started_at"],
            "finished_at": row["finished_at"],
            "updated_at": row["updated_at"],
        }
        if include_result:
            job["result"] = json.loads(row["result"]) if row["result"] else None
        return job

    def _update(self, job_id: str, **fields):
        fields["updated_at"] = _now()
        columns = ", ".join(f"{key} = ?" for key in fields)
        with self._connect() as conn:
            conn.execute(f"UPDATE analysis_jobs SET {columns} WHERE id = ?", (*fields.values(), job_id))

    # ----------------------------------
    # Conversations
    # ----------------------------------

    def _conversation_row(self, conn, user_id: str, conversation_id: str):
        row = conn.execute(
            "SELECT * FROM conversations WHERE id = ? AND user_id = ?", (conversation_id, user_id)
        ).fetchone()
        if not row:
            raise JobError("Conversation not found", 404)
        return row

    def list_conversations(self, user_id: str) -> list[dict]:
        with self._connect() as conn:
            conversations = conn.execute(
                "SELECT * FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 200", (user_id,)
            ).fetchall()
            jobs = conn.execute(
                "SELECT conversation_id, query, status, result, created_at FROM analysis_jobs "
                "WHERE user_id = ? ORDER BY created_at",
                (user_id,),
            ).fetchall()

        by_conversation: dict[str, list] = {}
        for job in jobs:
            by_conversation.setdefault(job["conversation_id"], []).append(job)

        items = []
        for c in conversations:
            turns = by_conversation.get(c["id"], [])
            last_success = next((json.loads(t["result"]) for t in reversed(turns) if t["status"] == "succeeded" and t["result"]), None)
            items.append({
                "id": c["id"],
                "title": c["title"],
                "created_at": c["created_at"],
                "updated_at": c["updated_at"],
                "turn_count": len(turns),
                "active": any(t["status"] in ACTIVE for t in turns),
                "last_status": turns[-1]["status"] if turns else None,
                "last_workflow": last_success.get("workflow") if last_success else None,
                "companies": [
                    c2.get("ticker") or c2.get("company_name")
                    for c2 in (last_success.get("companies", []) if last_success else [])
                ],
                "queries": [t["query"] for t in turns][-10:],
            })
        return items

    def get_conversation(self, user_id: str, conversation_id: str) -> dict:
        with self._connect() as conn:
            c = self._conversation_row(conn, user_id, conversation_id)
            jobs = conn.execute(
                "SELECT * FROM analysis_jobs WHERE conversation_id = ? ORDER BY created_at", (conversation_id,)
            ).fetchall()
        return {
            "id": c["id"],
            "title": c["title"],
            "created_at": c["created_at"],
            "updated_at": c["updated_at"],
            "turns": [self._job_dict(j) for j in jobs],
        }

    def rename_conversation(self, user_id: str, conversation_id: str, title: str) -> None:
        with self._connect() as conn:
            self._conversation_row(conn, user_id, conversation_id)
            conn.execute("UPDATE conversations SET title = ? WHERE id = ?", (title, conversation_id))

    def delete_conversation(self, user_id: str, conversation_id: str) -> None:
        with self._connect() as conn:
            self._conversation_row(conn, user_id, conversation_id)
            conn.execute(
                "UPDATE analysis_jobs SET cancel_requested = 1 WHERE conversation_id = ? AND status IN ('queued', 'running')",
                (conversation_id,),
            )
            conn.execute("DELETE FROM analysis_jobs WHERE conversation_id = ?", (conversation_id,))
            conn.execute("DELETE FROM conversations WHERE id = ?", (conversation_id,))
        conversation_store.reset(self.thread_id(user_id, conversation_id))

    @staticmethod
    def thread_id(user_id: str, conversation_id: str) -> str:
        # Same namespacing the ownership check in api/routers/chat.py expects.
        return f"{user_id}:{conversation_id}"

    # ----------------------------------
    # Jobs
    # ----------------------------------

    def create_job(self, user_id: str, query: str, conversation_id: str | None) -> dict:
        now = _now()

        with self._connect() as conn:
            active = conn.execute(
                "SELECT COUNT(*) FROM analysis_jobs WHERE user_id = ? AND status IN ('queued', 'running')",
                (user_id,),
            ).fetchone()[0]

            if active >= settings.MAX_ACTIVE_JOBS_PER_USER:
                raise JobError(
                    f"You already have {active} analyses running. Wait for one to finish or cancel it.",
                    429,
                )

            if conversation_id:
                self._conversation_row(conn, user_id, conversation_id)
                conn.execute("UPDATE conversations SET updated_at = ? WHERE id = ?", (now, conversation_id))
            else:
                conversation_id = uuid.uuid4().hex[:16]
                conn.execute(
                    "INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
                    (conversation_id, user_id, title_from_query(query), now, now),
                )

            job_id = uuid.uuid4().hex
            conn.execute(
                "INSERT INTO analysis_jobs (id, conversation_id, user_id, query, status, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, 'queued', ?, ?)",
                (job_id, conversation_id, user_id, query, now, now),
            )

        self._executor.submit(self._run, job_id, user_id, conversation_id, query)
        return self.get_job(user_id, job_id)

    def retry_job(self, user_id: str, job_id: str) -> dict:
        job = self.get_job(user_id, job_id)
        if job["status"] in ACTIVE:
            raise JobError("This analysis is still running", 409)

        with self._connect() as conn:
            active = conn.execute(
                "SELECT COUNT(*) FROM analysis_jobs WHERE user_id = ? AND status IN ('queued', 'running')",
                (user_id,),
            ).fetchone()[0]
        if active >= settings.MAX_ACTIVE_JOBS_PER_USER:
            raise JobError("Too many analyses running. Wait for one to finish or cancel it.", 429)

        self._update(
            job_id, status="queued", stages="[]", result=None, error=None, cancel_requested=0,
            started_at=None, finished_at=None,
        )
        self._executor.submit(self._run, job_id, user_id, job["conversation_id"], job["query"])
        return self.get_job(user_id, job_id)

    def get_job(self, user_id: str, job_id: str, include_result: bool = True) -> dict:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM analysis_jobs WHERE id = ? AND user_id = ?", (job_id, user_id)
            ).fetchone()
        if not row:
            raise JobError("Analysis not found", 404)
        return self._job_dict(row, include_result)

    def cancel_job(self, user_id: str, job_id: str) -> dict:
        job = self.get_job(user_id, job_id, include_result=False)
        if job["status"] == "queued":
            self._update(job_id, status="cancelled", cancel_requested=1, finished_at=_now(),
                         error="Cancelled before it started.")
        elif job["status"] == "running":
            # Agents already mid-call can't be interrupted; mark the job cancelled
            # now and let the worker discard whatever it produces.
            stages = [
                {**stage, "status": "cancelled", "finished_at": _now()} if stage["status"] == "running" else stage
                for stage in job["stages"]
            ]
            self._update(job_id, status="cancelled", cancel_requested=1, finished_at=_now(),
                         stages=json.dumps(stages), error="Cancelled.")
        return self.get_job(user_id, job_id)

    def _cancel_requested(self, job_id: str) -> bool:
        with self._connect() as conn:
            row = conn.execute("SELECT cancel_requested FROM analysis_jobs WHERE id = ?", (job_id,)).fetchone()
        # A deleted conversation removes its jobs: treat as cancelled.
        return row is None or bool(row["cancel_requested"])

    # ----------------------------------
    # Runner (worker thread)
    # ----------------------------------

    def _run(self, job_id: str, user_id: str, conversation_id: str, query: str) -> None:
        if self._cancel_requested(job_id):
            return

        stages: list[dict] = []
        lock = threading.Lock()

        def on_task(name: str | None, phase: str, error) -> None:
            if name not in STAGE_LABELS or self._cancel_requested(job_id):
                return
            with lock:
                if phase == "start":
                    stages.append({"key": name, "label": STAGE_LABELS[name], "status": "running", "started_at": _now(), "finished_at": None})
                else:
                    for stage in reversed(stages):
                        if stage["key"] == name and stage["status"] == "running":
                            stage["status"] = "failed" if error else "done"
                            stage["finished_at"] = _now()
                            break
                self._update(job_id, stages=json.dumps(stages))

        self._update(job_id, status="running", started_at=_now())
        logger.info("Job started | Job=%s", job_id)

        try:
            if is_portfolio_query(query):
                result = {
                    "workflow": "portfolio",
                    "companies": [],
                    "response": analyze_portfolio(user_id, query, on_task=on_task),
                    "details": {},
                }
            else:
                final = graph_service.stream_chat(
                    self.thread_id(user_id, conversation_id),
                    query,
                    on_task=on_task,
                    should_stop=lambda: self._cancel_requested(job_id),
                )
                result = build_payload(final) if final is not None else None

            if result is None or self._cancel_requested(job_id):
                logger.info("Job result discarded after cancel | Job=%s", job_id)
                return

            self._finish(job_id, stages, "succeeded", result=result)
            logger.info("Job finished | Job=%s | Workflow=%s", job_id, result.get("workflow"))

        except Exception:
            logger.exception("Job failed | Job=%s", job_id)
            if self._cancel_requested(job_id):
                return
            self._finish(job_id, stages, "failed", error="The analysis failed because of a server or provider error. Retry in a minute.")

    def _finish(self, job_id: str, stages: list[dict], status: str, result=None, error=None) -> None:
        for stage in stages:
            if stage["status"] == "running":
                stage["status"] = "cancelled" if status == "cancelled" else ("failed" if status == "failed" else "done")
                stage["finished_at"] = _now()
        self._update(
            job_id,
            status=status,
            stages=json.dumps(stages),
            result=json.dumps(result) if result is not None else None,
            error=error,
            finished_at=_now(),
        )


job_service = JobService()
