"""SQLite database layer for Frenchie HQ."""

from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Iterator


SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS dogs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sex TEXT NOT NULL DEFAULT 'Female',
    breed TEXT NOT NULL DEFAULT 'French Bulldog',
    coat TEXT NOT NULL DEFAULT '',
    birth_date TEXT DEFAULT '',
    target_weight_kg REAL DEFAULT 10.5,
    microchip TEXT DEFAULT '',
    vet_name TEXT DEFAULT '',
    vet_phone TEXT DEFAULT '',
    allergies TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    avatar_url TEXT DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS care_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dog_id INTEGER NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    notes TEXT DEFAULT '',
    logged_at TEXT NOT NULL,
    FOREIGN KEY (dog_id) REFERENCES dogs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS weights (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dog_id INTEGER NOT NULL,
    weight_kg REAL NOT NULL,
    recorded_on TEXT NOT NULL,
    notes TEXT DEFAULT '',
    FOREIGN KEY (dog_id) REFERENCES dogs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dog_id INTEGER,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'health',
    due_date TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    notes TEXT DEFAULT '',
    FOREIGN KEY (dog_id) REFERENCES dogs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dog_id INTEGER,
    title TEXT NOT NULL,
    caption TEXT DEFAULT '',
    image_url TEXT NOT NULL,
    taken_on TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (dog_id) REFERENCES dogs(id) ON DELETE CASCADE
);
"""


@contextmanager
def get_connection(db_path: Path) -> Iterator[sqlite3.Connection]:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Path) -> None:
    """Create tables if needed and seed both female French Bulldogs on first run."""
    with get_connection(db_path) as conn:
        conn.executescript(SCHEMA_SQL)
        count = conn.execute("SELECT COUNT(*) FROM dogs").fetchone()[0]
        if count == 0:
            _seed_initial_data(conn)


def _seed_initial_data(conn: sqlite3.Connection) -> None:
    now_iso = datetime.now().isoformat(timespec="seconds")
    today = date.today()

    cur = conn.execute(
        """
        INSERT INTO dogs (name, sex, breed, coat, target_weight_kg, allergies, notes, avatar_url, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "Fawn Girl",
            "Female",
            "French Bulldog",
            "Fawn",
            10.5,
            "Click Edit Profile to add food or skin sensitivities",
            "Rename me anytime! Foreground star with the signature underbite.",
            "/static/uploads/girl-1.jpg",
            now_iso,
        ),
    )
    dog1_id = cur.lastrowid

    cur = conn.execute(
        """
        INSERT INTO dogs (name, sex, breed, coat, target_weight_kg, allergies, notes, avatar_url, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "Black & Tan Girl",
            "Female",
            "French Bulldog",
            "Black & Tan",
            9.8,
            "Click Edit Profile to add food or skin sensitivities",
            "Rename me anytime! Watchful co-pilot with tan eyebrow markings.",
            "/static/uploads/girl-2.jpg",
            now_iso,
        ),
    )
    dog2_id = cur.lastrowid

    # Seed realistic Frenchie-tailored reminders
    reminders = [
        (
            None,
            "Weekly facial fold & wrinkle wipe",
            "grooming",
            (today + timedelta(days=2)).isoformat(),
            0,
            "Keep nose ropes and chin folds dry to prevent irritation.",
        ),
        (
            None,
            "Monthly flea, tick & worming preventative",
            "meds",
            (today + timedelta(days=10)).isoformat(),
            0,
            "Confirm current weights before dosing.",
        ),
        (
            dog1_id,
            "Dental & gum check",
            "vet",
            (today + timedelta(days=21)).isoformat(),
            0,
            "Routine checkup for lower incisors and gums.",
        ),
        (
            dog2_id,
            "Ear clean & paw balm check",
            "grooming",
            (today + timedelta(days=5)).isoformat(),
            0,
            "Inspect upright ears and dry paw pads.",
        ),
    ]
    conn.executemany(
        """
        INSERT INTO reminders (dog_id, title, category, due_date, completed, notes)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        reminders,
    )

    # Seed starter weight baseline (user can edit/add real weigh-ins)
    sample_weights = [
        (dog1_id, 10.6, (today - timedelta(days=28)).isoformat(), "Baseline weigh-in"),
        (dog1_id, 10.5, today.isoformat(), "Current check"),
        (dog2_id, 9.7, (today - timedelta(days=28)).isoformat(), "Baseline weigh-in"),
        (dog2_id, 9.8, today.isoformat(), "Current check"),
    ]
    conn.executemany(
        "INSERT INTO weights (dog_id, weight_kg, recorded_on, notes) VALUES (?, ?, ?, ?)",
        sample_weights,
    )

    # Seed their actual uploaded photo as the first entry in Memories
    conn.execute(
        """
        INSERT INTO memories (dog_id, title, caption, image_url, taken_on, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            None,
            "Both Girls Checking In",
            "Original photo that started Frenchie HQ.",
            "/static/uploads/duo-original.jpg",
            today.isoformat(),
            now_iso,
        ),
    )
    conn.commit()


def rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    return [dict(r) for r in rows]
