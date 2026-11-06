from app import models
from app.database import SessionLocal


def seed_if_empty() -> None:
    db = SessionLocal()
    try:
        # Seed exactly once per database (a "settings" marker, so deleting all
        # projects later never respawns the demo data or duplicates memories).
        if db.get(models.Setting, "seed_done"):
            return
        if db.query(models.Project).count() > 0:
            return

        db.add(models.Setting(key="seed_done", value="1"))

        project = models.Project(
            name="Raspberry Pi iPod",
            description="DIY music player built on a Raspberry Pi running Android. Touchscreen, battery, CAD enclosure, custom music app.",
            color="#7c6cf0",
        )
        db.add(project)
        db.flush()

        def node(title, node_type, status, desc, x, y, meta=None, parent_id=None):
            n = models.Node(
                project_id=project.id, title=title, node_type=node_type, status=status,
                description=desc, x=x, y=y, parent_id=parent_id,
                meta={
                    "difficulty": "medium", "time_hours": 4, "cost_usd": 0,
                    "risk": "low", "confidence": 0.7, "agent": "research",
                    "files": [], "images": [], "links": [], "notes": "",
                    **(meta or {}),
                },
            )
            db.add(n)
            db.flush()
            return n

        def edge(a, b, relation="depends_on", label=""):
            db.add(models.Edge(project_id=project.id, source_id=a.id, target_id=b.id,
                               relation=relation, label=label))

        # ---- Goal & milestones ----
        goal = node("Raspberry Pi iPod", "Goal", "todo",
                    "A pocket music player: Pi Zero 2W + touchscreen + battery + custom music app, in a 3D-printed case.",
                    -380, -260, {"difficulty": "hard", "time_hours": 80, "cost_usd": 120, "risk": "medium", "confidence": 0.75})
        m_hw = node("Hardware complete", "Milestone", "todo", "All hardware sourced and assembled.", -380, -40,
                    {"agent": "research", "time_hours": 20})
        m_sw = node("Software complete", "Milestone", "todo", "Android boot + music app working.", -380, 120,
                    {"agent": "planning", "time_hours": 40})
        edge(goal, m_hw, "contains")
        edge(goal, m_sw, "contains")

        # ---- Research (done) ----
        r1 = node("Research: touchscreen options", "Research", "done",
                  "Compared 3.5\" SPI vs 5\" HDMI touchscreens. Chose 5\" Waveshare 800x480 HDMI for Android compat.",
                  0, -300, {"time_hours": 6, "difficulty": "easy", "confidence": 0.9, "agent": "research"})
        r2 = node("Research: battery + power", "Research", "done",
                  "Selected 3x 18650 cells + buck converter; ~6h playback estimate.",
                  0, -100, {"time_hours": 5, "difficulty": "easy", "confidence": 0.85, "agent": "research"})
        edge(m_hw, r1, "depends_on")
        edge(m_hw, r2, "depends_on")

        # ---- Hardware tasks ----
        h1 = node("Source parts list", "Task", "in_progress",
                  "Pi Zero 2W, 5\" HDMI touchscreen, 18650 cells, buck converter, buttons, USB-C charger.", 300, -340,
                  {"agent": "planning", "time_hours": 3, "links": ["https://www.waveshare.com"]})
        h2 = node("CAD enclosure design", "Code", "todo",
                  "Design case in FreeCAD: screen bezel, battery bay, button cutouts.", 300, -120,
                  {"agent": "design", "time_hours": 24, "difficulty": "hard", "risk": "medium"})
        h3 = node("3D print enclosure", "Task", "todo",
                  "Print at 0.2mm layer height; test fit tolerance.", 300, 60,
                  {"agent": "design", "time_hours": 8})
        edge(r1, h1, "depends_on")
        edge(r2, h1, "depends_on")
        edge(h1, h2, "depends_on")
        edge(h1, h3, "depends_on")
        edge(h2, h3, "depends_on")
        edge(h3, m_hw, "depends_on")

        # ---- Software tasks ----
        s1 = node("Flash Android to SD", "Task", "in_progress",
                  "LineageOS 18.1 for Pi Zero 2W, headless first boot, then screen driver.", 620, -340,
                  {"agent": "coding", "time_hours": 6, "difficulty": "medium", "risk": "high", "confidence": 0.6})
        s2 = node("Music player app (MVP)", "Code", "todo",
                  "Android app: local library scan, playlist, gapless playback via Media3.", 620, -120,
                  {"agent": "coding", "time_hours": 30, "difficulty": "hard", "risk": "medium", "confidence": 0.65,
                   "prompt": "Build an Android music player in Kotlin using Media3 ExoPlayer with local library scanning and playlist support."})
        s3 = node("Audio output stage", "Task", "todo",
                  "Test headphone amp + speaker DAC HAT integration.", 620, 60,
                  {"agent": "coding", "time_hours": 6})
        s4 = node("Automation: skip/play via buttons", "Feature", "todo",
                  "GPIO button handler with debounce controlling MediaSession.", 620, 200,
                  {"agent": "coding", "time_hours": 10})
        edge(s1, s2, "depends_on")
        edge(s2, s4, "depends_on")
        edge(s4, m_sw, "depends_on")
        edge(s3, m_sw, "depends_on")

        # ---- Testing / integration ----
        t1 = node("Integration: assemble + test", "Task", "todo",
                  "Wire everything, fit in case, run 30-min battery + heat soak test.", 940, -120,
                  {"agent": "testing", "time_hours": 10, "difficulty": "medium"})
        edge(m_hw, t1, "depends_on")
        edge(m_sw, t1, "depends_on")
        t2 = node("Battery life test", "Research", "todo",
                  "Measure playback hours; report expected life at 50% volume.", 940, 100,
                  {"agent": "testing", "time_hours": 4, "difficulty": "easy"})
        edge(t1, t2, "depends_on")
        edge(t2, goal, "depends_on")

        # ---- Open questions ----
        q1 = node("Does Android support this touchscreen out of the box?", "Question", "todo",
                  "May need DT overlay / driver patch.", 300, 380,
                  {"agent": "research", "time_hours": 2, "difficulty": "easy", "confidence": 0.8})
        q2 = node("Worst case power draw of Pi + screen?", "Question", "todo",
                  "Needed to size the battery safely.", 620, 380,
                  {"agent": "research", "time_hours": 1, "difficulty": "trivial"})
        edge(q1, s2, "blocks")
        edge(q2, h1, "blocks")

        # ---- Risks ----
        risk = node("Screen driver may not exist for this Android build", "Risk", "todo",
                    "Mitigation: test boot + display before printing enclosure.", 940, -340,
                    {"agent": "research", "difficulty": "easy", "risk": "high"})
        edge(risk, s1, "relates_to")

        # ---- Project memory (PROMPT 19) ----
        # Durable decisions: technology, budget, requirements, constraints,
        # decisions, rejected alternatives, discoveries. Never raw chats.
        mems = [
            ("global", "preference", "Prefer cheap hobbyist components."),
            ("global", "budget", "Budget ~$150 for this project."),
            ("project", "technology", "Chose a 5\" Waveshare HDMI touchscreen (800x480)."),
            ("project", "decision", "Selected the Waveshare HDMI touchscreen over SPI for Android compatibility."),
            ("project", "rejected_alternative", "Rejected SPI touchscreens: no official Android support."),
            ("project", "constraint", "Must boot Android (LineageOS 18.1) on a Pi Zero 2W."),
            ("project", "requirement", "Music app must support local library scan, playlists, and gapless playback."),
            ("project", "discovery", "LineageOS on Pi Zero 2W boots in ~40s; disable animations for snappiness."),
            ("node", "learning", "18650 cells: use protected cells and a proper charger IC, no raw USB charging."),
        ]
        for scope, kind, content in mems:
            m = models.Memory(scope=scope, project_id=project.id, kind=kind, content=content)
            db.add(m)

        db.commit()
        print("[seed] Created demo project 'Raspberry Pi iPod'")
    finally:
        db.close()