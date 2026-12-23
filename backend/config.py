"""Edit the quoted values here for local use. No .env file is needed.
Keep this file private. System environment variables take precedence.
"""

import os

# 1. MongoDB Community on your PC, or paste the MongoDB Atlas Drivers URI.
MONGODB_URI = "mongodb+srv://bhuvadpranav2005_db_user:Pranav2005@cluster0.pgnjwkd.mongodb.net/"
MONGODB_DATABASE = "kisan_mitra"

# 2. One Google AI Studio key for both AI features. Use a second key only if desired.
GEMINI_API_KEY = "AQ.Ab8RN6KknGDYaM18Yc4NrJ-X6ifK4eFwzPHE6uyMIpIIhE3h1w"
GEMINI_SCAN_API_KEY = "AQ.Ab8RN6KknGDYaM18Yc4NrJ-X6ifK4eFwzPHE6uyMIpIIhE3h1w"  # optional, falls back to GEMINI_API_KEY
GEMINI_CHAT_MODEL = "gemini-3.1-flash-lite"
GEMINI_SCAN_MODEL = "gemini-3.1-flash-lite"

# 3. Government of India OGD portal API key for daily mandi prices.
DATA_GOV_API_KEY = ""

# Optional settings. Blank SECRET_KEY generates a new private session key per launch.
SECRET_KEY = ""
COOKIE_SECURE = False  # set True only on HTTPS
REQUIRE_AI_LOGIN = False  # True for a shared installation

# WeatherAPI.com configuration
WEATHER_API_KEY = os.getenv("91ef93856ddd4ffcbb0194345262312", "")

for name in list(globals()):
    if name.isupper() and name in os.environ:
        value = os.environ[name].strip()
        globals()[name] = (value.lower() in ("true", "1", "yes")
                           if isinstance(globals()[name], bool) else value)
