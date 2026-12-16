const STORAGE_KEY = "yks_pano_key_v1";
const THEME_KEY = "yks_pano_theme_v1";
const PALETTE_KEY = "yks_pano_palette_v2";
const THEME_COLORS = {
  "ikon:light": "#4285F4", "ikon:dark": "#10131A",
  "coffee:light": "#F5EFE6", "coffee:dark": "#17120F",
  "youtube:light": "#EA4335", "youtube:dark": "#0F0F0F",
  "forest:light": "#EEF5F0", "forest:dark": "#0D1611",
  "ocean:light": "#EFF4FB", "ocean:dark": "#0B1120"
};
let DATA = null;
let swRegistration = null;
let waitingWorker = null;
let sharePreview = false;
let baseTargets = null;
const FC_PROGRESS_KEY = "yks_flashcard_progress_v1";
const TARGETS_KEY = "yks_pano_targets_v1";
let state = {
  view: "HUB", season: "ALL", asc: true, selectedId: null, subSelectedId: null,
  search: "", tableSearch: "", tableFilter: "ALL", tableSortNet: false,
  archiveFilter: "ALL", archiveSortNet: false,
  fcSubject: "ALL", fcOnlyPending: true, fcSearch: "", fcIndex: 0, fcRevealed: false, fcOrder: null
};

function syncNetworkBadge() {
  const online = navigator.onLine !== false;
  const bar = document.getElementById("offline-bar");
  if (bar) bar.classList.toggle("hidden", online);
  const badge = document.getElementById("build-badge");
  if (badge) {
    const build = DATA && DATA.build_id ? ` · #${DATA.build_id}` : "";
    badge.textContent = (online ? "Durum: Çevrimiçi" : "Durum: Çevrimdışı") + build;
  }
}

function showUpdateToast(worker) {
  waitingWorker = worker;
  const t = document.getElementById("update-toast");
  if (t) t.classList.remove("hidden");
}

function applyWaitingUpdate() {
  if (waitingWorker) {
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  } else {
    location.reload();
  }
}

async function checkForUpdatesNow() {
  const badge = document.getElementById("build-badge");
  if (badge) badge.textContent = "Kontrol ediliyor...";
  try {
    if (swRegistration) {
      await swRegistration.update();
      if (swRegistration.waiting) {
        showUpdateToast(swRegistration.waiting);
        return;
      }
    }
    if (badge) badge.textContent = "En güncel sürümde ✓";
    setTimeout(syncNetworkBadge, 2400);
  } catch (_) {
    syncNetworkBadge();
  }
}

async function resetAppCache() {
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
  } catch (_) {}
  location.reload();
}

window.addEventListener("online", syncNetworkBadge);
window.addEventListener("offline", syncNetworkBadge);
window.addEventListener("error", () => {
  const eb = document.getElementById("error-bar");
  if (eb) eb.classList.remove("hidden");
});
window.addEventListener("unhandledrejection", () => {
  const eb = document.getElementById("error-bar");
  if (eb && DATA) eb.classList.remove("hidden");
});

const MONTHS = ["Oca","Şub","Mar","Nis","May","Haz","Tem","Ağu","Eyl","Eki","Kas","Ara"];

function fmtDateShort(iso) {
  const [y, m, d] = iso.split("-");
  return `${parseInt(d,10)} ${MONTHS[parseInt(m,10)-1]} '${y.slice(2)}`;
}
function fmtNum(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const r = Math.round(v * 100) / 100;
  return r.toLocaleString("tr-TR", { minimumFractionDigits: Number.isInteger(r) ? 0 : 2, maximumFractionDigits: 2 });
}
function avg(arr) {
  const valid = arr.filter(v => v !== null && v !== undefined && !Number.isNaN(v));
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
}

// Theme & Palette (4 themes × Light/Dark)
function syncThemeUI() {
  const pal = document.documentElement.getAttribute("data-palette") || "ikon";
  const mode = document.documentElement.getAttribute("data-theme") || "light";
  document.querySelectorAll("[data-pal]").forEach(el => {
    el.dataset.active = (el.dataset.pal === pal);
  });
  document.querySelectorAll("[data-mode]").forEach(el => {
    el.dataset.active = (el.dataset.mode === mode);
  });
  const meta = document.getElementById("meta-theme-color");
  if (meta) meta.setAttribute("content", THEME_COLORS[`${pal}:${mode}`] || "#4285F4");
}
function initTheme() {
  const savedMode = localStorage.getItem(THEME_KEY);
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const mode = savedMode || (prefersDark ? "dark" : "light");
  const pal = localStorage.getItem(PALETTE_KEY) || "ikon";
  document.documentElement.setAttribute("data-palette", pal);
  document.documentElement.setAttribute("data-theme", mode);
  syncThemeUI();
}
function setPalette(pal) {
  document.documentElement.setAttribute("data-palette", pal);
  localStorage.setItem(PALETTE_KEY, pal);
  syncThemeUI();
  if (DATA) render();
}
function setMode(mode) {
  document.documentElement.setAttribute("data-theme", mode);
  localStorage.setItem(THEME_KEY, mode);
  syncThemeUI();
  if (DATA) render();
}
function toggleTheme() {
  const cur = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  setMode(cur);
}
function toggleThemeDrawer() {
  document.getElementById("theme-drawer").classList.toggle("hidden");
  syncThemeUI();
}

// AES-256-GCM Decryption (Web Crypto API)
function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function decryptBundle(bundle, passphrase) {
  const enc = new TextEncoder();
  const keyMat = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const salt = b64ToBytes(bundle.salt);
  const iv = b64ToBytes(bundle.iv);
  const ct = b64ToBytes(bundle.ciphertext);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: bundle.iterations || 250000, hash: "SHA-256" },
    keyMat,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

const SHARE_STORAGE_KEY = "yks_pano_share_key_v1";
function isRealOwner() { return !!(DATA && DATA.role !== "share"); }
function isOwner() { return isRealOwner() && !sharePreview; }

function toggleSharePreview(forceVal) {
  if (!isRealOwner()) return;
  sharePreview = (typeof forceVal === "boolean") ? forceVal : !sharePreview;
  if (sharePreview && state.view === "CARDS") state.view = "HUB";
  const drawer = document.getElementById("theme-drawer");
  if (drawer) drawer.classList.add("hidden");
  applyRoleUI();
  setView(state.view);
}

function applyRoleUI() {
  const realOwner = isRealOwner();
  const owner = isOwner();
  document.querySelectorAll(".owner-only").forEach(el => el.classList.toggle("hidden", !owner));
  document.querySelectorAll(".real-owner-only").forEach(el => el.classList.toggle("hidden", !realOwner));
  const shareBar = document.getElementById("share-mode-bar");
  if (shareBar) shareBar.classList.toggle("hidden", realOwner);
  const prevBar = document.getElementById("share-preview-bar");
  if (prevBar) prevBar.classList.toggle("hidden", !(realOwner && sharePreview));
  const prevBtn = document.getElementById("preview-toggle-btn");
  if (prevBtn) prevBtn.textContent = sharePreview ? "✕ Önizlemeden Çık" : "👁 Paylaşım Önizle";
  if (DATA) {
    document.getElementById("app-title").textContent = (DATA.profile && DATA.profile.title) || "YKS Üssü";
    document.getElementById("app-subtitle").textContent = owner && DATA.profile.obp
      ? `${DATA.profile.owner} · ${DATA.profile.goal} · OBP ${DATA.profile.obp}`
      : `${DATA.profile.owner} · Hedef: Tıp (Sayısal)`;
  }
}

async function tryUnlockFile(filePath, passphrase, storageKey, persist) {
  const res = await fetch(filePath, { cache: "no-store" });
  if (!res.ok) throw new Error("Veri dosyası okunamadı.");
  const bundle = await res.json();
  const decoded = await decryptBundle(bundle, passphrase);
  if (persist && storageKey) localStorage.setItem(storageKey, passphrase);
  DATA = decoded;
  baseExams = null;
  baseTargets = null;
  sharePreview = false;
  document.getElementById("lock-screen").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");
  document.getElementById("mobile-nav").classList.remove("hidden");
  document.getElementById("lock-btn").classList.remove("hidden");
  bootDashboard();
}

async function tryUnlockAny(passphrase, persist) {
  try {
    await tryUnlockFile("./data.enc.json", passphrase, STORAGE_KEY, persist);
    return "owner";
  } catch (_) {
    await tryUnlockFile("./data.share.enc.json", passphrase, SHARE_STORAGE_KEY, persist);
    return "share";
  }
}

async function handleUnlock(ev) {
  ev.preventDefault();
  const inp = document.getElementById("pass-input");
  const err = document.getElementById("lock-err");
  err.textContent = "Açılıyor...";
  try {
    await tryUnlockAny(inp.value.trim(), true);
    err.textContent = "";
    inp.value = "";
  } catch (e) {
    err.textContent = "Parola hatalı veya veri çözülemedi.";
  }
}

function switchToOwnerLogin() {
  DATA = null;
  baseExams = null;
  baseTargets = null;
  sharePreview = false;
  document.getElementById("app").classList.add("hidden");
  document.getElementById("mobile-nav").classList.add("hidden");
  document.getElementById("lock-screen").classList.remove("hidden");
  document.getElementById("lock-err").textContent = "Yönetici parolasını girerek tam erişimi açabilirsin.";
}

function lockApp() {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(SHARE_STORAGE_KEY);
  DATA = null;
  baseExams = null;
  baseTargets = null;
  sharePreview = false;
  document.getElementById("app").classList.add("hidden");
  document.getElementById("mobile-nav").classList.add("hidden");
  document.getElementById("lock-screen").classList.remove("hidden");
  document.getElementById("lock-err").textContent = "";
}

async function copyShareLink(btnEl) {
  if (!DATA || !DATA.share_url || !isOwner()) return;
  const orig = btnEl ? btnEl.textContent : "";
  try {
    await navigator.clipboard.writeText(DATA.share_url);
    if (btnEl) {
      btnEl.textContent = "✓ Link Kopyalandı!";
      setTimeout(() => { btnEl.textContent = orig; }, 2400);
    }
  } catch (_) {
    prompt("Hoca / arkadaş paylaşım linki (Drive & KPSS gizli):", DATA.share_url);
  }
}

async function bootstrap() {
  initTheme();
  syncNetworkBadge();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      location.reload();
    });
    navigator.serviceWorker.register("./sw.js").then((reg) => {
      swRegistration = reg;
      if (reg.waiting) showUpdateToast(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener("statechange", () => {
          if (nw.state === "installed" && navigator.serviceWorker.controller) {
            showUpdateToast(nw);
          }
        });
      });
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && navigator.onLine !== false) {
          reg.update().catch(() => {});
        }
      });
    }).catch(() => {});
  }
  // Local embedded preview mode (no lock needed)
  if (window.__EMBEDDED_PAYLOAD__) {
    DATA = window.__EMBEDDED_PAYLOAD__;
    document.getElementById("app").classList.remove("hidden");
    document.getElementById("mobile-nav").classList.remove("hidden");
    bootDashboard();
    return;
  }
  // Check #k=... (Owner) or #s=... (Share) magic hash unlock
  let ownerHash = "", shareHash = "";
  if (location.hash) {
    const params = new URLSearchParams(location.hash.slice(1));
    ownerHash = (params.get("k") || "").trim();
    shareHash = (params.get("s") || "").trim();
    if (ownerHash || shareHash) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }
  if (ownerHash) {
    try { await tryUnlockFile("./data.enc.json", ownerHash, STORAGE_KEY, true); return; } catch (_) {}
  }
  if (shareHash) {
    try { await tryUnlockFile("./data.share.enc.json", shareHash, SHARE_STORAGE_KEY, true); return; } catch (_) {}
  }
  const savedOwner = localStorage.getItem(STORAGE_KEY) || "";
  if (savedOwner) {
    try { await tryUnlockFile("./data.enc.json", savedOwner, STORAGE_KEY, true); return; }
    catch (_) { localStorage.removeItem(STORAGE_KEY); }
  }
  const savedShare = localStorage.getItem(SHARE_STORAGE_KEY) || "";
  if (savedShare) {
    try { await tryUnlockFile("./data.share.enc.json", savedShare, SHARE_STORAGE_KEY, true); return; }
    catch (_) { localStorage.removeItem(SHARE_STORAGE_KEY); }
  }
  document.getElementById("lock-screen").classList.remove("hidden");
}

function applySavedTargets() {
  if (!DATA || !isRealOwner()) return;
  if (!baseTargets) baseTargets = { TYT: DATA.targets.TYT, AYT: DATA.targets.AYT };
  try {
    const saved = JSON.parse(localStorage.getItem(TARGETS_KEY) || "null");
    if (saved && Number(saved.TYT) > 0 && Number(saved.TYT) <= 120) DATA.targets.TYT = Number(saved.TYT);
    if (saved && Number(saved.AYT) > 0 && Number(saved.AYT) <= 80) DATA.targets.AYT = Number(saved.AYT);
  } catch (_) {}
}

function openTargetModal(focusTur) {
  if (!isOwner() || !DATA) return;
  const tytInp = document.getElementById("t-tyt");
  const aytInp = document.getElementById("t-ayt");
  const st = document.getElementById("target-status");
  if (tytInp) tytInp.value = DATA.targets.TYT;
  if (aytInp) aytInp.value = DATA.targets.AYT;
  if (st) st.textContent = "";
  document.getElementById("target-modal").classList.remove("hidden");
  const targetEl = focusTur === "AYT" ? aytInp : tytInp;
  if (targetEl) setTimeout(() => { targetEl.focus(); targetEl.select(); }, 50);
}

function closeTargetModal() {
  document.getElementById("target-modal").classList.add("hidden");
}

function saveTargets() {
  if (!isOwner() || !DATA) return;
  const st = document.getElementById("target-status");
  const tyt = parseFloat(document.getElementById("t-tyt").value);
  const ayt = parseFloat(document.getElementById("t-ayt").value);
  if (Number.isNaN(tyt) || tyt <= 0 || tyt > 120 || Number.isNaN(ayt) || ayt <= 0 || ayt > 80) {
    if (st) st.textContent = "TYT 1–120, AYT 1–80 arasında geçerli bir net gir.";
    return;
  }
  DATA.targets.TYT = Math.round(tyt * 100) / 100;
  DATA.targets.AYT = Math.round(ayt * 100) / 100;
  localStorage.setItem(TARGETS_KEY, JSON.stringify({ TYT: DATA.targets.TYT, AYT: DATA.targets.AYT }));
  render();
  if (st) st.textContent = `✓ Hedefler güncellendi (TYT ${fmtNum(DATA.targets.TYT)} · AYT ${fmtNum(DATA.targets.AYT)})`;
  setTimeout(closeTargetModal, 700);
}

function resetTargets() {
  if (!isOwner() || !DATA) return;
  localStorage.removeItem(TARGETS_KEY);
  if (baseTargets) {
    DATA.targets.TYT = baseTargets.TYT;
    DATA.targets.AYT = baseTargets.AYT;
  }
  const tytInp = document.getElementById("t-tyt");
  const aytInp = document.getElementById("t-ayt");
  if (tytInp) tytInp.value = DATA.targets.TYT;
  if (aytInp) aytInp.value = DATA.targets.AYT;
  render();
  const st = document.getElementById("target-status");
  if (st) st.textContent = `↺ Varsayılana dönüldü (TYT ${fmtNum(DATA.targets.TYT)} · AYT ${fmtNum(DATA.targets.AYT)})`;
}

async function copyTargetsForChat() {
  if (!isOwner() || !DATA) return;
  const st = document.getElementById("target-status");
  const tyt = parseFloat(document.getElementById("t-tyt").value);
  const ayt = parseFloat(document.getElementById("t-ayt").value);
  const tVal = (!Number.isNaN(tyt) && tyt > 0 && tyt <= 120) ? tyt : DATA.targets.TYT;
  const aVal = (!Number.isNaN(ayt) && ayt > 0 && ayt <= 80) ? ayt : DATA.targets.AYT;
  const msg = `Hedef netlerimi TYT ${fmtNum(tVal)}, AYT ${fmtNum(aVal)} olarak güncelle ve kasaya kaydet.`;
  try {
    await navigator.clipboard.writeText(msg);
    if (st) st.textContent = "✓ Sohbete yapıştırmak için kopyalandı!";
  } catch (_) {
    prompt("Kopyalamak için seç:", msg);
  }
}

function bootDashboard() {
  if (isRealOwner()) {
    mergeDraftsIntoData();
    applySavedTargets();
  }
  syncNetworkBadge();
  applyRoleUI();

  const tytCount = DATA.exams.filter(e => e.tur === "TYT").length;
  const aytCount = DATA.exams.filter(e => e.tur === "AYT").length;
  const cardCount = (DATA.flashcards || []).length;
  document.getElementById("dtab-tyt").textContent = `TYT / MSÜ (${tytCount})`;
  document.getElementById("dtab-ayt").textContent = `AYT Sayısal (${aytCount})`;
  const dCards = document.getElementById("dtab-cards");
  if (dCards) dCards.textContent = cardCount ? `Tekrar (${cardCount})` : "Tekrar";
  document.getElementById("footer-updated").textContent = `Güncelleme: ${DATA.updated_at} · ${DATA.exams.length} kayıt`;
  render();
}

function setView(v) {
  if (v === "CARDS" && !isOwner()) v = "HUB";
  state.view = v;
  state.selectedId = null;
  state.subSelectedId = null;
  document.querySelectorAll("[data-view]").forEach(el => {
    el.dataset.active = (el.dataset.view === v);
  });
  document.getElementById("view-hub").classList.toggle("hidden", v !== "HUB");
  document.getElementById("view-charts").classList.toggle("hidden", !(v === "TYT" || v === "AYT"));
  document.getElementById("view-cards").classList.toggle("hidden", v !== "CARDS");
  document.getElementById("view-osym").classList.toggle("hidden", v !== "OSYM");
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setSeason(s) {
  state.season = s;
  state.selectedId = null;
  state.subSelectedId = null;
  document.querySelectorAll("[data-season]").forEach(el => {
    el.dataset.active = (el.dataset.season === s);
  });
  render();
}

function toggleSort() {
  state.asc = !state.asc;
  document.getElementById("sort-btn").textContent = state.asc ? "Eskiden Yeniye ↑" : "Yeniden Eskiye ↓";
  render();
}

function setTableFilter(f) {
  state.tableFilter = f;
  document.querySelectorAll("#subtable-chips [data-tfilter]").forEach(el => {
    el.dataset.active = (el.dataset.tfilter === f);
  });
  if (state.view === "TYT" || state.view === "AYT") renderSubTable(state.view);
}

function toggleTableSortByNet() {
  state.tableSortNet = !state.tableSortNet;
  const btn = document.getElementById("sub-sort-net");
  if (btn) btn.dataset.active = String(state.tableSortNet);
  if (state.view === "TYT" || state.view === "AYT") renderSubTable(state.view);
}

function getFiltered(tur) {
  return DATA.exams.filter(e => {
    if (e.tur !== tur) return false;
    if (state.season !== "ALL" && e.sezon !== state.season) return false;
    return true;
  });
}

function renderHub() {
  const box = document.getElementById("view-hub");
  const tytAll = DATA.exams.filter(e => e.tur === "TYT");
  const aytAll = DATA.exams.filter(e => e.tur === "AYT");
  const tyt26 = tytAll.filter(e => e.sezon === "2026-27");
  const ayt26 = aytAll.filter(e => e.sezon === "2026-27");
  const tyt24 = tytAll.filter(e => e.sezon === "2024-25" && !e.osym);
  const ayt24 = aytAll.filter(e => e.sezon === "2024-25" && !e.osym);

  const tytAvg26 = avg(tyt26.map(e => e.toplam));
  const tytAvg24 = avg(tyt24.map(e => e.toplam));
  const tytBest = tytAll.reduce((a, b) => b.toplam > a.toplam ? b : a);
  const tytPct = Math.min(100, Math.round((tytAvg26 / DATA.targets.TYT) * 100));

  const aytAvg26 = avg(ayt26.map(e => e.toplam));
  const aytAvg24 = avg(ayt24.map(e => e.toplam));
  const aytBest = aytAll.reduce((a, b) => b.toplam > a.toplam ? b : a);
  const aytPct = Math.min(100, Math.round((aytAvg26 / DATA.targets.AYT) * 100));

  const owner = isOwner();
  box.innerHTML = `
    <section class="grid-2">
      <div class="hero-card">
        <div class="hero-top">
          <span class="tag gold">TYT · 2026–27 Ortalaması</span>
          ${owner
            ? `<button type="button" class="tag sage target-editable" onclick="openTargetModal('TYT')" title="TYT hedefini değiştir">Hedef: ${fmtNum(DATA.targets.TYT)} ✎</button>`
            : `<span class="tag sage">Hedef: ${fmtNum(DATA.targets.TYT)}</span>`}
        </div>
        <div>
          <span class="big-num num">${fmtNum(tytAvg26)}</span>
          <span class="big-denom num" ${owner ? `style="cursor:pointer" onclick="openTargetModal('TYT')" title="Hedefi düzenle"` : ""}>/ ${fmtNum(DATA.targets.TYT)} net</span>
        </div>
        <div class="prog-track"><div class="prog-fill" style="width:${tytPct}%"></div></div>
        <div class="journey-strip num">
          <span>11. Sınıf <b>${DATA.profile.grade11_tyt_avg}</b></span> →
          <span>12. Sınıf <b>${fmtNum(tytAvg24)}</b></span> →
          <span>2026 YKS <b>88,75</b></span> →
          <span>Rekor <b>${fmtNum(tytBest.toplam)}</b></span>
        </div>
      </div>

      <div class="hero-card">
        <div class="hero-top">
          <span class="tag gold">AYT Sayısal · 2026–27</span>
          ${owner
            ? `<button type="button" class="tag sage target-editable" onclick="openTargetModal('AYT')" title="AYT hedefini değiştir">Hedef: ${fmtNum(DATA.targets.AYT)} ✎</button>`
            : `<span class="tag sage">Hedef: ${fmtNum(DATA.targets.AYT)}</span>`}
        </div>
        <div>
          <span class="big-num num">${fmtNum(aytAvg26)}</span>
          <span class="big-denom num" ${owner ? `style="cursor:pointer" onclick="openTargetModal('AYT')" title="Hedefi düzenle"` : ""}>/ ${fmtNum(DATA.targets.AYT)} net</span>
        </div>
        <div class="prog-track"><div class="prog-fill ayt" style="width:${aytPct}%"></div></div>
        <div class="journey-strip num">
          <span>12. Sınıf <b>${fmtNum(aytAvg24)}</b></span> →
          <span>2025 YKS <b>50,50</b></span> →
          <span>2026 YKS <b>53,00</b></span> →
          <span>Son <b>${fmtNum(aytBest.toplam)}</b></span>
        </div>
      </div>
    </section>

    <section class="grid-4">
      <div class="kpi-mini">
        <div class="kpi-mini-label">Toplam YKS Kaydı</div>
        <div class="kpi-mini-val num">${DATA.exams.length}</div>
        <div class="kpi-mini-sub">${tytAll.length} TYT/MSÜ · ${aytAll.length} AYT</div>
      </div>
      ${isOwner() && DATA.profile.obp ? `
        <div class="kpi-mini">
          <div class="kpi-mini-label">Diploma & OBP</div>
          <div class="kpi-mini-val num">${DATA.profile.obp}</div>
          <div class="kpi-mini-sub">Diploma ${DATA.profile.diploma} (+56,9 puan)</div>
        </div>
      ` : `
        <div class="kpi-mini">
          <div class="kpi-mini-label">TYT Sezon Sıçraması</div>
          <div class="kpi-mini-val num" style="color:var(--sage)">+${fmtNum(tytAvg26 - tytAvg24)}</div>
          <div class="kpi-mini-sub">12. snf ${fmtNum(tytAvg24)} → ${fmtNum(tytAvg26)}</div>
        </div>
      `}
      <div class="kpi-mini">
        <div class="kpi-mini-label">TYT Tüm Zamanlar</div>
        <div class="kpi-mini-val num" style="color:var(--gold-strong)">${fmtNum(tytBest.toplam)}</div>
        <div class="kpi-mini-sub">${tytBest.yayin} · ${fmtDateShort(tytBest.tarih)}</div>
      </div>
      <div class="kpi-mini">
        <div class="kpi-mini-label">2026 YKS Y-SAY</div>
        <div class="kpi-mini-val num" style="color:var(--sage)">73.117</div>
        <div class="kpi-mini-sub">TYT 88,75 · AYT 53,00</div>
      </div>
    </section>

    <section class="card">
      <div class="section-head">
        <div>
          <h2 class="section-title serif">Hızlı Erişim Üssü</h2>
          <p class="section-sub">${isOwner() ? "YKS grafiklerin, resmî karnelerin ve şifre korumalı özel Drive klasörlerin" : "TYT/AYT gelişim grafikleri ve resmî YKS/MSÜ sınav arşivi"}</p>
        </div>
      </div>
      <div class="hub-pills">
        <button class="hub-pill featured" onclick="setView('TYT')">
          <div class="hub-pill-left">
            <div class="hub-icon">📈</div>
            <div style="min-width:0">
              <div class="hub-title">TYT / MSÜ Gelişim Grafikleri</div>
              <div class="hub-desc">${tytAll.length} sınav · 3 sezon zaman çizgisi & ders kırılımı</div>
            </div>
          </div>
          <span class="hub-arrow">↗</span>
        </button>

        <button class="hub-pill" onclick="setView('AYT')">
          <div class="hub-pill-left">
            <div class="hub-icon">🎯</div>
            <div style="min-width:0">
              <div class="hub-title">AYT Sayısal Gelişim Grafikleri</div>
              <div class="hub-desc">${aytAll.length} sınav · Mat, Fizik, Kimya, Biyoloji analizi</div>
            </div>
          </div>
          <span class="hub-arrow">↗</span>
        </button>

        ${isOwner() && (DATA.flashcards || []).length ? `
          <button class="hub-pill" onclick="setView('CARDS')">
            <div class="hub-pill-left">
              <div class="hub-icon">🧠</div>
              <div style="min-width:0">
                <div class="hub-title">Yanlış Soru Tekrar Kartları (${getPendingFcCount()} / ${DATA.flashcards.length})</div>
                <div class="hub-desc">Ders bazlı flashcard, tuzak uyarıları & çevrimdışı tekrar</div>
              </div>
            </div>
            <span class="hub-arrow">↗</span>
          </button>
        ` : ""}

        <button class="hub-pill" onclick="setView('OSYM')">
          <div class="hub-pill-left">
            <div class="hub-icon">🏛️</div>
            <div style="min-width:0">
              <div class="hub-title">${isOwner() ? "Resmî ÖSYM, KPSS & DHBT" : "Resmî YKS & MSÜ Karneleri"}</div>
              <div class="hub-desc">${isOwner() ? "YKS/MSÜ karneleri + ayrı KPSS & DHBT grafiği" : "2025–2026 resmî YKS & MSÜ sonuçları + tam arşiv"}</div>
            </div>
          </div>
          <span class="hub-arrow">↗</span>
        </button>

        <button class="hub-pill" onclick="printReport()">
          <div class="hub-pill-left">
            <div class="hub-icon">🖨️</div>
            <div style="min-width:0">
              <div class="hub-title">A4 / PDF Hoca Raporu</div>
              <div class="hub-desc">Tek tıkla temiz, yazdırılabilir YKS gelişim özeti</div>
            </div>
          </div>
          <span class="hub-arrow">↗</span>
        </button>

        ${isOwner() && DATA.share_url ? `
          <button class="hub-pill" onclick="copyShareLink(this.querySelector('.hub-title'))">
            <div class="hub-pill-left">
              <div class="hub-icon">🔗</div>
              <div style="min-width:0">
                <div class="hub-title">Hoca / Arkadaşla Paylaş</div>
                <div class="hub-desc">Drive, KPSS/DHBT ve OBP gizli güvenli paylaşım linki kopyala</div>
              </div>
            </div>
            <span class="hub-arrow">⧉</span>
          </button>
          <button class="hub-pill" onclick="toggleSharePreview(true)">
            <div class="hub-pill-left">
              <div class="hub-icon">👁️</div>
              <div style="min-width:0">
                <div class="hub-title">Paylaşım Önizleme</div>
                <div class="hub-desc">Linki atmadan önce karşı tarafın tam olarak ne göreceğini kontrol et</div>
              </div>
            </div>
            <span class="hub-arrow">↗</span>
          </button>
        ` : ""}

        ${isOwner() ? DATA.links.map(l => `
          <a class="hub-pill" href="${l.url}" target="_blank" rel="noopener noreferrer">
            <div class="hub-pill-left">
              <div class="hub-icon">${l.icon}</div>
              <div style="min-width:0">
                <div class="hub-title">${l.title} <span style="font-size:11px;opacity:0.7">🔐</span></div>
                <div class="hub-desc">${l.desc}</div>
              </div>
            </div>
            <span class="hub-arrow">↗</span>
          </a>
        `).join("") : ""}
      </div>
    </section>
  `;
}

function renderKPIStrip(tur) {
  const allT = DATA.exams.filter(e => e.tur === tur);
  const s24 = allT.filter(e => e.sezon === "2024-25" && !e.osym);
  const s26 = allT.filter(e => e.sezon === "2026-27");
  const cur = getFiltered(tur);
  const avg24 = avg(s24.map(e => e.toplam));
  const avg26 = avg(s26.map(e => e.toplam));
  const jump = (avg24 !== null && avg26 !== null) ? (avg26 - avg24) : null;
  const best = cur.length ? cur.reduce((a, b) => b.toplam > a.toplam ? b : a) : null;
  const last = cur.length ? cur[cur.length - 1] : null;
  const tgt = DATA.targets[tur];

  document.getElementById("kpi-strip").innerHTML = `
    <div class="kpi-mini">
      <div class="kpi-mini-label">2026–27 Ort.</div>
      <div class="kpi-mini-val num">${fmtNum(avg26)}</div>
      <div class="kpi-mini-sub">12. sınıf ort: ${fmtNum(avg24)}</div>
    </div>
    <div class="kpi-mini">
      <div class="kpi-mini-label">Sezon Sıçraması</div>
      <div class="kpi-mini-val num" style="color:var(--sage)">${jump !== null ? "+" + fmtNum(jump) : "—"}</div>
      <div class="kpi-mini-sub">Rekor: ${best ? fmtNum(best.toplam) + " (" + best.yayin + ")" : "—"}</div>
    </div>
    <div class="kpi-mini">
      <div class="kpi-mini-label">Son Sınav</div>
      <div class="kpi-mini-val num">${last ? fmtNum(last.toplam) : "—"}</div>
      <div class="kpi-mini-sub">${last ? last.yayin + " · " + fmtDateShort(last.tarih) : "—"}</div>
    </div>
    <div class="kpi-mini ${isOwner() ? 'kpi-clickable' : ''}" ${isOwner() ? `onclick="openTargetModal('${tur}')" title="Hedef neti düzenle"` : ""}>
      <div class="kpi-mini-label">Hedef (${fmtNum(tgt)})${isOwner() ? " ✎" : ""}</div>
      <div class="kpi-mini-val num" style="color:var(--gold-strong)">${last ? "-" + fmtNum(tgt - last.toplam) : "—"}</div>
      <div class="kpi-mini-sub">Rekora kalan: ${best ? "-" + fmtNum(tgt - best.toplam) : "—"}</div>
    </div>
  `;
}

function renderInspect(d) {
  const box = document.getElementById("inspect-box");
  if (!d) { box.innerHTML = ""; return; }
  const subText = d.ozet
    ? "Genel özet tablo (ders kırılımı yok)"
    : (d.tur === "TYT"
        ? `TR <b>${fmtNum(d.tr)}</b> · SOS <b>${fmtNum(d.sos)}</b> · MAT <b>${fmtNum(d.mat)}</b>${d.geo !== null ? ` (Geo ${fmtNum(d.geo)})` : ""} · FEN <b>${fmtNum(d.fen)}</b>`
        : `MAT <b>${fmtNum(d.mat)}</b>${d.geo !== null ? ` (Geo ${fmtNum(d.geo)})` : ""} · FİZ <b>${fmtNum(d.fiz)}</b> · KİM <b>${fmtNum(d.kim)}</b> · BİY <b>${fmtNum(d.biy)}</b>`);
  box.innerHTML = `
    <div style="min-width:0;flex:1">
      <div class="inspect-title">${d.osym ? "🏛️ " : ""}${d.yayin} — ${d.ad}</div>
      <div class="inspect-meta">${d.tarih} · ${d.sezon}${d.rank && d.rank !== "—" ? " · " + d.rank : ""}</div>
      <div style="margin-top:5px" class="num">${subText}</div>
    </div>
    <div class="inspect-net num">${fmtNum(d.toplam)} <span style="font-size:12px;font-weight:600;color:var(--muted)">net</span></div>
  `;
}

function renderTimeline(tur) {
  const data = getFiltered(tur);
  document.getElementById("timeline-title").textContent = `${tur === "TYT" ? "TYT / MSÜ (120 Soru)" : "AYT Sayısal (80 Soru)"} Zaman Çizgisi`;
  const wrap = document.getElementById("timeline-svg");
  if (!data.length) {
    wrap.innerHTML = `<div style="padding:32px;text-align:center;color:var(--muted);font-size:13px">Bu sezonda sınav yok.</div>`;
    renderInspect(null);
    return;
  }

  let selected = data.find(x => x.id === state.selectedId) || data[data.length - 1];
  state.selectedId = selected.id;
  renderInspect(selected);

  const W = Math.max(660, data.length * 48 + 90);
  const H = 285;
  const pad = { top: 28, right: 32, bottom: 60, left: 42 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const nets = data.map(d => d.toplam);
  const tgt = DATA.targets[tur];
  const minVal = Math.max(0, Math.floor((Math.min(...nets) - 8) / 5) * 5);
  const maxVal = Math.min(tur === "TYT" ? 120 : 80, Math.max(tgt + 5, Math.ceil((Math.max(...nets) + 6) / 5) * 5));

  const xAt = i => data.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (data.length - 1)) * plotW;
  const yAt = v => pad.top + plotH - ((v - minVal) / (maxVal - minVal || 1)) * plotH;

  let svg = "";
  const step = (maxVal - minVal) > 50 ? 10 : 5;
  for (let v = minVal; v <= maxVal; v += step) {
    const y = yAt(v);
    svg += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 3" />`;
    svg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="var(--muted)">${v}</text>`;
  }

  // Target line
  const yTgt = yAt(tgt);
  svg += `<line x1="${pad.left}" y1="${yTgt}" x2="${W - pad.right}" y2="${yTgt}" stroke="var(--sage)" stroke-width="1.75" stroke-dasharray="6 4" />`;
  svg += `<text x="${W - pad.right - 2}" y="${yTgt - 6}" text-anchor="end" fill="var(--sage)" font-weight="700">Hedef ${tgt}</text>`;

  // Highlight 2026-27 zone
  const idx26 = data.findIndex(d => d.sezon === "2026-27");
  if (idx26 > 0) {
    const xDiv = (xAt(idx26 - 1) + xAt(idx26)) / 2;
    svg += `<rect x="${xDiv}" y="${pad.top}" width="${W - pad.right - xDiv}" height="${plotH}" fill="var(--gold)" opacity="0.08" rx="6" />`;
    svg += `<line x1="${xDiv}" y1="${pad.top}" x2="${xDiv}" y2="${pad.top + plotH}" stroke="var(--gold-strong)" stroke-width="1.3" stroke-dasharray="5 4" />`;
    svg += `<text x="${xDiv + 6}" y="${pad.top + 14}" fill="var(--gold-strong)" font-weight="700">2026–27 →</text>`;
  }

  // Segments by season
  const segs = [];
  let curSeg = [];
  data.forEach((d, i) => {
    if (curSeg.length && data[curSeg[curSeg.length - 1]].sezon !== d.sezon) {
      segs.push(curSeg); curSeg = [i];
    } else curSeg.push(i);
  });
  if (curSeg.length) segs.push(curSeg);

  for (let s = 0; s < segs.length - 1; s++) {
    const a = segs[s][segs[s].length - 1], b = segs[s + 1][0];
    svg += `<line x1="${xAt(a)}" y1="${yAt(data[a].toplam)}" x2="${xAt(b)}" y2="${yAt(data[b].toplam)}" stroke="var(--muted)" stroke-width="1.4" stroke-dasharray="4 4" opacity="0.55" />`;
  }

  segs.forEach(seg => {
    const sz = data[seg[0]].sezon;
    const col = sz === "2026-27" ? "var(--c1)" : (sz === "2025-26" ? "var(--c3)" : "var(--c2)");
    if (seg.length >= 2) {
      const pts = seg.map(i => `${xAt(i)},${yAt(data[i].toplam)}`).join(" ");
      svg += `<polyline fill="none" stroke="${col}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" points="${pts}" />`;
    }
  });

  // Points
  data.forEach((d, i) => {
    const cx = xAt(i), cy = yAt(d.toplam);
    const col = d.osym ? "var(--terra)" : (d.sezon === "2026-27" ? "var(--c1)" : (d.sezon === "2025-26" ? "var(--c3)" : "var(--c2)"));
    const isSel = d.id === state.selectedId;
    const shape = d.osym
      ? `<rect x="${cx-5.5}" y="${cy-5.5}" width="11" height="11" transform="rotate(45 ${cx} ${cy})" fill="var(--terra)" stroke="var(--card)" stroke-width="2" />`
      : `<circle cx="${cx}" cy="${cy}" r="${isSel ? 6.5 : 4.8}" fill="${d.ozet ? 'var(--card)' : col}" stroke="${d.ozet ? col : 'var(--card)'}" stroke-width="${d.ozet ? 2.4 : 2}" />`;
    svg += `
      <g style="cursor:pointer" data-eid="${d.id}">
        ${isSel ? `<circle cx="${cx}" cy="${cy}" r="11" fill="var(--gold)" opacity="0.25" />` : ""}
        <circle cx="${cx}" cy="${cy}" r="16" fill="transparent" />
        ${shape}
        <text x="${cx}" y="${cy - 11}" text-anchor="middle" fill="var(--fg)" font-weight="${isSel || d.osym ? 700 : 600}">${fmtNum(d.toplam)}</text>
        <text x="${cx}" y="${H - pad.bottom + 18}" text-anchor="middle" fill="var(--muted)">${fmtDateShort(d.tarih)}</text>
        <text x="${cx}" y="${H - pad.bottom + 34}" text-anchor="middle" fill="var(--muted)">${d.yayin.slice(0, 9)}</text>
      </g>
    `;
  });

  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;min-width:${W}px;height:auto;display:block">${svg}</svg>`;
  // Auto-scroll right to latest exam on first load
  const scroller = wrap.parentElement;
  if (scroller && !scroller.dataset.scrolled) {
    scroller.scrollLeft = scroller.scrollWidth;
    scroller.dataset.scrolled = "1";
  }

  wrap.querySelectorAll("g[data-eid]").forEach(g => {
    const pick = () => {
      state.selectedId = g.dataset.eid;
      const found = data.find(x => x.id === state.selectedId);
      renderInspect(found);
      wrap.querySelectorAll("g[data-eid]").forEach(el => {
        el.style.opacity = (el.dataset.eid === state.selectedId) ? "1" : "0.72";
      });
    };
    g.addEventListener("pointerdown", pick);
    g.addEventListener("click", pick);
    g.addEventListener("mouseenter", pick);
  });
}

function renderSeasonBars(tur) {
  const allT = DATA.exams.filter(e => e.tur === tur && !e.ozet);
  const s1 = allT.filter(e => e.sezon === "2024-25");
  const s2 = allT.filter(e => e.sezon === "2026-27");
  const specs = tur === "TYT"
    ? [
        { k: "tr", l: "Türkçe", m: 40 },
        { k: "mat", l: "Matematik", m: 40 },
        { k: "geo", l: "↳ Geometri", m: 10 },
        { k: "fen", l: "Fen Bilimleri", m: 20 },
        { k: "sos", l: "Sosyal", m: 20 }
      ]
    : [
        { k: "mat", l: "AYT Matematik", m: 40 },
        { k: "geo", l: "↳ AYT Geometri", m: 14 },
        { k: "fiz", l: "AYT Fizik", m: 14 },
        { k: "kim", l: "AYT Kimya", m: 13 },
        { k: "biy", l: "AYT Biyoloji", m: 13 }
      ];

  document.getElementById("season-bars").innerHTML = specs.map(sp => {
    const a1 = avg(s1.map(e => e[sp.k]));
    const a2 = avg(s2.map(e => e[sp.k]));
    const diff = (a1 !== null && a2 !== null) ? a2 - a1 : null;
    const p1 = a1 !== null ? Math.max(0, Math.min(100, (a1 / sp.m) * 100)) : 0;
    const p2 = a2 !== null ? Math.max(0, Math.min(100, (a2 / sp.m) * 100)) : 0;
    const dColor = diff >= 0 ? "var(--sage)" : "var(--terra)";
    return `
      <div class="sbar-item">
        <div class="sbar-head">
          <span><b>${sp.l}</b> <span style="color:var(--muted)">(${sp.m})</span></span>
          <span class="num">
            <span style="color:var(--muted)">${fmtNum(a1)}</span> → <b>${fmtNum(a2)}</b>
            <span style="color:${dColor};font-weight:700;margin-left:5px">(${diff !== null ? (diff >= 0 ? "+" : "") + fmtNum(diff) : "—"})</span>
          </span>
        </div>
        <div class="sbar-tracks">
          <div class="sbar-bg"><div class="sbar-fill-old" style="width:${p1}%"></div></div>
          <div class="sbar-bg tall"><div class="sbar-fill-new" style="width:${p2}%"></div></div>
        </div>
      </div>
    `;
  }).join("");
}

function renderSubInspect(d, series) {
  const box = document.getElementById("sub-inspect");
  if (!box) return;
  if (!d) { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  box.innerHTML = `
    <div style="min-width:0">
      <div class="sub-inspect-title">${d.osym ? "🏛️ " : ""}${d.yayin} — ${d.ad}</div>
      <div style="font-size:11px;color:var(--muted)" class="num">${d.tarih} · Toplam <b>${fmtNum(d.toplam)}</b> net</div>
    </div>
    <div class="sub-inspect-vals num">
      ${series.map(s => `<span><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${s.c};margin-right:3px"></span>${s.l} ${fmtNum(d[s.k])}</span>`).join("")}
    </div>
  `;
}

function renderSubChart(tur) {
  const data = getFiltered(tur).filter(d => !d.ozet);
  const series = tur === "TYT"
    ? [
        { k: "tr", l: "TR", c: "var(--c1)" },
        { k: "mat", l: "MAT", c: "var(--c3)" },
        { k: "fen", l: "FEN", c: "var(--c4)" },
        { k: "sos", l: "SOS", c: "var(--c2)" }
      ]
    : [
        { k: "mat", l: "MAT", c: "var(--c1)" },
        { k: "fiz", l: "FİZ", c: "var(--c3)" },
        { k: "kim", l: "KİM", c: "var(--c4)" },
        { k: "biy", l: "BİY", c: "var(--c2)" }
      ];

  document.getElementById("sub-legend").innerHTML = series.map(s =>
    `<span class="leg-item"><span class="dot" style="background:${s.c}"></span>${s.l}</span>`
  ).join("");

  const box = document.getElementById("sub-svg");
  if (!data.length) {
    box.innerHTML = `<div style="padding:28px;text-align:center;color:var(--muted);font-size:12.5px">Ders kırılımlı deneme yok.</div>`;
    renderSubInspect(null, series);
    return;
  }

  let active = data.find(d => d.id === state.subSelectedId) || data[data.length - 1];
  state.subSelectedId = active.id;
  renderSubInspect(active, series);

  const W = 420;
  const H = 220;
  const pad = { top: 16, right: 16, bottom: 36, left: 32 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const minVal = tur === "AYT" ? -4 : 0;
  const maxVal = 40;
  const xAt = i => data.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (data.length - 1)) * plotW;
  const yAt = v => pad.top + plotH - ((v - minVal) / (maxVal - minVal)) * plotH;

  let svg = "";
  for (let v = 0; v <= 40; v += 10) {
    const y = yAt(v);
    svg += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 3" />`;
    svg += `<text x="${pad.left - 6}" y="${y + 4}" text-anchor="end" fill="var(--muted)" style="font-size:10.5px">${v}</text>`;
  }

  // Active vertical crosshair line
  const activeIdx = data.findIndex(d => d.id === state.subSelectedId);
  const ax = xAt(Math.max(0, activeIdx));
  svg += `<line id="sub-guide" x1="${ax}" y1="${pad.top}" x2="${ax}" y2="${pad.top + plotH}" stroke="var(--gold-strong)" stroke-width="1.3" stroke-dasharray="3 3" opacity="0.7" />`;

  series.forEach(s => {
    const pts = data.map((d, i) => `${xAt(i)},${yAt(d[s.k])}`).join(" ");
    if (data.length >= 2) svg += `<polyline fill="none" stroke="${s.c}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" points="${pts}" opacity="0.92" />`;
    data.forEach((d, i) => {
      const isAct = d.id === state.subSelectedId;
      svg += `<circle data-subdot="${d.id}" cx="${xAt(i)}" cy="${yAt(d[s.k])}" r="${isAct ? 4.4 : (data.length > 14 ? 2.6 : 3.2)}" fill="${s.c}" stroke="${isAct ? 'var(--card)' : 'none'}" stroke-width="${isAct ? 1.5 : 0}" />`;
    });
  });

  // Invisible full-height touch hit-zones per exam column (mobile-friendly!)
  const colW = data.length > 1 ? Math.max(14, plotW / (data.length - 1)) : plotW;
  data.forEach((d, i) => {
    const cx = xAt(i);
    svg += `<rect data-subcol="${d.id}" data-x="${cx}" x="${cx - colW / 2}" y="${pad.top}" width="${colW}" height="${plotH}" fill="transparent" style="cursor:pointer" />`;
  });

  // Show at most ~5 clean, non-overlapping date ticks (always including first and last)
  const tickStep = Math.max(1, Math.ceil((data.length - 1) / 4));
  data.forEach((d, i) => {
    const isLast = i === data.length - 1;
    const isTick = i === 0 || isLast || (i % tickStep === 0 && (data.length - 1 - i) >= Math.ceil(tickStep * 0.6));
    if (isTick) {
      const anchor = i === 0 ? "start" : (isLast ? "end" : "middle");
      svg += `<text x="${xAt(i)}" y="${H - pad.bottom + 18}" text-anchor="${anchor}" fill="var(--muted)" style="font-size:10.5px">${fmtDateShort(d.tarih)}</text>`;
    }
  });

  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">${svg}</svg>`;

  const guide = box.querySelector("#sub-guide");
  box.querySelectorAll("rect[data-subcol]").forEach(r => {
    const pick = () => {
      const id = r.dataset.subcol;
      state.subSelectedId = id;
      const found = data.find(x => x.id === id);
      renderSubInspect(found, series);
      if (guide) {
        guide.setAttribute("x1", r.dataset.x);
        guide.setAttribute("x2", r.dataset.x);
      }
      box.querySelectorAll("circle[data-subdot]").forEach(c => {
        const hit = c.dataset.subdot === id;
        c.setAttribute("r", hit ? "4.6" : (data.length > 14 ? "2.6" : "3.2"));
        c.setAttribute("stroke", hit ? "var(--card)" : "none");
        c.setAttribute("stroke-width", hit ? "1.6" : "0");
      });
    };
    r.addEventListener("pointerdown", pick);
    r.addEventListener("click", pick);
    r.addEventListener("mouseenter", pick);
  });
}

function focusExamOnChart(id) {
  state.selectedId = id;
  const found = DATA && DATA.exams.find(x => x.id === id);
  if (found) renderInspect(found);
  const el = document.getElementById("inspect-box");
  if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderSubTable(tur) {
  let base = [...getFiltered(tur)];
  const totalInSeason = base.length;
  if (state.tableFilter === "DETAIL") base = base.filter(d => !d.ozet);
  else if (state.tableFilter === "OSYM") base = base.filter(d => d.osym);
  const q = (state.tableSearch || "").toLowerCase().trim();
  if (q) {
    base = base.filter(d => (d.yayin + " " + d.ad + " " + d.tarih + " " + d.sezon + " " + (d.rank || "")).toLowerCase().includes(q));
  }
  if (state.tableSortNet) {
    base.sort((a, b) => b.toplam - a.toplam);
  } else if (!state.asc) {
    base.reverse();
  }

  document.getElementById("subtable-title").textContent = `${tur === "TYT" ? "TYT / MSÜ" : "AYT Sayısal"} Listesi (${base.length}${base.length !== totalInSeason ? " / " + totalInSeason : ""})`;
  const head = document.getElementById("subtable-head");
  const body = document.getElementById("subtable-body");

  if (!base.length) {
    head.innerHTML = "";
    body.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:20px">Aramana uyan deneme bulunamadı.</td></tr>`;
    return;
  }

  if (tur === "TYT") {
    head.innerHTML = `<tr><th>Tarih</th><th>Sınav</th><th class="r">TR</th><th class="r">SOS</th><th class="r">MAT</th><th class="r">FEN</th><th class="r">Toplam</th></tr>`;
    body.innerHTML = base.map(d => `
      <tr style="cursor:pointer" onclick="focusExamOnChart('${d.id}')">
        <td class="nowrap num" style="color:var(--muted)">${d.tarih}</td>
        <td>
          <div style="font-weight:600">${d.osym ? "🏛️ " : ""}${d.yayin} — ${d.ad}</div>
          <div style="font-size:11px;color:var(--muted)">${d.sezon}${d.ozet ? " · Özet tablo" : (d.rank !== "—" ? " · " + d.rank : "")}</div>
        </td>
        <td class="r num">${fmtNum(d.tr)}</td>
        <td class="r num">${fmtNum(d.sos)}</td>
        <td class="r num" style="font-weight:600">${fmtNum(d.mat)}</td>
        <td class="r num">${fmtNum(d.fen)}</td>
        <td class="r num" style="font-weight:700;color:${d.osym ? 'var(--terra)' : 'var(--fg)'}">${fmtNum(d.toplam)}</td>
      </tr>
    `).join("");
  } else {
    head.innerHTML = `<tr><th>Tarih</th><th>Sınav</th><th class="r">MAT</th><th class="r">FİZ</th><th class="r">KİM</th><th class="r">BİY</th><th class="r">Toplam</th></tr>`;
    body.innerHTML = base.map(d => `
      <tr style="cursor:pointer" onclick="focusExamOnChart('${d.id}')">
        <td class="nowrap num" style="color:var(--muted)">${d.tarih}</td>
        <td>
          <div style="font-weight:600">${d.osym ? "🏛️ " : ""}${d.yayin} — ${d.ad}</div>
          <div style="font-size:11px;color:var(--muted)">${d.sezon}${d.ozet ? " · Özet tablo" : (d.rank !== "—" ? " · " + d.rank : "")}</div>
        </td>
        <td class="r num" style="font-weight:600">${fmtNum(d.mat)}</td>
        <td class="r num">${fmtNum(d.fiz)}</td>
        <td class="r num">${fmtNum(d.kim)}</td>
        <td class="r num">${fmtNum(d.biy)}</td>
        <td class="r num" style="font-weight:700;color:${d.osym ? 'var(--terra)' : 'var(--fg)'}">${fmtNum(d.toplam)}</td>
      </tr>
    `).join("");
  }
}

function renderKpssDhbtChart(items) {
  const W = 620, H = 250;
  const pad = { top: 34, right: 34, bottom: 56, left: 46 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const minVal = 65, maxVal = 100;
  const yAt = v => pad.top + plotH - ((v - minVal) / (maxVal - minVal)) * plotH;

  let svg = "";
  for (let v = 70; v <= 100; v += 5) {
    const y = yAt(v);
    svg += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 3" />`;
    svg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="var(--muted)">${v}</text>`;
  }

  const slotW = plotW / items.length;
  const barW = Math.min(82, slotW * 0.46);
  const centers = [];

  items.forEach((it, i) => {
    const cx = pad.left + slotW * (i + 0.5);
    const yTop = yAt(it.score);
    const yBot = yAt(minVal);
    const h = Math.max(8, yBot - yTop);
    const fill = it.type === "DHBT" ? "var(--gold)" : (i === 1 ? "var(--sage)" : "var(--c2)");
    centers.push({ x: cx, y: yTop, it });

    svg += `
      <rect x="${cx - barW / 2}" y="${yTop}" width="${barW}" height="${h}" rx="12" fill="${fill}" opacity="0.9" />
      <text x="${cx}" y="${yTop - 10}" text-anchor="middle" fill="var(--fg)" font-weight="700" style="font-size:13px">${fmtNum(it.score)} puan</text>
      <text x="${cx}" y="${yTop + 20}" text-anchor="middle" fill="${it.type === 'DHBT' ? 'var(--gold-fg)' : '#FFFDF9'}" font-weight="700" style="font-size:11px">${it.badge}</text>
      <text x="${cx}" y="${H - pad.bottom + 20}" text-anchor="middle" fill="var(--fg)" font-weight="700">${it.shortLabel}</text>
      <text x="${cx}" y="${H - pad.bottom + 36}" text-anchor="middle" fill="var(--muted)">${it.date} · ${it.netStr}</text>
    `;
  });

  if (centers.length >= 2) {
    const pts = centers.map(c => `${c.x},${c.y - 26}`).join(" ");
    svg += `<polyline fill="none" stroke="var(--gold-strong)" stroke-width="1.6" stroke-dasharray="4 4" opacity="0.7" points="${pts}" />`;
  }

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:680px;height:auto;display:block;margin:0 auto">${svg}</svg>`;
}

function getArchiveRows() {
  const q = (state.search || "").toLowerCase().trim();
  let rows = DATA.exams.filter(e => {
    if (state.archiveFilter === "TYT" && e.tur !== "TYT") return false;
    if (state.archiveFilter === "AYT" && e.tur !== "AYT") return false;
    if (state.archiveFilter === "OSYM" && !e.osym) return false;
    if (q && !(e.yayin + " " + e.ad + " " + e.tur + " " + e.tarih + " " + e.sezon).toLowerCase().includes(q)) return false;
    return true;
  });
  rows = [...rows];
  if (state.archiveSortNet) rows.sort((a, b) => b.toplam - a.toplam);
  else rows.reverse();
  return rows;
}

function renderArchiveRows() {
  const tbody = document.getElementById("archive-tbody");
  const titleEl = document.getElementById("archive-title");
  if (!tbody) return;
  const rows = getArchiveRows();
  if (titleEl) titleEl.textContent = `Tüm YKS / MSÜ Sınav Arşivi (${rows.length})`;
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:20px">Aramana uyan sınav bulunamadı.</td></tr>`;
    return;
  }
  const owner = isOwner();
  tbody.innerHTML = rows.map(d => `
    <tr>
      <td class="nowrap num" style="color:var(--muted)">${d.tarih}</td>
      <td class="nowrap">
        <span class="tag ${d.draft ? 'sage' : (d.osym ? 'terra' : (d.sezon==='2026-27' ? 'gold' : ''))}">${d.draft ? 'Taslak ' : ''}${d.tur}</span>
      </td>
      <td>
        <div style="font-weight:600">${d.osym ? "🏛️ " : ""}${d.yayin} — ${d.ad} ${d.draft && owner ? `<button type="button" class="mini-action" style="margin-left:6px;padding:2px 7px;font-size:10.5px" onclick="deleteLocalDraft('${d.id}')">Sil</button>` : ""}</div>
        <div style="font-size:11px;color:var(--muted)">${d.ozet ? "Özet tablo (ders detayı yok)" : (d.tur === "TYT" ? `TR ${fmtNum(d.tr)} · SOS ${fmtNum(d.sos)} · MAT ${fmtNum(d.mat)} · FEN ${fmtNum(d.fen)}` : `MAT ${fmtNum(d.mat)} · FİZ ${fmtNum(d.fiz)} · KİM ${fmtNum(d.kim)} · BİY ${fmtNum(d.biy)}`)}</div>
      </td>
      <td class="r num" style="font-weight:700">${fmtNum(d.toplam)}</td>
    </tr>
  `).join("");
}

function setArchiveFilter(f) {
  state.archiveFilter = f;
  document.querySelectorAll("#archive-chips [data-af]").forEach(el => {
    el.dataset.active = (el.dataset.af === f);
  });
  renderArchiveRows();
}

function toggleArchiveSortNet() {
  state.archiveSortNet = !state.archiveSortNet;
  const btn = document.getElementById("archive-sort-net");
  if (btn) btn.dataset.active = String(state.archiveSortNet);
  renderArchiveRows();
}

function renderOsymAndArchive() {
  const box = document.getElementById("view-osym");
  const yksOsym = DATA.osym_official.filter(o => o.group === "YKS");
  const kpssDhbt = DATA.osym_official.filter(o => o.group === "KPSS_DHBT");
  const owner = isOwner();

  box.innerHTML = `
    <section class="card">
      <div class="section-head">
        <div>
          <h2 class="section-title serif">Resmî YKS & MSÜ Karneleri (2025–2026)</h2>
          <p class="section-sub">${owner && DATA.profile.obp ? `Diploma: ${DATA.profile.diploma} · OBP: ${DATA.profile.obp} (kırılmamış tam OBP)` : "2025 ve 2026 resmî ÖSYM sınav sonuçları"}</p>
        </div>
        <button type="button" class="mini-action" onclick="printReport()">🖨️ PDF Rapor</button>
      </div>
      <div class="grid-2">
        ${yksOsym.map(o => `
          <div class="osym-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <span class="tag terra">${o.category}</span>
              <span style="font-size:11.5px;color:var(--muted)" class="num">${o.date}</span>
            </div>
            <div style="font-size:15.5px;font-weight:700">${o.title}</div>
            <div style="font-size:13px;font-weight:700;color:var(--gold-strong)" class="num">${o.headline}</div>
            <div style="font-size:12px;color:var(--fg-soft)" class="num">${o.details}</div>
            <div style="font-size:11.5px;color:var(--muted)" class="num">${o.rank}</div>
          </div>
        `).join("")}
      </div>
    </section>

    ${owner && kpssDhbt.length ? `
    <section class="card">
      <div class="section-head">
        <div>
          <h2 class="section-title serif">KPSS & DHBT — Bağımsız Hafıza Grafiği (3 Sınav) 🔐</h2>
          <p class="section-sub">Yalnızca yönetici girişinde görünür · Paylaşım modunda gizlidir</p>
        </div>
        <span class="tag gold">Özel</span>
      </div>
      <div class="chart-scroll" style="margin-bottom:14px">
        ${renderKpssDhbtChart(DATA.kpss_dhbt_chart)}
      </div>
      <div class="grid-2">
        ${kpssDhbt.map(o => `
          <div class="osym-card ${o.highlight ? 'highlight' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <span class="tag ${o.highlight ? 'gold' : ''}">${o.category}</span>
              <span style="font-size:11.5px;color:var(--muted)" class="num">${o.date}</span>
            </div>
            <div style="font-size:15px;font-weight:700">${o.title}</div>
            <div style="font-size:13px;font-weight:700;color:var(--gold-strong)" class="num">${o.headline}</div>
            <div style="font-size:12px;color:var(--fg-soft)" class="num">${o.details}</div>
            <div style="font-size:11.5px;color:var(--muted)" class="num">${o.rank}</div>
          </div>
        `).join("")}
      </div>
    </section>
    ` : ""}

    <section class="card">
      <div class="section-head">
        <div>
          <h2 id="archive-title" class="section-title serif">Tüm YKS / MSÜ Sınav Arşivi</h2>
          <p class="section-sub">Yayın, yıl, TYT/AYT veya ÖSYM diye filtrele${owner ? " · Tek tıkla yedek al" : ""}</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
          ${owner ? `<button type="button" class="mini-action" onclick="exportCSV()">⬇ CSV</button><button type="button" class="mini-action" onclick="exportJSON()">⬇ JSON</button>` : ""}
          <input class="search-box" type="search" placeholder="Örn: Özdebir, ÖSYM, 2026..." value="${state.search.replace(/"/g, '&quot;')}" oninput="state.search=this.value;renderArchiveRows()" />
        </div>
      </div>
      <div class="chip-row" id="archive-chips" style="margin-bottom:10px">
        <button type="button" class="chip-btn" data-af="ALL" data-active="${state.archiveFilter==='ALL'}" onclick="setArchiveFilter('ALL')">Tümü</button>
        <button type="button" class="chip-btn" data-af="TYT" data-active="${state.archiveFilter==='TYT'}" onclick="setArchiveFilter('TYT')">TYT / MSÜ</button>
        <button type="button" class="chip-btn" data-af="AYT" data-active="${state.archiveFilter==='AYT'}" onclick="setArchiveFilter('AYT')">AYT Sayısal</button>
        <button type="button" class="chip-btn" data-af="OSYM" data-active="${state.archiveFilter==='OSYM'}" onclick="setArchiveFilter('OSYM')">Resmî ÖSYM</button>
        <button type="button" class="chip-btn" id="archive-sort-net" data-active="${state.archiveSortNet}" onclick="toggleArchiveSortNet()">Net ↓</button>
      </div>
      <div class="tbl-wrap">
        <table>
          <thead><tr><th>Tarih</th><th>Tür</th><th>Sınav</th><th class="r">Toplam</th></tr></thead>
          <tbody id="archive-tbody"></tbody>
        </table>
      </div>
    </section>
  `;
  renderArchiveRows();
}

// --- Stabilization #3: Mobile Quick Exam Entry (Local Drafts + Copy to Chat) ---
const DRAFTS_KEY = "yks_pano_drafts_v1";
let quickTur = "TYT";
let baseExams = null;

function loadDrafts() {
  try { return JSON.parse(localStorage.getItem(DRAFTS_KEY) || "[]"); }
  catch (_) { return []; }
}
function saveDrafts(arr) {
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(arr));
}
function mergeDraftsIntoData() {
  if (!DATA) return;
  if (!baseExams) baseExams = [...DATA.exams];
  const drafts = loadDrafts().filter(dr => {
    // Auto-hide local draft once permanently synced into data.enc.json
    return !baseExams.some(be => be.tarih === dr.tarih && be.tur === dr.tur && Math.abs(be.toplam - dr.toplam) < 0.01 && be.yayin.toLowerCase() === dr.yayin.toLowerCase());
  });
  DATA.exams = [...baseExams, ...drafts].sort((a, b) => (a.tarih + a.id).localeCompare(b.tarih + b.id));
}

function renderQuickSubjectFields() {
  const fields = quickTur === "TYT"
    ? [
        { id: "qs-tr", label: "Türkçe (40)" },
        { id: "qs-sos", label: "Sosyal (20)" },
        { id: "qs-mat", label: "Matematik (40)" },
        { id: "qs-fen", label: "Fen (20)" }
      ]
    : [
        { id: "qs-mat", label: "AYT Mat (40)" },
        { id: "qs-fiz", label: "Fizik (14)" },
        { id: "qs-kim", label: "Kimya (13)" },
        { id: "qs-biy", label: "Biyoloji (13)" }
      ];
  document.getElementById("q-subjects").innerHTML = fields.map(f => `
    <div class="f-group">
      <label class="f-label" for="${f.id}">${f.label}</label>
      <input id="${f.id}" class="f-input num" type="number" step="0.25" placeholder="Net" oninput="recalcQuickTotal()" />
    </div>
  `).join("");
}

function setQuickTur(t) {
  quickTur = t;
  document.getElementById("q-tur-tyt").dataset.active = (t === "TYT");
  document.getElementById("q-tur-ayt").dataset.active = (t === "AYT");
  renderQuickSubjectFields();
  document.getElementById("q-toplam").value = "";
}

function recalcQuickTotal() {
  const ids = quickTur === "TYT" ? ["qs-tr", "qs-sos", "qs-mat", "qs-fen"] : ["qs-mat", "qs-fiz", "qs-kim", "qs-biy"];
  let sum = 0, any = false;
  for (const id of ids) {
    const v = parseFloat(document.getElementById(id)?.value);
    if (!Number.isNaN(v)) { sum += v; any = true; }
  }
  if (any) document.getElementById("q-toplam").value = (Math.round(sum * 100) / 100).toString();
}

function openQuickAdd() {
  if (!isOwner()) return;
  document.getElementById("q-tarih").value = new Date().toISOString().slice(0, 10);
  document.getElementById("q-yayin").value = "";
  document.getElementById("q-ad").value = "";
  document.getElementById("q-geo").value = "";
  document.getElementById("q-toplam").value = "";
  document.getElementById("q-not").value = "";
  document.getElementById("quick-status").textContent = "";
  setQuickTur(state.view === "AYT" ? "AYT" : "TYT");
  document.getElementById("quick-modal").classList.remove("hidden");
}

function closeQuickAdd() {
  document.getElementById("quick-modal").classList.add("hidden");
}

function readQuickForm() {
  const tarih = document.getElementById("q-tarih").value || new Date().toISOString().slice(0, 10);
  const yayin = (document.getElementById("q-yayin").value || "Genel").trim();
  const ad = (document.getElementById("q-ad").value || `${quickTur} Denemesi`).trim();
  const notlar = (document.getElementById("q-not").value || "").trim();
  const geoRaw = parseFloat(document.getElementById("q-geo").value);
  const geo = Number.isNaN(geoRaw) ? null : geoRaw;
  const numOf = id => { const v = parseFloat(document.getElementById(id)?.value); return Number.isNaN(v) ? null : v; };

  let toplam = parseFloat(document.getElementById("q-toplam").value);
  const rec = {
    id: "TASLAK-" + Date.now().toString(36),
    tarih,
    sezon: tarih >= "2026-08-01" ? "2026-27" : (tarih >= "2025-07-01" ? "2025-26" : "2024-25"),
    tur: quickTur,
    yayin,
    ad,
    geo,
    osym: false,
    draft: true,
    rank: "Yerel Taslak",
    alt: notlar || "Telefondan hızlı taslak girişi"
  };

  if (quickTur === "TYT") {
    rec.tr = numOf("qs-tr"); rec.sos = numOf("qs-sos"); rec.mat = numOf("qs-mat"); rec.fen = numOf("qs-fen");
    const hasSub = [rec.tr, rec.sos, rec.mat, rec.fen].some(x => x !== null);
    rec.ozet = !hasSub;
    if (Number.isNaN(toplam) && hasSub) toplam = (rec.tr || 0) + (rec.sos || 0) + (rec.mat || 0) + (rec.fen || 0);
  } else {
    rec.mat = numOf("qs-mat"); rec.fiz = numOf("qs-fiz"); rec.kim = numOf("qs-kim"); rec.biy = numOf("qs-biy");
    const hasSub = [rec.mat, rec.fiz, rec.kim, rec.biy].some(x => x !== null);
    rec.ozet = !hasSub;
    if (Number.isNaN(toplam) && hasSub) toplam = (rec.mat || 0) + (rec.fiz || 0) + (rec.kim || 0) + (rec.biy || 0);
  }
  if (Number.isNaN(toplam)) return null;
  rec.toplam = Math.round(toplam * 100) / 100;
  return rec;
}

function saveQuickDraft() {
  if (!isOwner()) return;
  const st = document.getElementById("quick-status");
  const rec = readQuickForm();
  if (!rec) {
    st.style.color = "var(--terra)";
    st.textContent = "En azından toplam net veya ders neti girmelisin.";
    return;
  }
  const drafts = loadDrafts();
  drafts.push(rec);
  saveDrafts(drafts);
  mergeDraftsIntoData();
  bootDashboard();
  setView(rec.tur);
  st.style.color = "var(--sage)";
  st.textContent = "✓ Taslak grafiğe eklendi! Kalıcı kayıt için 'Sohbete Kopyala' diyebilirsin.";
}

async function copyQuickForChat() {
  if (!isOwner()) return;
  const st = document.getElementById("quick-status");
  const rec = readQuickForm();
  if (!rec) {
    st.style.color = "var(--terra)";
    st.textContent = "Kopyalamak için önce net bilgisi gir.";
    return;
  }
  const dersLine = rec.ozet
    ? `Toplam Net: ${rec.toplam}`
    : (rec.tur === "TYT"
        ? `Türkçe: ${rec.tr ?? "-"}, Sosyal: ${rec.sos ?? "-"}, Mat: ${rec.mat ?? "-"}${rec.geo !== null ? ` (Geo: ${rec.geo})` : ""}, Fen: ${rec.fen ?? "-"} → Toplam: ${rec.toplam}`
        : `Mat: ${rec.mat ?? "-"}${rec.geo !== null ? ` (Geo: ${rec.geo})` : ""}, Fizik: ${rec.fiz ?? "-"}, Kimya: ${rec.kim ?? "-"}, Biyo: ${rec.biy ?? "-"} → Toplam: ${rec.toplam}`);
  const msg = `deneme ekle — ${rec.tarih} | ${rec.tur} | ${rec.yayin} ${rec.ad} | ${dersLine}${rec.alt && rec.alt !== "Telefondan hızlı taslak girişi" ? ` | Not: ${rec.alt}` : ""}`;
  try {
    await navigator.clipboard.writeText(msg);
    st.style.color = "var(--sage)";
    st.textContent = "✓ Panoya kopyalandı! Sohbete yapıştırıp gönderdiğinde kalıcı kaydedilir.";
  } catch (_) {
    prompt("Kopyalamak için seç:", msg);
  }
}

function deleteLocalDraft(id) {
  if (!isOwner()) return;
  const next = loadDrafts().filter(d => d.id !== id);
  saveDrafts(next);
  mergeDraftsIntoData();
  bootDashboard();
}

// --- Stabilization #4: One-Tap Backup Export (UTF-8 Excel CSV & Full JSON) ---
function triggerDownload(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCSV() {
  if (!DATA || !isOwner()) return;
  const cols = ["ID", "Tarih", "Sezon", "Tur", "Yayin", "Ad", "ToplamNet", "TYT_TR", "TYT_SOS", "MAT", "Geo", "TYT_FEN", "AYT_FIZ", "AYT_KIM", "AYT_BIY", "Siralama", "Not"];
  const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [cols.join(";")];
  for (const e of DATA.exams) {
    lines.push([
      e.id, e.tarih, e.sezon, e.tur, e.yayin, e.ad, e.toplam,
      e.tr ?? "", e.sos ?? "", e.mat ?? "", e.geo ?? "", e.fen ?? "",
      e.fiz ?? "", e.kim ?? "", e.biy ?? "", e.rank ?? "", e.alt ?? ""
    ].map(esc).join(";"));
  }
  const day = new Date().toISOString().slice(0, 10);
  triggerDownload(`yks-deneme-yedek-${day}.csv`, "\uFEFF" + lines.join("\n"), "text/csv;charset=utf-8");
}

function exportJSON() {
  if (!DATA || !isOwner()) return;
  const day = new Date().toISOString().slice(0, 10);
  const out = {
    exported_at: new Date().toISOString(),
    profile: DATA.profile,
    targets: DATA.targets,
    osym_official: DATA.osym_official,
    exams: DATA.exams
  };
  triggerDownload(`yks-deneme-yedek-${day}.json`, JSON.stringify(out, null, 2), "application/json;charset=utf-8");
}

// --- Priority #1: Owner-Only Wrong-Question Flashcard Review Mode (98 Questions) ---
function loadFcProgress() {
  try { return JSON.parse(localStorage.getItem(FC_PROGRESS_KEY) || "{}"); }
  catch (_) { return {}; }
}
function saveFcProgress(map) {
  localStorage.setItem(FC_PROGRESS_KEY, JSON.stringify(map));
}
function getPendingFcCount() {
  if (!DATA || !Array.isArray(DATA.flashcards)) return 0;
  const prog = loadFcProgress();
  return DATA.flashcards.filter(c => prog[c.id] !== "good").length;
}
function escHtml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function cleanCozum(raw, tuzak) {
  if (!raw) return "";
  let s = raw.replace(/> \*Not:\*[\s\S]*$/m, "").replace(/\*\*/g, "").trim();
  s = s.replace(/^Çözüm Stratejisi & Kritik Adım:\s*/i, "").trim();
  if (tuzak && s.toLowerCase() === tuzak.trim().toLowerCase()) return "";
  return s;
}
function getFilteredFlashcards() {
  if (!isOwner() || !DATA || !Array.isArray(DATA.flashcards)) return [];
  const prog = loadFcProgress();
  const q = (state.fcSearch || "").toLowerCase().trim();
  let list = DATA.flashcards.filter(c => {
    if (state.fcSubject !== "ALL" && c.ders !== state.fcSubject) return false;
    if (state.fcOnlyPending && prog[c.id] === "good") return false;
    if (q && !(c.id + " " + c.ders + " " + c.konu + " " + c.alt + " " + c.ozet + " " + c.tuzak + " " + c.kaynak).toLowerCase().includes(q)) return false;
    return true;
  });
  if (Array.isArray(state.fcOrder) && state.fcOrder.length) {
    const rank = new Map(state.fcOrder.map((id, idx) => [id, idx]));
    list = [...list].sort((a, b) => (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999));
  }
  return list;
}
function setFcSubject(subj) {
  if (!isOwner()) return;
  state.fcSubject = subj;
  state.fcIndex = 0;
  state.fcRevealed = false;
  renderCards();
}
function toggleFcPending() {
  if (!isOwner()) return;
  state.fcOnlyPending = !state.fcOnlyPending;
  state.fcIndex = 0;
  state.fcRevealed = false;
  renderCards();
}
function shuffleFc() {
  if (!isOwner() || !DATA || !Array.isArray(DATA.flashcards)) return;
  const ids = DATA.flashcards.map(c => c.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  state.fcOrder = ids;
  state.fcIndex = 0;
  state.fcRevealed = false;
  renderCards();
}
function stepFc(delta) {
  if (!isOwner()) return;
  const list = getFilteredFlashcards();
  if (!list.length) return;
  state.fcIndex = (state.fcIndex + delta + list.length) % list.length;
  state.fcRevealed = false;
  renderCards();
}
function revealFc() {
  if (!isOwner()) return;
  state.fcRevealed = true;
  renderCards();
}
function markFc(id, status) {
  if (!isOwner()) return;
  const prog = loadFcProgress();
  prog[id] = status;
  saveFcProgress(prog);
  state.fcRevealed = false;
  const list = getFilteredFlashcards();
  if (status === "good" && state.fcOnlyPending) {
    if (state.fcIndex >= list.length) state.fcIndex = Math.max(0, list.length - 1);
  } else if (list.length) {
    state.fcIndex = (state.fcIndex + 1) % list.length;
  }
  const dCards = document.getElementById("dtab-cards");
  if (dCards) dCards.textContent = `Tekrar (${getPendingFcCount()})`;
  renderCards();
}
function resetFcProgress() {
  if (!isOwner()) return;
  if (!confirm("Bu cihazdaki tüm 'Bildim' işaretleri sıfırlansın mı?")) return;
  saveFcProgress({});
  state.fcIndex = 0;
  state.fcRevealed = false;
  const dCards = document.getElementById("dtab-cards");
  if (dCards && DATA.flashcards) dCards.textContent = `Tekrar (${DATA.flashcards.length})`;
  renderCards();
}
async function copyMasteredFcForChat(btnEl) {
  if (!isOwner()) return;
  const prog = loadFcProgress();
  const goodIds = Object.keys(prog).filter(k => prog[k] === "good");
  if (!goodIds.length) {
    alert("Henüz 'Bildim' olarak işaretlediğin kart yok.");
    return;
  }
  const msg = `Yanlış soru tekrarında şu kartları bildim, kasada seviyelerini yükseltip sonraki tekrar tarihlerini güncelle: ${goodIds.join(", ")}`;
  const orig = btnEl ? btnEl.textContent : "";
  try {
    await navigator.clipboard.writeText(msg);
    if (btnEl) {
      btnEl.textContent = `✓ ${goodIds.length} Kart Kopyalandı!`;
      setTimeout(() => { btnEl.textContent = orig; }, 2500);
    }
  } catch (_) {
    prompt("Sohbete yapıştırmak için kopyala:", msg);
  }
}

function renderFcCardSlot() {
  const slot = document.getElementById("fc-card-slot");
  if (!slot || !isOwner()) return;
  const all = DATA.flashcards || [];
  const prog = loadFcProgress();
  const doneCount = all.filter(c => prog[c.id] === "good").length;
  const list = getFilteredFlashcards();
  if (state.fcIndex >= list.length) state.fcIndex = Math.max(0, list.length - 1);
  const card = list[state.fcIndex] || null;

  if (!card) {
    slot.innerHTML = `
      <div class="fc-card" style="text-align:center;padding:28px 20px">
        <div style="font-size:30px">🎉</div>
        <div class="serif" style="font-size:20px;font-weight:700">Bu filtrede bekleyen kart kalmadı!</div>
        <div class="section-sub">İstersen 'Tüm Kartlar'a geçip genel tekrar yapabilir veya bildiklerini sohbete kopyalayabilirsin.</div>
        <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:4px">
          <button type="button" class="mini-action" onclick="toggleFcPending()">Tüm Kartları Göster</button>
          <button type="button" class="mini-action" onclick="copyMasteredFcForChat(this)">📋 Bildiklerimi Kasaya Aktar</button>
        </div>
      </div>
    `;
    return;
  }

  const st = prog[card.id];
  const cleanSol = cleanCozum(card.cozum, card.tuzak);
  const showAnswer = card.cevap && !/tekrar oturumunda/i.test(card.cevap);
  slot.innerHTML = `
    <div class="fc-card">
      <div class="fc-meta-row">
        <div class="chip-row">
          <span class="tag gold">${escHtml(card.ders)}</span>
          <span class="tag">${escHtml(card.sinav)}</span>
          <span class="tag terra">${escHtml(card.hata || "tekrar")}</span>
          ${st === "good" ? `<span class="tag sage">✓ Bildim</span>` : (st === "again" ? `<span class="tag terra">↻ Tekrar</span>` : "")}
        </div>
        <span class="num" style="font-size:12px;color:var(--muted);font-weight:700">${escHtml(card.id)} · ${state.fcIndex + 1} / ${list.length}</span>
      </div>

      <div>
        <div style="font-size:16px;font-weight:700">${escHtml(card.konu)}</div>
        <div style="font-size:12px;color:var(--muted);margin-top:2px">${escHtml(card.alt)}${card.kaynak ? " · " + escHtml(card.kaynak) : ""}</div>
      </div>

      <div class="fc-question">${escHtml(card.ozet)}</div>

      ${!state.fcRevealed ? `
        <button type="button" class="fc-reveal-btn" onclick="revealFc()">👁 Cevabı, Çözüm Stratejisini & Tuzağı Göster</button>
      ` : `
        <div class="fc-answer-box">
          ${showAnswer ? `<div class="fc-tip"><b>Doğru Cevap:</b> ${escHtml(card.cevap)}</div>` : ""}
          ${card.tuzak ? `
            <div class="fc-trap">
              <div class="fc-trap-label">⚠ Tuzak & Kritik Adım</div>
              <div>${escHtml(card.tuzak)}</div>
            </div>
          ` : ""}
          ${cleanSol ? `
            <div class="fc-tip">
              <div style="font-size:11px;font-weight:800;text-transform:uppercase;color:var(--sage);margin-bottom:3px">Çözüm Notu</div>
              <div>${escHtml(cleanSol)}</div>
            </div>
          ` : ""}
          ${card.kodlama ? `<div class="fc-tip"><b>💡 Kodlama:</b> ${escHtml(card.kodlama)}</div>` : ""}
          ${card.drive ? `<a class="mini-action" style="text-decoration:none;width:fit-content" href="${escHtml(card.drive)}" target="_blank" rel="noopener">📸 Sorunun Orijinal Fotoğrafını Aç (Drive) ↗</a>` : ""}

          <div class="fc-actions">
            <button type="button" class="fc-btn-again" onclick="markFc('${card.id}','again')">↻ Tekrar Et</button>
            <button type="button" class="fc-btn-good" onclick="markFc('${card.id}','good')">✓ Bildim</button>
          </div>
        </div>
      `}

      <div class="fc-nav-row" style="border-top:1px solid var(--border);padding-top:10px">
        <button type="button" class="mini-action" onclick="stepFc(-1)">‹ Önceki</button>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="mini-action" onclick="shuffleFc()">🔀 Karıştır</button>
          <button type="button" class="mini-action" onclick="copyMasteredFcForChat(this)">📋 Kasaya Aktar (${doneCount})</button>
        </div>
        <button type="button" class="mini-action" onclick="stepFc(1)">Sonraki ›</button>
      </div>
    </div>
  `;
}

function renderCards() {
  const box = document.getElementById("view-cards");
  if (!box) return;
  if (!isOwner()) {
    box.innerHTML = "";
    return;
  }
  const all = DATA.flashcards || [];
  if (!all.length) {
    box.innerHTML = `<section class="card"><h2 class="section-title serif">Yanlış Soru Havuzu</h2><p class="section-sub">Henüz senkronize edilmiş kart yok.</p></section>`;
    return;
  }
  const prog = loadFcProgress();
  const doneCount = all.filter(c => prog[c.id] === "good").length;
  const pct = Math.round((doneCount / all.length) * 100);

  const counts = {};
  for (const c of all) counts[c.ders] = (counts[c.ders] || 0) + 1;
  const subjects = Object.entries(counts).sort((a, b) => b[1] - a[1]);

  box.innerHTML = `
    <section class="card">
      <div class="section-head" style="margin-bottom:10px">
        <div>
          <h2 class="section-title serif">Yanlış Soru Tekrar Modu (${all.length} Kart) 🔐</h2>
          <p class="section-sub">Yalnızca yöneticiye özel · Metroda/molada çevrimdışı flashcard tekrarı</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <button type="button" class="chip-btn" data-active="${state.fcOnlyPending}" onclick="toggleFcPending()">${state.fcOnlyPending ? "Sadece Bekleyenler" : "Tüm Kartlar"}</button>
          <button type="button" class="mini-action" onclick="resetFcProgress()">Sıfırla</button>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-bottom:5px" class="num">
        <span>İlerleme: <b style="color:var(--fg)">${doneCount} / ${all.length}</b> kart öğrenildi</span>
        <span><b>%${pct}</b></span>
      </div>
      <div class="fc-progress-track" style="margin-bottom:12px"><div class="fc-progress-fill" style="width:${pct}%"></div></div>
      <div class="tbl-tools" style="margin-bottom:0">
        <div class="chip-row">
          <button type="button" class="chip-btn" data-active="${state.fcSubject==='ALL'}" onclick="setFcSubject('ALL')">Tümü (${all.length})</button>
          ${subjects.map(([d, n]) => `<button type="button" class="chip-btn" data-active="${state.fcSubject===d}" onclick="setFcSubject('${d}')">${escHtml(d)} (${n})</button>`).join("")}
        </div>
        <input class="search-box" type="search" placeholder="Konu, tuzak, kaynak ara..." value="${escHtml(state.fcSearch)}" oninput="state.fcSearch=this.value;state.fcIndex=0;state.fcRevealed=false;renderFcCardSlot()" />
      </div>
    </section>

    <div id="fc-card-slot"></div>
  `;
  renderFcCardSlot();
}

// --- Priority #5: Clean A4 PDF / Counselor Report ---
function printReport() {
  if (!DATA) return;
  const host = document.getElementById("print-report");
  if (!host) { window.print(); return; }

  const tytAll = DATA.exams.filter(e => e.tur === "TYT");
  const aytAll = DATA.exams.filter(e => e.tur === "AYT");
  const tyt26 = tytAll.filter(e => e.sezon === "2026-27");
  const ayt26 = aytAll.filter(e => e.sezon === "2026-27");
  const tyt24 = tytAll.filter(e => e.sezon === "2024-25" && !e.osym);
  const ayt24 = aytAll.filter(e => e.sezon === "2024-25" && !e.osym);
  const tytAvg26 = avg(tyt26.map(e => e.toplam));
  const aytAvg26 = avg(ayt26.map(e => e.toplam));
  const tytAvg24 = avg(tyt24.map(e => e.toplam));
  const aytAvg24 = avg(ayt24.map(e => e.toplam));
  const tytBest = tytAll.reduce((a, b) => b.toplam > a.toplam ? b : a, tytAll[0]);
  const aytBest = aytAll.reduce((a, b) => b.toplam > a.toplam ? b : a, aytAll[0]);
  const yksOsym = (DATA.osym_official || []).filter(o => o.group === "YKS");
  const recentExams = [...DATA.exams].reverse().slice(0, 18);
  const today = new Date().toLocaleDateString("tr-TR", { year: "numeric", month: "long", day: "numeric" });

  const subRow = (tur, specs) => {
    const s1 = DATA.exams.filter(e => e.tur === tur && !e.ozet && e.sezon === "2024-25");
    const s2 = DATA.exams.filter(e => e.tur === tur && !e.ozet && e.sezon === "2026-27");
    return specs.map(sp => {
      const a1 = avg(s1.map(e => e[sp.k]));
      const a2 = avg(s2.map(e => e[sp.k]));
      const diff = (a1 !== null && a2 !== null) ? a2 - a1 : null;
      return `<tr><td>${sp.l} (${sp.m})</td><td class="r">${fmtNum(a1)}</td><td class="r"><b>${fmtNum(a2)}</b></td><td class="r">${diff !== null ? (diff >= 0 ? "+" : "") + fmtNum(diff) : "—"}</td></tr>`;
    }).join("");
  };

  host.innerHTML = `
    <div class="pr-head">
      <div>
        <h1 class="pr-title">YKS Gelişim & Deneme Raporu</h1>
        <div class="pr-sub">${escHtml(DATA.profile.owner)} · ${escHtml(isOwner() ? DATA.profile.goal : "Hedef: Tıp (Sayısal)")} · Hedef Net: ${DATA.targets.TYT} TYT / ${DATA.targets.AYT} AYT</div>
      </div>
      <div style="text-align:right;font-size:10px;color:#475569">
        <div><b>Rapor Tarihi:</b> ${today}</div>
        <div>Kayıt: ${DATA.exams.length} YKS/MSÜ sınavı</div>
      </div>
    </div>

    <div class="pr-kpis">
      <div class="pr-kpi">
        <div class="pr-kpi-l">2026–27 TYT Ort.</div>
        <div class="pr-kpi-v">${fmtNum(tytAvg26)}</div>
        <div class="pr-kpi-s">Hedef ${DATA.targets.TYT} (Fark: ${fmtNum(DATA.targets.TYT - tytAvg26)})</div>
      </div>
      <div class="pr-kpi">
        <div class="pr-kpi-l">2026–27 AYT Ort.</div>
        <div class="pr-kpi-v">${fmtNum(aytAvg26)}</div>
        <div class="pr-kpi-s">Hedef ${DATA.targets.AYT} (Fark: ${fmtNum(DATA.targets.AYT - aytAvg26)})</div>
      </div>
      <div class="pr-kpi">
        <div class="pr-kpi-l">En Yüksek Netler</div>
        <div class="pr-kpi-v">${fmtNum(tytBest?.toplam)} / ${fmtNum(aytBest?.toplam)}</div>
        <div class="pr-kpi-s">TYT Zirve / AYT Zirve</div>
      </div>
      <div class="pr-kpi">
        <div class="pr-kpi-l">2 Yıllık Sıçrama</div>
        <div class="pr-kpi-v">+${fmtNum(tytAvg26 - tytAvg24)} / +${fmtNum(aytAvg26 - aytAvg24)}</div>
        <div class="pr-kpi-s">2024–25 → 2026–27 (TYT / AYT)</div>
      </div>
    </div>

    <div class="pr-sec pr-grid-2">
      <div class="pr-box">
        <h3>TYT Ders Ortalamaları (2024–25 → 2026–27)</h3>
        <table class="pr-tbl">
          <thead><tr><th>Ders</th><th class="r">24–25</th><th class="r">26–27</th><th class="r">Fark</th></tr></thead>
          <tbody>${subRow("TYT", [{k:"tr",l:"Türkçe",m:40},{k:"mat",l:"Matematik",m:40},{k:"fen",l:"Fen",m:20},{k:"sos",l:"Sosyal",m:20}])}</tbody>
        </table>
      </div>
      <div class="pr-box">
        <h3>AYT Sayısal Ders Ortalamaları</h3>
        <table class="pr-tbl">
          <thead><tr><th>Ders</th><th class="r">24–25</th><th class="r">26–27</th><th class="r">Fark</th></tr></thead>
          <tbody>${subRow("AYT", [{k:"mat",l:"AYT Mat",m:40},{k:"fiz",l:"Fizik",m:14},{k:"kim",l:"Kimya",m:13},{k:"biy",l:"Biyoloji",m:13}])}</tbody>
        </table>
      </div>
    </div>

    <div class="pr-sec">
      <h3>Resmî ÖSYM YKS & MSÜ Sonuçları (2025–2026)</h3>
      <table class="pr-tbl">
        <thead><tr><th>Sınav</th><th>Tarih</th><th>Sonuç</th><th>Detay</th><th>Sıralama</th></tr></thead>
        <tbody>
          ${yksOsym.map(o => `<tr><td><b>${escHtml(o.category)}</b></td><td>${escHtml(o.date)}</td><td><b>${escHtml(o.headline)}</b></td><td>${escHtml(o.details)}</td><td>${escHtml(o.rank)}</td></tr>`).join("")}
        </tbody>
      </table>
    </div>

    <div class="pr-sec">
      <h3>Son 18 YKS / MSÜ Deneme Kaydı</h3>
      <table class="pr-tbl">
        <thead><tr><th>Tarih</th><th>Tür</th><th>Yayın & Deneme</th><th>Kırılım</th><th class="r">Toplam</th></tr></thead>
        <tbody>
          ${recentExams.map(d => `
            <tr>
              <td>${escHtml(d.tarih)}</td>
              <td><b>${escHtml(d.tur)}</b></td>
              <td>${escHtml(d.yayin)} — ${escHtml(d.ad)}</td>
              <td>${d.ozet ? "Özet tablo" : (d.tur === "TYT" ? `TR ${fmtNum(d.tr)} · SOS ${fmtNum(d.sos)} · MAT ${fmtNum(d.mat)} · FEN ${fmtNum(d.fen)}` : `MAT ${fmtNum(d.mat)} · FİZ ${fmtNum(d.fiz)} · KİM ${fmtNum(d.kim)} · BİY ${fmtNum(d.biy)}`)}</td>
              <td class="r"><b>${fmtNum(d.toplam)}</b></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>

    <div class="pr-foot">YKS Üssü · Yalnızca YKS/MSÜ sınav verilerini içerir (özel klasörler ve bağımsız sınavlar dahil değildir).</div>
  `;

  window.print();
}

function render() {
  if (!DATA) return;
  if (state.view === "HUB") renderHub();
  else if (state.view === "TYT" || state.view === "AYT") {
    renderKPIStrip(state.view);
    renderTimeline(state.view);
    renderSeasonBars(state.view);
    renderSubChart(state.view);
    renderSubTable(state.view);
  } else if (state.view === "CARDS") {
    renderCards();
  } else if (state.view === "OSYM") {
    renderOsymAndArchive();
  }
}

bootstrap();
