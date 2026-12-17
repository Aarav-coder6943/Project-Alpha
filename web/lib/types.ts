export interface AgentInfo {
  name: string;
  description: string;
  capabilities: string[];
  input_schema: Record<string, unknown>;
  output_schema?: Record<string, unknown> | null;
}

export interface CodingTaskResult {
  provider: string;
  status: string; // done | error | prompt_ready
  summary: string;
  output: string;
  prompt: string;
  files_changed: string[];
  error: string;
}

export interface Approval {
  id: string;
  kind: string; // coding | cleanup_orphans | delete_node
  project_id?: string | null;
  node_id?: string | null;
  title: string;
  description: string;
  preview: Record<string, unknown>;
  status: string; // pending | rejected | executed | failed
  result?: Record<string, unknown> | null;
  created_at?: string | null;
  decided_at?: string | null;
}

export interface ApprovalApproveResponse {
  approval: Approval;
  result: Record<string, unknown>;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  color: string;
  created_at?: string;
  updated_at?: string;
  node_count: number;
  done_count: number;
  progress: number;
}

export interface TaskDetail {
  objective: string;
  required_context?: string;
  inputs?: string[];
  expected_output: string;
  completion_criteria: string[];
  recommended_agent?: string;
}

export interface ProjectAlphaNodeMeta {
  difficulty?: string;
  time_hours?: number;
  cost_usd?: number;
  risk?: string;
  confidence?: number;
  agent?: string;
  prompt?: string;
  files?: string[];
  images?: string[];
  links?: string[];
  notes?: string;
  task?: TaskDetail;
  [key: string]: unknown;
}

export interface ProjectAlphaNode {
  id: string;
  project_id: string;
  parent_id?: string | null;
  title: string;
  node_type: string;
  status: string;
  effective_status: string;
  description: string;
  x: number;
  y: number;
  meta: ProjectAlphaNodeMeta;
  is_actionable?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ProjectAlphaEdge {
  id: string;
  project_id: string;
  source_id: string;
  target_id: string;
  relation: string;
  label: string;
}

export interface GraphData {
  nodes: ProjectAlphaNode[];
  edges: ProjectAlphaEdge[];
}

export interface ChatMessage {
  id: string;
  project_id: string;
  node_id?: string | null;
  role: string;
  content: string;
  agent: string;
  created_at?: string;
}

export interface ChatResponse {
  reply: string;
  agent: string;
  provider: string;
  model: string;
  message_id?: string;
}

export interface BrainDumpResponse {
  summary: string;
  created_nodes: number;
  created_edges: number;
  sections?: Record<string, number[]>;
  next_action_title?: string;
  nodes?: ProjectAlphaNode[];
  edges?: ProjectAlphaEdge[];
}

export interface ClarifyQuestion {
  text: string;
  options?: string[];
}

export interface ClarifyResponse {
  questions: ClarifyQuestion[];
}

export interface BrainDumpAnswer {
  question: string;
  answer: string;
}

export interface Memory {
  id: string;
  scope: string;
  project_id?: string | null;
  node_id?: string | null;
  kind: string;
  content: string;
  created_at?: string;
}

export interface SearchResults {
  projects: Project[];
  nodes: ProjectAlphaNode[];
  tasks: ProjectAlphaNode[];
  memories: Memory[];
  messages: ChatMessage[];
  attachments: Attachment[];
}

export interface DashboardData {
  project_id: string;
  progress: number;
  total: number;
  done: number;
  goals: ProjectAlphaNode[];
  blocked: ProjectAlphaNode[];
  ready: ProjectAlphaNode[];
  in_progress: ProjectAlphaNode[];
  upcoming: ProjectAlphaNode[];
  milestones: ProjectAlphaNode[];
  decisions: (ProjectAlphaNode | Memory)[];
  by_type: Record<string, number>;
  suggestions: string[];
  next_action?: ProjectAlphaNode | null;
  recent_completed: { id: string; title: string; node_type: string; updated_at?: string }[];
}

export interface NextBestAction {
  node_id: string;
  title: string;
  reason: string;
}

export interface ExpandResponse {
  created_nodes: number;
  created_edges: number;
  nodes: ProjectAlphaNode[];
  edges: ProjectAlphaEdge[];
}

export interface NodeDumpResponse {
  summary: string;
  created_nodes: number;
  created_edges: number;
  nodes: ProjectAlphaNode[];
  edges: ProjectAlphaEdge[];
}

export interface ProjectExport {
  version: string;
  project: Partial<Project>;
  nodes: ProjectAlphaNode[];
  edges: ProjectAlphaEdge[];
  memories: Memory[];
  messages: ChatMessage[];
}

export const NODE_TYPES = [
  "Task", "Project", "Goal", "Milestone", "Idea", "Research", "Question",
  "Decision", "Resource", "Image", "Document", "Code", "Website",
  "GitHub Repo", "Checklist", "Risk", "Bug", "Feature", "Prompt",
  "Agent", "AI Dump", "Requirement",
  "Flashcard", "StudyGuide", "RevisionTask", "WeakArea", "SourceMaterial",
  "Concept", "PracticeQuestion", "Topic",
] as const;

export const STATUSES = ["todo", "in_progress", "done", "review", "blocked"] as const;

export const AGENT_LIST = [
  "research", "coding", "writing", "planning", "testing", "debugging", "design", "documentation",
] as const;

export const TEMPLATES = [
  {
    name: "Startup",
    text: "Launch a startup: validate the idea with 10 customer interviews, build an MVP web app with auth and payments, design the landing page, write a pitch deck, set up analytics and a waitlist.",
  },
  {
    name: "School Project",
    text: "School project on renewable energy: research solar panel efficiency, build a small solar-powered circuit demonstration, create a poster and presentation slides, practice the presentation.",
  },
  {
    name: "Research Paper",
    text: "Write a research paper on edge AI: literature review, define methodology, collect data from benchmark tests, analyze results, draft the paper in LaTeX, submit to a workshop.",
  },
  {
    name: "Game Development",
    text: "Build a 2D platformer game in Godot: design game mechanics, create pixel art sprites and levels, implement physics and player controller, add sound effects and music, publish to itch.io.",
  },
  {
    name: "Mobile App",
    text: "Build a habit tracker mobile app in React Native: onboarding flow, local database with SQLite, streak notifications, dark mode, and App Store + Play Store submission.",
  },
  {
    name: "Website",
    text: "Build a personal portfolio website: design system in Figma, Next.js with Tailwind, dark/light theme, blog section with MDX, SEO and performance optimization, deploy to Vercel.",
  },
  {
    name: "Robot",
    text: "Build a line-following robot: pick chassis and motors, add IR sensors and Arduino, write PID control firmware, 3D print sensor mounts, run track tests and tune parameters.",
  },
  {
    name: "Electronics",
    text: "Design a USB-C power bank: choose 18650 cells and BMS, design the boost converter circuit, make a PCB in KiCad, order boards from JLCPCB, assemble and test output.",
  },
  {
    name: "Business Plan",
    text: "Write a business plan for a coffee shop: market analysis of the local area, financial projections with break-even analysis, operations plan, funding requirements, and pitch summary.",
  },
  {
    name: "Book",
    text: "Write a science fiction novel: develop the world and characters, outline the three-act structure, write 500 words daily, get beta readers, edit and self-publish on Amazon.",
  },
  {
    name: "YouTube Video",
    text: "Create a YouTube video about building a Raspberry Pi media player: script the video, film B-roll of assembly, record voiceover, edit with captions and music, publish with SEO title.",
  },
  {
    name: "Science Exhibition",
    text: "Science exhibition project: a smart greenhouse with soil moisture sensors, automated watering, a dashboard showing sensor data, and an explanatory display board.",
  },
  {
    name: "Hackathon",
    text: "Hackathon project in 48 hours: brainstorm ideas as a team, pick one with a clear demo, scaffold the app quickly, implement the core feature first, prepare the 3-minute demo pitch.",
  },
  {
    name: "Study",
    text: "Create a study project: upload lecture notes, textbook chapters, reference materials, images, and links. The AI will generate topics, key concepts, a structured study guide, practice questions, flashcards for revision, and identify weak areas â€” all linked to your source material.",
  },
];

export const NODE_TYPE_COLORS: Record<string, string> = {
  Task: "#60a5fa",
  Project: "#0ea5e9",
  Goal: "#8b5cf6",
  Milestone: "#e879f9",
  Idea: "#fbbf24",
  Research: "#22d3ee",
  Question: "#fb923c",
  Decision: "#a78bfa",
  Resource: "#f97316",
  Image: "#f472b6",
  Document: "#2dd4bf",
  Code: "#34d399",
  Website: "#3b82f6",
  "GitHub Repo": "#94a3b8",
  Checklist: "#a3e635",
  Risk: "#f87171",
  Bug: "#fb7185",
  Feature: "#4ade80",
  Prompt: "#818cf8",
  Agent: "#facc15",
  "AI Dump": "#c084fc",
  Requirement: "#38bdf8",
  Flashcard: "#f472b6",
  StudyGuide: "#a78bfa",
  RevisionTask: "#34d399",
  WeakArea: "#f87171",
  SourceMaterial: "#fbbf24",
  Concept: "#22d3ee",
  PracticeQuestion: "#60a5fa",
  Topic: "#8b5cf6",
};

export const KNOWLEDGE_STATUSES = ["KNOWN", "UNKNOWN", "ASSUMPTION", "DECISION", "TASK"] as const;

export const KNOWLEDGE_LABELS: Record<string, string> = {
  KNOWN: "Known",
  UNKNOWN: "Unknown",
  ASSUMPTION: "Assumption",
  DECISION: "Decision",
  TASK: "Task",
};

export const KNOWLEDGE_COLORS: Record<string, string> = {
  KNOWN: "#34d399",
  UNKNOWN: "#fbbf24",
  ASSUMPTION: "#60a5fa",
  DECISION: "#a78bfa",
  TASK: "#94a3b8",
};

export const PRIORITIES = ["none", "low", "medium", "high", "critical"] as const;

export const PRIORITY_LABELS: Record<string, string> = {
  none: "No priority",
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};

export const PRIORITY_COLORS: Record<string, string> = {
  none: "#6b6b85",
  low: "#60a5fa",
  medium: "#fbbf24",
  high: "#fb923c",
  critical: "#f87171",
};

export const STATUS_COLORS: Record<string, string> = {
  todo: "#6b6b85",
  in_progress: "#60a5fa",
  done: "#34d399",
  review: "#fbbf24",
  blocked: "#f87171",
};

export const STATUS_LABELS: Record<string, string> = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
  review: "In review",
  blocked: "Blocked",
};

export const AGENT_LABELS: Record<string, string> = {
  research: "Research Agent",
  coding: "Coding Agent",
  writing: "Writing Agent",
  planning: "Planning Agent",
  testing: "Testing Agent",
  debugging: "Debugging Agent",
  design: "Design Agent",
  documentation: "Documentation Agent",
};

// Durable project-memory categories (PROMPT 19)
export const MEMORY_KINDS = [
  "note", "fact", "preference", "decision", "learning",
  "technology", "budget", "requirement", "constraint",
  "rejected_alternative", "discovery",
] as const;

// Voice session state (PROMPT 21)
export interface VoiceSession {
  id: string;
  provider: string;
  status: "idle" | "recording" | "transcribing" | "done" | "error";
  transcript: string;
  confidence: number;
  started_at?: string;
  ended_at?: string;
  error?: string;
}

// Reminders (PROMPT 25)
export interface Reminder {
  id: string;
  project_id: string;
  node_id?: string | null;
  title: string;
  message: string;
  remind_at?: string | null;
  recurrence: string; // none | daily | weekly | monthly | yearly
  is_active: boolean;
  completed_at?: string | null;
  created_at?: string | null;
}

export const RECURRENCE_OPTIONS = ["none", "daily", "weekly", "monthly", "yearly"] as const;

export const RECURRENCE_LABELS: Record<string, string> = {
  none: "Once",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
};

export const RECURRENCE_COLORS: Record<string, string> = {
  none: "#8b8ba3",
  daily: "#34d399",
  weekly: "#60a5fa",
  monthly: "#fbbf24",
  yearly: "#a78bfa",
};

export type VoiceCapabilityLevel = "none" | "record" | "transcribe" | "streaming" | "conversation";

export const MEMORY_KIND_LABELS: Record<string, string> = {
  note: "Note",
  fact: "Fact",
  preference: "Preference",
  decision: "Decision",
  learning: "Learning",
  technology: "Technology",
  budget: "Budget",
  requirement: "Requirement",
  constraint: "Constraint",
  rejected_alternative: "Rejected alt",
  discovery: "Discovery",
};

export const MEMORY_KIND_COLORS: Record<string, string> = {
  note: "#8b8ba3",
  fact: "#34d399",
  preference: "#fbbf24",
  decision: "#a78bfa",
  learning: "#22d3ee",
  technology: "#38bdf8",
  budget: "#f97316",
  requirement: "#4ade80",
  constraint: "#f87171",
  rejected_alternative: "#fb7185",
  discovery: "#c084fc",
};

// Notifications (PROMPT 26)
export interface Notification {
  id: string;
  project_id?: string | null;
  node_id?: string | null;
  category: string; // reminder | approval | task | general
  title: string;
  body: string;
  url?: string | null;
  icon?: string | null;
  tag?: string | null;
  payload: Record<string, unknown>;
  is_read: boolean;
  read_at?: string | null;
  created_at?: string | null;
}

export interface NotificationProvider {
  name: string;
  available: boolean;
}

export const NOTIFICATION_CATEGORIES = ["reminder", "approval", "task", "general"] as const;

export const NOTIFICATION_CATEGORY_LABELS: Record<string, string> = {
  reminder: "Reminder",
  approval: "Approval",
  task: "Task",
  general: "General",
};

export const NOTIFICATION_CATEGORY_COLORS: Record<string, string> = {
  reminder: "#fbbf24",
  approval: "#a78bfa",
  task: "#34d399",
  general: "#8b8ba3",
};

// Study project (PROMPT 27)
export const STUDY_SECTIONS = ["topics", "concepts", "study_guide", "questions", "flashcards", "revision_tasks", "weak_areas"] as const;

export const STUDY_SECTION_LABELS: Record<string, string> = {
  topics: "Topics",
  concepts: "Concepts",
  study_guide: "Study Guide",
  questions: "Questions",
  flashcards: "Flashcards",
  revision_tasks: "Revision Tasks",
  weak_areas: "Weak Areas",
};

export const STUDY_SECTION_COLORS: Record<string, string> = {
  topics: "#8b5cf6",
  concepts: "#22d3ee",
  study_guide: "#a78bfa",
  questions: "#60a5fa",
  flashcards: "#f472b6",
  revision_tasks: "#34d399",
  weak_areas: "#f87171",
};

export interface StudyGenerateRequest {
  project_id: string;
  source_node_ids?: string[];
  text?: string;
  generate?: string[];
}

export interface StudyGenerateResponse {
  summary: string;
  created_nodes: number;
  created_edges: number;
  nodes: ProjectAlphaNode[];
  edges: ProjectAlphaEdge[];
  generated_sections: Record<string, number>;
}

export interface FlashcardReviewResponse {
  node_id: string;
  review_count: number;
  mastery_level: number;
  ease_factor: number;
  interval_days: number;
  next_review: string;
}

export interface StudyProgress {
  project_id: string;
  total_flashcards: number;
  reviewed_flashcards: number;
  mastered_flashcards: number;
  total_questions: number;
  weak_areas_count: number;
  study_guides_count: number;
  revision_tasks_count: number;
  source_materials_count: number;
  mastery_percentage: number;
}

// Study Plan (PROMPT 28)
export const KNOWLEDGE_LEVELS = ["beginner", "intermediate", "advanced"] as const;

export const KNOWLEDGE_LEVEL_LABELS: Record<string, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

export const KNOWLEDGE_LEVEL_COLORS: Record<string, string> = {
  beginner: "#34d399",
  intermediate: "#fbbf24",
  advanced: "#f87171",
};

export interface StudyPlanRequest {
  project_id: string;
  exam_date: string;
  available_hours_per_day?: number;
  source_node_ids?: string[];
  text?: string;
  current_knowledge?: string;
  subjects?: string[];
}

export interface StudyPlanScheduleItem {
  subject: string;
  topic: string;
  activity: "learn" | "practice" | "revision";
  hours: number;
  description: string;
}

export interface StudyPlanScheduleDay {
  day: number;
  date: string;
  items: StudyPlanScheduleItem[];
}

export interface StudyPlanResponse {
  summary: string;
  exam_date: string;
  days_until_exam: number;
  total_study_hours: number;
  created_nodes: number;
  created_edges: number;
  created_reminders: number;
  nodes: ProjectAlphaNode[];
  edges: ProjectAlphaEdge[];
  schedule: StudyPlanScheduleDay[];
}

export interface StudyScheduleEntry {
  reminder_id: string;
  title: string;
  message: string;
  time: string;
  completed: boolean;
}

export interface StudyScheduleResponse {
  project_id: string;
  exam_date: string;
  days_until_exam: number;
  total_study_hours: number;
  nodes_count: number;
  reminders_count: number;
  daily_schedule: Record<string, StudyScheduleEntry[]>;
}

// Attachments (PROMPT 29)
export interface Attachment {
  id: string;
  node_id: string;
  project_id: string;
  filename: string;
  stored_name: string;
  mime_type: string;
  size_bytes: number;
  kind: "file" | "image" | "pdf" | "text" | "link";
  url?: string | null;
  created_at?: string | null;
}

