"use strict";
const mandiSource =
  "https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi";
let quotes = null,
  filters = { state: place.state, district: place.district, commodity: "" },
  marketRequest = 0,
  csvPage = 0;
const marketKey = () =>
  `<div class="notice">${icon("settings-2", 19)}<span>For automatic daily prices, enter <code>DATA_GOV_API_KEY</code> in the backend <code>config.py</code> and restart. ${link("https://data.gov.in/user", "Get an OGD key")}</span></div>`;
function cropLinks() {
  return `<p>Choose a crop to check its wholesale prices.</p><div class="cropLinks">${crops.map(([id, name]) => `<button data-act="cropMarket" data-name="${name}"><img src="/assets/${id}.jpg" alt=""><span>${name} ${icon("chevron-right", 15)}</span></button>`).join("")}</div>`;
}
actions.cropMarket = (el) => {
  filters = { state: place.state, district: place.district || "", commodity: el.dataset.name };
  if (quotes?.source !== "CSV") quotes = null;
  else {
    filters.state = "";
    filters.district = "";
  }
  csvPage = 0;
  go("market");
};
async function marketPreview() {
  const el = $("#marketPreview");
  let previewData = quotes;
  const requestId = marketRequest;
  if (!previewData && state.market && place.state) {
    el.innerHTML = loading("Checking wholesale prices…");
    try {
      previewData = await api(
        "market?" +
          new URLSearchParams({ state: place.state || "Maharashtra", district: place.district || "" }),
      );
    } catch {
      el.innerHTML =
        cropLinks() + "<small>Feed unavailable. Open Market to retry or import a CSV.</small>";
      return;
    }
  }
  if (requestId !== marketRequest) return;
  if (!previewData?.rows.length) {
    el.innerHTML =
      cropLinks() +
      `<small>${state.market ? "No quotes returned for this location." : "Use a data.gov.in key or import a price CSV in Market."}</small>`;
    return;
  }
  const seen = new Set();
  const rows = previewData.rows
    .filter((r) => !seen.has(r.commodity) && seen.add(r.commodity))
    .slice(0, 3);
  el.innerHTML = `<p>${previewData.source === "CSV" ? "Imported CSV" : "AGMARKNET"} · Modal price per quintal</p><div class="rows">${rows.map((r) => `<div><span><strong>${esc(r.commodity)}</strong><small>${esc(r.market)} · ${dateStr(r.date)}</small></span><strong>${rupees(r.modal)}</strong></div>`).join("")}</div>`;
}
screens.market = () => {
  main.innerHTML =
    heading(
      "Mandi prices",
      "Daily wholesale prices in rupees per quintal.",
      btn("importCSV", "Import CSV", "file-up", "secondary"),
    ) +
    `
  <div class="card pad stack">
  <div class="between"><h2>${icon("store")} ${quotes?.source === "CSV" ? "Imported prices" : "AGMARKNET"}</h2>${quotes?.source === "CSV" ? btn("livePrices", "Close CSV", "x", "secondary small") : link(mandiSource, "Government dataset")}</div>
  ${!state.market && quotes?.source !== "CSV" ? marketKey() : ""}
  <form id="filters" class="gridForm">
    ${[
      ["state", "State", "Maharashtra"],
      ["district", "District", "All districts"],
      ["commodity", "Commodity", "All crops"],
    ]
      .map(
        ([id, n, p]) =>
          `<label>${n}<input list="${id}List" name="${id}" placeholder="${p}" value="${esc(filters[id])}" maxlength="65" ${id === "state" && quotes?.source !== "CSV" ? "required" : ""}></label>`,
      )
      .join("")}
    <button class="btn primary">${icon("search", 18)} ${quotes?.source === "CSV" ? "Filter" : "Find prices"}</button>
  </form>
  ${[
    [
      "state",
      [
        "Maharashtra",
        "Karnataka",
        "Gujarat",
        "Madhya Pradesh",
        "Uttar Pradesh",
        "Punjab",
        "Rajasthan",
        "Tamil Nadu",
        "Telangana",
        "Haryana",
        "Kerala",
        "West Bengal",
      ],
    ],
    ["district", ["Pune", "Nashik", "Ratnagiri", "Satara", "Nagpur", "Kolhapur", "Mumbai"]],
    [
      "commodity",
      [
        "Wheat",
        "Rice",
        "Maize",
        "Sugarcane",
        "Onion",
        "Potato",
        "Tomato",
        "Paddy(Dhan)(Common)",
        "Soyabean",
        "Cotton",
        "Mango",
        "Banana",
      ],
    ],
  ]
    .map(
      ([id, values]) =>
        `<datalist id="${id}List">${[
          ...new Set(quotes?.source === "CSV" ? quotes.rows.map((r) => r[id]) : values),
        ]
          .slice(0, 500)
          .map((v) => `<option value="${esc(v)}"></option>`)
          .join("")}</datalist>`,
    )
    .join("")}
  <div id="prices" aria-live="polite"></div>
  <details><summary>How to read and import prices</summary><p>The modal price is the most common reported wholesale price. Compare the same crop, variety, grade and date. Price changes compare the preceding available date on this page or in your CSV for the same crop, variety, grade and market. Prices may be several days old. Check with the mandi before selling.</p>
  <p>Download a CSV from ${link(mandiSource, "data.gov.in")} or use a UTF-8 CSV with <code>State, District, Market, Commodity, Variety, Grade, Arrival_Date, Min_Price, Max_Price, Modal_Price</code>. Use DD/MM/YYYY and ₹ per quintal. Required columns are Market, Commodity and Modal_Price. The file is processed on your server, then kept in this tab only. Limit 3 MB and 10,000 rows.</p></details>
  </div>`;
  $("#filters").onsubmit = (e) => {
    e.preventDefault();
    filters = Object.fromEntries(Object.entries(formData(e.target)).map(([k, v]) => [k, v.trim()]));
    csvPage = 0;
    if (quotes?.source === "CSV") paintPrices();
    else queryPrices(0);
  };
  if (quotes) paintPrices();
  else if (state.market && filters.state) queryPrices(0);
  else if (state.market) $("#prices").textContent = "Select a state to load prices.";
  else csvInvitation();
};
function csvInvitation() {
  $("#prices").innerHTML = empty(
    "file-up",
    "Compare mandi prices from a CSV",
    "You can use a government price file without a key. Choose a CSV to filter and sort its quotes.",
    btn("importCSV", "Choose price file", "upload", "secondary"),
  );
}
actions.livePrices = () => {
  marketRequest++;
  quotes = null;
  filters = { state: place.state || "Maharashtra", district: place.district || "", commodity: "" };
  screens.market();
};
actions.importCSV = () => {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".csv,text/csv";
  input.onchange = async () => {
    if (!input.files[0]) return;
    const body = new FormData();
    body.append("file", input.files[0]);
    const id = ++marketRequest;
    const out = $("#prices");
    out.innerHTML = loading("Reading prices…");
    try {
      const data = await api("market/import", body);
      if (id !== marketRequest || route() !== "market") return;
      quotes = data;
      csvPage = 0;
      filters = { state: "", district: "", commodity: "" };
      screens.market();
    } catch (e) {
      out.innerHTML = problem(e.message);
    }
  };
  input.click();
};
async function queryPrices(page) {
  if (!state.market) {
    csvInvitation();
    return;
  }
  const id = ++marketRequest,
    out = $("#prices");
  quotes = null;
  out.innerHTML = loading("Requesting mandi prices…");
  try {
    const result = await api("market?" + new URLSearchParams({ ...filters, page }));
    if (id === marketRequest && out.isConnected) {
      quotes = result;
      paintPrices();
    }
  } catch (e) {
    if (id === marketRequest) out.innerHTML = problem(e.message);
  }
}
function matchedRows() {
  const imported = quotes.source === "CSV";
  return imported
    ? quotes.rows.filter((r) =>
        Object.entries(filters).every(([key, v]) => r[key].toLowerCase().includes(v.toLowerCase())),
      )
    : [...quotes.rows];
}
// Never compare different markets, grades, or varieties. Skip ambiguous same-day quotes.
function priceChanges(rows) {
  const series = new Map(),
    result = new Map();
  for (const row of rows) {
    if (!row.date) continue;
    const key = JSON.stringify([
      row.state,
      row.district,
      row.market,
      row.commodity,
      row.variety,
      row.grade,
    ]);
    if (!series.has(key)) series.set(key, new Map());
    const group = series.get(key);
    if (group.has(row.date)) group.set(row.date, null);
    else group.set(row.date, row);
  }
  for (const group of series.values()) {
    let previous = null;
    for (const date of [...group.keys()].sort()) {
      const current = group.get(date);
      if (previous && current) {
        const delta = ((current.modal - previous.modal) / previous.modal) * 100;
        result.set(
          current,
          (delta > 0 ? "+" : "") + delta.toFixed(1) + "% vs " + dateStr(previous.date),
        );
      }
      previous = current;
    }
  }
  return result;
}
function paintPrices() {
  const rows = matchedRows(),
    changes = priceChanges(rows),
    isFile = quotes.source === "CSV",
    page = isFile ? csvPage : quotes.page;
  const out = $("#prices");
  out.innerHTML = `<div class="between priceHead"><p>${isFile ? "Imported CSV" : "AGMARKNET"} · ${rows.length} ${isFile ? "matched" : "on this page"}${quotes.skipped ? " · " + quotes.skipped + " incomplete rows skipped" : ""}</p><label class="line">Sort by<select id="sort"><option value="date">Newest arrival</option><option value="high">Highest price</option><option value="low">Lowest price</option></select></label></div>
  <div id="marketRows"></div><div class="line pages">${page ? btn("prevPage", "Previous", "chevron-left", "secondary small") : ""}<small>Page ${page + 1}</small>${(isFile ? (page + 1) * 100 < rows.length : quotes.more) ? btn("nextPage", "Next", "chevron-right", "secondary small") : ""}</div>`;
  function draw() {
    const value = $("#sort").value;
    rows.sort((a, b) =>
      value === "date"
        ? b.date.localeCompare(a.date)
        : value === "low"
          ? a.modal - b.modal
          : b.modal - a.modal,
    );
    const visible = isFile ? rows.slice(csvPage * 100, csvPage * 100 + 100) : rows;
    $("#marketRows").innerHTML = visible.length
      ? `<div class="tableWrap"><table><thead><tr><th>Commodity</th><th>Market</th><th>Arrival</th><th>Min</th><th>Max</th><th>Modal</th></tr></thead><tbody>
    ${visible.map((r) => `<tr><td><strong>${esc(r.commodity)}</strong><small>${esc([r.variety, r.grade].filter(Boolean).join(" · "))}</small></td><td>${esc(r.market)}<small>${esc([r.district, r.state].filter(Boolean).join(", "))}</small></td><td>${dateStr(r.date)}</td><td>${rupees(r.min)}</td><td>${rupees(r.max)}</td><td class="positive">${rupees(r.modal)}<small>${changes.get(r) || ""}</small></td></tr>`).join("")}</tbody></table></div>`
      : empty(
          "search",
          "No matching prices",
          "Clear the district or crop, or check the spelling used in the dataset.",
        );
  }
  $("#sort").onchange = draw;
  draw();
}
function nextPrices(by) {
  if (quotes.source === "CSV") {
    csvPage += by;
    paintPrices();
  } else queryPrices(quotes.page + by);
}
actions.prevPage = () => nextPrices(-1);
actions.nextPage = () => nextPrices(1);
