/* =========================================================
   VeriVoice — app logic
   ========================================================= */

const API = "https://api.base44.app/api/apps/6a872ce7d269aa1bfda8a409/functions/verivoiceVerify";
const HISTORY_KEY = "verivoice-history-v2";
const LANG_KEY = "verivoice-lang";

const state = {
  lang: localStorage.getItem(LANG_KEY) || "en",
  tab: "text",
  image: null,          // { base64, mimeType, name }
  busy: false,
  last: null,
  recognition: null,
  listening: false,
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const t = (key) => (window.STRINGS[state.lang] && window.STRINGS[state.lang][key]) || window.STRINGS.en[key] || key;

const VERDICT_CLASS = {
  TRUE: "v-true",
  MISLEADING: "v-misleading",
  FALSE: "v-false",
  UNVERIFIED: "v-unverified",
};

const VERDICT_KEY = {
  TRUE: "vTrue",
  MISLEADING: "vMisleading",
  FALSE: "vFalse",
  UNVERIFIED: "vUnverified",
};

const VERDICT_COLOUR = {
  TRUE: "#1E5C41",
  MISLEADING: "#8A3B50",
  FALSE: "#5A1A2E",
  UNVERIFIED: "#6B5B5F",
};

/* ---------------- language ---------------- */

function applyLanguage(lang, { announce = false } = {}) {
  state.lang = lang;
  localStorage.setItem(LANG_KEY, lang);
  document.documentElement.lang = lang === "sh" ? "sw" : lang;

  $$("[data-i18n]").forEach((el) => {
    const value = t(el.dataset.i18n);
    if (value) el.textContent = value;
  });

  $$("[data-i18n-placeholder]").forEach((el) => {
    const value = t(el.dataset.i18nPlaceholder);
    if (value) el.placeholder = value;
  });

  $$(".lang-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.lang === lang));

  // hero title word-by-word reveal
  const hero = $(".hero-title");
  if (hero) {
    const words = t("heroTitle").split(" ");
    hero.innerHTML = words
      .map((w, i) => `<span class="w"><span style="animation-delay:${i * 45}ms">${escapeHtml(w)}</span></span>`)
      .join(" ");
  }

  // mic label depends on listening state
  updateMicLabel();
  renderMarquee();

  if (state.last) renderResult(state.last, { animate: false });
  renderHistory();

  if (announce) toast(t("tagline"));
}

function updateMicLabel() {
  const btn = $("#micBtn");
  if (!btn) return;
  btn.querySelector("span").textContent = state.listening ? t("stopVoice") : t("startVoice");
  btn.setAttribute("aria-pressed", String(state.listening));
}

/* ---------------- helpers ---------------- */

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function toast(message, isError = false) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.toggle("is-error", isError);
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add("is-shown"));
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    el.classList.remove("is-shown");
    setTimeout(() => { el.hidden = true; }, 320);
  }, 3600);
}

function timeAgo(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
}

/* ---------------- routing ---------------- */

function showView(name) {
  const valid = ["check", "history", "how", "about"];
  const view = valid.includes(name) ? name : "check";
  $$(".view").forEach((v) => v.classList.toggle("is-active", v.id === `view-${view}`));
  $$("[data-view-link]").forEach((a) => a.classList.toggle("is-active", a.dataset.viewLink === view));
  if (view !== "check") window.scrollTo({ top: 0, behavior: "smooth" });
  if (view === "history") renderHistory();
}

/* ---------------- decorative ---------------- */

function buildWaves() {
  const hero = $("#heroWave");
  if (hero) {
    hero.innerHTML = Array.from({ length: 22 })
      .map((_, i) => `<i style="animation-delay:${(i * 90) % 1400}ms;animation-duration:${1300 + (i % 5) * 180}ms"></i>`)
      .join("");
  }
  const voice = $("#voiceWave");
  if (voice) {
    voice.innerHTML = Array.from({ length: 18 })
      .map((_, i) => `<i style="animation-delay:${(i * 70) % 900}ms"></i>`)
      .join("");
  }
}

function renderMarquee() {
  const track = $("#marqueeTrack");
  if (!track) return;
  const items = [
    `${t("vTrue")} · ${t("verdictTrueNote")}`,
    `${t("vFalse")} · ${t("verdictFalseNote")}`,
    `${t("vMisleading")} · ${t("verdictMisleadingNote")}`,
    `${t("vUnverified")} · ${t("verdictUnverifiedNote")}`,
    t("honestyTitle"),
  ];
  const html = items.map((i) => `<span>${escapeHtml(i)}</span>`).join("");
  track.innerHTML = html + html; // duplicated for a seamless loop
}

/* ---------------- tabs ---------------- */

function setupTabs() {
  $$(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.tab = tab.dataset.tab;
      $$(".tab").forEach((x) => {
        const on = x === tab;
        x.classList.toggle("is-active", on);
        x.setAttribute("aria-selected", String(on));
      });
      $$(".panel").forEach((p) => p.classList.toggle("is-active", p.dataset.panel === state.tab));
    });
  });
}

/* ---------------- voice ---------------- */

function setupVoice() {
  const btn = $("#micBtn");
  const hint = $("#voiceHint");

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    btn.disabled = true;
    hint.textContent = t("errVoice");
    return;
  }

  const rec = new Recognition();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = state.lang === "en" ? "en-KE" : "sw-KE";

  rec.onresult = (event) => {
    let text = "";
    for (let i = 0; i < event.results.length; i++) text += event.results[i][0].transcript;
    $("#voiceText").value = text.trim();
  };
  rec.onerror = (e) => {
    state.listening = false;
    updateMicLabel();
    $("#voiceWave").classList.remove("is-live");
    if (e.error === "not-allowed" || e.error === "service-not-allowed") toast(t("errVoice"), true);
  };
  rec.onend = () => {
    state.listening = false;
    updateMicLabel();
    $("#voiceWave").classList.remove("is-live");
  };

  state.recognition = rec;

  btn.addEventListener("click", () => {
    if (state.listening) {
      rec.stop();
      return;
    }
    rec.lang = state.lang === "en" ? "en-KE" : "sw-KE";
    try {
      rec.start();
      state.listening = true;
      updateMicLabel();
      $("#voiceWave").classList.add("is-live");
    } catch {
      toast(t("errVoice"), true);
    }
  });
}

/* ---------------- image ---------------- */

function setupImage() {
  const input = $("#imageInput");
  const zone = $("#dropZone");
  const preview = $("#imagePreview");

  const read = (file) => {
    if (!file || !file.type.startsWith("image/")) {
      toast(t("errImage"), true);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      state.image = {
        base64: dataUrl.split(",")[1],
        mimeType: file.type,
        name: file.name,
      };
      preview.src = dataUrl;
      preview.hidden = false;
    };
    reader.onerror = () => toast(t("errImage"), true);
    reader.readAsDataURL(file);
  };

  input.addEventListener("change", () => read(input.files[0]));

  ["dragenter", "dragover"].forEach((ev) =>
    zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((ev) =>
    zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove("is-over"); }));
  zone.addEventListener("drop", (e) => read(e.dataTransfer.files[0]));
}

/* ---------------- progress ---------------- */

let progressTimer = null;

function startProgress() {
  const box = $("#progress");
  const list = $("#progressSteps");
  const keys = ["stepRead", "stepClaims", "stepEvidence", "stepWeigh", "stepWrite"];

  list.innerHTML = keys
    .map((k) => `<li><span class="tick"></span><span>${escapeHtml(t(k))}</span></li>`)
    .join("");
  box.hidden = false;

  const items = $$("li", list);
  let index = 0;
  items[0].classList.add("is-active");

  clearInterval(progressTimer);
  progressTimer = setInterval(() => {
    if (index >= items.length - 1) return;
    items[index].classList.remove("is-active");
    items[index].classList.add("is-done");
    items[index].querySelector(".tick").textContent = "✓";
    index++;
    items[index].classList.add("is-active");
  }, 2400);
}

function finishProgress() {
  clearInterval(progressTimer);
  const items = $$("#progressSteps li");
  items.forEach((li) => {
    li.classList.remove("is-active");
    li.classList.add("is-done");
    li.querySelector(".tick").textContent = "✓";
  });
  setTimeout(() => { $("#progress").hidden = true; }, 500);
}

/* ---------------- check ---------------- */

async function runCheck() {
  if (state.busy) return;

  const text = state.tab === "voice" ? $("#voiceText").value.trim() : $("#claimText").value.trim();
  const hasImage = state.tab === "image" && state.image;

  if (!text && !hasImage) {
    toast(t("errEmpty"), true);
    (state.tab === "voice" ? $("#voiceText") : $("#claimText")).focus();
    return;
  }

  state.busy = true;
  const btn = $("#checkBtn");
  btn.disabled = true;
  btn.querySelector("span").textContent = t("checking");

  $("#result").innerHTML = "";
  startProgress();

  const payload = { lang: state.lang };
  if (text) payload.text = text;
  if (hasImage) {
    payload.imageBase64 = state.image.base64;
    payload.mimeType = state.image.mimeType;
  }

  try {
    const res = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.error || t("errBusy"));
    }

    const record = {
      id: `c${Date.now()}`,
      text: text || data.transcript || "",
      verdict: data.verdict,
      confidence: data.confidence,
      summary: data.summary,
      claims: data.claims || [],
      evidence: data.evidence || [],
      sourcesUsed: data.sourcesUsed || (data.evidence || []).length,
      searchedQueries: data.searchedQueries || [],
      nextSteps: data.nextSteps || [],
      transcript: data.transcript,
      model: data.model,
      at: data.checkedAt || new Date().toISOString(),
      lang: state.lang,
    };

    state.last = record;
    finishProgress();
    renderResult(record, { animate: true });
    saveToHistory(record);
  } catch (err) {
    finishProgress();
    const message = err instanceof TypeError ? t("errNetwork") : (err.message || t("errBusy"));
    toast(message, true);
    $("#result").innerHTML = `
      <div class="verdict-card v-unverified">
        <p class="verdict-summary">${escapeHtml(message)}</p>
      </div>`;
  } finally {
    state.busy = false;
    btn.disabled = false;
    btn.querySelector("span").textContent = t("checkCta");
  }
}

/* ---------------- result ---------------- */

function renderResult(record, { animate = true } = {}) {
  const box = $("#result");
  const cls = VERDICT_CLASS[record.verdict] || "v-unverified";
  const colour = VERDICT_COLOUR[record.verdict] || "#6B5B5F";
  const label = t(VERDICT_KEY[record.verdict] || "vUnverified");

  const claims = (record.claims || []).map((c) => `
    <div class="claim-row">
      <span class="claim-text">${escapeHtml(c.text || "")}</span>
      <span class="claim-verdict" style="color:${VERDICT_COLOUR[c.verdict] || "#6B5B5F"}">${escapeHtml(t(VERDICT_KEY[c.verdict] || "vUnverified"))}</span>
    </div>`).join("");

  const stamp = (d) => {
    if (!d) return "";
    const parsed = new Date(d);
    return Number.isNaN(parsed.getTime()) ? d : parsed.toLocaleDateString();
  };

  const trail = (record.searchedQueries || []).length
    ? `<p class="search-trail">${escapeHtml(t("searchedFor"))}: ${record.searchedQueries
        .map((q) => `“${escapeHtml(q)}”`).join(" · ")}</p>`
    : "";

  const evidence = (record.evidence || []).length
    ? `${trail}<div class="evidence-rail">${record.evidence.map((e, i) => `
        <div class="source-card" style="animation-delay:${i * 90}ms">
          <span class="source-meta">${escapeHtml(e.publisher || e.source || "Source")}${e.date ? ` · ${escapeHtml(stamp(e.date))}` : ""}</span>
          <a href="${escapeHtml(e.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(e.title)}</a>
          ${e.note ? `<span class="source-note">${escapeHtml(e.note)}</span>` : ""}
        </div>`).join("")}</div>`
    : `${trail}<p class="muted small">${escapeHtml(t("noEvidence"))}</p>`;

  const steps = (record.nextSteps || []).length
    ? `<ul class="steps-list">${record.nextSteps.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ul>`
    : "";

  const transcript = record.transcript
    ? `<div class="result-section">
         <h3>${escapeHtml(t("transcript"))}</h3>
         <p class="muted small">${escapeHtml(record.transcript)}</p>
       </div>`
    : "";

  box.innerHTML = `
    <article class="verdict-card ${cls}" style="--v-color:${colour}">
      <div class="verdict-head">
        <div class="stamp" style="--v-color:${colour}">${escapeHtml(label.toUpperCase())}</div>
        <div class="verdict-meta">
          <span class="verdict-label">${escapeHtml(t("verdict"))}</span>
          <h2 class="verdict-word">${escapeHtml(label)}</h2>
          <div class="confidence">
            <span>${escapeHtml(t("confidence"))}</span>
            <div class="confidence-bar"><span data-width="${record.confidence}%"></span></div>
            <b>${record.confidence}%</b>
          </div>
        </div>
      </div>

      <p class="verdict-summary">${escapeHtml(record.summary || "")}</p>

      ${transcript}

      ${claims ? `<div class="result-section"><h3>${escapeHtml(t("claims"))}</h3>${claims}</div>` : ""}

      <div class="result-section">
        <h3>${escapeHtml(t("evidence"))}</h3>
        ${evidence}
      </div>

      ${steps ? `<div class="result-section"><h3>${escapeHtml(t("nextSteps"))}</h3>${steps}</div>` : ""}

      <div class="result-actions">
        <button type="button" class="btn btn-primary" data-action="share">${escapeHtml(t("share"))}</button>
        <button type="button" class="btn btn-ghost" data-action="save">${escapeHtml(t("save"))}</button>
        <button type="button" class="btn btn-ghost" data-action="again">${escapeHtml(t("checkAnother"))}</button>
      </div>

      <p class="muted small" style="margin-top:18px">
        ${escapeHtml(t("checkedAt"))}: ${escapeHtml(new Date(record.at).toLocaleString())}
        ${record.model ? ` · ${escapeHtml(t("model"))} ${escapeHtml(record.model)}` : ""}
      </p>
    </article>`;

  if (animate) {
    requestAnimationFrame(() => {
      const bar = box.querySelector(".confidence-bar span");
      if (bar) bar.style.width = bar.dataset.width;
    });
  } else {
    const bar = box.querySelector(".confidence-bar span");
    if (bar) bar.style.width = bar.dataset.width;
  }

  box.querySelector('[data-action="share"]')?.addEventListener("click", () => shareRecord(record));
  box.querySelector('[data-action="save"]')?.addEventListener("click", () => {
    saveToHistory(record);
    toast(t("saved"));
  });
  box.querySelector('[data-action="again"]')?.addEventListener("click", () => {
    $("#claimText").value = "";
    $("#voiceText").value = "";
    $("#charCount").textContent = "0 / 4000";
    state.image = null;
    $("#imagePreview").hidden = true;
    box.innerHTML = "";
    showView("check");
    $("#claimText").focus();
  });
}

function shareRecord(record) {
  const label = t(VERDICT_KEY[record.verdict] || "vUnverified");
  const lines = [
    `${t("shareText")}: ${label} (${record.confidence}%)`,
    "",
    record.summary,
    "",
    ...(record.evidence || []).slice(0, 2).map((e) => `• ${e.title}: ${e.url}`),
    "",
    "VeriVoice · check it before you share it.",
  ];
  const url = `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
  window.open(url, "_blank", "noopener");
}

/* ---------------- history ---------------- */

function getHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch { return []; }
}

function saveToHistory(record) {
  const list = getHistory().filter((r) => !(r.text === record.text && r.verdict === record.verdict));
  list.unshift(record);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 30)));
  renderHistory();
}

function renderHistory() {
  const box = $("#historyList");
  if (!box) return;
  const list = getHistory();

  if (!list.length) {
    box.innerHTML = `<p class="muted">${escapeHtml(t("historyEmpty"))}</p>`;
    return;
  }

  box.innerHTML = list.map((r) => `
    <button type="button" class="history-item" data-id="${escapeHtml(r.id)}">
      <span class="history-dot" style="background:${VERDICT_COLOUR[r.verdict] || "#6B5B5F"}"></span>
      <span class="history-body">
        <span class="history-text">${escapeHtml((r.text || "").slice(0, 110))}</span>
        <span class="history-meta">${escapeHtml(timeAgo(r.at))} · ${r.confidence}%</span>
      </span>
      <span class="history-verdict" style="color:${VERDICT_COLOUR[r.verdict] || "#6B5B5F"}">
        ${escapeHtml(t(VERDICT_KEY[r.verdict] || "vUnverified"))}
      </span>
    </button>`).join("");

  $$(".history-item", box).forEach((btn) => {
    btn.addEventListener("click", () => {
      const record = getHistory().find((r) => r.id === btn.dataset.id);
      if (!record) return;
      state.last = record;
      showView("check");
      renderResult(record, { animate: true });
      $("#result").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

/* ---------------- misc wiring ---------------- */

function setupMisc() {
  $("#checkBtn").addEventListener("click", runCheck);

  $("#sampleBtn").addEventListener("click", () => {
    const sample = t("sample");
    if (state.tab === "voice") $("#voiceText").value = sample;
    else {
      state.tab = "text";
      $$(".tab").forEach((x) => {
        const on = x.dataset.tab === "text";
        x.classList.toggle("is-active", on);
        x.setAttribute("aria-selected", String(on));
      });
      $$(".panel").forEach((p) => p.classList.toggle("is-active", p.dataset.panel === "text"));
      $("#claimText").value = sample;
    }
    $("#charCount").textContent = `${sample.length} / 4000`;
    $("#claimText").focus();
  });

  $("#claimText").addEventListener("input", (e) => {
    $("#charCount").textContent = `${e.target.value.length} / 4000`;
  });

  $("#clearText").addEventListener("click", () => {
    $("#claimText").value = "";
    $("#charCount").textContent = "0 / 4000";
    $("#claimText").focus();
  });

  $("#clearHistory").addEventListener("click", () => {
    localStorage.removeItem(HISTORY_KEY);
    renderHistory();
    toast(t("historyCleared"));
  });

  $$(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => applyLanguage(btn.dataset.lang));
  });

  $$("[data-view-link]").forEach((link) => {
    link.addEventListener("click", () => showView(link.dataset.viewLink));
  });

  window.addEventListener("hashchange", () => showView(location.hash.replace("#", "")));

  // PWA install
  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    $("#installBtn").hidden = false;
  });
  $("#installBtn").addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    $("#installBtn").hidden = true;
  });
}

/* ---------------- boot ---------------- */

document.addEventListener("DOMContentLoaded", () => {
  buildWaves();
  setupTabs();
  setupVoice();
  setupImage();
  setupMisc();
  applyLanguage(state.lang);
  showView(location.hash.replace("#", "") || "check");

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* offline support is optional */ });
  }
});
