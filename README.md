# Kisan Mitra

A responsive farm dashboard with a Python Flask backend, MongoDB, and a plain HTML, CSS and JavaScript frontend. One local process serves the entire application.

## Run on Windows

1. Extract the ZIP fully. Open the **KisanMitra** folder containing **run_windows.bat**.
2. Install [Python](https://www.python.org/downloads/windows/) 3.11 or later. Python 3.13 is a suitable choice for Windows. Enable the Python launcher or add Python to PATH.
3. Start [MongoDB Community](https://www.mongodb.com/try/download/community) on your PC or use [MongoDB Atlas](https://www.mongodb.com/atlas/database). For a first look, guest mode works even if MongoDB is offline.
4. Open **kisan_mitra_backend/config.py** in VS Code. Fill the settings below. You can leave AI and market keys blank to explore the app.
5. Double-click **run_windows.bat**. Keep its window open. It creates a Python virtual environment and installs packages on first use. Internet access is required to install packages.
6. Open [http://127.0.0.1:5000](http://127.0.0.1:5000) in Chrome or Edge. To save scans, sign in before analysing. For a new account, choose **Sign in → Create account**. Use a name, a 10-digit Indian mobile number and a password of at least eight characters.
7. Press Ctrl+C to stop the server. Restart after editing any settings. The launcher normally keeps the installed packages.

The server hosts both folders. Opening the HTML file directly or using VS Code Live Server bypasses Flask.

## Settings

No .env file is needed. Edit only the quoted values in **kisan_mitra_backend/config.py**. System environment variables with these names override the file. The backup **config.example.py** is only a template.

| Variable | Value and purpose |
| --- | --- |
| MONGODB_URI | Defaults to mongodb://127.0.0.1:27017 for MongoDB Community. Replace the entire value with your Atlas connection string if using Atlas. |
| MONGODB_DATABASE | Defaults to kisan_mitra. The application creates users and activity collections and indexes automatically. |
| GEMINI_API_KEY | Paste a key from [Google AI Studio](https://aistudio.google.com/apikey) here. This single key covers both image analysis and chat. |
| GEMINI_SCAN_API_KEY | Optional override for scan requests only. Leave blank to share the main key. |
| GEMINI_CHAT_MODEL and GEMINI_SCAN_MODEL | Both default to gemini-3.1-flash-lite. Use a model available to your project. The scanner needs image input and structured JSON output. |
| DATA_GOV_API_KEY | Sign in to [Open Government Data India](https://data.gov.in/user) and generate your own API key. This enables the AGMARKNET feed. CSV import works without the key. |
| SECRET_KEY | Leave blank for a random signing key on each launch. Existing accounts and records persist in MongoDB, but you must sign in again after a restart. Use a private random value for stable sessions. |
| COOKIE_SECURE and REQUIRE_AI_LOGIN | Both default to False for local testing. A shared HTTPS installation should require login for AI and set secure cookies. |

### MongoDB Atlas

Create a database user with read and write permissions for the configured database, permit your current IP address, then choose **Connect → Drivers → Python**. Use the complete connection string with its database username and password. Encode special characters in the password as required by the [MongoDB URI format](https://www.mongodb.com/docs/manual/reference/connection-string/). An Atlas website login and a database user are separate credentials. For local MongoDB, check the MongoDB service in Windows Services. Compass is a database client.

### Keyless services and usage limits

- [Open-Meteo forecast](https://open-meteo.com/en/docs) provides seven days of weather, precipitation and reference evapotranspiration. [Open-Meteo location search](https://open-meteo.com/en/docs/geocoding-api) uses GeoNames. The dashboard starts in Pune. Select the location to search India or allow GPS. Forecasts use Indian Standard Time. The app caches weather for up to 15 minutes, city searches for up to a day, and price queries for up to 30 minutes.
- Browser geolocation, camera capture and file upload need no service key. The app asks for permission only after you request the feature.
- The [free Open-Meteo endpoint](https://open-meteo.com/en/pricing) is for non-commercial use and has usage limits. Check [Gemini pricing and data use](https://ai.google.dev/gemini-api/docs/pricing) before enabling it. Model availability, free quotas and billing depend on your account. Do not send confidential images, messages or identifying details.
- AGMARKNET quotes are daily wholesale reports from the Directorate of Marketing and Inspection, Ministry of Agriculture and Farmers Welfare, India. Check the **arrival date** rather than assuming a current transaction price. Availability varies by mandi. [Source and licence](https://www.data.gov.in/catalog/current-daily-price-various-commodities-various-markets-mandi) · [OGD help](https://data.gov.in/help).
- Supabase, OpenWeatherMap, Google Maps, a separate camera service and Google OAuth credentials are unnecessary for this build.

## Using the app

**Crop scan.** Upload, drag a photo onto the scan area, or select **Use camera → Take photo**. Choose the response language, optionally describe the crop, then press **Analyse photo**. The browser accepts JPEG, PNG and WebP up to 20 MB, resizes the image and sends it to the backend only when you analyse it. Convert HEIC to JPEG first. The server checks the image, strips metadata, and sends a JPEG plus your notes to Gemini. MongoDB retains the text result for signed-in users. The app does not store original photos. A photo suggests possible causes. Verify important crop decisions with a local agricultural officer.

**AI chat.** Choose English, Hindi or Marathi. Send with Enter and use Shift+Enter for a line break. The interface remains in English. Up to six recent exchanges accompany follow-up questions. Signed-in users can reopen and delete conversations. Guest chat and scan results are temporary. Use **Ask about this scan** to prepare a follow-up based on the assessment. The field guide can also prepare a crop-planning question.

**Market.** Choose a state, optionally enter district and commodity, then use **Find prices**. Use the official spellings and try state only if a search is empty. Each page shows up to 100 quotes, with minimum, maximum and modal prices in ₹ per quintal. Sorting applies to the returned page. A change appears only when two distinct, unambiguous dates exist for the same market, crop, variety and grade in the current page or CSV. The API resource is [9ef84268-d588-465a-a308-a864a43d0070](https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi).

**No market key yet.** Get a price file from the government dataset or fill the included **mandi_template.csv** with your own verified quotes. It contains a header only. Save UTF-8 CSV with DD/MM/YYYY dates and rupees per quintal. Choose **Market → Import CSV**. The server parses up to 3 MB or 10,000 records, and returns results to this tab without writing to MongoDB. Close the CSV to return to the API. Incomplete quotes are skipped. No fabricated prices appear when the provider is unavailable.

**My farm.** Add village, soil type, area and crop information. Create field notes and optional expenses. **Farm reports → Print report → Save as PDF** exports the records shown. The farm view fetches the most recent 200 activity records, and the report totals include visible notes and scans. Scan history and conversation lists each show up to 200 recent records. Deleting a chat removes the full thread.

**Crop advisory and irrigation.** The crop guide covers wheat, rice, maize and sugarcane using broad Indian seasons. It is a planning guide. The irrigation calculator converts a user-selected water depth to litres. The forecast's reference ET₀ is for grass and cannot determine an individual field's irrigation requirement by itself. See [Maharashtra crop information](https://mahaagx.maharashtra.gov.in/stories/crop/), [Indian seasons](https://ies.gov.in/arthapedia/concept/cropping-seasons-india-kharif-rabi) and [FAO irrigation guidance](https://www.fao.org/4/s2022e/s2022e04.htm).

## Alternate PowerShell commands

Open PowerShell in the extracted folder. The virtual environment does not need activation.

~~~powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r .\kisan_mitra_backend\requirements.txt
.\.venv\Scripts\python.exe .\kisan_mitra_backend\app.py
~~~

If the Python launcher is missing, use python in place of py -3. If port 5000 is busy, set the port before starting the server.

~~~powershell
$env:PORT = "5050"
.\.venv\Scripts\python.exe .\kisan_mitra_backend\app.py
~~~

Then use [http://127.0.0.1:5050](http://127.0.0.1:5050). On macOS or Linux use python3 -m venv .venv and .venv/bin/python instead of the Windows executable path.

## Test on your Android phone

With the server running on your Windows laptop and Android SDK Platform Tools installed, connect your own phone by USB, turn on USB debugging and approve the computer. In a second PowerShell terminal run the following commands.

~~~powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices
& $adb reverse tcp:5000 tcp:5000
~~~

Open **http://localhost:5000** in Chrome on your phone and grant camera access. This keeps the server on the laptop's loopback interface. If several devices appear, insert -s DEVICE_SERIAL before reverse. Remove the forwarding when finished.

~~~powershell
& $adb reverse --remove tcp:5000
~~~

A separate device's localhost normally refers to itself. [Android's port forwarding guide](https://developer.android.com/develop/ui/views/layout/webapps/access-local-server) describes the USB method. A deployed site needs HTTPS for [browser camera access](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia). File upload remains available when camera access is denied.

## Check connections and run tests

- In the footer, **Connection status** checks MongoDB and shows which keys are configured. [The health endpoint](http://127.0.0.1:5000/api/health) gives the same status as JSON. A configured key may still have an access or quota problem.
- The optional script below checks a MongoDB ping, Pune forecast, Chiplun search, a Maharashtra mandi query when configured, and Gemini model metadata when configured. It skips unset keys. No photo or message is sent to Gemini by the checker.

~~~powershell
.\.venv\Scripts\python.exe .\kisan_mitra_backend\check_connections.py
~~~

The automated suite uses sample provider responses and no real API keys. The database integration test is skipped unless you opt in with KM_TEST_MONGO_URI. Use a local development server that permits creating and dropping a temporary database. The test uses a unique km_test_ name and removes that temporary database afterwards.

~~~powershell
$env:KM_TEST_MONGO_URI = "mongodb://127.0.0.1:27017"
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
~~~

## Project map

| Path | Responsibility |
| --- | --- |
| crop_app/index.html, style.css, script.js | Responsive navigation, weather, location and accounts |
| crop_app/ai.js | Camera, upload, preview, scan results, conversations |
| crop_app/market.js | Filters, dated prices, price comparisons and CSV import |
| crop_app/farm.js | Crop planning, irrigation, reports, scan history and profiles |
| kisan_mitra_backend/app.py | Flask routes, sessions, password hashes and MongoDB |
| kisan_mitra_backend/services.py | Open-Meteo, AGMARKNET, Gemini REST requests and file validation |
| kisan_mitra_backend/config.py | Private local configuration |
| tests/test_app.py | Backend and database integration tests |

The original crop photographs were carried over. The original database files, virtual environment, exposed keys and simulated Google login were omitted. Accounts are local to the new MongoDB database. Create a new account to get started. No old Supabase or SQLite data has been migrated. Mobile numbers serve as usernames. SMS verification and password recovery are outside this local build.

Use this as a local project. The default launcher listens on 127.0.0.1. Keep config.py private. It is excluded by .gitignore, and the template is safe to commit with empty keys. After filling keys, do not share the entire working folder. For a public service, review access controls, registration, abuse prevention, data retention, secret handling and API quotas before deployment.

## Credits

- Crop photographs supplied with the original project.
- Leaf photograph by [Fiona Dodd](https://unsplash.com/photos/dew-covered-green-leaves-bask-in-the-sunlight-BW7yPneU-Qw) under the [Unsplash licence](https://unsplash.com/license).
- DM Sans and Lucide icons are bundled locally with their licences in crop_app/assets.
- Weather and location data via [Open-Meteo](https://open-meteo.com/) and [GeoNames](https://www.geonames.org/). Weather forecasts are formatted and rounded for display. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [Gemini REST API](https://ai.google.dev/api/generate-content) and [Google AI Studio](https://aistudio.google.com/apikey).
