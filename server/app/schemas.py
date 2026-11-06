from typing import Any, Optional

from pydantic import BaseModel, Field

NODE_TYPES = [
    "Task", "Project", "Goal", "Milestone", "Idea", "Research", "Question",
    "Decision", "Resource", "Image", "Document", "Code", "Website",
    "GitHub Repo", "Checklist", "Risk", "Bug", "Feature", "Prompt",
    "Agent", "AI Dump", "Requirement",
    "Flashcard", "StudyGuide", "RevisionTask", "WeakArea", "SourceMaterial",
    "Concept", "PracticeQuestion", "Topic",
]

STATUSES = ["todo", "in_progress", "done", "review", "blocked"]

RELATIONS = ["depends_on", "blocks", "relates_to", "contains"]


# ---------- Projects ----------
class ProjectCreate(BaseModel):
    name: str
    description: str = ""


class ProjectPatch(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None


class ProjectOut(BaseModel):
    id: str
    name: str
    description: str
    color: str
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    node_count: int = 0
    done_count: int = 0
    progress: float = 0.0


# ---------- Nodes ----------
class NodeCreate(BaseModel):
    title: str
    node_type: str = "Task"
    description: str = ""
    status: str = "todo"
    x: float = 0
    y: float = 0
    parent_id: Optional[str] = None
    meta: dict[str, Any] = Field(default_factory=dict)


class NodeOut(BaseModel):
    id: str
    project_id: str
    parent_id: Optional[str] = None
    title: str
    node_type: str
    status: str
    effective_status: str = "todo"
    description: str = ""
    x: float = 0
    y: float = 0
    meta: dict[str, Any] = Field(default_factory=dict)
    is_actionable: bool = False
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class NodePatch(BaseModel):
    title: Optional[str] = None
    node_type: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None
    x: Optional[float] = None
    y: Optional[float] = None
    parent_id: Optional[str] = None
    meta: Optional[dict[str, Any]] = None


# ---------- Edges ----------
class EdgeCreate(BaseModel):
    source_id: str
    target_id: str
    relation: str = "depends_on"
    label: str = ""


# ---------- Chat ----------
class ChatRequest(BaseModel):
    message: str
    history: list[dict[str, str]] = Field(default_factory=list)


class ChatResponse(BaseModel):
    reply: str
    agent: str
    provider: str
    model: str
    message_id: Optional[str] = None


# ---------- Brain dump ----------
class Answer(BaseModel):
    question: str
    answer: str


class BrainDumpRequest(BaseModel):
    project_id: str
    text: str
    answers: list[Answer] = Field(default_factory=list)


class ClarifyRequest(BaseModel):
    project_id: str
    text: str


class ClarifyQuestion(BaseModel):
    text: str
    options: list[str] = Field(default_factory=list)


class ClarifyResponse(BaseModel):
    questions: list[ClarifyQuestion] = Field(default_factory=list)


class BrainDumpResponse(BaseModel):
    summary: str
    created_nodes: int
    created_edges: int
    sections: dict[str, list[int]] = Field(default_factory=dict)
    next_action_title: str = ""
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)


# ---------- Expand ----------
class ExpandResponse(BaseModel):
    created_nodes: int
    created_edges: int
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)


# ---------- Autonomous AI dump ----------
class NodeDumpRequest(BaseModel):
    text: str = ""


class NodeDumpResponse(BaseModel):
    summary: str = ""
    created_nodes: int
    created_edges: int
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)


# ---------- Export / import ----------
class ProjectExport(BaseModel):
    version: str = "1"
    project: dict[str, Any]
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)
    memories: list[dict[str, Any]] = Field(default_factory=list)
    messages: list[dict[str, Any]] = Field(default_factory=list)


# ---------- Memories ----------
class MemoryCreate(BaseModel):
    scope: str = "project"  # global | project | node
    project_id: Optional[str] = None
    node_id: Optional[str] = None
    kind: str = "note"
    content: str


class MemoryOut(MemoryCreate):
    id: str
    created_at: Optional[str] = None


# ---------- Search ----------
class SearchResponse(BaseModel):
    projects: list[dict[str, Any]] = Field(default_factory=list)
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    tasks: list[dict[str, Any]] = Field(default_factory=list)
    memories: list[dict[str, Any]] = Field(default_factory=list)
    messages: list[dict[str, Any]] = Field(default_factory=list)
    attachments: list[dict[str, Any]] = Field(default_factory=list)


# ---------- Dashboard ----------
class DashboardOut(BaseModel):
    project_id: str
    progress: float
    total: int
    done: int
    goals: list[dict[str, Any]] = Field(default_factory=list)
    blocked: list[dict[str, Any]] = Field(default_factory=list)
    ready: list[dict[str, Any]] = Field(default_factory=list)
    in_progress: list[dict[str, Any]] = Field(default_factory=list)
    upcoming: list[dict[str, Any]] = Field(default_factory=list)
    milestones: list[dict[str, Any]] = Field(default_factory=list)
    decisions: list[dict[str, Any]] = Field(default_factory=list)
    by_type: dict[str, int] = Field(default_factory=dict)
    suggestions: list[str] = Field(default_factory=list)
    next_action: Optional[dict[str, Any]] = None
    recent_completed: list[dict[str, Any]] = Field(default_factory=list)


# ---------- Agent ----------
class AgentRunRequest(BaseModel):
    instruction: str = ""


class NodeActionRequest(BaseModel):
    action: str


class AgentRunResponse(BaseModel):
    reply: str
    agent: str
    provider: str
    model: str


# ---------- Agent interface ----------
class AgentOut(BaseModel):
    name: str
    description: str
    capabilities: list[str] = Field(default_factory=list)
    input_schema: dict[str, Any] = Field(default_factory=dict)
    output_schema: Optional[dict[str, Any]] = None


class AgentExecuteRequest(BaseModel):
    context: str = ""
    input: Any = ""


class AgentExecuteResponse(BaseModel):
    agent: str
    reply: str = ""
    structured: Optional[dict[str, Any]] = None
    provider: str = ""
    model: str = ""


# ---------- Coding agent adapter ----------
class CodingTaskRequest(BaseModel):
    task: str = ""
    task_context: str = ""
    project_context: str = ""
    requirements: list[str] = Field(default_factory=list)
    dependencies: list[str] = Field(default_factory=list)
    relevant_files: list[str] = Field(default_factory=list)
    acceptance_criteria: list[str] = Field(default_factory=list)


class CodingTaskResultOut(BaseModel):
    provider: str
    status: str  # done | error | prompt_ready
    summary: str = ""
    output: str = ""
    prompt: str = ""
    files_changed: list[str] = Field(default_factory=list)
    error: str = ""


# ---------- Approval workflow ----------
class ApprovalCreate(BaseModel):
    kind: str
    project_id: Optional[str] = None
    node_id: Optional[str] = None
    payload: dict[str, Any] = Field(default_factory=dict)


class ApprovalOut(BaseModel):
    id: str
    kind: str
    project_id: Optional[str] = None
    node_id: Optional[str] = None
    title: str
    description: str = ""
    preview: dict[str, Any] = Field(default_factory=dict)
    status: str
    result: Optional[dict[str, Any]] = None
    created_at: Optional[str] = None
    decided_at: Optional[str] = None


class ApprovalApproveResponse(BaseModel):
    approval: ApprovalOut
    result: dict[str, Any] = Field(default_factory=dict)


# ---------- Reminders (PROMPT 25) ----------
RECURRENCE_OPTIONS = ["none", "daily", "weekly", "monthly", "yearly"]


class ReminderCreate(BaseModel):
    project_id: str
    node_id: Optional[str] = None
    title: str
    message: str = ""
    remind_at: str  # ISO datetime string
    recurrence: str = "none"


class ReminderPatch(BaseModel):
    title: Optional[str] = None
    message: Optional[str] = None
    remind_at: Optional[str] = None
    recurrence: Optional[str] = None
    is_active: Optional[bool] = None


class ReminderOut(BaseModel):
    id: str
    project_id: str
    node_id: Optional[str] = None
    title: str
    message: str
    remind_at: Optional[str] = None
    recurrence: str
    is_active: bool
    completed_at: Optional[str] = None
    created_at: Optional[str] = None


# ---------- Notifications (PROMPT 26) ----------
NOTIFICATION_CATEGORIES = ["reminder", "approval", "task", "general"]


class NotificationCreate(BaseModel):
    project_id: Optional[str] = None
    node_id: Optional[str] = None
    category: str = "general"
    title: str
    body: str = ""
    url: Optional[str] = None
    icon: Optional[str] = None
    tag: Optional[str] = None
    payload: dict[str, Any] = Field(default_factory=dict)


class NotificationOut(BaseModel):
    id: str
    project_id: Optional[str] = None
    node_id: Optional[str] = None
    category: str
    title: str
    body: str
    url: Optional[str] = None
    icon: Optional[str] = None
    tag: Optional[str] = None
    payload: dict[str, Any] = Field(default_factory=dict)
    is_read: bool
    read_at: Optional[str] = None
    created_at: Optional[str] = None


class NotificationSendRequest(BaseModel):
    """Send a notification through the provider pipeline."""

    project_id: Optional[str] = None
    node_id: Optional[str] = None
    category: str = "general"
    title: str
    body: str = ""
    url: Optional[str] = None
    icon: Optional[str] = None
    tag: Optional[str] = None
    providers: list[str] = Field(default_factory=lambda: ["browser"])
    payload: dict[str, Any] = Field(default_factory=dict)


class NotificationProviderOut(BaseModel):
    name: str
    available: bool


# ---------- Study project (PROMPT 27) ----------
STUDY_SECTIONS = ["topics", "concepts", "study_guide", "questions", "flashcards", "revision_tasks", "weak_areas"]


class StudyGenerateRequest(BaseModel):
    project_id: str
    source_node_ids: list[str] = Field(default_factory=list)
    text: str = ""
    generate: list[str] = Field(default_factory=lambda: ["topics", "concepts", "study_guide", "questions", "flashcards", "revision_tasks", "weak_areas"])


class StudyGenerateResponse(BaseModel):
    summary: str
    created_nodes: int
    created_edges: int
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)
    generated_sections: dict[str, int] = Field(default_factory=dict)


class FlashcardReviewRequest(BaseModel):
    quality: int = 3  # 0-5 quality rating (SM-2 algorithm)
    time_spent_seconds: int = 0


class StudyProgressOut(BaseModel):
    project_id: str
    total_flashcards: int = 0
    reviewed_flashcards: int = 0
    mastered_flashcards: int = 0
    total_questions: int = 0
    weak_areas_count: int = 0
    study_guides_count: int = 0
    revision_tasks_count: int = 0
    source_materials_count: int = 0
    mastery_percentage: float = 0.0


# ---------- Study Plan (PROMPT 28) ----------
KNOWLEDGE_LEVELS = ["beginner", "intermediate", "advanced"]


class StudyPlanRequest(BaseModel):
    project_id: str
    exam_date: str  # ISO date string YYYY-MM-DD
    available_hours_per_day: float = 2.0
    source_node_ids: list[str] = Field(default_factory=list)
    text: str = ""
    current_knowledge: str = "beginner"  # beginner | intermediate | advanced
    subjects: list[str] = Field(default_factory=list)  # optional subject override


class StudyPlanScheduleItem(BaseModel):
    subject: str
    topic: str
    activity: str  # learn | practice | revision
    hours: float
    description: str = ""


class StudyPlanScheduleDay(BaseModel):
    day: int
    date: str
    items: list[StudyPlanScheduleItem] = Field(default_factory=list)


class StudyPlanResponse(BaseModel):
    summary: str
    exam_date: str
    days_until_exam: int
    total_study_hours: float
    created_nodes: int
    created_edges: int
    created_reminders: int
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)
    schedule: list[StudyPlanScheduleDay] = Field(default_factory=list)


# ---------- Attachments (PROMPT 29) ----------
ATTACHMENT_KINDS = ["file", "image", "pdf", "text", "link"]


class AttachmentOut(BaseModel):
    id: str
    node_id: str
    project_id: str
    filename: str
    stored_name: str
    mime_type: str
    size_bytes: int
    kind: str
    url: Optional[str] = None
    created_at: Optional[str] = None


class LinkAttachmentCreate(BaseModel):
    node_id: str
    project_id: str
    url: str
    title: str = ""
