from sqlalchemy import Integer, cast, func
from sqlalchemy.orm import Session

from app import models

DONE = {"done"}
NOT_DONE = {"todo", "in_progress", "review"}

# Single rounding rule for progress (WP4/WP6)
PROGRESS_DECIMALS = 3


def blocked_node_ids(db: Session, project_id: str) -> set[str]:
    """Bulk-compute blocked nodes from one Edge query (no per-node lazy loads)."""
    edges = db.query(models.Edge).filter(models.Edge.project_id == project_id, models.Edge.relation == "depends_on").all()
    status = {n.id: n.status for n in db.query(models.Node).filter(models.Node.project_id == project_id).all()}
    blocked: set[str] = set()
    for e in edges:
        if e.source_id == e.target_id:
            continue
        src_status = status.get(e.source_id)
        tgt_status = status.get(e.target_id)
        if src_status in NOT_DONE and tgt_status in NOT_DONE:
            blocked.add(e.target_id)
    return blocked


def dependencies_of(db: Session, node_id: str) -> dict:
    node = db.get(models.Node, node_id)
    if not node:
        return {"depends_on": [], "blocks": []}
    dep_ids = {e.source_id for e in db.query(models.Edge).filter(models.Edge.target_id == node_id, models.Edge.relation == "depends_on").all()}
    dep_nodes = [db.get(models.Node, nid) for nid in dep_ids]
    dep_nodes = [n for n in dep_nodes if n]
    blocked_edges = db.query(models.Edge).filter(models.Edge.source_id == node_id, models.Edge.relation == "depends_on").all()
    blockers = [db.get(models.Node, e.target_id) for e in blocked_edges]
    blockers = [t for t in blockers if t]
    return {"depends_on": dep_nodes, "blocks": blockers}


def is_blocked(db: Session, node: models.Node) -> bool:
    if node.status in NOT_DONE:
        for e in node.edges_in:
            if e.relation == "depends_on" and e.source:
                s = e.source
                if s.id == node.id:
                    continue
                if s.status in NOT_DONE:
                    return True
    return False


def compute_progress(db: Session, project_id: str) -> float:
    total, done = (
        db.query(func.count(models.Node.id), func.sum(cast(models.Node.status == "done", Integer)))
        .filter(models.Node.project_id == project_id)
        .one()
    )
    if not total:
        return 0.0
    return round((done or 0) / total, PROGRESS_DECIMALS)


def effective_status(db: Session, node: models.Node) -> str:
    if is_blocked(db, node):
        return "blocked"
    return node.status


def project_stats(db: Session, project_id: str) -> dict[str, int]:
    rows = (
        db.query(models.Node.node_type, func.count(models.Node.id))
        .filter(models.Node.project_id == project_id)
        .group_by(models.Node.node_type)
        .all()
    )
    return {t: c for t, c in rows}


def find_next_action(db: Session, project_id: str):
    nodes = db.query(models.Node).filter(
        models.Node.project_id == project_id, models.Node.status == "todo"
    ).all()
    blocked = blocked_node_ids(db, project_id)
    ready = [n for n in nodes if n.id not in blocked]
    ready.sort(key=lambda n: (n.meta or {}).get("time_hours", 999))
    return ready[0] if ready else None
