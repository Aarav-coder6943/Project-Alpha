"""Study Plan service (PROMPT 28).

Generates a hierarchical study plan from exam date, available time,
study material, and current knowledge level. Creates a dependency graph
of nodes (Goal → Subject → Topic → Practice → Revision) with
integrated reminders for each study session.
"""

from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app import models
from app.llm.factory import get_provider
from app.services import memory as mem_service


STUDY_PLAN_SCHEMA = {
    "type": "object",
    "title": "StudyPlan",
    "properties": {
        "exam_name": {"type": "string"},
        "subjects": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "weight": {"type": "number"},
                    "topics": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": {"type": "string"},
                                "subtopics": {"type": "array", "items": {"type": "string"}},
                                "difficulty": {"type": "string", "enum": ["easy", "medium", "hard"]},
                                "estimated_hours": {"type": "number"},
                                "practice_needed": {"type": "boolean"},
                                "revision_needed": {"type": "boolean"},
                            },
                            "required": ["name"],
                        },
                    },
                },
                "required": ["name", "weight"],
            },
        },
        "daily_schedule": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "day": {"type": "integer"},
                    "date": {"type": "string"},
                    "items": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "subject": {"type": "string"},
                                "topic": {"type": "string"},
                                "activity": {"type": "string", "enum": ["learn", "practice", "revision"]},
                                "hours": {"type": "number"},
                                "description": {"type": "string"},
                            },
                            "required": ["subject", "topic", "activity", "hours"],
                        },
                    },
                },
                "required": ["day", "date", "items"],
            },
        },
    },
    "required": ["exam_name", "subjects", "daily_schedule"],
}

MAX_SOURCE_CHARS = 6000


def _collect_source_text(db: Session, project_id: str, source_node_ids: list[str]) -> str:
    """Gather text from source material nodes."""
    if source_node_ids:
        nodes = [db.get(models.Node, nid) for nid in source_node_ids]
        nodes = [n for n in nodes if n and n.project_id == project_id]
    else:
        nodes = (
            db.query(models.Node)
            .filter(
                models.Node.project_id == project_id,
                models.Node.node_type.in_(["SourceMaterial", "Document", "Research", "Topic", "Concept"]),
            )
            .order_by(models.Node.created_at)
            .all()
        )

    parts: list[str] = []
    for n in nodes:
        header = f"[SOURCE: {n.title} ({n.node_type})]"
        body = n.description or ""
        meta = n.meta or {}
        if meta.get("notes"):
            body += f"\nNotes: {meta['notes']}"
        parts.append(f"{header}\n{body[:1500]}")

    return "\n\n".join(parts)[:MAX_SOURCE_CHARS]


def generate_study_plan(
    db: Session,
    project_id: str,
    exam_date: str,
    available_hours_per_day: float,
    source_node_ids: list[str],
    text: str,
    current_knowledge: str,
    subjects_override: list[str],
) -> dict:
    """Generate a hierarchical study plan with nodes, edges, and reminders.

    Returns dict with created nodes, edges, reminders, and schedule.
    """
    project = db.get(models.Project, project_id)
    if not project:
        raise ValueError("Project not found")

    provider = get_provider()

    # Parse exam date and calculate time available
    try:
        exam_dt = datetime.strptime(exam_date, "%Y-%m-%d")
    except ValueError:
        raise ValueError("Invalid exam_date format. Use YYYY-MM-DD.")

    now = datetime.utcnow()
    days_until_exam = max(1, (exam_dt - now).days)
    total_hours = days_until_exam * available_hours_per_day

    # Collect source text
    source_text = _collect_source_text(db, project_id, source_node_ids)
    input_text = text.strip()
    if source_text:
        input_text = f"{input_text}\n\n---\n\nSOURCE MATERIAL:\n{source_text}" if input_text else source_text

    if not input_text.strip():
        raise ValueError("Provide study material (text or source nodes) to generate a plan.")

    # Build subjects hint
    subjects_hint = ""
    if subjects_override:
        subjects_hint = f"\nFocus on these subjects: {', '.join(subjects_override)}"

    knowledge_desc = {
        "beginner": "Just starting — needs comprehensive coverage of fundamentals",
        "intermediate": "Has some knowledge — focus on gaps and deeper understanding",
        "advanced": "Strong foundation — focus on advanced topics, edge cases, and practice",
    }.get(current_knowledge, "Unknown level")

    prompt = (
        "You are an expert study planner for Project Alpha, an AI project OS.\n"
        "Generate a comprehensive study plan for an upcoming exam.\n\n"
        "CONSTRAINTS:\n"
        f"- Exam date: {exam_date} ({days_until_exam} days from now)\n"
        f"- Available study time: {available_hours_per_day} hours/day ({total_hours:.0f} hours total)\n"
        f"- Current knowledge level: {current_knowledge} — {knowledge_desc}\n"
        f"- Today's date: {now.strftime('%Y-%m-%d')}\n"
        f"{subjects_hint}\n\n"
        "PLAN STRUCTURE:\n"
        "- Create 2-5 subjects based on the study material\n"
        "- Each subject has 2-5 topics\n"
        "- Each topic may have 1-4 subtopics\n"
        "- Include practice problems and revision sessions\n"
        "- Distribute hours based on subject weight and difficulty\n"
        "- HARD topics get more hours, EASY topics get fewer\n"
        "- The daily schedule must fit within the available hours per day\n"
        "- Start with foundational topics, build to advanced\n"
        "- End each subject with revision before the exam\n"
        "- The final 2 days should be pure revision\n\n"
        "RULES:\n"
        "- Subject weights must sum to 1.0\n"
        "- Each topic's estimated_hours must be realistic\n"
        "- Daily schedule items must not exceed available_hours_per_day\n"
        "- Include a mix of learn, practice, and revision activities\n"
        "- Dates must be valid YYYY-MM-DD strings between today and exam date\n\n"
        f"MATERIAL TO STUDY:\n{input_text}\n\n"
        "Return strict JSON."
    )

    result = provider.complete_json(prompt, STUDY_PLAN_SCHEMA)

    if not isinstance(result, dict):
        raise ValueError("AI returned invalid response")

    subjects = result.get("subjects", [])
    daily_schedule = result.get("daily_schedule", [])
    exam_name = result.get("exam_name", project.name)

    nodes_created: list[models.Node] = []
    edges_created: list[models.Edge] = []
    reminders_created: int = 0

    try:
        # --- 1. Create Goal node (the exam) ---
        goal_meta = {
            "difficulty": "hard",
            "time_hours": total_hours,
            "cost_usd": 0,
            "risk": "medium",
            "confidence": 0.7,
            "agent": "planning",
            "files": [],
            "images": [],
            "links": [],
            "notes": "",
            "study_section": "plan_goal",
            "ai_generated": True,
            "exam_date": exam_date,
            "days_until_exam": days_until_exam,
            "available_hours_per_day": available_hours_per_day,
            "current_knowledge": current_knowledge,
            "total_study_hours": round(total_hours, 1),
        }
        goal_node = models.Node(
            project_id=project_id,
            title=f"Prepare for {exam_name} by {exam_date}",
            node_type="Goal",
            description=f"Study plan for {exam_name}. {days_until_exam} days, {total_hours:.0f} hours total.",
            x=0,
            y=0,
            meta=goal_meta,
        )
        db.add(goal_node)
        db.flush()
        nodes_created.append(goal_node)

        # Track node IDs for dependency linking
        subject_nodes: dict[str, models.Node] = {}
        topic_nodes: dict[str, models.Node] = {}
        practice_nodes: list[models.Node] = []
        revision_nodes: list[models.Node] = []

        # --- 2. Create Subject Milestones and Topic Tasks ---
        x_offset = 0
        for s_idx, subject in enumerate(subjects):
            if not isinstance(subject, dict) or not subject.get("name"):
                continue

            subject_name = str(subject["name"])[:500]
            weight = float(subject.get("weight", 1.0 / max(len(subjects), 1)))
            subject_hours = round(total_hours * weight, 1)

            # Subject milestone
            subject_meta = {
                "difficulty": "medium",
                "time_hours": subject_hours,
                "cost_usd": 0,
                "risk": "low",
                "confidence": 0.7,
                "agent": "planning",
                "files": [],
                "images": [],
                "links": [],
                "notes": "",
                "study_section": "plan_subject",
                "ai_generated": True,
                "exam_weight": weight,
                "subject_name": subject_name,
            }
            subject_node = models.Node(
                project_id=project_id,
                title=subject_name,
                node_type="Milestone",
                description=f"Weight: {weight*100:.0f}% of exam. ~{subject_hours:.0f} hours allocated.",
                x=x_offset,
                y=240,
                meta=subject_meta,
            )
            db.add(subject_node)
            db.flush()
            nodes_created.append(subject_node)
            subject_nodes[subject_name] = subject_node

            # Edge: goal contains subject
            db.add(models.Edge(
                project_id=project_id,
                source_id=goal_node.id,
                target_id=subject_node.id,
                relation="contains",
            ))

            # Topics
            topics = subject.get("topics", [])
            for t_idx, topic in enumerate(topics):
                if not isinstance(topic, dict) or not topic.get("name"):
                    continue

                topic_name = str(topic["name"])[:500]
                difficulty = topic.get("difficulty", "medium")
                topic_hours = float(topic.get("estimated_hours", 2))
                subtopics = topic.get("subtopics", [])
                if not isinstance(subtopics, list):
                    subtopics = []

                topic_meta = {
                    "difficulty": difficulty,
                    "time_hours": topic_hours,
                    "cost_usd": 0,
                    "risk": "low" if difficulty == "easy" else "medium" if difficulty == "medium" else "high",
                    "confidence": 0.7,
                    "agent": "research",
                    "files": [],
                    "images": [],
                    "links": [],
                    "notes": "",
                    "study_section": "plan_topic",
                    "ai_generated": True,
                    "subject": subject_name,
                    "subtopics": [str(s)[:200] for s in subtopics[:10]],
                    "exam_weight": weight,
                }
                topic_node = models.Node(
                    project_id=project_id,
                    title=topic_name,
                    node_type="Task",
                    description=f"Subject: {subject_name}. Difficulty: {difficulty}. Subtopics: {', '.join(str(s) for s in subtopics[:5])}" if subtopics else f"Subject: {subject_name}. Difficulty: {difficulty}.",
                    x=x_offset + (t_idx + 1) * 280,
                    y=480 + t_idx * 200,
                    meta=topic_meta,
                )
                db.add(topic_node)
                db.flush()
                nodes_created.append(topic_node)
                topic_nodes[f"{subject_name}::{topic_name}"] = topic_node

                # Edge: subject contains topic
                db.add(models.Edge(
                    project_id=project_id,
                    source_id=subject_node.id,
                    target_id=topic_node.id,
                    relation="contains",
                ))

                # Edge: topic depends on subject (sequential within subject)
                if t_idx > 0:
                    prev_topic_name = str(topics[t_idx - 1].get("name", ""))
                    prev_key = f"{subject_name}::{prev_topic_name}"
                    if prev_key in topic_nodes:
                        db.add(models.Edge(
                            project_id=project_id,
                            source_id=topic_nodes[prev_key].id,
                            target_id=topic_node.id,
                            relation="depends_on",
                        ))

                # Practice node
                if topic.get("practice_needed", True):
                    practice_meta = {
                        "difficulty": difficulty,
                        "time_hours": max(1, topic_hours * 0.3),
                        "cost_usd": 0,
                        "risk": "low",
                        "confidence": 0.7,
                        "agent": "testing",
                        "files": [],
                        "images": [],
                        "links": [],
                        "notes": "",
                        "study_section": "plan_practice",
                        "ai_generated": True,
                        "subject": subject_name,
                        "topic": topic_name,
                    }
                    practice_node = models.Node(
                        project_id=project_id,
                        title=f"Practice: {topic_name}",
                        node_type="PracticeQuestion",
                        description=f"Practice problems for {topic_name} ({subject_name}).",
                        x=x_offset + (t_idx + 1) * 280,
                        y=480 + t_idx * 200 + 100,
                        meta=practice_meta,
                    )
                    db.add(practice_node)
                    db.flush()
                    nodes_created.append(practice_node)
                    practice_nodes.append(practice_node)

                    # Edge: practice depends on topic
                    db.add(models.Edge(
                        project_id=project_id,
                        source_id=topic_node.id,
                        target_id=practice_node.id,
                        relation="depends_on",
                    ))

            # Revision node for this subject
            revision_meta = {
                "difficulty": "medium",
                "time_hours": max(1, subject_hours * 0.15),
                "cost_usd": 0,
                "risk": "low",
                "confidence": 0.8,
                "agent": "planning",
                "files": [],
                "images": [],
                "links": [],
                "notes": "",
                "study_section": "plan_revision",
                "ai_generated": True,
                "subject": subject_name,
            }
            revision_node = models.Node(
                project_id=project_id,
                title=f"Revision: {subject_name}",
                node_type="RevisionTask",
                description=f"Review and revise all {subject_name} topics before the exam.",
                x=x_offset,
                y=480 + len(topics) * 200 + 200,
                meta=revision_meta,
            )
            db.add(revision_node)
            db.flush()
            nodes_created.append(revision_node)
            revision_nodes.append(revision_node)

            # Edge: revision depends on all topics in this subject
            for tk, tn in topic_nodes.items():
                if tk.startswith(f"{subject_name}::"):
                    db.add(models.Edge(
                        project_id=project_id,
                        source_id=tn.id,
                        target_id=revision_node.id,
                        relation="depends_on",
                    ))

            # Edge: goal contains revision
            db.add(models.Edge(
                project_id=project_id,
                source_id=goal_node.id,
                target_id=revision_node.id,
                relation="contains",
            ))

            x_offset += (len(topics) + 2) * 280

        # --- 3. Create reminders for daily schedule ---
        for day_entry in daily_schedule:
            if not isinstance(day_entry, dict):
                continue
            day_num = day_entry.get("day", 0)
            date_str = day_entry.get("date", "")
            items = day_entry.get("items", [])
            if not isinstance(items, list):
                continue

            for item in items:
                if not isinstance(item, dict):
                    continue
                subject = str(item.get("subject", ""))
                topic = str(item.get("topic", ""))
                activity = str(item.get("activity", "learn"))
                hours = float(item.get("hours", 1))
                description = str(item.get("description", ""))

                activity_label = {"learn": "Study", "practice": "Practice", "revision": "Revise"}.get(activity, "Study")
                reminder_title = f"{activity_label}: {topic} ({subject})"

                # Parse the date for the reminder
                try:
                    remind_dt = datetime.strptime(date_str, "%Y-%m-%d").replace(hour=9, minute=0)
                except ValueError:
                    remind_dt = now + timedelta(days=day_num)

                reminder = models.Reminder(
                    project_id=project_id,
                    node_id=goal_node.id,
                    title=reminder_title,
                    message=f"{description}\n\nSubject: {subject}\nTopic: {topic}\nActivity: {activity_label}\nHours: {hours}",
                    remind_at=remind_dt,
                    recurrence="none",
                    is_active=remind_dt,
                )
                db.add(reminder)
                reminders_created += 1

        # --- 4. Create edges between revision nodes (sequential) ---
        for i in range(1, len(revision_nodes)):
            db.add(models.Edge(
                project_id=project_id,
                source_id=revision_nodes[i - 1].id,
                target_id=revision_nodes[i].id,
                relation="depends_on",
            ))

        # Edge: all revisions depend on goal (final step)
        for rn in revision_nodes:
            db.add(models.Edge(
                project_id=project_id,
                source_id=rn.id,
                target_id=goal_node.id,
                relation="depends_on",
            ))

        db.commit()

    except Exception:
        db.rollback()
        raise

    # Store memory about the plan
    if nodes_created:
        mem_service.add_memory(
            db, "project",
            f"Generated study plan for {exam_name}: {len(subjects)} subjects, "
            f"{len(nodes_created)} nodes, {reminders_created} reminders. "
            f"Exam in {days_until_exam} days, {total_hours:.0f} total hours.",
            project_id, None, kind="decision",
        )

    # Build schedule response
    schedule = []
    for day_entry in daily_schedule:
        if not isinstance(day_entry, dict):
            continue
        items_out = []
        for item in day_entry.get("items", []):
            if isinstance(item, dict):
                items_out.append({
                    "subject": str(item.get("subject", "")),
                    "topic": str(item.get("topic", "")),
                    "activity": str(item.get("activity", "learn")),
                    "hours": float(item.get("hours", 0)),
                    "description": str(item.get("description", "")),
                })
        schedule.append({
            "day": day_entry.get("day", 0),
            "date": str(day_entry.get("date", "")),
            "items": items_out,
        })

    return {
        "summary": f"Study plan created: {exam_name} in {days_until_exam} days. "
                   f"{len(subjects)} subjects, {len(nodes_created)} nodes, "
                   f"{reminders_created} reminders across {len(daily_schedule)} days.",
        "exam_date": exam_date,
        "days_until_exam": days_until_exam,
        "total_study_hours": round(total_hours, 1),
        "created_nodes": len(nodes_created),
        "created_edges": len(edges_created),
        "created_reminders": reminders_created,
        "nodes": [models.NodeSerializer.dump(n) for n in nodes_created],
        "edges": [models.NodeSerializer.edge(e) for e in edges_created],
        "schedule": schedule,
    }
