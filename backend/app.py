"""Kisan Mitra. One local origin serves the UI and the Flask API."""

import os
import re
import secrets
import time
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta
from functools import wraps
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit

import config
import services as svc
from flask import Flask, jsonify, request, send_from_directory, session
from pymongo import DESCENDING, MongoClient
from pymongo.errors import DuplicateKeyError, PyMongoError
from services import Problem
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

FRONT = Path(__file__).resolve().parents[1] / "crop_app"
app = Flask(__name__, static_folder=None)
app.config.update(
    SECRET_KEY=config.SECRET_KEY or secrets.token_hex(32),
    MAX_CONTENT_LENGTH=9 * 1024 * 1024,
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=config.COOKIE_SECURE,
    PERMANENT_SESSION_LIFETIME=timedelta(days=7),
)
app.json.ensure_ascii = False
_db = None
_lock = Lock()
_limits = defaultdict(deque)
_digest = generate_password_hash(secrets.token_hex(20))


def db():
    global _db
    if _db is None:
        with _lock:
            if _db is None:
                if not config.MONGODB_URI:
                    raise Problem("Enter MONGODB_URI in config.py.", 503)
                client = None
                try:
                    client = MongoClient(
                        config.MONGODB_URI,
                        serverSelectionTimeoutMS=2800,
                        connectTimeoutMS=4000,
                        socketTimeoutMS=8500,
                    )
                    database = client[config.MONGODB_DATABASE]
                    database.users.create_index("mobile", unique=True)
                    database.activity.create_index([("owner", 1), ("at", DESCENDING)])
                    _db = database
                except (ValueError, TypeError, PyMongoError):
                    if client is not None:
                        client.close()
                    raise Problem(
                        "MongoDB unavailable. Start MongoDB or check the URI and database access.", 503
                    ) from None
    return _db


def rate(group, count):
    now = time.monotonic()
    key = (request.remote_addr, group)
    with _lock:
        q = _limits[key]
        while q and q[0] < now - 60:
            q.popleft()
        if len(q) >= count:
            raise Problem("Please wait a minute and try again.", 429)
        q.append(now)


@app.before_request
def same_origin():
    if request.path.startswith("/api/"):
        if request.method not in ("GET", "HEAD"):
            origin = request.headers.get("Origin")
            if request.headers.get("X-Kisan-Request") != "1" or (
                origin and urlsplit(origin).netloc != request.host
            ):
                raise Problem("Open Kisan Mitra and try again from this site.", 403)
        rate("all", 150)


@app.after_request
def protection(response):
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    response.headers.update(
        {
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "Permissions-Policy": "camera=(self), geolocation=(self), microphone=()",
            "Content-Security-Policy": (
                "default-src 'self'; img-src 'self' blob: data:; "
                "media-src 'self' blob:; object-src 'none'; "
                "frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
            ),
        }
    )
    return response


@app.errorhandler(Exception)
def errors(exc):
    if isinstance(exc, Problem):
        return jsonify(error=exc.message), exc.status
    if isinstance(exc, HTTPException):
        return jsonify(
            error="Request too large. Try a smaller file." if exc.code == 413 else exc.description
        ), exc.code
    if isinstance(exc, PyMongoError):
        return jsonify(error="Cannot reach MongoDB. Check your database and try again."), 503
    app.logger.error("Unexpected %s at %s", type(exc).__name__, request.path)
    return jsonify(error="The server could not complete this request."), 500


def text(data, key, size=120, required=False):
    val = data.get(key, "")
    if not isinstance(val, str) or len(val) > size or (required and not val.strip()):
        raise Problem(f"Check {key.replace('_', ' ')} (maximum {size} characters).")
    return val.strip()


def payload():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise Problem("Expected a JSON object.")
    return data


def user():
    uid = session.get("uid")
    if uid:
        doc = db().users.find_one({"_id": uid}, {"password": 0})
        if doc:
            doc.pop("_id")
            return doc
        session.clear()
    return None


def signed(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not user():
            raise Problem("Please sign in again.", 401)
        return fn(*args, **kwargs)

    return wrapper


def activity(kind, **fields):
    return dict(
        _id=secrets.token_hex(12),
        owner=session["uid"],
        kind=kind,
        at=datetime.now(UTC).isoformat(timespec="milliseconds"),
        **fields,
    )


def external(doc):
    return {k: v for k, v in doc.items() if k != "owner"}


@app.get("/")
def index():
    return send_from_directory(FRONT, "index.html")


@app.get("/assets/<path:name>")
def asset(name):
    return send_from_directory(FRONT / "assets", name)


@app.get("/ui/<name>")
def ui(name):
    if not name.endswith((".js", ".css")):
        raise Problem("Unknown file.", 404)
    return send_from_directory(FRONT, name)


@app.get("/api/health")
def health():
    available = False
    try:
        available = bool(db().command("ping")["ok"])
    except (Problem, PyMongoError):
        pass
    return jsonify(
        server="running", mongodb="connected" if available else "unavailable", **capabilities()
    )


def capabilities():
    return {
        "scan": bool(config.GEMINI_SCAN_API_KEY or config.GEMINI_API_KEY),
        "chat": bool(config.GEMINI_API_KEY),
        "market": bool(config.DATA_GOV_API_KEY),
        "loginRequired": config.REQUIRE_AI_LOGIN,
    }


@app.get("/api/session")
def status():
    return jsonify(user=user(), **capabilities())


@app.post("/api/<any(register,login):action>")
def authenticate(action):
    rate("auth", 12)
    data = payload()
    mobile = re.sub(r"[\s-]", "", text(data, "mobile", 20)).removeprefix("+91")
    password = data.get("password")
    if not re.fullmatch("[6-9][0-9]{9}", mobile):
        raise Problem("Enter a 10-digit Indian mobile number.")
    if not isinstance(password, str) or len(password.strip()) < 8 or len(password) > 128:
        raise Problem("Use a password of 8 to 128 characters.")
    if action == "register":
        doc = {
            "_id": secrets.token_hex(12),
            "name": text(data, "name", 70, True),
            "mobile": mobile,
            "password": generate_password_hash(password),
            "farm": "",
            "area": "",
            "soil": "",
            "crop": "",
            "place": "",
        }
        try:
            db().users.insert_one(doc)
        except DuplicateKeyError:
            raise Problem("This number is already registered. Sign in instead.", 409) from None
    else:
        doc = db().users.find_one({"mobile": mobile})
        if not check_password_hash(doc["password"] if doc else _digest, password) or not doc:
            raise Problem("Check your mobile number and password.", 401)
    session.clear()
    session["uid"] = doc["_id"]
    session.permanent = True
    return jsonify(user=user()), 201 if action == "register" else 200


@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify(ok=True)


@app.put("/api/profile")
@signed
def update_profile():
    data = payload()
    profile = {
        k: text(data, k, 70, k == "name") for k in ("name", "farm", "area", "soil", "crop", "place")
    }
    if profile["area"] and not re.fullmatch(r"[0-9]{1,6}(\.[0-9]{1,3})?", profile["area"]):
        raise Problem("Use a positive number of acres.")
    db().users.update_one({"_id": session["uid"]}, {"$set": profile})
    return jsonify(user=user())


@app.get("/api/places")
def find_places():
    q = text(request.args, "q", 85, True)
    if len(q) < 2:
        raise Problem("Enter at least two letters.")
    return jsonify(places=svc.places(q, int(time.time() // 86400)))


@app.get("/api/weather")
def weather():
    lat = svc.coordinate(request.args.get("lat"), 90)
    lon = svc.coordinate(request.args.get("lon"), 180)
    return jsonify(svc.forecast(lat, lon, int(time.time() // 900)))


@app.get("/api/market")
def market():
    page = request.args.get("page", "0")
    if not re.fullmatch(r"[0-9]{1,3}", page):
        raise Problem("Invalid page.")
    return jsonify(
        svc.prices(
            text(request.args, "state", 65, True),
            text(request.args, "district", 65),
            text(request.args, "commodity", 75),
            int(page),
            int(time.time() // 1800),
        )
    )


@app.post("/api/market/import")
def import_market():
    rate("files", 8)
    return jsonify(svc.parse_csv(request.files.get("file")))


def ai_access():
    rate("ai", 12)
    signed_in = bool(user())
    if not signed_in and config.REQUIRE_AI_LOGIN:
        raise Problem("Sign in to use AI tools.", 401)
    return signed_in


@app.post("/api/scan")
def scan():
    keep = ai_access()
    language = text(request.form, "language", 20) or "English"
    notes = text(request.form, "notes", 500)
    image = svc.prepare_image(request.files.get("image"))
    result = svc.scan_image(image, language, notes)
    saved = False
    if keep:
        try:
            db().activity.insert_one(activity("scan", result=result, language=language, notes=notes))
            saved = True
        except PyMongoError:
            pass  # A generated answer is still useful if a database write fails.
    return jsonify(result=result, saved=saved)


@app.post("/api/chat")
def chat():
    keep = ai_access()
    data = payload()
    message = text(data, "message", 2000, True)
    lang = text(data, "language", 20) or "English"
    thread = text(data, "thread", 24)
    if thread and not re.fullmatch("[a-f0-9]{24}", thread):
        raise Problem("Invalid conversation.")
    history = []
    if keep and thread:
        history = list(
            db()
            .activity.find({"owner": session["uid"], "kind": "chat", "thread": thread})
            .sort("at", DESCENDING)
            .limit(6)
        )[::-1]
        if not history:
            raise Problem("Conversation missing. Start a new chat.", 404)
    elif not keep:
        turns = data.get("history", [])
        if not isinstance(turns, list) or any(not isinstance(t, dict) for t in turns):
            raise Problem("Invalid conversation.")
        history = [
            {"question": text(t, "question", 2000), "reply": text(t, "reply", 12000)}
            for t in turns[-6:]
        ]
    thread = thread or secrets.token_hex(12)
    reply = svc.respond(history, message, lang)
    saved = False
    if keep:
        try:
            db().activity.insert_one(
                activity("chat", thread=thread, question=message, reply=reply, language=lang)
            )
            saved = True
        except PyMongoError:
            pass
    return jsonify(reply=reply, thread=thread, saved=saved)


@app.get("/api/activity")
@signed
def get_activity():
    query = {"owner": session["uid"]}
    kind = text(request.args, "kind", 15)
    if kind:
        query["kind"] = kind
    entries = db().activity.find(query, {"owner": 0}).sort("at", DESCENDING).limit(201)
    docs = list(entries)
    return jsonify(items=docs[:200], truncated=len(docs) > 200)


@app.post("/api/notes")
@signed
def note():
    data = payload()
    day = text(data, "date", 10, True)
    try:
        datetime.strptime(day, "%Y-%m-%d")
    except ValueError:
        raise Problem("Check the date.") from None
    cost = text(data, "cost", 15) or "0"
    if not re.fullmatch(r"[0-9]{1,9}(\.[0-9]{1,2})?", cost):
        raise Problem("Enter a non-negative expense with up to two decimal places.")
    doc = activity(
        "note",
        date=day,
        title=text(data, "title", 90, True),
        notes=text(data, "notes", 1500),
        cost=round(float(cost) * 100),
    )
    db().activity.insert_one(doc)
    return jsonify(entry=external(doc)), 201


@app.delete("/api/activity/<entry>")
@signed
def delete_activity(entry):
    query = {"owner": session["uid"], "_id": entry}
    found = db().activity.find_one(query)
    if not found:
        raise Problem("Entry not found.", 404)
    if found["kind"] == "chat":
        db().activity.delete_many({"owner": session["uid"], "kind": "chat", "thread": found["thread"]})
    else:
        db().activity.delete_one(query)
    return jsonify(ok=True)

@app.route("/api/test-weather")
def test_weather():
    import requests

    url = "https://api.open-meteo.com/v1/forecast"

    params = {
        "latitude": 18.52,
        "longitude": 73.85,
        "current_weather": "true"
    }

    try:
        response = requests.get(url, params=params, timeout=15)

        return {
            "status_code": response.status_code,
            "response": response.json()
        }

    except Exception as e:
        return {"error": str(e)}, 500


if __name__ == "__main__":
    from waitress import serve

    port = int(os.environ.get("PORT", "5000"))
    print(f"Open Kisan Mitra at http://127.0.0.1:{port}   |   Stop with Ctrl+C", flush=True)
    serve(app, host="127.0.0.1", port=port, threads=8, max_request_body_size=10 * 1024 * 1024)
