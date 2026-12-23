"use strict";
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch],
  );
const icon = (name, size = 20) =>
  `<svg aria-hidden="true" class="ic" width="${size}" height="${size}"><use href="/assets/icons.svg#${name}"></use></svg>`;
const main = $("#main"),
  modal = $("#modal");
const go = (id) => {
  if (modal.open) modal.close();
  if (route() === id && location.hash === "#" + id) render();
  else location.hash = id;
};
const route = () => (Object.hasOwn(screens, location.hash.slice(1)) ? location.hash.slice(1) : "home");
const now = () => new Date();
const today = () => now().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
const dateStr = (s, options = { day: "numeric", month: "short", year: "numeric" }) =>
  s
    ? new Date(s.length === 10 ? s + "T12:00:00+05:30" : s).toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        ...options,
      })
    : "Undated";
const dateLabel = () =>
  dateStr(today(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const rupees = (x) =>
  x == null ? "—" : "₹" + Number(x).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const loading = (s = "Loading…") =>
  `<div class="loading" role="status">${icon("loader-circle")} ${esc(s)}</div>`;
const problem = (msg) =>
  `<div class="problem" role="alert">${icon("circle-alert", 18)}<span>${esc(msg)}</span></div>`;
const link = (url, label) =>
  `<a class="link" target="_blank" rel="noopener noreferrer" href="${url}">${label} ${icon("external-link", 14)}</a>`;
const btn = (action, label, symbol = "", cls = "primary") =>
  `<button type="button" class="btn ${cls}" data-act="${action}">${symbol ? icon(symbol, 18) : ""}${label}</button>`;
const formData = (f) => Object.fromEntries(new FormData(f));
const readLocal = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem("km." + key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const writeLocal = (key, value) => {
  try {
    localStorage.setItem("km." + key, JSON.stringify(value));
  } catch {}
};
const setBusy = (f, value) => {
  $$("button,input,select,textarea", f).forEach((e) => (e.disabled = value));
};
const dayLabel = (d) => dateStr(d, { weekday: "short" });
let state = { user: null },
  language = readLocal("lang", "English");
let place = readLocal("place", {
  name: "Pune",
  state: "Maharashtra",
  district: "Pune",
  lat: 18.52,
  lon: 73.86,
});
let weather = null,
  weatherError = "",
  toastTimer,
  weatherRequest = 0;
const actions = {},
  screens = {};
const pages = [
  ["home", "house", "Home"],
  ["scan", "scan-line", "Crop scan"],
  ["chat", "messages-square", "AI chat"],
  ["market", "chart-no-axes-combined", "Market"],
  ["farm", "sprout", "My farm"],
];
const languagePicker = () =>
  `<label class="language">${icon("languages", 17)}<select aria-label="Response language" id="language">${[
    ["English", "English"],
    ["Hindi", "हिन्दी"],
    ["Marathi", "मराठी"],
  ]
    .map(([v, t]) => `<option value="${v}" ${v === language ? "selected" : ""}>${t}</option>`)
    .join("")}</select></label>`;
const heading = (title, sub = "", right = "") =>
  `<div class="heading"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div>${right}</div>`;
const empty = (symbol, title, desc, action = "") =>
  `<div class="empty"><div class="tile green">${icon(symbol, 24)}</div><h3>${title}</h3><p>${desc}</p>${action}</div>`;

async function api(path, body, method = body ? "POST" : "GET") {
  const headers = { "X-Kisan-Request": "1" };
  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch("/api/" + path, { method, body, headers, signal: AbortSignal.timeout(80000) });
  } catch {
    throw new Error("The server did not respond. Check your connection and retry.");
  }
  const data = await res
    .json()
    .catch(() => ({ error: "Unexpected response. Check the local Flask server." }));
  if (!res.ok || data.error) throw new Error(data.error || "Request failed.");
  return data;
}
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 4200);
}
function dialog(title, html) {
  if (modal.open) modal.close();
  modal.innerHTML = `<div class="modalHead"><h2 id="modalTitle">${title}</h2><button type="button" aria-label="Close" class="round" data-act="close">${icon("x")}</button></div>${html}`;
  modal.showModal();
}
actions.close = () => modal.close();
modal.addEventListener("click", (e) => {
  if (e.target === modal) {
    const r = modal.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      modal.close();
  }
});
function header() {
  let current = route();
  if (["guide", "water", "reports", "history"].includes(current)) current = "farm";
  $("#nav").innerHTML = pages
    .map(
      ([id, s, t]) =>
        `<a href="#${id}" ${id === current ? 'aria-current="page"' : ""}>${icon(s, 18)}<span>${t}</span></a>`,
    )
    .join("");
  $("#account").innerHTML =
    `<button class="location" data-act="place">${icon("map-pin", 18)}<span>${esc(place.name)}</span>${icon("chevron-down", 15)}</button>
  ${state.user ? `<button class="avatar" data-act="profile" aria-label="Edit profile">${esc(state.user.name.charAt(0).toUpperCase())}</button>` : btn("login", "Sign in", "user-round")}`;
}
function render() {
  if (modal.open) modal.close();

  stopCamera();
  header();
  const id = route();
  document.title =
    "Kisan Mitra · " +
    (pages.find((p) => p[0] === id)?.[2] ||
      { guide: "Crop advisory", water: "Irrigation", reports: "Farm reports", history: "Scan history" }[
        id
      ] ||
      "Home");
  main.className = "wrap page-" + (screens[id] ? id : "home");
  (screens[id] || screens.home)();
  window.scrollTo(0, 0);
}
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (el && Object.hasOwn(actions, el.dataset.act)) actions[el.dataset.act](el);
});
document.addEventListener("change", (e) => {
  if (e.target.id === "language") {
    language = e.target.value;
    writeLocal("lang", language);
  }
});
addEventListener("hashchange", render);
setInterval(() => {
  if (!document.hidden && $("#weather")) loadWeather();
}, 900000);
addEventListener("DOMContentLoaded", async () => {
  try {
    state = await api("session");
  } catch (e) {
    toast(e.message);
  }
  render();
  loadWeather();
});

actions.setup = async () => {
  dialog("Connection status", loading("Checking MongoDB…"));
  try {
    const x = await api("health");
    if (!modal.open || $("#modalTitle").textContent !== "Connection status") return;
    Object.assign(state, x);
    dialog(
      "Connection status",
      `<div class="rows">${[
        ["MongoDB", x.mongodb],
        ["Gemini crop scans", x.scan ? "Key set" : "Key missing"],
        ["Gemini chat", x.chat ? "Key set" : "Key missing"],
        ["AGMARKNET", x.market ? "Key set" : "CSV only"],
        ["Open-Meteo", weather ? "Forecast loaded" : "No forecast"],
      ]
        .map(([k, v]) => `<div><strong>${k}</strong><span>${esc(v)}</span></div>`)
        .join("")}</div>
    <p>Open <code>kisan_mitra_backend/config.py</code> and restart the server after any changes. A saved key is checked by the provider on use.</p><p>${link("https://aistudio.google.com/apikey", "Google AI Studio")} &nbsp; ${link("https://data.gov.in/user", "OGD India")}</p>`,
    );
  } catch (e) {
    dialog("Connection status", problem(e.message));
  }
};
function auth(create = false) {
  dialog(
    create ? "Create account" : "Sign in",
    `<p>Save conversations, crop scans and field expenses to your farm.</p>
  <form id="auth" class="stack">
  ${create ? '<label>Your name<input autofocus autocomplete="name" name="name" maxlength="70" required></label>' : ""}
  <label>Mobile number<input type="tel" autocomplete="tel" inputmode="tel" name="mobile" maxlength="20" placeholder="10-digit Indian number" required></label>
  <label>Password<input autocomplete="${create ? "new" : "current"}-password" type="password" name="password" minlength="8" maxlength="128" placeholder="At least 8 characters" required></label>
  <div class="feedback"></div><button class="btn primary">${create ? "Create account" : "Sign in"}</button></form>
  <p class="center">${create ? "Already registered?" : "New here?"} <button class="link" data-act="${create ? "login" : "register"}">${create ? "Sign in" : "Create account"}</button></p>`,
  );
  $("#auth").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target,
      data = formData(f);
    setBusy(f, true);
    try {
      const r = await api(create ? "register" : "login", data);
      state.user = r.user;
      resetAI();
      render();
      toast("Signed in as " + state.user.name);
    } catch (err) {
      $(".feedback", f).innerHTML = problem(err.message);
    } finally {
      setBusy(f, false);
    }
  };
}
actions.login = () => auth();
actions.register = () => auth(true);
actions.logout = async () => {
  try {
    await api("logout", {});
    state.user = null;
    resetAI();
    go("home");
    toast("Signed out");
  } catch (e) {
    toast(e.message);
  }
};

actions.place = () => {
  dialog(
    "Weather location",
    `<p>Search for a city or village in India, or use your device location for the forecast.</p>
    <form id="placeForm" class="line"><input autofocus aria-label="City or village" name="q" placeholder="Try Chiplun" minlength="2" maxlength="85" required><button class="btn primary">Search</button></form>
    <div id="places"></div>${btn("gps", "Use my location", "navigation", "secondary wide")}
    <p class="fine">Coordinates are rounded to three decimal places and sent to Open-Meteo. Your selection stays in this browser.</p>`,
  );
  $("#placeForm").onsubmit = async (e) => {
    e.preventDefault();
    const out = $("#places");
    out.innerHTML = loading();
    try {
      const data = await api("places?" + new URLSearchParams(formData(e.target)));
      out.innerHTML = data.places.length
        ? data.places
            .map(
              (p, i) =>
                `<button class="choice" data-index="${i}">${icon("map-pin", 16)}${esc([p.name, p.district === p.name ? "" : p.district, p.state].filter(Boolean).join(", "))} ${icon("chevron-right", 16)}</button>`,
            )
            .join("")
        : "<p>Try another nearby town or GPS.</p>";
      $$("[data-index]", out).forEach(
        (el) => (el.onclick = () => choosePlace(data.places[el.dataset.index])),
      );
    } catch (err) {
      out.innerHTML = problem(err.message);
    }
  };
};
function choosePlace(p) {
  place = p;
  writeLocal("place", p);
  if (quotes?.source !== "CSV") {
    marketRequest++;
    quotes = null;
    filters = { state: p.state, district: p.district, commodity: "" };
    if (route() === "market") screens.market();
  }
  modal.close();
  header();
  loadWeather();
  if ($("#marketPreview")) marketPreview();
}
actions.gps = (el) => {
  if (!navigator.geolocation) {
    $("#places").innerHTML = problem("GPS needs HTTPS or localhost. Try city search.");
    return;
  }
  el.disabled = true;
  const out = $("#places");
  out.innerHTML = loading("Getting location…");
  navigator.geolocation.getCurrentPosition(
    (p) => {
      if (out.isConnected && modal.open)
        choosePlace({
          name: "My location",
          state: "",
          district: "",
          lat: +p.coords.latitude.toFixed(3),
          lon: +p.coords.longitude.toFixed(3),
        });
    },
    () => {
      el.disabled = false;
      out.innerHTML = problem("Location unavailable. Allow access or search by city.");
    },
    { timeout: 12000, maximumAge: 60000 },
  );
};
async function loadWeather() {
  const id = ++weatherRequest;
  weather = null;
  weatherError = "";
  paintWeather();
  try {
    const result = await api("weather?" + new URLSearchParams({ lat: place.lat, lon: place.lon }));
    if (id === weatherRequest) weather = result;
  } catch (e) {
    if (id === weatherRequest) weatherError = e.message;
  }
  if (id === weatherRequest) paintWeather();
}
actions.weather = loadWeather;
function conditions(code, day = true) {
  if (code === 0 || code === 1) return [day ? "sun" : "moon", code === 0 ? "Clear sky" : "Mostly clear"];
  if (code === 2) return [day ? "cloud-sun" : "cloud-moon", "Partly cloudy"];
  if (code === 3) return ["cloud", "Overcast"];
  if ([45, 48].includes(code)) return ["cloud-fog", "Fog"];
  if (code >= 95) return ["cloud-lightning", "Thunderstorms"];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ["cloud-snow", "Snow"];
  if (code >= 51 && code <= 57) return ["cloud-drizzle", "Drizzle"];
  if (code >= 61 && code <= 82) return ["cloud-rain", "Rain"];
  return ["cloud", "Conditions unavailable"];
}
const degree = (n) => (typeof n === "number" ? Math.round(n) + "°" : "—");
function weatherCard() {
  if (!weather)
    return `<div class="noWeather">${weatherError ? problem(weatherError) + btn("weather", "Retry", "refresh-cw", "secondary") + btn("place", "Change location", "map-pin", "secondary") : loading("Getting the forecast…")}</div>`;
  const c = weather.current,
    [symbol, label] = conditions(c.weather_code, c.is_day);
  return `<div class="weatherScene ${c.is_day ? "" : "night"}">
   <div class="wxHead"><button data-act="place">${icon("map-pin", 16)}${esc([place.name, place.state].filter(Boolean).join(", "))} ${icon("chevron-down", 15)}</button><button class="round" aria-label="Refresh forecast" data-act="weather">${icon("refresh-cw", 16)}</button></div>
   <div class="temperature"><b>${degree(c.temperature_2m)}C</b><span>${label}</span></div>
   <div class="wxStats"><span>${icon("droplets", 16)} ${c.relative_humidity_2m ?? "—"}% humidity</span><span>${icon("wind", 16)} ${c.wind_speed_10m ?? "—"} km/h</span></div>
   <div class="skyIcon ${symbol}">${icon(symbol, 67)}</div>
   </div><div class="forecast">${weather.days
     .slice(1, 5)
     .map((d, i) => {
       const [sym, txt] = conditions(d.weather_code);
       return `<div><span>${i === 0 ? "Tomorrow" : dayLabel(d.time)}</span><strong title="${txt}" class="${sym}">${icon(sym, 20)}${degree(d.temperature_2m_max)} <small>${degree(d.temperature_2m_min)}</small></strong></div>`;
     })
     .join("")}</div>`;
}
function paintWeather() {
  if ($("#weather")) $("#weather").innerHTML = weatherCard();
  if ($("#irrigation")) paintIrrigation();
}
const crops = [
  ["wheat", "Wheat"],
  ["rice", "Rice"],
  ["maize", "Maize"],
  ["sugarcane", "Sugarcane"],
];
const shortcuts = [
  ["guide", "sprout", "Crop advisory", "green"],
  ["water", "droplets", "Irrigation", "blue"],
  ["reports", "file-chart-column", "Farm reports", "purple"],
  ["history", "history", "Scan history", "amber"],
];
function shortcutRow() {
  return `<div class="shortcuts">${shortcuts.map(([id, s, title, color]) => `<a href="#${id}"><span class="tile ${color}">${icon(s, 23)}</span><strong>${title}</strong>${icon("chevron-right", 18)}</a>`).join("")}</div>`;
}
const tips = [
  "Photograph a healthy leaf next to the affected one. A side-by-side comparison can help distinguish a normal colour change from a new symptom.",
  "Check the soil below the surface before watering. A dry crust can hide moisture around the roots.",
  "Record first symptoms and their location in your field notes. Look again in the same spot to check whether they spread.",
  "Compare prices for the same variety, grade and arrival date. Subtract transport and handling costs before choosing a market.",
];
screens.home = () => {
  main.innerHTML =
    heading(
      state.user ? "Welcome, " + esc(state.user.name.split(" ")[0]) : "Farm overview",
      "",
      `<span class="date">${icon("calendar-days", 17)}${dateLabel()}</span>`,
    ) +
    `
  <div class="homeGrid">
    <section class="hero">
    <div class="heroText"><span class="eye">${icon("scan-line", 18)} AI CROP SCANNER</span>
    <h2>Check your crop’s health</h2><p>Spot possible pests and diseases from a photo. Get practical next steps for your crop.</p>
    <div class="line">${btn("upload", "Upload photo", "upload", "light")}${btn("camera", "Use camera", "camera", "outline")}</div></div>
    <div class="focusFrame" aria-hidden="true"><i></i><i></i><i></i><i></i><b></b></div>
    </section>
    <section class="card weather" id="weather" aria-label="Weather and forecast">${weatherCard()}</section>
  </div>
  ${shortcutRow()}
  <div class="homeGrid lower">
    <section class="card pad"><div class="between"><h2>${icon("chart-no-axes-combined", 22)} Mandi prices</h2><a href="#market" class="link">View market ${icon("arrow-right", 16)}</a></div>
    <div id="marketPreview"></div></section>
    <section class="card pad ask"><h2>${icon("sparkles", 22)} Ask Kisan AI</h2>
    <p>Ask a farming question in English, Hindi or Marathi.</p>
    <div class="examples">${["Why are my leaves turning yellow?", "What can I sow this month?"].map((s) => `<button data-act="suggest">${s}${icon("arrow-right", 16)}</button>`).join("")}</div>
    <form id="quickChat" class="compose"><input name="q" aria-label="Ask Kisan AI" maxlength="2000" placeholder="Ask about your crop…" required><button class="send" aria-label="Open chat">${icon("send-horizontal", 18)}</button></form>
    </section>
  </div>
  <div class="tip">${icon("lightbulb", 22)}<strong>Field tip</strong><span>${tips[Number(today().slice(-2)) % tips.length]}</span></div>`;
  $("#quickChat").onsubmit = (e) => {
    e.preventDefault();
    openQuestion(formData(e.target).q, true);
  };
  marketPreview();
};
actions.suggest = (el) => openQuestion(el.textContent);
