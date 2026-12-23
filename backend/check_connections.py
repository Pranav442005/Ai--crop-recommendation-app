"""Optional terminal checks. Does not print secrets or send a photo or chat message."""

import time

import config
import services as svc
from pymongo import MongoClient
from pymongo.errors import PyMongoError


def check(label, fn):
    try:
        result = fn()
        print(f"[OK]   {label} - {result}")
    except svc.Problem as exc:
        print(f"[FAIL] {label} - {exc.message}")
    except (PyMongoError, ValueError, TypeError, KeyError, OSError) as exc:
        print(f"[FAIL] {label} - {type(exc).__name__}. Check configuration and connectivity.")


def database():
    if not config.MONGODB_URI:
        raise svc.Problem("No connection string.")
    with MongoClient(
        config.MONGODB_URI, serverSelectionTimeoutMS=4000, connectTimeoutMS=4000
    ) as client:
        client[config.MONGODB_DATABASE].command("ping")
        return "MongoDB replied to ping"


def weather():
    data = svc.forecast(18.52, 73.86, int(time.time() // 900))
    return f"Pune forecast received for {len(data['days'])} days"


def geo():
    data = svc.places("Chiplun", int(time.time() // 86400))
    return f"{len(data)} search results"


def market():
    data = svc.prices("Maharashtra", "", "", 0, int(time.time() // 1800))
    return f"{len(data['rows'])} Maharashtra quotes in the first page"


def model_info(model, key):
    info = svc.request_json(
        "Gemini",
        "https://generativelanguage.googleapis.com/v1beta/models/" + model,
        headers={"x-goog-api-key": key},
    )
    if "generateContent" not in info.get("supportedGenerationMethods", []):
        raise svc.Problem("No generateContent capability reported for that model.")
    return f"{model} available for generateContent. No inference was requested."


if __name__ == "__main__":
    check("MongoDB", database)
    check("WeatherAPI forecast", weather)
    check("WeatherAPI city search", geo)
    if config.DATA_GOV_API_KEY:
        check("AGMARKNET", market)
    else:
        print("[SKIP] No DATA_GOV_API_KEY. CSV mode is available.")
    for feature, model, key in (
        ("chat", config.GEMINI_CHAT_MODEL, config.GEMINI_API_KEY),
        ("scan", config.GEMINI_SCAN_MODEL, config.GEMINI_SCAN_API_KEY or config.GEMINI_API_KEY),
    ):
        if key:
            check(f"Gemini {feature}", lambda model=model, key=key: model_info(model, key))
        else:
            print(f"[SKIP] No Gemini key for {feature}.")
