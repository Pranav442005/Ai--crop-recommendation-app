"""Run with python -m unittest discover -s tests -v from the project root.
KM_TEST_MONGO_URI enables the MongoDB integration tests on a temporary database.
No real provider key is used.
"""

import base64
import os
import secrets
import sys
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "kisan_mitra_backend"))
import app
import config
import services as svc

HEADER = {"X-Kisan-Request": "1"}


def image_file():
    f = BytesIO()
    Image.new("RGB", (800, 600), "green").save(f, "PNG")
    f.seek(0)
    return f, "test.png"


class PublicTests(unittest.TestCase):
    def setUp(self):
        self.c = app.app.test_client()
        app._limits.clear()
        for name, value in {
            "GEMINI_API_KEY": "",
            "GEMINI_SCAN_API_KEY": "",
            "DATA_GOV_API_KEY": "",
            "REQUIRE_AI_LOGIN": False,
        }.items():
            p = patch.object(config, name, value)
            p.start()
            self.addCleanup(p.stop)
        for fn in (svc.prices, svc.forecast, svc.places):
            fn.cache_clear()

    def test_home_and_boundaries(self):
        with self.c.get("/") as r:
            self.assertIn(b"Kisan Mitra", r.data)
            self.assertIn("Content-Security-Policy", r.headers)
        self.assertEqual(404, self.c.get("/config.py").status_code)
        self.assertEqual(404, self.c.get("/assets/../config.py").status_code)
        self.assertEqual(403, self.c.post("/api/register", json={}).status_code)
        self.assertEqual(401, self.c.get("/api/activity").status_code)

    def test_blank_keys(self):
        self.assertFalse(self.c.get("/api/session").json["scan"])
        self.assertEqual(
            self.c.post("/api/chat", json={"message": "Hi"}, headers=HEADER).status_code, 503
        )
        self.assertEqual(
            self.c.post("/api/scan", data={"image": image_file()}, headers=HEADER).status_code, 503
        )
        self.assertEqual(self.c.get("/api/market?state=Maharashtra").status_code, 503)

    def test_invalid_image(self):
        r = self.c.post("/api/scan", data={"image": (BytesIO(b"fake"), "leaves.jpg")}, headers=HEADER)
        self.assertEqual(400, r.status_code)

    def test_csv(self):
        records = b"State,District,Market,Commodity,Arrival_Date,Modal_Price\nMaharashtra,Pune,Example,Maize,15/04/2025,2000\nBad,,,,,\n"
        data = self.c.post(
            "/api/market/import", data={"file": (BytesIO(records), "a.csv")}, headers=HEADER
        ).json
        self.assertEqual(1, data["skipped"])
        self.assertEqual("2025-04-15", data["rows"][0]["date"])

    @patch("services.request_json")
    def test_mandi_query(self, provider):
        config.DATA_GOV_API_KEY = "mock-test"
        provider.return_value = {
            "records": [
                {
                    "market": "Demo",
                    "commodity": "Rice",
                    "modal_price": "2,300",
                    "arrival_date": "21/11/2025",
                }
            ],
            "total": "101",
        }
        r = self.c.get("/api/market?state=Maharashtra&district=Pune&commodity=Rice")
        self.assertEqual(2300, r.json["rows"][0]["modal"])
        self.assertTrue(r.json["more"])
        self.assertEqual("Pune", provider.call_args.kwargs["params"]["filters[district]"])
        self.assertNotIn("mock-test", r.text)

    @patch("services.request_json")
    def test_weather(self, provider):
        self.assertEqual(400, self.c.get("/api/weather?lat=nan&lon=10").status_code)
        provider.return_value = {
            "current": {"temperature_2m": 24},
            "daily": {"time": ["2026-01-02"], "precipitation_sum": [3.2]},
        }
        self.assertEqual(
            3.2, self.c.get("/api/weather?lat=18&lon=73").json["days"][0]["precipitation_sum"]
        )

    @patch("services.request_json")
    def test_image_payload(self, provider):
        import json

        config.GEMINI_SCAN_API_KEY = "mock-scan"
        provider.return_value = {
            "candidates": [
                {"content": {"parts": [{"text": json.dumps(dict.fromkeys(svc.FIELDS, "Uncertain"))}]}}
            ]
        }
        r = self.c.post(
            "/api/scan", data={"image": image_file(), "language": "Marathi"}, headers=HEADER
        )
        self.assertFalse(r.json["saved"])
        self.assertEqual("Uncertain", r.json["result"]["assessment"])
        payload = provider.call_args.kwargs["json"]
        self.assertIn("Marathi", payload["systemInstruction"]["parts"][0]["text"])
        raw = payload["contents"][0]["parts"][0]["inlineData"]
        self.assertEqual("JPEG", Image.open(BytesIO(base64.b64decode(raw["data"]))).format)

    @patch("services.request_json")
    def test_guest_chat(self, provider):
        config.GEMINI_API_KEY = "mock-chat"
        provider.return_value = {"candidates": [{"content": {"parts": [{"text": "test reply"}]}}]}
        r = self.c.post(
            "/api/chat",
            headers=HEADER,
            json={"message": "irrigation", "history": [{"question": "q", "reply": "a"}]},
        )
        self.assertEqual("test reply", r.json["reply"])
        self.assertEqual(3, len(provider.call_args.kwargs["json"]["contents"]))
        provider.return_value = {"candidates": []}
        self.assertEqual(
            502, self.c.post("/api/chat", headers=HEADER, json={"message": "hello"}).status_code
        )


@unittest.skipUnless(os.environ.get("KM_TEST_MONGO_URI"), "Set KM_TEST_MONGO_URI to test MongoDB")
class DatabaseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.name = "km_test_" + secrets.token_hex(8)
        cls.overrides = patch.multiple(
            config, MONGODB_URI=os.environ["KM_TEST_MONGO_URI"], MONGODB_DATABASE=cls.name
        )
        cls.overrides.start()
        app._db = None

    @classmethod
    def tearDownClass(cls):
        if app._db is not None:
            client = app._db.client
            client.drop_database(cls.name)
            client.close()
        app._db = None
        cls.overrides.stop()

    def test_accounts_reports_and_privacy(self):
        c = app.app.test_client()
        acct = {"name": "Test", "mobile": "9000000001", "password": "local-test-example"}
        self.assertEqual(201, c.post("/api/register", json=acct, headers=HEADER).status_code)
        self.assertEqual(409, c.post("/api/register", json=acct, headers=HEADER).status_code)
        self.assertNotIn("password", c.get("/api/session").json["user"])
        self.assertNotEqual(acct["password"], app.db().users.find_one()["password"])
        self.assertEqual(
            200,
            c.put("/api/profile", json={"name": "Test", "crop": "Maize"}, headers=HEADER).status_code,
        )
        note = c.post(
            "/api/notes",
            json={"date": "2026-01-02", "title": "Sowing", "cost": "275.50"},
            headers=HEADER,
        ).json["entry"]
        self.assertEqual(note["cost"], 27550)
        with patch("services.scan_image", return_value=dict.fromkeys(svc.FIELDS, "test")):
            self.assertTrue(
                c.post("/api/scan", data={"image": image_file()}, headers=HEADER).json["saved"]
            )
        with patch("services.respond", return_value="test") as answer:
            chat = c.post("/api/chat", json={"message": "one"}, headers=HEADER).json
            c.post("/api/chat", json={"message": "two", "thread": chat["thread"]}, headers=HEADER)
            self.assertEqual(1, len(answer.call_args.args[0]))
        c.post("/api/logout", headers=HEADER)
        self.assertEqual(401, c.get("/api/activity").status_code)
        c.post("/api/register", json={**acct, "mobile": "9000000002"}, headers=HEADER)
        self.assertEqual([], c.get("/api/activity").json["items"])
        self.assertEqual(404, c.delete("/api/activity/" + note["_id"], headers=HEADER).status_code)
        self.assertEqual(200, c.post("/api/login", json=acct, headers=HEADER).status_code)
        self.assertEqual(4, len(c.get("/api/activity").json["items"]))
        self.assertEqual(200, c.delete("/api/activity/" + note["_id"], headers=HEADER).status_code)
        self.assertEqual(3, len(c.get("/api/activity").json["items"]))
