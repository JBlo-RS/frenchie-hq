"""Automated test suite for Frenchie HQ."""

from __future__ import annotations

import io
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from app import create_app
from safety import evaluate_walk_safety


class SafetyEngineTests(unittest.TestCase):
    def test_cool_walk_is_safe(self):
        res = evaluate_walk_safety(temp_c=15.0, humidity=45.0, sun_exposure="shade", surface="grass")
        self.assertEqual(res["level"], "safe")
        self.assertGreaterEqual(res["recommended_max_minutes"], 30)
        self.assertIsNone(res["pavement_warning"])

    def test_hot_humid_direct_sun_is_danger(self):
        res = evaluate_walk_safety(temp_c=31.0, humidity=75.0, sun_exposure="direct_sun", surface="asphalt")
        self.assertEqual(res["level"], "danger")
        self.assertLessEqual(res["recommended_max_minutes"], 5)
        self.assertIsNotNone(res["pavement_warning"])

    def test_freezing_cold_recommends_coat(self):
        res = evaluate_walk_safety(temp_c=-3.0, humidity=50.0)
        self.assertIn(res["level"], ("caution", "high_risk"))
        self.assertIn("coat", res["tips"][0].lower())


class FrenchieHQApiTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        tmp_path = Path(self.tmp.name)
        self.app = create_app(
            db_path=tmp_path / "test.db",
            upload_dir=tmp_path / "uploads",
        )
        self.client = self.app.test_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_initial_seed_has_two_female_frenchies(self):
        res = self.client.get("/api/overview")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(len(data["dogs"]), 2)
        for dog in data["dogs"]:
            self.assertEqual(dog["sex"], "Female")
            self.assertEqual(dog["breed"], "French Bulldog")
        self.assertGreaterEqual(len(data["reminders"]), 1)
        self.assertEqual(len(data["memories"]), 1)

    def test_update_dog_profile(self):
        res = self.client.patch("/api/dogs/1", json={"name": "Bella", "target_weight_kg": 10.2})
        self.assertEqual(res.status_code, 200)
        dog = res.get_json()
        self.assertEqual(dog["name"], "Bella")
        self.assertAlmostEqual(dog["target_weight_kg"], 10.2)

    def test_log_care_for_both_girls_and_delete(self):
        res = self.client.post("/api/logs", json={"dog_id": "both", "category": "meal", "title": "Breakfast"})
        self.assertEqual(res.status_code, 201)
        created = res.get_json()["created"]
        self.assertEqual(len(created), 2)

        del_res = self.client.delete(f"/api/logs/{created[0]['id']}")
        self.assertEqual(del_res.status_code, 200)

    def test_weight_and_reminder_crud(self):
        w = self.client.post("/api/weights", json={"dog_id": 1, "weight_kg": 10.4, "recorded_on": "2026-12-13"})
        self.assertEqual(w.status_code, 201)

        rem = self.client.post("/api/reminders", json={"title": "Annual vaccine", "dog_id": 2, "due_date": "2027-01-15"})
        self.assertEqual(rem.status_code, 201)
        rem_id = rem.get_json()["id"]

        done = self.client.patch(f"/api/reminders/{rem_id}", json={"completed": True})
        self.assertEqual(done.status_code, 200)
        self.assertEqual(done.get_json()["completed"], 1)

    def test_photo_memory_and_avatar_upload(self):
        buf = io.BytesIO()
        Image.new("RGB", (600, 400), color=(200, 140, 90)).save(buf, format="JPEG")
        buf.seek(0)
        res = self.client.post(
            "/api/memories",
            data={"photo": (buf, "walk.jpg"), "title": "Park Walk", "dog_id": "both"},
            content_type="multipart/form-data",
        )
        self.assertEqual(res.status_code, 201)
        mem = res.get_json()
        self.assertTrue(mem["image_url"].startswith("/static/uploads/memory-"))

        buf2 = io.BytesIO()
        Image.new("RGB", (500, 500), color=(40, 40, 48)).save(buf2, format="PNG")
        buf2.seek(0)
        av = self.client.post(
            "/api/dogs/2/avatar",
            data={"photo": (buf2, "face.png")},
            content_type="multipart/form-data",
        )
        self.assertEqual(av.status_code, 200)
        self.assertTrue(av.get_json()["avatar_url"].startswith("/static/uploads/avatar-"))

    def test_safety_api_fahrenheit_and_vet_report_page(self):
        s = self.client.get("/api/safety?temp=88&unit=F&humidity=70&sun=direct_sun&surface=asphalt")
        self.assertEqual(s.status_code, 200)
        self.assertEqual(s.get_json()["level"], "danger")

        rep = self.client.get("/vet-report/1")
        self.assertEqual(rep.status_code, 200)
        self.assertIn(b"Vet Summary", rep.data)

    def test_index_and_export_endpoints(self):
        idx = self.client.get("/")
        self.assertEqual(idx.status_code, 200)
        self.assertIn(b"Frenchie HQ", idx.data)

        exp = self.client.get("/api/export")
        self.assertEqual(exp.status_code, 200)
        payload = exp.get_json()
        self.assertEqual(len(payload["dogs"]), 2)
        self.assertIn("exported_at", payload)

    def test_pwa_manifest_service_worker_and_network_info(self):
        with self.client.get("/manifest.json") as man:
            self.assertEqual(man.status_code, 200)
            mdata = man.get_json()
            self.assertEqual(mdata["display"], "standalone")
            self.assertEqual(mdata["name"], "Frenchie HQ")

        with self.client.get("/sw.js") as sw:
            self.assertEqual(sw.status_code, 200)
            self.assertEqual(sw.headers.get("Service-Worker-Allowed"), "/")

        with self.client.get("/static/icons/icon-192.png") as icon:
            self.assertEqual(icon.status_code, 200)

        with self.client.get("/api/network") as net:
            self.assertEqual(net.status_code, 200)
            self.assertIn("phone_url", net.get_json())


if __name__ == "__main__":
    unittest.main()
