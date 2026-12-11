"""Thread-safe wrapper around the embedded Relate engine.

A relate Connection belongs to the thread that opened it (calls from other
threads raise ProgrammingError/WrongThread). FastAPI runs sync endpoints on a
thread pool, so every database call is funnelled through ONE dedicated worker
thread that owns the connection. A directory store also allows only one writer
process, so run a single backend process.
"""
from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Callable, Iterable

import relate

from .schema import CONSTRAINT_STATEMENTS


class GraphError(Exception):
    """A Relate failure, translated for the API layer."""

    def __init__(self, message: str, kind: str | None = None):
        super().__init__(message)
        self.kind = kind


Statement = tuple[str, dict[str, Any]]


class RelateClient:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        self._conn: relate.Connection | None = None
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="relate")
        self._closed = False
        self._lock = threading.Lock()

    # -- lifecycle -------------------------------------------------------
    def _connection(self) -> "relate.Connection":
        # Only ever called on the worker thread.
        if self._conn is None:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            self._conn = relate.connect(str(self.path))
        return self._conn

    def _run(self, fn: Callable[["relate.Connection"], Any]) -> Any:
        if self._closed:
            raise GraphError("Database client is closed")

        def task() -> Any:
            return fn(self._connection())

        try:
            return self._executor.submit(task).result()
        except relate.Error as exc:
            raise GraphError(str(exc), getattr(exc, "kind", None)) from exc

    def open(self) -> None:
        """Open the store and ensure uniqueness constraints exist."""
        def init(conn):
            for stmt in CONSTRAINT_STATEMENTS:
                conn.execute(stmt)
        self._run(init)

    def close(self) -> None:
        with self._lock:
            if self._closed:
                return

            def shut():
                if self._conn is not None:
                    self._conn.close()
                    self._conn = None

            try:
                self._executor.submit(shut).result()
            finally:
                self._closed = True
                self._executor.shutdown(wait=True)

    # -- queries ---------------------------------------------------------
    def query(self, cypher: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        """Run a read (or single write) statement; rows come back as plain dicts."""
        def go(conn):
            return [dict(r.data()) for r in conn.execute(cypher, params or {}).fetchall()]
        return self._run(go)

    def write_tx(self, statements: Iterable[Statement]) -> dict[str, int]:
        """Run several statements atomically; roll back everything on error."""
        stmts = list(statements)

        def go(conn):
            totals: dict[str, int] = {}
            conn.autocommit = False
            try:
                for cypher, params in stmts:
                    counters = conn.execute(cypher, params).consume().counters
                    for k, v in counters.items():
                        totals[k] = totals.get(k, 0) + v
                conn.commit()
            except BaseException:
                conn.rollback()
                raise
            finally:
                conn.autocommit = True
            return totals

        return self._run(go)

    # -- introspection ---------------------------------------------------
    def counts(self) -> dict[str, Any]:
        def go(conn):
            nodes = conn.execute("MATCH (n) RETURN count(n) AS c").single()["c"]
            rels = conn.execute("MATCH ()-[r]->() RETURN count(r) AS c").single()["c"]
            return {"nodes": nodes, "relationships": rels}
        return self._run(go)

    @staticmethod
    def version() -> str:
        return getattr(relate, "__version__", "unknown")
