"use strict";
actions.profile = () => {
  const u = state.user;
  if (!u) return auth();
  dialog(
    "Farm profile",
    `<p>Signed in with ${esc(u.mobile)}</p>
  <form id="profile" class="stack"><div class="formFields">${[
    ["name", "Your name"],
    ["farm", "Farm name"],
    ["area", "Area (acres)"],
    ["crop", "Main crop"],
    ["soil", "Soil type"],
    ["place", "Village or town"],
  ]
    .map(
      ([k, t]) =>
        `<label>${t}<input name="${k}" value="${esc(u[k])}" maxlength="70" ${k === "name" ? "required" : k === "area" ? 'type="number" step="0.001" min="0.001" max="999999"' : ""}></label>`,
    )
    .join("")}</div><div class="feedback"></div>
  <div class="between"><button class="btn primary">Save details</button>${btn("logout", "Sign out", "log-out", "plain")}</div></form>`,
  );
  $("#profile").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      state.user = (await api("profile", formData(f), "PUT")).user;
      render();
      toast("Farm details updated");
    } catch (err) {
      $(".feedback", f).innerHTML = problem(err.message);
    }
  };
};
function guestPrompt(title) {
  return `<div class="card pad">${empty("user-round", title, "Sign in to keep field notes, expenses, crop scans and chat history together.", `<div class="line">${btn("login", "Sign in")}${btn("register", "Create account", "", "secondary")}</div>`)}</div>`;
}
function farmDetails() {
  const u = state.user;
  return `<section class="card pad farmSummary"><div><h2>${icon("tractor", 23)} ${esc(u.farm || u.name + "’s farm")}</h2><p>${esc([u.place, u.area ? u.area + " acres" : "", u.crop, u.soil].filter(Boolean).join(" · ") || "Add your acreage, village and crop to your farm profile.")}</p></div>${btn("profile", "Edit profile", "pencil", "secondary")}</section>`;
}
screens.farm = () => {
  main.innerHTML =
    heading(
      "My farm",
      "Your crops, field notes and recent activity.",
      state.user ? btn("addNote", "Add field note", "plus") : "",
    ) +
    (state.user ? farmDetails() : guestPrompt("Create a farm profile")) +
    shortcutRow() +
    (state.user ? '<section id="activity" class="card pad"></section>' : "");
  if (state.user) activityList("farm");
};
screens.reports = () => {
  main.innerHTML =
    heading(
      "Farm reports",
      "Review field work and expenses. Print or save the report as a PDF.",
      state.user
        ? `<div class="line">${btn("addNote", "Add note", "plus", "secondary")}${btn("print", "Print report", "printer")}</div>`
        : "",
    ) +
    (state.user
      ? farmDetails() + '<div class="gap"></div><section class="card pad" id="activity"></section>'
      : guestPrompt("Your farm report"));
  if (state.user) activityList("reports");
};
screens.history = () => {
  main.innerHTML =
    heading(
      "Scan history",
      "Review saved observations and possible causes.",
      btn("newScan", "New scan", "scan-line"),
    ) +
    (state.user
      ? '<div class="card pad" id="activity"></div>'
      : guestPrompt("Sign in to see earlier scans")) +
    (!state.user && diagnosis
      ? `<section class="card pad">${resultPanel(diagnosis.result)}</section>`
      : "");
  if (state.user) activityList("history");
};
actions.newScan = () => {
  if (!scanBusy) clearPhoto();
  go("scan");
};
actions.print = () => window.print();
actions.addNote = () => {
  dialog(
    "New field note",
    `<form class="stack" id="noteForm"><label>Activity<input name="title" required autofocus maxlength="90" placeholder="Irrigated the north field"></label><div class="formFields"><label>Date<input type="date" name="date" required value="${today()}"></label><label>Expense (₹)<input name="cost" type="number" min="0" step=".01" max="999999999" placeholder="0"></label></div><label>Notes<textarea name="notes" maxlength="1500" rows="4" placeholder="Crop, field condition or work completed…"></textarea></label>
  <div class="feedback"></div><button class="btn primary">Save field note</button></form>`,
  );
  $("#noteForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target,
      data = formData(f);
    setBusy(f, true);
    try {
      await api("notes", data);
      render();
      toast("Field note saved");
    } catch (err) {
      $(".feedback", f).innerHTML = problem(err.message);
      setBusy(f, false);
    }
  };
};
async function activityList(mode) {
  const el = $("#activity");
  el.innerHTML = loading();
  try {
    const data = await api("activity" + (mode === "history" ? "?kind=scan" : ""));
    const items = data.items.filter((t) => mode !== "reports" || t.kind !== "chat");
    const notes = items.filter((t) => t.kind === "note"),
      scans = items.filter((t) => t.kind === "scan");
    const summary =
      mode === "reports"
        ? `<p>Generated ${dateStr(today())} · Totals for the entries shown</p><div class="summary"><div>Field notes<strong>${notes.length}</strong></div><div>Crop scans<strong>${scans.length}</strong></div><div>Expenses<strong>${rupees(notes.reduce((a, n) => a + n.cost, 0) / 100)}</strong></div></div>`
        : mode === "farm"
          ? "<h2>Recent activity</h2>"
          : "";
    el.innerHTML =
      summary +
      (data.truncated ? "<p>Based on the most recent 200 records.</p>" : "") +
      (items.length
        ? items
            .map((t) => {
              const scan = t.kind === "scan",
                note = t.kind === "note";
              return `<article class="entry"><div class="between"><div class="line"><span class="tile ${note ? "blue" : "green"}">${icon(scan ? "scan-line" : note ? "notebook-pen" : "messages-square")}</span>
        <div><strong>${esc(scan ? t.result.plant : note ? t.title : "AI chat")}</strong><small>${dateStr(t.date || t.at)} ${note ? " · " + rupees(t.cost / 100) : ""}</small></div></div>
        ${t.kind === "chat" ? "" : `<button class="round remove" aria-label="Delete entry" data-id="${t._id}">${icon("trash-2", 17)}</button>`}</div>
        ${
          scan
            ? `<p>${esc(t.result.assessment)}</p><details ${mode === "reports" ? "open" : ""}><summary>View scan</summary><p>${esc(t.notes)}</p>${resultPanel(t.result)}<button class="btn secondary follow" data-id="${t._id}">Ask a follow-up</button></details>`
            : note
              ? `<p class="pre">${esc(t.notes)}</p>`
              : `<p>${esc(t.question)}</p><details><summary>Read answer</summary><p class="pre">${esc(t.reply)}</p></details>`
        }</article>`;
            })
            .join("")
        : empty(
            mode === "history" ? "scan-line" : "notebook-pen",
            mode === "history" ? "No saved scans yet" : "No records yet",
            mode === "history"
              ? "Analyse a crop photo while signed in to save the result."
              : "Start with a field note or scan a crop.",
            mode === "history" ? btn("newScan", "Scan a crop") : btn("addNote", "Add field note"),
          ));
    $$(".follow", el).forEach(
      (b) => (b.onclick = () => followScan(items.find((t) => t._id === b.dataset.id).result)),
    );
    $$(".remove", el).forEach(
      (b) =>
        (b.onclick = async () => {
          if (!confirm("Permanently delete this record?")) return;
          try {
            await api("activity/" + b.dataset.id, null, "DELETE");
            activityList(mode);
          } catch (e) {
            toast(e.message);
          }
        }),
    );
  } catch (e) {
    el.innerHTML = problem(e.message);
  }
}
const guides = [
  [
    "Rabi",
    "Winter crop",
    "Before planting, check the sowing window for your variety and whether moisture will be available as the crop establishes.",
  ],
  [
    "Kharif",
    "Monsoon crop",
    "Choose a field and variety together. Ask about local rainfall, bunds, drainage and the water supply for establishment.",
  ],
  [
    "Kharif · Summer",
    "Season depends on irrigation",
    "Check how the field drains after rain. Compare your variety’s maturity period with the water available for flowering.",
  ],
  [
    "Long duration",
    "Multi-season planning",
    "Check water availability over the whole crop cycle, access to a nearby mill and transport costs before committing land.",
  ],
];
screens.guide = () => {
  const month = Number(today().slice(5, 7));
  const season = month >= 6 && month < 10 ? "Kharif" : month >= 10 || month <= 2 ? "Rabi" : "Summer";
  main.innerHTML =
    heading(
      "Crop advisory",
      "Explore four crops by growing season.",
      btn("askPlan", "Ask Kisan AI", "sparkles"),
    ) +
    `<div class="card pad">
  <div class="between"><h2>What to grow in ${esc(place.name)}?</h2><label class="line">Season<select id="season"><option>All</option><option>Kharif</option><option>Rabi</option><option>Summer</option><option>Long duration</option></select></label></div>
  <p>${season} is a starting point for this month in Maharashtra. The guide uses broad Indian seasons. Check local sowing dates, soil and water with your agricultural officer.</p>
  <div class="guideGrid">${crops.map(([slug, crop], i) => `<article data-season="${guides[i][0]}"><img src="/assets/${slug}.jpg" alt="${crop}"><div><span class="eyebrow">${guides[i][0]}</span><h2>${crop}</h2><small>${guides[i][1]}</small><p>${guides[i][2]}</p><button class="link" data-act="cropMarket" data-name="${crop}">Market prices ${icon("arrow-right", 15)}</button></div></article>`).join("")}</div>
  <p class="fine">${link("https://mahaagx.maharashtra.gov.in/stories/crop/", "Maharashtra crop seasons")} · ${link("https://ies.gov.in/arthapedia/concept/cropping-seasons-india-kharif-rabi", "Indian Economic Service")}</p></div>`;
  $("#season").onchange = (e) =>
    $$("[data-season]").forEach(
      (a) => (a.hidden = e.target.value !== "All" && !a.dataset.season.includes(e.target.value)),
    );
};
actions.askPlan = () =>
  openQuestion(
    `What should I consider planting near ${place.name} in ${dateStr(today(), { month: "long" })}? ${state.user?.soil ? "My soil is " + state.user.soil + "." : ""} Ask me about irrigation and other missing details before suggesting crops.`,
  );
screens.water = () => {
  main.innerHTML =
    heading(
      "Irrigation planner",
      "Check the seven-day outlook and estimate water for a chosen depth.",
      btn("place", "Change location", "map-pin", "secondary"),
    ) +
    `
  <div class="columns"><div class="card pad" id="irrigation"></div>
  <div class="card pad stack"><h2>${icon("droplets")} Water volume</h2>
  <p>Use a target depth for your field from a local adviser. Enter effective rainfall only if it has not already been deducted.</p>
  <form class="stack" id="waterCalc"><div class="formFields">
  <label>Field area (acres)<input name="area" type="number" min=".001" max="999999" step="any" required value="${esc(state.user?.area || 1)}"></label>
  <label>Target depth (mm)<input name="depth" type="number" min="0" max="999" step="any" required placeholder="Enter depth"></label>
  <label>Effective rain (mm)<input name="rain" type="number" min="0" max="999" step="any" required value="0"></label>
  <label>Efficiency (%)<input name="efficiency" type="number" min="1" max="100" required value="100"></label></div>
  <button class="btn primary">Calculate volume</button></form><div id="waterResult" aria-live="polite"></div>
  <p class="fine">At 100% efficiency this excludes losses. Water volume equals area in m² × unmet depth in mm ÷ efficiency as a fraction. Check root-zone moisture first. Flooded paddy needs a separate water balance.</p>${link("https://www.fao.org/4/s2022e/s2022e04.htm", "FAO irrigation water needs")}</div></div>`;
  paintIrrigation();
  $("#waterCalc").oninput = () => ($("#waterResult").textContent = "");
  $("#waterCalc").onsubmit = (e) => {
    e.preventDefault();
    const d = formData(e.target),
      net = Math.max(0, d.depth - d.rain),
      volume = (net * d.area * 4046.8564224) / (d.efficiency / 100);
    $("#waterResult").innerHTML =
      `<div class="notice"><strong>${Math.round(volume).toLocaleString("en-IN")} litres</strong> for ${Number(net.toFixed(3))} mm net depth</div>`;
  };
};
function paintIrrigation() {
  $("#irrigation").innerHTML =
    `<h2>${icon("cloud-rain")} ${esc(place.name)}</h2>` +
    (!weather
      ? weatherError
        ? problem(weatherError) + btn("weather", "Retry")
        : loading()
      : `<p>Forecast in IST · Open-Meteo</p><div class="tableWrap"><table><thead><tr><th>Day</th><th>High</th><th>Rain</th><th>Chance</th><th>ET₀</th></tr></thead><tbody>${weather.days.map((d, i) => `<tr><td>${i ? dayLabel(d.time) : "Today"}</td><td>${degree(d.temperature_2m_max)}</td><td>${d.precipitation_sum ?? "—"} mm</td><td>${d.precipitation_probability_max ?? "—"}%</td><td>${d.et0_fao_evapotranspiration ?? "—"} mm</td></tr>`).join("")}</tbody></table></div><p class="fine">ET₀ estimates daily water loss from a reference grass surface. Actual crop demand depends on crop, growth stage and soil. Only part of rainfall may reach the roots.</p>`);
}
