from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import Settings
from .database import seed
from .database.relate_client import GraphError, RelateClient
from .routes.api import router

log = logging.getLogger("memoryleak")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.load()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        db = RelateClient(settings.db_path)
        db.open()
        app.state.db = db
        if settings.auto_seed and seed.is_empty(db):
            log.info("Empty graph: loading synthetic seed data")
            seed.seed(db)
        log.info("Relate %s open at %s: %s", db.version(), db.path, db.counts())
        try:
            yield
        finally:
            db.close()

    app = FastAPI(title="MemoryLeak API", version="1.0.0", lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=list(settings.cors_origins),
                       allow_methods=["*"], allow_headers=["*"])

    @app.exception_handler(GraphError)
    async def graph_error(_: Request, exc: GraphError):
        return JSONResponse(status_code=503, content={"detail": f"Graph database error: {exc}"})

    app.include_router(router)
    return app


app = create_app()
