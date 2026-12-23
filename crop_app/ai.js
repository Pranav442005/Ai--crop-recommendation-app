"use strict";
let photo = null,
  preview = "",
  camera = null,
  cameraGeneration = 0,
  diagnosis = null,
  noteText = "",
  scanBusy = false;
let turns = [],
  thread = "",
  draft = "",
  sending = false,
  sessionVersion = 0;
function resetAI() {
  sessionVersion++;
  clearPhoto();
  draft = "";
  turns = [];
  thread = "";
}
function clearPhoto() {
  if (preview) URL.revokeObjectURL(preview);
  preview = "";
  photo = null;
  diagnosis = null;
  noteText = "";
}
function stopCamera() {
  cameraGeneration++;
  camera?.getTracks().forEach((t) => t.stop());
  camera = null;
}
window.addEventListener("pagehide", stopCamera);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && camera) {
    stopCamera();
    if (route() === "scan") screens.scan();
  }
});
function aiInfo(kind) {
  if (!state[kind])
    return `<div class="notice">${icon("settings-2", 18)}<span>${kind === "scan" ? "To analyse photos" : "To get replies"}, add <code>GEMINI_API_KEY</code> in <code>kisan_mitra_backend/config.py</code> and restart. ${link("https://aistudio.google.com/apikey", "Get a key")}</span></div>`;
  if (!state.user && state.loginRequired)
    return `<div class="notice">${btn("login", "Sign in to use AI", "user-round", "secondary")}</div>`;
  return "";
}
const shareInfo = (kind) =>
  `<p class="fine">${kind === "scan" ? "Analysis sends the photo and notes" : "Sending shares the question and recent conversation"} with Google Gemini. Avoid private details. ${state.user ? "Written results are saved to your account." : "Guest results last until you reload or sign in."}</p>`;
function resultPanel(r) {
  return `<div class="scanAnswer"><p class="eye">${icon("scan-line", 17)} POSSIBLE CAUSE</p><h2>${esc(r.assessment)}</h2>
    ${[
      ["plant", "Plant"],
      ["severity", "Visible severity"],
      ["observations", "What’s visible"],
      ["actions", "What to do next"],
      ["prevention", "Prevention"],
      ["uncertainty", "What to verify"],
    ]
      .map(([key, label]) => `<h4>${label}</h4><p>${esc(r[key])}</p>`)
      .join("")}
    <p class="notice">A photo cannot confirm a diagnosis. Check with a local agricultural officer before using any treatment.</p></div>`;
}
screens.scan = () => {
  main.innerHTML =
    heading("Crop scan", "Photograph one affected part of the crop in good light.", languagePicker()) +
    `
  <div class="columns"><section class="card pad stack">
    <div id="drop" class="drop ${preview ? "hasPhoto" : ""}">
    ${preview ? `<img src="${preview}" alt="Your selected crop">` : `<div class="tile green">${icon("image-up", 28)}</div><h3>Drop a photo here</h3><p>JPEG, PNG or WebP · Up to 20 MB</p>`}
    </div>
    <div class="line flex" id="scanControls">${btn("upload", preview ? "Change photo" : "Choose photo", "upload", "secondary")}${btn("camera", "Use camera", "camera", "secondary")}${preview ? btn("removePhoto", "Clear", "x", "plain") : ""}</div>
    <label>Crop and symptoms (optional)<textarea id="scanNotes" rows="3" placeholder="Tomato leaves started curling two days ago…" maxlength="500">${esc(noteText)}</textarea></label>
    ${aiInfo("scan")}<div id="scanError"></div>
    <button class="btn primary wide" data-act="analyse" ${!photo || scanBusy || !state.scan || (!state.user && state.loginRequired) ? "disabled" : ""}>${icon("scan-line")} ${scanBusy ? "Analysing…" : "Analyse photo"}</button>
    ${shareInfo("scan")}
  </section>
  <section class="card pad" id="diagnosis" aria-live="polite">
  ${
    scanBusy
      ? loading("Inspecting your photo…")
      : diagnosis
        ? resultPanel(diagnosis.result) + btn("followUp", "Ask about this scan", "messages-square")
        : `<h2>${icon("focus")} Get a clearer result</h2>
  <ul class="tips"><li>Fill the frame with the affected leaf or stem.</li><li>Use natural light and avoid harsh shadows.</li><li>Keep spots, edges and veins in sharp focus.</li><li>Crop out people and personal information.</li></ul>
  <div class="examplePhoto"><img src="/assets/leaf.jpg" alt="Close-up of a leaf with visible veins and dew"><span>Example framing</span></div>
  <p>Possible causes and next steps will appear here after analysis.</p>`
  }
  <a class="link historyLink" href="#history">${icon("history", 17)} View scan history</a></section></div>`;
  $("#scanNotes").oninput = (e) => {
    noteText = e.target.value;
  };
  const drop = $("#drop");
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add("over");
  };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    if (!scanBusy) selectPhoto(e.dataTransfer.files[0]);
  };
  if (scanBusy) {
    setBusy($("#scanControls"), true);
    $("#scanNotes").disabled = true;
  }
};
function scanError(msg) {
  if ($("#scanError")) $("#scanError").innerHTML = problem(msg);
  else toast(msg);
}
async function selectPhoto(file) {
  if (!file || scanBusy) return;
  const version = sessionVersion;
  if (file.size > 20 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    scanError("Use a JPEG, PNG or WebP photo up to 20 MB.");
    return;
  }
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * k);
    canvas.height = Math.round(bitmap.height * k);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    if (Math.min(canvas.width, canvas.height) < 64) throw Error();
    const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.91));
    if (!blob) throw Error();
    if (version !== sessionVersion) return;
    stopCamera();
    if (preview) URL.revokeObjectURL(preview);
    photo = blob;
    preview = URL.createObjectURL(blob);
    diagnosis = null;
    go("scan");
  } catch {
    scanError(
      "The browser cannot read this image. Try a clearer JPEG at least 64 pixels wide and tall.",
    );
  }
}
function picker(capture = false) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/jpeg,image/png,image/webp";
  if (capture) input.setAttribute("capture", "environment");
  input.onchange = () => selectPhoto(input.files[0]);
  input.click();
}
actions.upload = () => picker();
actions.removePhoto = () => {
  stopCamera();
  clearPhoto();
  go("scan");
};
actions.stop = () => {
  stopCamera();
  screens.scan();
};
actions.camera = async () => {
  if (scanBusy) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    picker(true);
    return;
  }
  if (route() !== "scan") {
    location.hash = "scan";
    window.addEventListener(
      "hashchange",
      () => {
        if (route() === "scan") actions.camera();
      },
      { once: true },
    );
    return;
  }
  stopCamera();
  const id = cameraGeneration;
  $("#drop").innerHTML = loading("Allow camera access in your browser…");
  $("#scanControls").innerHTML = btn("stop", "Cancel", "x", "secondary");
  $('[data-act="analyse"]').disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1800 } },
      audio: false,
    });
    if (id !== cameraGeneration || route() !== "scan") {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    camera = stream;
    $("#drop").innerHTML = '<video id="video" autoplay muted playsinline></video>';
    $("#video").srcObject = camera;
    $("#scanControls").innerHTML =
      btn("snap", "Take photo", "camera") + btn("stop", "Cancel", "x", "secondary");
  } catch {
    if (id === cameraGeneration) {
      stopCamera();
      screens.scan();
      scanError(
        "Camera unavailable. Allow camera access on localhost or HTTPS, or choose a saved photo.",
      );
    }
  }
};
actions.snap = () => {
  const v = $("#video");
  if (!v?.videoWidth) return;
  const c = document.createElement("canvas");
  c.width = v.videoWidth;
  c.height = v.videoHeight;
  c.getContext("2d").drawImage(v, 0, 0);
  stopCamera();
  c.toBlob(
    (b) => {
      if (b) selectPhoto(b);
      else screens.scan();
    },
    "image/jpeg",
    0.94,
  );
};
actions.analyse = async () => {
  if (!photo || scanBusy) return;
  const version = sessionVersion,
    body = new FormData();
  body.append("image", photo, "crop.jpg");
  body.append("language", language);
  body.append("notes", noteText);
  scanBusy = true;
  diagnosis = null;
  screens.scan();
  let err = "";
  try {
    const data = await api("scan", body);
    if (version === sessionVersion) {
      diagnosis = data;
      if (state.user && !data.saved) toast("Analysis complete. Could not save to MongoDB.");
    }
  } catch (e) {
    err = e.message;
  } finally {
    scanBusy = false;
    if (route() === "scan") {
      screens.scan();
      if (err) scanError(err);
      else if (diagnosis) $("#diagnosis").scrollIntoView({ block: "start" });
    }
  }
};
function followScan(r) {
  openQuestion(
    `My crop photo suggests ${r.assessment} (${r.plant}). What should I check in the field before deciding what to do?`.slice(
      0,
      2000,
    ),
  );
}
actions.followUp = () => followScan(diagnosis.result);
function openQuestion(q, submit = false) {
  if (sending) {
    toast("Wait for the current reply.");
    return;
  }
  turns = [];
  thread = "";
  draft = q.trim().slice(0, 2000);
  go("chat");
  if (submit && draft && state.chat && (state.user || !state.loginRequired)) sendQuestion();
}
actions.newChat = () => {
  if (!sending) {
    draft = "";
    thread = "";
    turns = [];
    screens.chat();
    $("#question").focus();
  }
};
const questions = [
  "How do I check if my soil needs water?",
  "माझ्या पिकाची पाने पिवळी का पडतात?",
  "गेहूँ की बुवाई से पहले क्या जाँचें?",
];
screens.chat = () => {
  main.innerHTML =
    heading("Kisan AI", "Ask about your crops, soil or field work.", languagePicker()) +
    `
  <div class="chatLayout"><aside class="card pad"><div class="between"><h3>Conversations</h3>${btn("newChat", "New", "plus", "secondary small")}</div>
  <div id="threads">${state.user ? loading() : "<p>Sign in to keep conversations and reopen them later.</p>" + btn("login", "Sign in", "user-round", "secondary")}</div></aside>
  <section class="card chatBox">
  <div id="conversation" role="log" aria-live="polite"></div>
  ${aiInfo("chat")}
  <form id="chatForm" class="compose"><textarea id="question" ${sending ? "disabled" : ""} maxlength="2000" required rows="2" placeholder="Ask about your farm…" aria-label="Your message">${esc(draft)}</textarea><button class="send" aria-label="Send question" ${sending || !state.chat || (!state.user && state.loginRequired) ? "disabled" : ""}>${icon("send-horizontal")}</button></form>
  ${shareInfo("chat")}<small>AI can make mistakes. Verify decisions with a local agronomist.</small></section></div>`;
  renderConversation();
  if (state.user) recentChats();
  $("#question").oninput = (e) => {
    draft = e.target.value;
  };
  $("#question").onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      $("#chatForm").requestSubmit();
    }
  };
  $("#chatForm").onsubmit = (e) => {
    e.preventDefault();
    sendQuestion();
  };
};
function renderConversation() {
  const box = $("#conversation");
  if (!box) return;
  box.innerHTML = turns.length
    ? turns
        .map(
          (t) =>
            `<div class="bubble mine">${esc(t.question)}</div><div class="bubble answer"><strong>${icon("sparkles", 16)} Kisan AI</strong>${t.reply ? esc(t.reply) : loading("Thinking…")}</div>`,
        )
        .join("")
    : `<div class="chatStart"><div class="tile green">${icon("sparkles", 27)}</div><h2>How can I help your farm?</h2><p>Select a response language above or start with a question.</p><div class="examples">${questions.map((q, i) => `<button data-act="preset" data-n="${i}">${q}${icon("arrow-right", 16)}</button>`).join("")}</div></div>`;
  box.scrollTop = box.scrollHeight;
}
actions.preset = (el) => {
  language = ["English", "Marathi", "Hindi"][+el.dataset.n];
  writeLocal("lang", language);
  $("#language").value = language;
  $("#question").value = draft = questions[el.dataset.n];
  $("#question").focus();
};
async function recentChats() {
  const box = $("#threads");
  try {
    const data = await api("activity?kind=chat");
    const groups = new Map();
    for (const t of data.items) {
      if (!groups.has(t.thread)) groups.set(t.thread, []);
      groups.get(t.thread).unshift(t);
    }
    box.innerHTML = groups.size
      ? [...groups]
          .map(
            ([id, items]) =>
              `<div class="thread ${id === thread ? "selected" : ""}"><button class="openThread" data-id="${id}">${esc(items[0].question)}<small>${dateStr(items.at(-1).at)}</small></button><button class="round deleteChat" aria-label="Delete chat" data-id="${id}">${icon("trash-2", 16)}</button></div>`,
          )
          .join("") + (data.truncated ? "<small>Latest 200 exchanges</small>" : "")
      : "<p>No saved chats yet.</p>";
    $$(".openThread", box).forEach(
      (el) =>
        (el.onclick = () => {
          if (sending) return;
          thread = el.dataset.id;
          turns = groups.get(thread);
          draft = "";
          screens.chat();
        }),
    );
    $$(".deleteChat", box).forEach(
      (el) =>
        (el.onclick = async () => {
          if (sending || !confirm("Delete this entire conversation?")) return;
          try {
            await api("activity/" + groups.get(el.dataset.id)[0]._id, null, "DELETE");
            if (thread === el.dataset.id) actions.newChat();
            else recentChats();
          } catch (e) {
            toast(e.message);
          }
        }),
    );
  } catch (e) {
    box.innerHTML = problem(e.message);
  }
}
async function sendQuestion() {
  const message = draft.trim();
  if (!message || sending || !state.chat || (!state.user && state.loginRequired)) return;
  const version = sessionVersion;
  const body = { message, thread, language, history: state.user ? [] : turns.slice(-6) };
  turns.push({ question: message, reply: "" });
  sending = true;
  draft = "";
  if (route() === "chat") screens.chat();
  try {
    const data = await api("chat", body);
    if (version !== sessionVersion) return;
    if (state.user && !data.saved) toast("Reply received but not saved. Check MongoDB.");
    else thread = data.thread;
    turns.at(-1).reply = data.reply;
  } catch (e) {
    if (version === sessionVersion) {
      turns.pop();
      draft = message;
      toast(e.message);
    }
  } finally {
    sending = false;
    if (route() === "chat") screens.chat();
  }
}
