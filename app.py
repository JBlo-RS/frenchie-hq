"""Frenchie HQ — Local-first care, health & memories web app for your two girls."""

from __future__ import annotations

import os
import socket
from datetime import date, datetime
from pathlib import Path
from typing import Any

from flask import Flask, jsonify, render_template, request, send_from_directory

from db import get_connection, init_db, rows_to_dicts
from media import save_uploaded_photo
from safety import evaluate_walk_safety

BASE_DIR = Path(__file__).resolve().parent


def detect_lan_ip() -> str:
    """Best-effort local Wi-Fi IPv4 detection so phones on the same network can connect."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass
    return "127.0.0.1"


def create_app(
    db_path: Path | None = None,
    upload_dir: Path | None = None,
) -> Flask:
    app = Flask(
        __name__,
        template_folder=str(BASE_DIR / "templates"),
        static_folder=str(BASE_DIR / "static"),
    )
    app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 16 MB max upload
    app.config["DB_PATH"] = Path(db_path) if db_path else BASE_DIR / "data" / "frenchie_hq.db"
    app.config["UPLOAD_DIR"] = Path(upload_dir) if upload_dir else BASE_DIR / "static" / "uploads"

    init_db(app.config["DB_PATH"])

    def conn():
        return get_connection(app.config["DB_PATH"])

    # --- Pages & PWA Assets ---
    @app.get("/")
    def index():
        return render_template("index.html")

    @app.get("/manifest.json")
    def manifest():
        return send_from_directory(BASE_DIR / "static", "manifest.json", mimetype="application/manifest+json")

    @app.get("/sw.js")
    def service_worker():
        resp = send_from_directory(BASE_DIR / "static", "sw.js", mimetype="application/javascript")
        resp.headers["Service-Worker-Allowed"] = "/"
        resp.headers["Cache-Control"] = "no-cache"
        return resp

    @app.get("/api/network")
    def api_network():
        port = request.host.split(":")[1] if ":" in request.host else str(os.environ.get("PORT", "5050"))
        lan_ip = detect_lan_ip()
        return jsonify(
            {
                "lan_ip": lan_ip,
                "port": port,
                "phone_url": f"http://{lan_ip}:{port}",
                "local_url": f"http://127.0.0.1:{port}",
            }
        )

    @app.get("/static/uploads/<path:filename>")
    def serve_upload(filename: str):
        return send_from_directory(app.config["UPLOAD_DIR"], filename)

    @app.get("/vet-report/<int:dog_id>")
    def vet_report(dog_id: int):
        with conn() as c:
            dog = c.execute("SELECT * FROM dogs WHERE id = ?", (dog_id,)).fetchone()
            if not dog:
                return "Dog not found", 404
            weights = rows_to_dicts(
                c.execute(
                    "SELECT * FROM weights WHERE dog_id = ? ORDER BY recorded_on DESC LIMIT 12",
                    (dog_id,),
                ).fetchall()
            )
            logs = rows_to_dicts(
                c.execute(
                    "SELECT * FROM care_logs WHERE dog_id = ? ORDER BY logged_at DESC LIMIT 20",
                    (dog_id,),
                ).fetchall()
            )
            reminders = rows_to_dicts(
                c.execute(
                    """
                    SELECT * FROM reminders
                    WHERE (dog_id = ? OR dog_id IS NULL) AND completed = 0
                    ORDER BY due_date ASC
                    """,
                    (dog_id,),
                ).fetchall()
            )
        return render_template(
            "vet_report.html",
            dog=dict(dog),
            weights=weights,
            logs=logs,
            reminders=reminders,
            generated_on=date.today().isoformat(),
        )

    # --- API: Overview ---
    @app.get("/api/overview")
    def api_overview():
        today_prefix = date.today().isoformat()
        with conn() as c:
            dogs = rows_to_dicts(c.execute("SELECT * FROM dogs ORDER BY id ASC").fetchall())
            logs = rows_to_dicts(
                c.execute(
                    """
                    SELECT l.*, d.name AS dog_name, d.avatar_url AS dog_avatar
                    FROM care_logs l
                    JOIN dogs d ON d.id = l.dog_id
                    ORDER BY l.logged_at DESC, l.id DESC
                    LIMIT 60
                    """
                ).fetchall()
            )
            weights = rows_to_dicts(
                c.execute("SELECT * FROM weights ORDER BY recorded_on ASC, id ASC").fetchall()
            )
            reminders = rows_to_dicts(
                c.execute(
                    """
                    SELECT r.*, d.name AS dog_name
                    FROM reminders r
                    LEFT JOIN dogs d ON d.id = r.dog_id
                    ORDER BY r.completed ASC, r.due_date ASC, r.id ASC
                    """
                ).fetchall()
            )
            memories = rows_to_dicts(
                c.execute(
                    """
                    SELECT m.*, d.name AS dog_name
                    FROM memories m
                    LEFT JOIN dogs d ON d.id = m.dog_id
                    ORDER BY m.taken_on DESC, m.id DESC
                    """
                ).fetchall()
            )
        today_logs = [l for l in logs if (l.get("logged_at") or "").startswith(today_prefix)]
        return jsonify(
            {
                "today": today_prefix,
                "dogs": dogs,
                "logs": logs,
                "today_logs": today_logs,
                "weights": weights,
                "reminders": reminders,
                "memories": memories,
            }
        )

    # --- API: Dogs ---
    @app.get("/api/dogs")
    def api_get_dogs():
        with conn() as c:
            dogs = rows_to_dicts(c.execute("SELECT * FROM dogs ORDER BY id ASC").fetchall())
        return jsonify(dogs)

    @app.patch("/api/dogs/<int:dog_id>")
    def api_update_dog(dog_id: int):
        data: dict[str, Any] = request.get_json(silent=True) or {}
        allowed = {
            "name",
            "sex",
            "breed",
            "coat",
            "birth_date",
            "target_weight_kg",
            "microchip",
            "vet_name",
            "vet_phone",
            "allergies",
            "notes",
        }
        updates = {k: v for k, v in data.items() if k in allowed}
        if not updates:
            return jsonify({"error": "No valid fields provided"}), 400
        if "name" in updates and not str(updates["name"]).strip():
            return jsonify({"error": "Name cannot be empty"}), 400
        if "target_weight_kg" in updates and updates["target_weight_kg"] not in ("", None):
            try:
                updates["target_weight_kg"] = round(float(updates["target_weight_kg"]), 2)
            except (TypeError, ValueError):
                return jsonify({"error": "Invalid target weight"}), 400

        set_clause = ", ".join(f"{k} = ?" for k in updates)
        params = list(updates.values()) + [dog_id]

        with conn() as c:
            cur = c.execute(f"UPDATE dogs SET {set_clause} WHERE id = ?", params)
            if cur.rowcount == 0:
                return jsonify({"error": "Dog not found"}), 404
            c.commit()
            row = c.execute("SELECT * FROM dogs WHERE id = ?", (dog_id,)).fetchone()
        return jsonify(dict(row))

    @app.post("/api/dogs/<int:dog_id>/avatar")
    def api_upload_avatar(dog_id: int):
        if "photo" not in request.files:
            return jsonify({"error": "No photo file provided"}), 400
        f = request.files["photo"]
        try:
            url = save_uploaded_photo(
                f.stream, f.filename or "avatar.jpg", app.config["UPLOAD_DIR"], square_avatar=True
            )
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400

        with conn() as c:
            cur = c.execute("UPDATE dogs SET avatar_url = ? WHERE id = ?", (url, dog_id))
            if cur.rowcount == 0:
                return jsonify({"error": "Dog not found"}), 404
            c.commit()
            row = c.execute("SELECT * FROM dogs WHERE id = ?", (dog_id,)).fetchone()
        return jsonify(dict(row))

    # --- API: Care Logs ---
    @app.post("/api/logs")
    def api_create_log():
        data = request.get_json(silent=True) or {}
        category = str(data.get("category") or "other").strip()
        title = str(data.get("title") or "").strip()
        notes = str(data.get("notes") or "").strip()
        target = data.get("dog_id")
        logged_at = str(data.get("logged_at") or datetime.now().isoformat(timespec="seconds"))

        if not title:
            return jsonify({"error": "Title is required"}), 400

        with conn() as c:
            if target == "both" or target is None:
                dog_ids = [r[0] for r in c.execute("SELECT id FROM dogs ORDER BY id ASC").fetchall()]
            else:
                try:
                    dog_ids = [int(target)]
                except (TypeError, ValueError):
                    return jsonify({"error": "Invalid dog_id"}), 400

            created = []
            for did in dog_ids:
                cur = c.execute(
                    "INSERT INTO care_logs (dog_id, category, title, notes, logged_at) VALUES (?, ?, ?, ?, ?)",
                    (did, category, title, notes, logged_at),
                )
                row = c.execute(
                    """
                    SELECT l.*, d.name AS dog_name, d.avatar_url AS dog_avatar
                    FROM care_logs l JOIN dogs d ON d.id = l.dog_id
                    WHERE l.id = ?
                    """,
                    (cur.lastrowid,),
                ).fetchone()
                created.append(dict(row))
            c.commit()
        return jsonify({"created": created}), 201

    @app.delete("/api/logs/<int:log_id>")
    def api_delete_log(log_id: int):
        with conn() as c:
            cur = c.execute("DELETE FROM care_logs WHERE id = ?", (log_id,))
            c.commit()
        if cur.rowcount == 0:
            return jsonify({"error": "Log not found"}), 404
        return jsonify({"deleted": log_id})

    # --- API: Weights ---
    @app.post("/api/weights")
    def api_create_weight():
        data = request.get_json(silent=True) or {}
        try:
            dog_id = int(data["dog_id"])
            weight_kg = round(float(data["weight_kg"]), 2)
        except (KeyError, TypeError, ValueError):
            return jsonify({"error": "Valid dog_id and weight_kg are required"}), 400
        if weight_kg <= 0 or weight_kg > 50:
            return jsonify({"error": "Weight must be between 0 and 50 kg"}), 400

        recorded_on = str(data.get("recorded_on") or date.today().isoformat())
        notes = str(data.get("notes") or "").strip()

        with conn() as c:
            cur = c.execute(
                "INSERT INTO weights (dog_id, weight_kg, recorded_on, notes) VALUES (?, ?, ?, ?)",
                (dog_id, weight_kg, recorded_on, notes),
            )
            c.commit()
            row = c.execute("SELECT * FROM weights WHERE id = ?", (cur.lastrowid,)).fetchone()
        return jsonify(dict(row)), 201

    @app.delete("/api/weights/<int:weight_id>")
    def api_delete_weight(weight_id: int):
        with conn() as c:
            cur = c.execute("DELETE FROM weights WHERE id = ?", (weight_id,))
            c.commit()
        if cur.rowcount == 0:
            return jsonify({"error": "Weight entry not found"}), 404
        return jsonify({"deleted": weight_id})

    # --- API: Reminders ---
    @app.post("/api/reminders")
    def api_create_reminder():
        data = request.get_json(silent=True) or {}
        title = str(data.get("title") or "").strip()
        due_date = str(data.get("due_date") or date.today().isoformat()).strip()
        category = str(data.get("category") or "health").strip()
        notes = str(data.get("notes") or "").strip()
        raw_dog = data.get("dog_id")
        dog_id = None if raw_dog in (None, "", "both") else int(raw_dog)

        if not title:
            return jsonify({"error": "Title is required"}), 400

        with conn() as c:
            cur = c.execute(
                "INSERT INTO reminders (dog_id, title, category, due_date, completed, notes) VALUES (?, ?, ?, ?, 0, ?)",
                (dog_id, title, category, due_date, notes),
            )
            c.commit()
            row = c.execute(
                """
                SELECT r.*, d.name AS dog_name
                FROM reminders r LEFT JOIN dogs d ON d.id = r.dog_id
                WHERE r.id = ?
                """,
                (cur.lastrowid,),
            ).fetchone()
        return jsonify(dict(row)), 201

    @app.patch("/api/reminders/<int:rem_id>")
    def api_update_reminder(rem_id: int):
        data = request.get_json(silent=True) or {}
        completed = 1 if data.get("completed") else 0
        with conn() as c:
            cur = c.execute("UPDATE reminders SET completed = ? WHERE id = ?", (completed, rem_id))
            if cur.rowcount == 0:
                return jsonify({"error": "Reminder not found"}), 404
            c.commit()
            row = c.execute("SELECT * FROM reminders WHERE id = ?", (rem_id,)).fetchone()
        return jsonify(dict(row))

    @app.delete("/api/reminders/<int:rem_id>")
    def api_delete_reminder(rem_id: int):
        with conn() as c:
            cur = c.execute("DELETE FROM reminders WHERE id = ?", (rem_id,))
            c.commit()
        if cur.rowcount == 0:
            return jsonify({"error": "Reminder not found"}), 404
        return jsonify({"deleted": rem_id})

    # --- API: Memories (Photo Vault) ---
    @app.post("/api/memories")
    def api_create_memory():
        if "photo" not in request.files:
            return jsonify({"error": "Please choose a photo to upload"}), 400
        f = request.files["photo"]
        title = (request.form.get("title") or "New Memory").strip()
        caption = (request.form.get("caption") or "").strip()
        taken_on = (request.form.get("taken_on") or date.today().isoformat()).strip()
        raw_dog = request.form.get("dog_id")
        dog_id = None if raw_dog in (None, "", "both") else int(raw_dog)

        try:
            image_url = save_uploaded_photo(
                f.stream, f.filename or "memory.jpg", app.config["UPLOAD_DIR"], square_avatar=False
            )
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400

        now_iso = datetime.now().isoformat(timespec="seconds")
        with conn() as c:
            cur = c.execute(
                """
                INSERT INTO memories (dog_id, title, caption, image_url, taken_on, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (dog_id, title, caption, image_url, taken_on, now_iso),
            )
            c.commit()
            row = c.execute(
                """
                SELECT m.*, d.name AS dog_name
                FROM memories m LEFT JOIN dogs d ON d.id = m.dog_id
                WHERE m.id = ?
                """,
                (cur.lastrowid,),
            ).fetchone()
        return jsonify(dict(row)), 201

    @app.delete("/api/memories/<int:mem_id>")
    def api_delete_memory(mem_id: int):
        with conn() as c:
            cur = c.execute("DELETE FROM memories WHERE id = ?", (mem_id,))
            c.commit()
        if cur.rowcount == 0:
            return jsonify({"error": "Memory not found"}), 404
        return jsonify({"deleted": mem_id})

    # --- API: Brachycephalic Walk Safety Calculator ---
    @app.get("/api/safety")
    def api_safety():
        unit = (request.args.get("unit") or "C").upper()
        try:
            temp = float(request.args.get("temp", "20"))
            humidity = float(request.args.get("humidity", "50"))
        except ValueError:
            return jsonify({"error": "Invalid temperature or humidity"}), 400
        temp_c = (temp - 32.0) * 5.0 / 9.0 if unit == "F" else temp
        sun = request.args.get("sun", "partly_sunny")
        surface = request.args.get("surface", "asphalt")
        age_group = request.args.get("age_group", "adult")
        result = evaluate_walk_safety(temp_c, humidity, sun, surface, age_group)
        result["input_temp_c"] = round(temp_c, 1)
        return jsonify(result)

    # --- API: Full JSON Backup Export ---
    @app.get("/api/export")
    def api_export():
        with conn() as c:
            payload = {
                "exported_at": datetime.now().isoformat(timespec="seconds"),
                "dogs": rows_to_dicts(c.execute("SELECT * FROM dogs ORDER BY id ASC").fetchall()),
                "care_logs": rows_to_dicts(c.execute("SELECT * FROM care_logs ORDER BY logged_at DESC").fetchall()),
                "weights": rows_to_dicts(c.execute("SELECT * FROM weights ORDER BY recorded_on ASC").fetchall()),
                "reminders": rows_to_dicts(c.execute("SELECT * FROM reminders ORDER BY due_date ASC").fetchall()),
                "memories": rows_to_dicts(c.execute("SELECT * FROM memories ORDER BY taken_on DESC").fetchall()),
            }
        resp = jsonify(payload)
        resp.headers["Content-Disposition"] = f'attachment; filename="frenchie-hq-backup-{date.today().isoformat()}.json"'
        return resp

    return app


if __name__ == "__main__":
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "5050"))
    lan_ip = detect_lan_ip()
    print(f"\nFrenchie HQ is running!")
    print(f"  Desktop:           http://127.0.0.1:{port}")
    print(f"  Phone (same WiFi): http://{lan_ip}:{port}\n")
    application = create_app()
    application.run(host=host, port=port, debug=False)
