"""Study project service (PROMPT 27).

Generates study materials (topics, concepts, study guides, questions,
flashcards, revision tasks, weak areas) from source material using the LLM.
All generated material is linked back to the source nodes.
"""

from sqlalchemy.orm import Session

from app import models
from app.llm.factory import get_provider
from app.services import memory as mem_service


STUDY_SCHEMA = {
    "type": "object",
    "title": "StudyMaterials",
    "properties": {
        "topics": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "description": {"type": "string"},
                },
                "required": ["title", "description"],
            },
        },
        "concepts": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "explanation": {"type": "string"},
                    "related_to": {"type": "string"},
                },
                "required": ["title", "explanation"],
            },
        },
        "study_guide": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "section_title": {"type": "string"},
                    "content": {"type": "string"},
                    "key_points": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["section_title", "content"],
            },
        },
        "questions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "question": {"type": "string"},
                    "answer": {"type": "string"},
                    "difficulty": {"type": "string", "enum": ["easy", "medium", "hard"]},
                    "topic": {"type": "string"},
                },
                "required": ["question", "answer"],
            },
        },
        "flashcards": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "front": {"type": "string"},
                    "back": {"type": "string"},
                    "topic": {"type": "string"},
                },
                "required": ["front", "back"],
            },
        },
        "revision_tasks": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "description": {"type": "string"},
                    "priority": {"type": "string", "enum": ["low", "medium", "high"]},
                },
                "required": ["title", "description"],
            },
        },
        "weak_areas": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "topic": {"type": "string"},
                    "reason": {"type": "string"},
                    "suggestion": {"type": "string"},
                },
                "required": ["topic", "reason", "suggestion"],
            },
        },
    },
}

MAX_SOURCE_CHARS = 8000
MAX_GENERATED_NODES = 60


def _collect_source_text(db: Session, project_id: str, source_node_ids: list[str]) -> tuple[str, list[models.Node]]:
    """Gather text from source material nodes. Returns (combined_text, source_nodes)."""
    if source_node_ids:
        nodes = [
            db.get(models.Node, nid)
            for nid in source_node_ids
        ]
        nodes = [n for n in nodes if n and n.project_id == project_id]
    else:
        # Use all SourceMaterial, Document, Image, and Website nodes in the project
        nodes = (
            db.query(models.Node)
            .filter(
                models.Node.project_id == project_id,
                models.Node.node_type.in_(["SourceMaterial", "Document", "Image", "Website", "Research"]),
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
        if meta.get("links"):
            body += f"\nLinks: {', '.join(str(l) for l in meta['links'][:5])}"
        parts.append(f"{header}\n{body[:2000]}")

    combined = "\n\n".join(parts)[:MAX_SOURCE_CHARS]
    return combined, nodes


def generate_study_material(
    db: Session,
    project_id: str,
    source_node_ids: list[str],
    text: str,
    generate_options: list[str],
) -> dict:
    """Generate study materials from source material or raw text.

    Returns dict with created nodes, edges, and section counts.
    """
    project = db.get(models.Project, project_id)
    if not project:
        raise ValueError("Project not found")

    provider = get_provider()

    # Collect source text
    source_text, source_nodes = _collect_source_text(db, project_id, source_node_ids)

    # Combine with any additional raw text
    input_text = source_text
    if text.strip():
        if input_text:
            input_text = f"{text.strip()}\n\n---\n\nADDITIONAL MATERIAL:\n{input_text}"
        else:
            input_text = text.strip()

    if not input_text.strip():
        raise ValueError("No source material to process. Add source material nodes or paste text.")

    # Build the sections prompt dynamically
    sections_desc = "\n".join(
        f"- {s}: generate {s.replace('_', ' ')}"
        for s in generate_options
    )

    # Source references for linking
    source_titles = [f"[{i}] {n.title}" for i, n in enumerate(source_nodes[:10])]
    source_ref_block = ""
    if source_titles:
        source_ref_block = (
            "\nSOURCE MATERIALS (reference these in 'related_to' or 'topic' fields):\n"
            + "\n".join(source_titles)
        )

    prompt = (
        "You are an expert study assistant for Project Alpha, an AI project OS.\n"
        "Analyze the following study material and generate comprehensive study resources.\n\n"
        "GENERATE THESE SECTIONS:\n"
        f"{sections_desc}\n"
        f"{source_ref_block}\n\n"
        "RULES:\n"
        "- Every generated item must be concrete, accurate, and useful for studying.\n"
        "- Flashcards should have clear, concise front (question/term) and back (answer/definition).\n"
        "- Questions should range in difficulty (easy/medium/hard) and test understanding, not just recall.\n"
        "- Study guide sections should be well-organized with key points.\n"
        "- Revision tasks should be actionable (e.g., 'Review chapter 3 notes', 'Practice solving X').\n"
        "- Weak areas should identify topics that need more attention based on the material complexity.\n"
        "- Concepts should include clear explanations and relate to other concepts where relevant.\n"
        "- Topics should provide a high-level overview of the material structure.\n\n"
        f"MATERIAL TO ANALYZE:\n{input_text}\n\n"
        "Return strict JSON."
    )

    result = provider.complete_json(prompt, STUDY_SCHEMA)

    # Validate and extract
    if not isinstance(result, dict):
        raise ValueError("AI returned invalid response")

    nodes_created: list[models.Node] = []
    edges_created: list[models.Edge] = []
    section_counts: dict[str, int] = {}

    # Layout constants
    col_width = 300
    row_height = 240
    start_x = 0
    start_y = 0

    try:
        section_idx = 0

        # --- Topics ---
        if "topics" in generate_options and isinstance(result.get("topics"), list):
            for i, item in enumerate(result["topics"][:10]):
                if not isinstance(item, dict) or not item.get("title"):
                    continue
                meta = {
                    "difficulty": "easy",
                    "time_hours": 1,
                    "cost_usd": 0,
                    "risk": "low",
                    "confidence": 0.7,
                    "agent": "research",
                    "files": [],
                    "images": [],
                    "links": [],
                    "notes": "",
                    "source_refs": [n.id for n in source_nodes],
                    "study_section": "topics",
                    "ai_generated": True,
                }
                node = models.Node(
                    project_id=project_id,
                    title=str(item["title"])[:500],
                    node_type="Topic",
                    description=str(item.get("description", ""))[:2000],
                    x=start_x + section_idx * col_width,
                    y=start_y + i * row_height,
                    meta=meta,
                )
                db.add(node)
                db.flush()
                nodes_created.append(node)
            section_counts["topics"] = len([n for n in nodes_created if n.meta.get("study_section") == "topics"])

        # --- Concepts ---
        if "concepts" in generate_options and isinstance(result.get("concepts"), list):
            base_y = start_y + len(result.get("topics", [])) * row_height + 80
            for i, item in enumerate(result["concepts"][:12]):
                if not isinstance(item, dict) or not item.get("title"):
                    continue
                meta = {
                    "difficulty": "medium",
                    "time_hours": 1,
                    "cost_usd": 0,
                    "risk": "low",
                    "confidence": 0.7,
                    "agent": "research",
                    "files": [],
                    "images": [],
                    "links": [],
                    "notes": "",
                    "source_refs": [n.id for n in source_nodes],
                    "study_section": "concepts",
                    "ai_generated": True,
                    "related_to": item.get("related_to", ""),
                }
                node = models.Node(
                    project_id=project_id,
                    title=str(item["title"])[:500],
                    node_type="Concept",
                    description=str(item.get("explanation", ""))[:2000],
                    x=start_x + 1 * col_width + section_idx * col_width,
                    y=base_y + i * row_height,
                    meta=meta,
                )
                db.add(node)
                db.flush()
                nodes_created.append(node)
            section_counts["concepts"] = len([n for n in nodes_created if n.meta.get("study_section") == "concepts"])

        # --- Study Guide ---
        if "study_guide" in generate_options and isinstance(result.get("study_guide"), list):
            base_y = start_y + 2 * (len(result.get("topics", [])) * row_height + 80)
            for i, item in enumerate(result["study_guide"][:8]):
                if not isinstance(item, dict) or not item.get("section_title"):
                    continue
                key_points = item.get("key_points", [])
                key_points_text = "\n".join(f"- {kp}" for kp in key_points if isinstance(kp, str)) if key_points else ""
                full_desc = str(item.get("content", ""))
                if key_points_text:
                    full_desc += f"\n\nKey Points:\n{key_points_text}"
                meta = {
                    "difficulty": "medium",
                    "time_hours": 2,
                    "cost_usd": 0,
                    "risk": "low",
                    "confidence": 0.8,
                    "agent": "writing",
                    "files": [],
                    "images": [],
                    "links": [],
                    "notes": "",
                    "source_refs": [n.id for n in source_nodes],
                    "study_section": "study_guide",
                    "ai_generated": True,
                    "key_points": key_points if isinstance(key_points, list) else [],
                }
                node = models.Node(
                    project_id=project_id,
                    title=str(item["section_title"])[:500],
                    node_type="StudyGuide",
                    description=full_desc[:2000],
                    x=start_x + 2 * col_width + section_idx * col_width,
                    y=base_y + i * row_height,
                    meta=meta,
                )
                db.add(node)
                db.flush()
                nodes_created.append(node)
            section_counts["study_guide"] = len([n for n in nodes_created if n.meta.get("study_section") == "study_guide"])

        # --- Questions ---
        if "questions" in generate_options and isinstance(result.get("questions"), list):
            base_y = start_y + 3 * (len(result.get("topics", [])) * row_height + 80)
            for i, item in enumerate(result["questions"][:15]):
                if not isinstance(item, dict) or not item.get("question"):
                    continue
                difficulty = item.get("difficulty", "medium")
                if difficulty not in ("easy", "medium", "hard"):
                    difficulty = "medium"
                meta = {
                    "difficulty": difficulty,
                    "time_hours": 0.5,
                    "cost_usd": 0,
                    "risk": "low",
                    "confidence": 0.7,
                    "agent": "research",
                    "files": [],
                    "images": [],
                    "links": [],
                    "notes": "",
                    "source_refs": [n.id for n in source_nodes],
                    "study_section": "questions",
                    "ai_generated": True,
                    "flashcard_front": item["question"],
                    "flashcard_back": item.get("answer", ""),
                    "question_topic": item.get("topic", ""),
                    "review_count": 0,
                    "last_reviewed": None,
                    "mastery_level": 0,
                }
                node = models.Node(
                    project_id=project_id,
                    title=str(item["question"])[:500],
                    node_type="PracticeQuestion",
                    description=str(item.get("answer", ""))[:2000],
                    x=start_x + 3 * col_width + section_idx * col_width,
                    y=base_y + i * (row_height // 2),
                    meta=meta,
                )
                db.add(node)
                db.flush()
                nodes_created.append(node)
            section_counts["questions"] = len([n for n in nodes_created if n.meta.get("study_section") == "questions"])

        # --- Flashcards ---
        if "flashcards" in generate_options and isinstance(result.get("flashcards"), list):
            base_y = start_y + 4 * (len(result.get("topics", [])) * row_height + 80)
            for i, item in enumerate(result["flashcards"][:20]):
                if not isinstance(item, dict) or not item.get("front") or not item.get("back"):
                    continue
                meta = {
                    "difficulty": "easy",
                    "time_hours": 0.25,
                    "cost_usd": 0,
                    "risk": "low",
                    "confidence": 0.8,
                    "agent": "research",
                    "files": [],
                    "images": [],
                    "links": [],
                    "notes": "",
                    "source_refs": [n.id for n in source_nodes],
                    "study_section": "flashcards",
                    "ai_generated": True,
                    "flashcard_front": item["front"],
                    "flashcard_back": item["back"],
                    "flashcard_topic": item.get("topic", ""),
                    "review_count": 0,
                    "last_reviewed": None,
                    "mastery_level": 0,
                    "next_review": None,
                    "ease_factor": 2.5,
                    "interval_days": 0,
                }
                node = models.Node(
                    project_id=project_id,
                    title=str(item["front"])[:500],
                    node_type="Flashcard",
                    description=str(item["back"])[:2000],
                    x=start_x + 4 * col_width + section_idx * col_width,
                    y=base_y + i * (row_height // 2),
                    meta=meta,
                )
                db.add(node)
                db.flush()
                nodes_created.append(node)
            section_counts["flashcards"] = len([n for n in nodes_created if n.meta.get("study_section") == "flashcards"])

        # --- Revision Tasks ---
        if "revision_tasks" in generate_options and isinstance(result.get("revision_tasks"), list):
            base_y = start_y + 5 * (len(result.get("topics", [])) * row_height + 80)
            for i, item in enumerate(result["revision_tasks"][:10]):
                if not isinstance(item, dict) or not item.get("title"):
                    continue
                priority = item.get("priority", "medium")
                if priority not in ("low", "medium", "high"):
                    priority = "medium"
                meta = {
                    "difficulty": "medium",
                    "time_hours": 2,
                    "cost_usd": 0,
                    "risk": "low",
                    "confidence": 0.7,
                    "agent": "planning",
                    "files": [],
                    "images": [],
                    "links": [],
                    "notes": "",
                    "source_refs": [n.id for n in source_nodes],
                    "study_section": "revision_tasks",
                    "ai_generated": True,
                    "priority": priority,
                }
                node = models.Node(
                    project_id=project_id,
                    title=str(item["title"])[:500],
                    node_type="RevisionTask",
                    description=str(item.get("description", ""))[:2000],
                    x=start_x + 5 * col_width + section_idx * col_width,
                    y=base_y + i * row_height,
                    meta=meta,
                )
                db.add(node)
                db.flush()
                nodes_created.append(node)
            section_counts["revision_tasks"] = len([n for n in nodes_created if n.meta.get("study_section") == "revision_tasks"])

        # --- Weak Areas ---
        if "weak_areas" in generate_options and isinstance(result.get("weak_areas"), list):
            base_y = start_y + 6 * (len(result.get("topics", [])) * row_height + 80)
            for i, item in enumerate(result["weak_areas"][:8]):
                if not isinstance(item, dict) or not item.get("topic"):
                    continue
                meta = {
                    "difficulty": "hard",
                    "time_hours": 3,
                    "cost_usd": 0,
                    "risk": "medium",
                    "confidence": 0.6,
                    "agent": "research",
                    "files": [],
                    "images": [],
                    "links": [],
                    "notes": "",
                    "source_refs": [n.id for n in source_nodes],
                    "study_section": "weak_areas",
                    "ai_generated": True,
                    "suggestion": item.get("suggestion", ""),
                }
                node = models.Node(
                    project_id=project_id,
                    title=f"Weak area: {str(item['topic'])[:400]}",
                    node_type="WeakArea",
                    description=f"Reason: {item.get('reason', 'N/A')}\n\nSuggestion: {item.get('suggestion', 'N/A')}"[:2000],
                    x=start_x + 6 * col_width + section_idx * col_width,
                    y=base_y + i * row_height,
                    meta=meta,
                )
                db.add(node)
                db.flush()
                nodes_created.append(node)
            section_counts["weak_areas"] = len([n for n in nodes_created if n.meta.get("study_section") == "weak_areas"])

        # Create edges: link all generated nodes back to their source nodes
        for node in nodes_created:
            source_refs = (node.meta or {}).get("source_refs", [])
            for src_id in source_refs:
                if src_id and src_id != node.id:
                    edge = models.Edge(
                        project_id=project_id,
                        source_id=src_id,
                        target_id=node.id,
                        relation="contains",
                        label="source for",
                    )
                    db.add(edge)
                    edges_created.append(edge)

        db.commit()

    except Exception:
        db.rollback()
        raise

    # Store memory about what was generated
    if nodes_created:
        total = len(nodes_created)
        sections = ", ".join(f"{k}({v})" for k, v in section_counts.items() if v > 0)
        mem_service.add_memory(
            db, "project",
            f"Generated {total} study materials: {sections} from {len(source_nodes)} source(s).",
            project_id, None, kind="learning",
        )

    return {
        "summary": f"Generated {len(nodes_created)} study materials across {len(section_counts)} sections.",
        "created_nodes": len(nodes_created),
        "created_edges": len(edges_created),
        "nodes": [models.NodeSerializer.dump(n) for n in nodes_created],
        "edges": [models.NodeSerializer.edge(e) for e in edges_created],
        "generated_sections": section_counts,
    }


def review_flashcard(db: Session, node_id: str, quality: int, time_spent: int) -> dict:
    """Update flashcard review data using SM-2 spaced repetition algorithm."""
    node = db.get(models.Node, node_id)
    if not node:
        raise ValueError("Node not found")
    if node.node_type != "Flashcard":
        raise ValueError("Node is not a flashcard")

    meta = dict(node.meta or {})

    # SM-2 algorithm basics
    quality = max(0, min(5, quality))
    ease_factor = float(meta.get("ease_factor", 2.5))
    interval = int(meta.get("interval_days", 0))
    review_count = int(meta.get("review_count", 0)) + 1

    if quality >= 3:
        if review_count == 1:
            interval = 1
        elif review_count == 2:
            interval = 6
        else:
            interval = max(1, round(interval * ease_factor))
    else:
        interval = 1
        review_count = 0

    ease_factor = max(1.3, ease_factor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)))

    # Mastery: 0-100 based on review count and quality
    mastery = min(100, int((review_count * 10 + quality * 5) * min(ease_factor / 2.5, 1.5)))

    from datetime import datetime, timedelta
    now = datetime.utcnow()
    next_review = now + timedelta(days=interval)

    meta["review_count"] = review_count
    meta["last_reviewed"] = now.isoformat()
    meta["ease_factor"] = round(ease_factor, 2)
    meta["interval_days"] = interval
    meta["mastery_level"] = mastery
    meta["next_review"] = next_review.isoformat()
    meta["time_spent_seconds"] = int(meta.get("time_spent_seconds", 0)) + time_spent

    node.meta = meta
    db.commit()

    return {
        "node_id": node.id,
        "review_count": review_count,
        "mastery_level": mastery,
        "ease_factor": round(ease_factor, 2),
        "interval_days": interval,
        "next_review": next_review.isoformat(),
    }


def get_study_progress(db: Session, project_id: str) -> dict:
    """Calculate study progress for a project."""
    project = db.get(models.Project, project_id)
    if not project:
        raise ValueError("Project not found")

    nodes = db.query(models.Node).filter(models.Node.project_id == project_id).all()

    flashcards = [n for n in nodes if n.node_type == "Flashcard"]
    questions = [n for n in nodes if n.node_type == "PracticeQuestion"]
    weak_areas = [n for n in nodes if n.node_type == "WeakArea"]
    study_guides = [n for n in nodes if n.node_type == "StudyGuide"]
    revision_tasks = [n for n in nodes if n.node_type == "RevisionTask"]
    source_materials = [n for n in nodes if n.node_type in ("SourceMaterial", "Document", "Image", "Website")]

    reviewed = [n for n in flashcards if (n.meta or {}).get("review_count", 0) > 0]
    mastered = [n for n in flashcards if (n.meta or {}).get("mastery_level", 0) >= 80]

    total = len(flashcards) + len(questions)
    mastery = 0.0
    if total > 0:
        total_mastery = sum((n.meta or {}).get("mastery_level", 0) for n in flashcards + questions)
        mastery = round(total_mastery / total, 1)

    return {
        "project_id": project_id,
        "total_flashcards": len(flashcards),
        "reviewed_flashcards": len(reviewed),
        "mastered_flashcards": len(mastered),
        "total_questions": len(questions),
        "weak_areas_count": len(weak_areas),
        "study_guides_count": len(study_guides),
        "revision_tasks_count": len(revision_tasks),
        "source_materials_count": len(source_materials),
        "mastery_percentage": mastery,
    }
