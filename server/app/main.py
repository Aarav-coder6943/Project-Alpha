import logging
import os
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.database import init_db
from app.routers import ai, agents, approvals, attachments, coding, dashboard, graph, memories, nodes, notifications, projects, reminders, search, settings, study, study_plan
from app.security import require_auth

APP_VERSION = "1.0.0"
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("project-alpha")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    from app.seed import seed_if_empty
    seed_if_empty()
    yield


app = FastAPI(title="Project Alpha API", version=APP_VERSION, lifespan=lifespan)

_s = get_settings()
# WP1: explicit localhost allowlist — never wildcard with credentials.
# Origins are read from settings (CORS_ORIGINS), defaulting to localhost only.
_DEFAULT_ORIGINS = [
    "http://127.0.0.1:3000",
    "http://localhost:3000",
    "http://127.0.0.1:8000",
    "http://localhost:8000",
]
_origins = [o.strip() for o in _s.cors_origins.split(",") if o.strip()] or list(_DEFAULT_ORIGINS)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-API-Token"],
)


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    rid = request.headers.get("X-Request-Id", f"req-{uuid.uuid4().hex[:8]}")
    start = time.time()
    try:
        resp = await call_next(request)
    except Exception:
        logger.exception("Unhandled error request_id=%s %s %s", rid, request.method, request.url.path)
        raise
    resp.headers["X-Request-Id"] = rid
    logger.info("%s %s -> %s (%.0fms) rid=%s", request.method, request.url.path, resp.status_code, (time.time() - start) * 1000, rid)
    return resp


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    logger.exception("500 rid=%s", request.headers.get("X-Request-Id"))
    return JSONResponse(status_code=500, content={"error": "Internal server error"})


_auth = [Depends(require_auth)]

app.include_router(projects.router, prefix="/api/projects", tags=["projects"], dependencies=_auth)
app.include_router(graph.router, prefix="/api/projects", tags=["graph"], dependencies=_auth)
app.include_router(nodes.router, prefix="/api", tags=["nodes"], dependencies=_auth)
app.include_router(ai.router, prefix="/api", tags=["ai"], dependencies=_auth)
app.include_router(memories.router, prefix="/api/memories", tags=["memories"], dependencies=_auth)
app.include_router(agents.router, prefix="/api/agents", tags=["agents"], dependencies=_auth)
app.include_router(coding.router, prefix="/api", tags=["coding"], dependencies=_auth)
app.include_router(approvals.router, prefix="/api/approvals", tags=["approvals"], dependencies=_auth)
app.include_router(dashboard.router, prefix="/api/projects", tags=["dashboard"], dependencies=_auth)
app.include_router(reminders.router, prefix="/api/reminders", tags=["reminders"], dependencies=_auth)
app.include_router(notifications.router, prefix="/api/notifications", tags=["notifications"], dependencies=_auth)
app.include_router(attachments.router, prefix="/api/attachments", tags=["attachments"], dependencies=_auth)
app.include_router(search.router, prefix="/api/search", tags=["search"], dependencies=_auth)
app.include_router(study.router, prefix="/api/study", tags=["study"], dependencies=_auth)
app.include_router(study_plan.router, prefix="/api/study/plan", tags=["study-plan"], dependencies=_auth)
app.include_router(settings.router, prefix="/api/settings", tags=["settings"], dependencies=_auth)


@app.get("/api/health")
def health():
    return {"status": "ok", "version": APP_VERSION}


def _mount_frontend() -> None:
    from fastapi.staticfiles import StaticFiles

    base = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    out_dir = os.path.join(base, "web", "out")
    if os.path.isdir(out_dir):
        app.mount("/", StaticFiles(directory=out_dir, html=True), name="web")


_mount_frontend()
