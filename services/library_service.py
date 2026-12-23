"""
Per-user saved reports and watchlist, stored in the same SQLite database
as user accounts (see services/auth_service.py).
"""

import json
import sqlite3
import time
import uuid
from pathlib import Path

from services.auth_service import DB_PATH
from utils.logger import logger

MAX_REPORT_BYTES = 1_000_000
MAX_REPORTS_PER_USER = 200
MAX_WATCHLIST_PER_USER = 100
MAX_HOLDINGS_PER_USER = 200


class LibraryError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class LibraryService:

    def __init__(self, db_path: Path = DB_PATH):
        self._db_path = db_path
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self._db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        self._db_path.parent.mkdir(parents=True, exist_ok=True)

        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS saved_reports (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    company_name TEXT NOT NULL,
                    ticker TEXT,
                    query TEXT NOT NULL,
                    workflow TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    created_at INTEGER NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_reports_user ON saved_reports (user_id, created_at DESC)"
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS watchlist (
                    user_id TEXT NOT NULL,
                    ticker TEXT NOT NULL,
                    company_name TEXT,
                    exchange TEXT,
                    added_at INTEGER NOT NULL,
                    PRIMARY KEY (user_id, ticker)
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS portfolio_holdings (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    ticker TEXT NOT NULL,
                    company_name TEXT,
                    exchange TEXT,
                    currency TEXT,
                    quantity REAL NOT NULL,
                    average_cost REAL NOT NULL,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL,
                    UNIQUE (user_id, ticker)
                )
                """
            )

    # ----------------------------------
    # Saved reports
    # ----------------------------------

    @staticmethod
    def _report_meta(row: sqlite3.Row) -> dict:
        return {
            "id": row["id"],
            "title": row["title"],
            "company_name": row["company_name"],
            "ticker": row["ticker"],
            "query": row["query"],
            "workflow": row["workflow"],
            "created_at": row["created_at"],
        }

    def list_reports(self, user_id: str) -> list[dict]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT id, title, company_name, ticker, query, workflow, created_at "
                "FROM saved_reports WHERE user_id = ? ORDER BY created_at DESC",
                (user_id,),
            ).fetchall()

        return [self._report_meta(row) for row in rows]

    def get_report(self, user_id: str, report_id: str) -> dict:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM saved_reports WHERE id = ? AND user_id = ?",
                (report_id, user_id),
            ).fetchone()

        if not row:
            raise LibraryError("Report not found", 404)

        return {**self._report_meta(row), "payload": json.loads(row["payload"])}

    def save_report(
        self,
        user_id: str,
        title: str,
        company_name: str,
        ticker: str | None,
        query: str,
        workflow: str,
        payload: dict,
    ) -> dict:
        encoded = json.dumps(payload, separators=(",", ":"))

        if len(encoded.encode()) > MAX_REPORT_BYTES:
            raise LibraryError("Report is too large to save", 413)

        with self._connect() as conn:
            count = conn.execute(
                "SELECT COUNT(*) FROM saved_reports WHERE user_id = ?", (user_id,)
            ).fetchone()[0]

            if count >= MAX_REPORTS_PER_USER:
                raise LibraryError(
                    f"Saved report limit reached ({MAX_REPORTS_PER_USER}). Delete some reports first.",
                    409,
                )

            report_id = uuid.uuid4().hex
            created_at = int(time.time() * 1000)

            conn.execute(
                "INSERT INTO saved_reports "
                "(id, user_id, title, company_name, ticker, query, workflow, payload, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (report_id, user_id, title, company_name, ticker, query, workflow, encoded, created_at),
            )

        logger.info("Report saved | UserId=%s | ReportId=%s", user_id, report_id)

        return {
            "id": report_id,
            "title": title,
            "company_name": company_name,
            "ticker": ticker,
            "query": query,
            "workflow": workflow,
            "created_at": created_at,
        }

    def rename_report(self, user_id: str, report_id: str, title: str) -> None:
        with self._connect() as conn:
            cursor = conn.execute(
                "UPDATE saved_reports SET title = ? WHERE id = ? AND user_id = ?",
                (title, report_id, user_id),
            )

        if cursor.rowcount == 0:
            raise LibraryError("Report not found", 404)

    def delete_report(self, user_id: str, report_id: str) -> None:
        with self._connect() as conn:
            cursor = conn.execute(
                "DELETE FROM saved_reports WHERE id = ? AND user_id = ?",
                (report_id, user_id),
            )

        if cursor.rowcount == 0:
            raise LibraryError("Report not found", 404)

    # ----------------------------------
    # Watchlist
    # ----------------------------------

    def list_watchlist(self, user_id: str) -> list[dict]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT ticker, company_name, exchange, added_at FROM watchlist "
                "WHERE user_id = ? ORDER BY added_at DESC",
                (user_id,),
            ).fetchall()

        return [dict(row) for row in rows]

    def add_to_watchlist(
        self,
        user_id: str,
        ticker: str,
        company_name: str | None,
        exchange: str | None,
    ) -> dict:
        ticker = ticker.strip().upper()

        with self._connect() as conn:
            exists = conn.execute(
                "SELECT ticker, company_name, exchange, added_at FROM watchlist "
                "WHERE user_id = ? AND ticker = ?",
                (user_id, ticker),
            ).fetchone()

            if exists:
                return dict(exists)

            count = conn.execute(
                "SELECT COUNT(*) FROM watchlist WHERE user_id = ?", (user_id,)
            ).fetchone()[0]

            if count >= MAX_WATCHLIST_PER_USER:
                raise LibraryError(
                    f"Watchlist limit reached ({MAX_WATCHLIST_PER_USER} stocks).", 409
                )

            added_at = int(time.time() * 1000)

            conn.execute(
                "INSERT INTO watchlist (user_id, ticker, company_name, exchange, added_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (user_id, ticker, company_name, exchange, added_at),
            )

        return {
            "ticker": ticker,
            "company_name": company_name,
            "exchange": exchange,
            "added_at": added_at,
        }

    def remove_from_watchlist(self, user_id: str, ticker: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "DELETE FROM watchlist WHERE user_id = ? AND ticker = ?",
                (user_id, ticker.strip().upper()),
            )


library_service = LibraryService()


class PortfolioService(LibraryService):
    """Holdings: one position per ticker per user (quantity + average cost)."""

    _FIELDS = "id, ticker, company_name, exchange, currency, quantity, average_cost, created_at, updated_at"

    def list_holdings(self, user_id: str) -> list[dict]:
        with self._connect() as conn:
            rows = conn.execute(
                f"SELECT {self._FIELDS} FROM portfolio_holdings WHERE user_id = ? ORDER BY created_at",
                (user_id,),
            ).fetchall()
        return [dict(row) for row in rows]

    def add_holding(
        self,
        user_id: str,
        ticker: str,
        company_name: str | None,
        exchange: str | None,
        currency: str | None,
        quantity: float,
        average_cost: float,
    ) -> dict:
        ticker = ticker.strip().upper()
        now = int(time.time() * 1000)

        with self._connect() as conn:
            exists = conn.execute(
                "SELECT 1 FROM portfolio_holdings WHERE user_id = ? AND ticker = ?",
                (user_id, ticker),
            ).fetchone()

            if exists:
                raise LibraryError(f"{ticker} is already in your portfolio. Edit the existing position instead.", 409)

            count = conn.execute(
                "SELECT COUNT(*) FROM portfolio_holdings WHERE user_id = ?", (user_id,)
            ).fetchone()[0]

            if count >= MAX_HOLDINGS_PER_USER:
                raise LibraryError(f"Portfolio limit reached ({MAX_HOLDINGS_PER_USER} holdings).", 409)

            holding_id = uuid.uuid4().hex
            conn.execute(
                "INSERT INTO portfolio_holdings "
                "(id, user_id, ticker, company_name, exchange, currency, quantity, average_cost, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (holding_id, user_id, ticker, company_name, exchange, currency, quantity, average_cost, now, now),
            )

        return {
            "id": holding_id,
            "ticker": ticker,
            "company_name": company_name,
            "exchange": exchange,
            "currency": currency,
            "quantity": quantity,
            "average_cost": average_cost,
            "created_at": now,
            "updated_at": now,
        }

    def update_holding(self, user_id: str, holding_id: str, quantity: float, average_cost: float) -> None:
        with self._connect() as conn:
            cursor = conn.execute(
                "UPDATE portfolio_holdings SET quantity = ?, average_cost = ?, updated_at = ? "
                "WHERE id = ? AND user_id = ?",
                (quantity, average_cost, int(time.time() * 1000), holding_id, user_id),
            )
        if cursor.rowcount == 0:
            raise LibraryError("Holding not found", 404)

    def delete_holding(self, user_id: str, holding_id: str) -> None:
        with self._connect() as conn:
            cursor = conn.execute(
                "DELETE FROM portfolio_holdings WHERE id = ? AND user_id = ?",
                (holding_id, user_id),
            )
        if cursor.rowcount == 0:
            raise LibraryError("Holding not found", 404)


portfolio_service = PortfolioService()
