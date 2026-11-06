import json
from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import JSON, Boolean, Column, DateTime, ForeignKey, Integer, LargeBinary, String, Text
from sqlalchemy.orm import DeclarativeBase, relationship

TZ_DT = lambda: DateTime(timezone=True)  # noqa: E731


class Base(DeclarativeBase):
    pass


def now() -> datetime:
    return datetime.now(UTC)


def _bool(v) -> bool:
    # Legacy rows may hold a datetime (truthy) or None; new rows hold bool.
    if isinstance(v, bool):
        return v
    if v is None:
        return False
    return True


class Project(Base):
    __tablename__ = "projects"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid4()))
    name = Column(String(255), nullable=False)
    description = Column(Text, default="")
    color = Column(String(16), default="#7c6cf0")
    created_at = Column(DateTime(timezone=True), default=now)
    updated_at = Column(DateTime(timezone=True), default=now, onupdate=now)

    nodes = relationship("Node", back_populates="project", cascade="all, delete-orphan")
    edges = relationship("Edge", back_populates="project", cascade="all, delete-orphan")
    memories = relationship("Memory", back_populates="project", cascade="all, delete-orphan")
    messages = relationship("ChatMessage", back_populates="project", cascade="all, delete-orphan")
    reminders = relationship("Reminder", back_populates="project", cascade="all, delete-orphan")


class Setting(Base):
    __tablename__ = "settings"

    key = Column(String(100), primary_key=True)
    value = Column(Text, default="")


class Node(Base):
    __tablename__ = "nodes"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid4()))
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_id = Column(String(36), ForeignKey("nodes.id", ondelete="SET NULL"), nullable=True, index=True)

    title = Column(String(500), nullable=False)
    node_type = Column(String(40), nullable=False, default="Task")
    status = Column(String(20), nullable=False, default="todo")
    description = Column(Text, default="")

    x = Column(Integer, default=0)
    y = Column(Integer, default=0)

    meta = Column(JSON, default=dict)

    created_at = Column(DateTime(timezone=True), default=now)
    updated_at = Column(DateTime(timezone=True), default=now, onupdate=now)

    project = relationship("Project", back_populates="nodes")
    edges_out = relationship("Edge", foreign_keys="Edge.source_id", back_populates="source", cascade="all, delete-orphan")
    edges_in = relationship("Edge", foreign_keys="Edge.target_id", back_populates="target", cascade="all, delete-orphan")
    attachments = relationship("Attachment", back_populates="node", cascade="all, delete-orphan")


class Edge(Base):
    __tablename__ = "edges"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid4()))
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    source_id = Column(String(36), ForeignKey("nodes.id", ondelete="CASCADE"), nullable=False, index=True)
    target_id = Column(String(36), ForeignKey("nodes.id", ondelete="CASCADE"), nullable=False, index=True)
    relation = Column(String(30), nullable=False, default="depends_on")
    label = Column(String(200), default="")

    created_at = Column(DateTime(timezone=True), default=now)

    project = relationship("Project", back_populates="edges")
    source = relationship("Node", foreign_keys=[source_id], back_populates="edges_out")
    target = relationship("Node", foreign_keys=[target_id], back_populates="edges_in")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid4()))
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    node_id = Column(String(36), ForeignKey("nodes.id", ondelete="CASCADE"), nullable=True, index=True)
    role = Column(String(20), nullable=False)
    content = Column(Text, nullable=False)
    agent = Column(String(40), default="")
    created_at = Column(DateTime(timezone=True), default=now)

    project = relationship("Project", back_populates="messages")


class Memory(Base):
    __tablename__ = "memories"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid4()))
    scope = Column(String(20), nullable=False, default="project")
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True)
    node_id = Column(String(36), ForeignKey("nodes.id", ondelete="CASCADE"), nullable=True, index=True)
    kind = Column(String(40), default="note")
    content = Column(Text, nullable=False)
    embedding = Column(LargeBinary, nullable=True)
    created_at = Column(DateTime(timezone=True), default=now)

    project = relationship("Project", back_populates="memories")


class Approval(Base):
    __tablename__ = "approvals"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid4()))
    kind = Column(String(40), nullable=False)
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True)
    node_id = Column(String(36), ForeignKey("nodes.id", ondelete="CASCADE"), nullable=True, index=True)
    title = Column(String(500), nullable=False)
    description = Column(Text, default="")
    payload = Column(JSON, default=dict)
    preview = Column(JSON, default=dict)
    status = Column(String(20), nullable=False, default="pending")
    result = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), default=now)
    decided_at = Column(DateTime(timezone=True), nullable=True)

    project = relationship("Project")


class Reminder(Base):
    __tablename__ = "reminders"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid4()))
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    node_id = Column(String(36), ForeignKey("nodes.id", ondelete="CASCADE"), nullable=True, index=True)

    title = Column(String(500), nullable=False)
    message = Column(Text, default="")
    remind_at = Column(DateTime(timezone=True), nullable=False)
    recurrence = Column(String(20), default="none")
    is_active = Column(Boolean, default=True, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), default=now)

    project = relationship("Project")
    node = relationship("Node")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid4()))
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True)
    node_id = Column(String(36), ForeignKey("nodes.id", ondelete="CASCADE"), nullable=True, index=True)

    category = Column(String(30), nullable=False, default="general")
    title = Column(String(500), nullable=False)
    body = Column(Text, default="")
    url = Column(String(1000), nullable=True)
    icon = Column(String(200), nullable=True)
    tag = Column(String(100), nullable=True)
    payload = Column(JSON, default=dict)

    is_read = Column(Boolean, default=False, nullable=False)
    read_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=now)

    project = relationship("Project")


class Attachment(Base):
    __tablename__ = "attachments"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid4()))
    node_id = Column(String(36), ForeignKey("nodes.id", ondelete="CASCADE"), nullable=False, index=True)
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)

    filename = Column(String(500), nullable=False)
    stored_name = Column(String(500), nullable=False)
    mime_type = Column(String(200), default="application/octet-stream")
    size_bytes = Column(Integer, default=0)
    kind = Column(String(20), default="file")
    url = Column(String(2000), nullable=True)

    created_at = Column(DateTime(timezone=True), default=now)

    node = relationship("Node")
    project = relationship("Project")


class NodeSerializer:
    @staticmethod
    def dump(node: "Node", effective_status: str | None = None) -> dict:
        meta = dict(node.meta or {})
        task = meta.get("task")
        is_actionable = bool(
            isinstance(task, dict)
            and str(task.get("objective") or "").strip()
            and bool(task.get("completion_criteria"))
        )
        return {
            "id": node.id,
            "project_id": node.project_id,
            "parent_id": node.parent_id,
            "title": node.title,
            "node_type": node.node_type,
            "status": node.status,
            "effective_status": effective_status or node.status,
            "description": node.description,
            "x": node.x,
            "y": node.y,
            "meta": meta,
            "is_actionable": is_actionable,
            "created_at": node.created_at.isoformat() if node.created_at else None,
            "updated_at": node.updated_at.isoformat() if node.updated_at else None,
        }

    @staticmethod
    def edge(edge: "Edge") -> dict:
        return {
            "id": edge.id,
            "project_id": edge.project_id,
            "source_id": edge.source_id,
            "target_id": edge.target_id,
            "relation": edge.relation,
            "label": edge.label,
            "created_at": edge.created_at.isoformat() if edge.created_at else None,
        }

    @staticmethod
    def memory(mem: "Memory") -> dict:
        return {
            "id": mem.id,
            "scope": mem.scope,
            "project_id": mem.project_id,
            "node_id": mem.node_id,
            "kind": mem.kind,
            "content": mem.content,
            "created_at": mem.created_at.isoformat() if mem.created_at else None,
        }

    @staticmethod
    def chat(msg: "ChatMessage") -> dict:
        return {
            "id": msg.id,
            "project_id": msg.project_id,
            "node_id": msg.node_id,
            "role": msg.role,
            "content": msg.content,
            "agent": msg.agent,
            "created_at": msg.created_at.isoformat() if msg.created_at else None,
        }

    @staticmethod
    def approval(a: "Approval") -> dict:
        return {
            "id": a.id,
            "kind": a.kind,
            "project_id": a.project_id,
            "node_id": a.node_id,
            "title": a.title,
            "description": a.description,
            "preview": a.preview or {},
            "status": a.status,
            "result": a.result,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "decided_at": a.decided_at.isoformat() if a.decided_at else None,
        }

    @staticmethod
    def reminder(r: "Reminder") -> dict:
        return {
            "id": r.id,
            "project_id": r.project_id,
            "node_id": r.node_id,
            "title": r.title,
            "message": r.message,
            "remind_at": r.remind_at.isoformat() if r.remind_at else None,
            "recurrence": r.recurrence,
            "is_active": _bool(r.is_active),
            "completed_at": r.completed_at.isoformat() if r.completed_at else None,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }

    @staticmethod
    def notification(n: "Notification") -> dict:
        return {
            "id": n.id,
            "project_id": n.project_id,
            "node_id": n.node_id,
            "category": n.category,
            "title": n.title,
            "body": n.body,
            "url": n.url,
            "icon": n.icon,
            "tag": n.tag,
            "payload": n.payload or {},
            "is_read": _bool(n.is_read),
            "read_at": n.read_at.isoformat() if n.read_at else None,
            "created_at": n.created_at.isoformat() if n.created_at else None,
        }

    @staticmethod
    def attachment(a: "Attachment") -> dict:
        return {
            "id": a.id,
            "node_id": a.node_id,
            "project_id": a.project_id,
            "filename": a.filename,
            "stored_name": a.stored_name,
            "mime_type": a.mime_type,
            "size_bytes": a.size_bytes,
            "kind": a.kind,
            "url": a.url,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }


def node_to_json(node: Node) -> str:
    return json.dumps(NodeSerializer.dump(node), default=str)
