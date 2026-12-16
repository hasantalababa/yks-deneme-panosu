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
  if (sharePreview && (state.view === "CARDS" || state.view === "SIM")) state.view = "HUB";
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
  requestAnimationFrame(() => syncMobileNavIndicator(true));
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

function getVisibleMobileNavBtns() {
  const nav = document.getElementById("mobile-nav");
  if (!nav) return [];
  return [...nav.querySelectorAll(".mnav-btn")].filter(b => !b.classList.contains("hidden") && b.offsetWidth > 0);
}

function syncMobileNavIndicator(instant) {
  const nav = document.getElementById("mobile-nav");
  const ind = document.getElementById("mnav-indicator");
  if (!nav || !ind || nav.classList.contains("hidden")) return;
  const btns = getVisibleMobileNavBtns();
  const active = btns.find(b => b.dataset.active === "true") || btns.find(b => b.dataset.view === "HUB") || btns[0];
  if (!active) { ind.style.opacity = "0"; return; }
  ind.style.opacity = "1";
  if (instant) {
    const prev = ind.style.transition;
    ind.style.transition = "none";
    ind.style.width = `${active.offsetWidth}px`;
    ind.style.transform = `translate3d(${active.offsetLeft}px, 0, 0)`;
    ind.offsetHeight; // force reflow
    ind.style.transition = prev || "";
  } else {
    ind.style.width = `${active.offsetWidth}px`;
    ind.style.transform = `translate3d(${active.offsetLeft}px, 0, 0)`;
  }
}

let mobileNavDragBound = false;
function initDraggableMobileNav() {
  if (mobileNavDragBound) return;
  const nav = document.getElementById("mobile-nav");
  const ind = document.getElementById("mnav-indicator");
  if (!nav || !ind) return;
  mobileNavDragBound = true;

  let dragging = false;
  let moved = false;
  let startX = 0;
  let hoveredBtn = null;
  let suppressClickUntil = 0;

  const pickByClientX = (clientX) => {
    const btns = getVisibleMobileNavBtns();
    if (!btns.length) return null;
    const navRect = nav.getBoundingClientRect();
    const relX = clientX - navRect.left;
    const first = btns[0], last = btns[btns.length - 1];
    const pillW = first.offsetWidth;
    const minLeft = first.offsetLeft;
    const maxLeft = last.offsetLeft;
    const targetLeft = Math.max(minLeft, Math.min(maxLeft, relX - pillW / 2));
    ind.style.width = `${pillW}px`;
    ind.style.transform = `translate3d(${targetLeft}px, 0, 0)`;

    let nearest = btns[0], bestDist = Infinity;
    for (const b of btns) {
      const center = b.offsetLeft + b.offsetWidth / 2;
      const d = Math.abs(relX - center);
      if (d < bestDist) { bestDist = d; nearest = b; }
    }
    btns.forEach(b => b.classList.toggle("drag-hover", b === nearest));
    return nearest;
  };

  nav.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    hoveredBtn = null;
    try { nav.setPointerCapture(e.pointerId); } catch (_) {}
  });

  nav.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    if (!moved && Math.abs(e.clientX - startX) > 6) {
      moved = true;
      nav.classList.add("dragging");
      getVisibleMobileNavBtns().forEach(b => { b.dataset.active = "false"; });
    }
    if (moved) {
      hoveredBtn = pickByClientX(e.clientX);
    }
  });

  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    nav.classList.remove("dragging");
    const btns = getVisibleMobileNavBtns();
    btns.forEach(b => b.classList.remove("drag-hover"));
    if (moved) {
      suppressClickUntil = Date.now() + 260;
      const target = hoveredBtn || pickByClientX(e.clientX);
      if (target && target.dataset.view) {
        setView(target.dataset.view);
      } else {
        syncMobileNavIndicator(false);
      }
    }
    moved = false;
    hoveredBtn = null;
  };

  nav.addEventListener("pointerup", endDrag);
  nav.addEventListener("pointercancel", endDrag);
  nav.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  window.addEventListener("resize", () => syncMobileNavIndicator(true));
}

function bootDashboard() {
  if (isRealOwner()) {
    mergeDraftsIntoData();
    applySavedTargets();
  }
  syncNetworkBadge();
  applyRoleUI();
  initDraggableMobileNav();

  const tytCount = DATA.exams.filter(e => e.tur === "TYT").length;
  const aytCount = DATA.exams.filter(e => e.tur === "AYT").length;
  const cardCount = (DATA.flashcards || []).length;
  document.getElementById("dtab-tyt").textContent = `TYT / MSÜ (${tytCount})`;
  document.getElementById("dtab-ayt").textContent = `AYT Sayısal (${aytCount})`;
  const dCards = document.getElementById("dtab-cards");
  if (dCards) dCards.textContent = cardCount ? `Tekrar (${cardCount})` : "Tekrar";
  document.getElementById("footer-updated").textContent = `Güncelleme: ${DATA.updated_at} · ${DATA.exams.length} kayıt`;
  render();
  requestAnimationFrame(() => syncMobileNavIndicator(true));
}

function setView(v) {
  if ((v === "CARDS" || v === "SIM") && !isOwner()) v = "HUB";
  state.view = v;
  state.selectedId = null;
  state.subSelectedId = null;
  document.querySelectorAll("[data-view]").forEach(el => {
    el.dataset.active = (el.dataset.view === v);
  });
  document.getElementById("view-hub").classList.toggle("hidden", v !== "HUB");
  document.getElementById("view-charts").classList.toggle("hidden", !(v === "TYT" || v === "AYT"));
  document.getElementById("view-cards").classList.toggle("hidden", v !== "CARDS");
  document.getElementById("view-sim").classList.toggle("hidden", v !== "SIM");
  document.getElementById("view-osym").classList.toggle("hidden", v !== "OSYM");
  render();
  requestAnimationFrame(() => syncMobileNavIndicator(false));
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

// --- 2027 YKS (TYT) Countdown & Verified Sahih Ayet/Hadis Motivation (Visible to All) ---
const TYT_2027_TARGET = new Date("2027-06-19T10:15:00+03:00");
const TYT_SEASON_START = new Date("2026-09-01T00:00:00+03:00");
let spiritCat = "ALL";
let spiritOffset = 0;

const SAHIH_MOTIVATION = [
  // 1. İlim & Gayret
  { cat: "İlim", type: "Ayet-i Kerîme", text: "«Rabbim! İlmimi artır.»", source: "Kur'an-ı Kerim · Tâhâ, 20/114" },
  { cat: "İlim", type: "Ayet-i Kerîme", text: "«De ki: Hiç bilenlerle bilmeyenler bir olur mu? Ancak akıl sahipleri öğüt alır.»", source: "Kur'an-ı Kerim · Zümer, 39/9" },
  { cat: "İlim", type: "Ayet-i Kerîme", text: "«Bilsin ki insan için kendi çalışmasından başka bir şey yoktur. Ve çalışması da ileride görülecektir.»", source: "Kur'an-ı Kerim · Necm, 53/39–40" },
  { cat: "İlim", type: "Sahih Hadis", text: "«Kim ilim elde etmek için bir yola girerse, Allah ona cennete giden yolu kolaylaştırır.»", source: "Sahîh-i Müslim, Zikir 38" },
  { cat: "İlim", type: "Sahih Hadis", text: "«Allah'ım! Senden faydalı ilim, temiz rızık ve kabul olunmuş amel isterim.»", source: "İbn Mâce, İkâmet 32 (Sahih)" },
  { cat: "İlim", type: "Sahih Hadis", text: "«Allah kimin hakkında hayır dilerse ona dinde derin anlayış (fıkıh) verir.»", source: "Sahîh-i Buhârî, İlim 10 · Müslim, İmâre 175" },
  { cat: "İlim", type: "Ayet-i Kerîme", text: "«Allah, içinizden iman edenlerin ve kendilerine ilim verilenlerin derecelerini yükseltir.»", source: "Kur'an-ı Kerim · Mücâdele, 58/11" },
  { cat: "İlim", type: "Sahih Hadis", text: "«Allah'ım! Bana öğrettiklerinle beni faydalandır, bana fayda verecek ilmi öğret ve ilmimi artır.»", source: "Tirmizî, Deavât 128 (Sahih)" },

  // 2. Aile, Anne-Baba & Evlat Duaları
  { cat: "Aile & Dua", type: "Ayet-i Kerîme", text: "«Rabbimiz! Bize eşlerimizden ve nesillerimizden göz aydınlığı lütfet; bizi takvâ sahiplerine önder eyle.»", source: "Kur'an-ı Kerim · Furkân, 25/74" },
  { cat: "Aile & Dua", type: "Ayet-i Kerîme", text: "«Rabbim! Küçüklüğümde beni merhametle yetiştirdikleri gibi, sen de anne ve babama merhamet et.»", source: "Kur'an-ı Kerim · İsrâ, 17/24" },
  { cat: "Aile & Dua", type: "Ayet-i Kerîme", text: "«Rabbim! Beni ve soyumdan gelecekleri namazı dosdoğru kılanlardan eyle. Rabbimiz, duamı kabul buyur! Rabbimiz, hesap günü beni, anne-babamı ve tüm müminleri bağışla.»", source: "Kur'an-ı Kerim · İbrâhim, 14/40–41" },
  { cat: "Aile & Dua", type: "Ayet-i Kerîme", text: "«Rabbim! Bana ve anne-babama verdiğin nimete şükretmemi, hoşnut olacağın salih amel işlememi nasip et; soyumu da benim için ıslah eyle.»", source: "Kur'an-ı Kerim · Ahkâf, 46/15" },
  { cat: "Aile & Dua", type: "Ayet-i Kerîme", text: "«Rabbim! Bana katından temiz bir nesil bağışla. Şüphesiz sen duayı hakkıyla işitensin.»", source: "Kur'an-ı Kerim · Âl-i İmrân, 3/38" },
  { cat: "Aile & Dua", type: "Sahih Hadis", text: "«İnsan öldüğünde üç şey dışında amel defteri kapanır: kesintisiz sadaka (sadaka-i câriye), kendisinden faydalanılan ilim ve kendisine dua eden salih evlat.»", source: "Sahîh-i Müslim, Vasiyyet 14" },
  { cat: "Aile & Dua", type: "Sahih Hadis", text: "«Sizin en hayırlınız, ailesine karşı en hayırlı olanınızdır.»", source: "Tirmizî, Menâkıb 63 (Sahih)" },

  // 3. Şifa Niyeti & İnsanlığa Fayda (Tıp)
  { cat: "Şifa & Fayda", type: "Ayet-i Kerîme", text: "«Kim bir canı kurtarırsa, bütün insanları kurtarmış gibi olur.»", source: "Kur'an-ı Kerim · Mâide, 5/32" },
  { cat: "Şifa & Fayda", type: "Ayet-i Kerîme", text: "«Hastalandığım zaman bana şifa veren O'dur.»", source: "Kur'an-ı Kerim · Şuarâ, 26/80" },
  { cat: "Şifa & Fayda", type: "Sahih Hadis", text: "«Allah indirdiği her derdin mutlaka devasını da indirmiştir.»", source: "Sahîh-i Buhârî, Tıb 1" },
  { cat: "Şifa & Fayda", type: "Sahih Hadis", text: "«Kim bir müminin dünya sıkıntılarından birini giderirse, Allah da onun kıyamet günü sıkıntılarından birini giderir. Kul kardeşinin yardımında olduğu sürece Allah da o kulun yardımcısıdır.»", source: "Sahîh-i Müslim, Zikir 38" },
  { cat: "Şifa & Fayda", type: "Sahih Hadis", text: "«Merhamet edenlere Rahmân da merhamet eder. Siz yeryüzündekilere merhamet edin ki göktekiler de size merhamet etsin.»", source: "Ebû Dâvûd, Edeb 58 · Tirmizî, Birr 16 (Sahih)" },
  { cat: "Şifa & Fayda", type: "Sahih Hadis", text: "«Ey insanların Rabbi! Sıkıntıyı gider, şifa ver; şifa veren ancak sensin. Senin şifandan başka şifa yoktur; geride hiçbir hastalık bırakmayan bir şifa ihsan eyle.»", source: "Sahîh-i Buhârî, Merdâ 20 · Müslim, Selâm 46" },
  { cat: "Şifa & Fayda", type: "Ayet-i Kerîme", text: "«Biz Kur'an'dan, iman edenler için şifa ve rahmet olan şeyler indiriyoruz.»", source: "Kur'an-ı Kerim · İsrâ, 17/82" },

  // 4. Sabır, Tevekkül & Sekînet
  { cat: "Sabır", type: "Ayet-i Kerîme", text: "«Şüphesiz zorlukla beraber bir kolaylık vardır. Gerçekten zorlukla beraber bir kolaylık vardır.»", source: "Kur'an-ı Kerim · İnşirâh, 94/5–6" },
  { cat: "Sabır", type: "Ayet-i Kerîme", text: "«Allah hiçbir kimseyi gücünün yetmeyeceği bir şeyle yükümlü tutmaz.»", source: "Kur'an-ı Kerim · Bakara, 2/286" },
  { cat: "Sabır", type: "Ayet-i Kerîme", text: "«Bilesiniz ki kalpler ancak Allah'ı anmakla huzur bulur.»", source: "Kur'an-ı Kerim · Ra'd, 13/28" },
  { cat: "Sabır", type: "Ayet-i Kerîme", text: "«Kim Allah'a tevekkül ederse, O kendisine yeter.»", source: "Kur'an-ı Kerim · Talâk, 65/3" },
  { cat: "Sabır", type: "Ayet-i Kerîme", text: "«Bir işe karar verdiğin zaman artık Allah'a dayanıp güven; çünkü Allah kendisine tevekkül edenleri sever.»", source: "Kur'an-ı Kerim · Âl-i İmrân, 3/159" },
  { cat: "Sabır", type: "Ayet-i Kerîme", text: "«Ey iman edenler! Sabır ve namazla yardım dileyin. Şüphesiz Allah sabredenlerle beraberdir.»", source: "Kur'an-ı Kerim · Bakara, 2/153" },
  { cat: "Sabır", type: "Sahih Hadis", text: "«Müminin hâli ne hoştur! Her işi kendisi için hayırdır: Bolluğa kavuşursa şükreder hayır olur, darlığa düşerse sabreder yine hayır olur.»", source: "Sahîh-i Müslim, Zühd 64" },
  { cat: "Sabır", type: "Sahih Hadis", text: "«Sana fayda verecek şeye gayret göster, Allah'tan yardım dile ve acizliğe düşme.»", source: "Sahîh-i Müslim, Kader 34" },

  // 5. Vakit Bereketi & İstikrar
  { cat: "Vakit", type: "Sahih Hadis", text: "«Allah'a en sevimli amel, az da olsa devamlı yapılandır.»", source: "Sahîh-i Buhârî, Rikâk 18 · Müslim, Müsâfirîn 218" },
  { cat: "Vakit", type: "Sahih Hadis", text: "«İki nimet vardır ki insanların çoğu bunlar hususunda aldanmıştır: sağlık ve boş vakit.»", source: "Sahîh-i Buhârî, Rikâk 1" },
  { cat: "Vakit", type: "Sahih Hadis", text: "«Ameller ancak niyetlere göredir; herkese niyet ettiği şeyin karşılığı vardır.»", source: "Sahîh-i Buhârî, Bed'ü'l-Vahy 1 · Müslim, İmâre 155" },
  { cat: "Vakit", type: "Ayet-i Kerîme", text: "«Bizim uğrumuzda cihad (gayret) edenlere gelince, elbette onlara yollarımızı gösteririz.»", source: "Kur'an-ı Kerim · Ankebût, 29/69" },
  { cat: "Vakit", type: "Ayet-i Kerîme", text: "«Rabbim! Gireceğim yere doğrulukla girmemi, çıkacağım yerden doğrulukla çıkmamı sağla ve bana katından yardımcı bir güç ver.»", source: "Kur'an-ı Kerim · İsrâ, 17/80" },
  { cat: "Vakit", type: "Ayet-i Kerîme", text: "«Asra yemin olsun ki insan gerçekten ziyandadır. Ancak iman edip salih amel işleyenler, birbirlerine hakkı ve sabrı tavsiye edenler müstesna.»", source: "Kur'an-ı Kerim · Asr, 103/1–3" }
];

function getTytCountdownData() {
  const now = new Date();
  const diffMs = TYT_2027_TARGET.getTime() - now.getTime();
  const totalSpan = TYT_2027_TARGET.getTime() - TYT_SEASON_START.getTime();
  const elapsed = Math.max(0, Math.min(totalSpan, now.getTime() - TYT_SEASON_START.getTime()));
  const pct = Math.max(0, Math.min(100, Math.round((elapsed / totalSpan) * 100)));
  if (diffMs <= 0) {
    return { done: true, days: 0, hours: 0, mins: 0, pct: 100 };
  }
  const totalMins = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  return { done: false, days, hours, mins, pct };
}

function renderTytCountdownHtml() {
  const cd = getTytCountdownData();
  return `
    <section class="countdown-card" id="tyt-countdown-card">
      <div class="countdown-top">
        <div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px">
            <span class="tag gold">⏳ 2027 YKS · TYT Sayacı</span>
            <span style="font-size:11.5px;color:var(--muted)" class="num">19 Haziran 2027 Cumartesi · 10:15</span>
          </div>
          <div class="countdown-days-wrap">
            <span class="countdown-days num" id="cd-days">${cd.done ? "Bugün!" : cd.days}</span>
            ${cd.done ? "" : `<span class="countdown-unit">gün kaldı</span>`}
          </div>
        </div>
        ${cd.done ? "" : `<div class="countdown-subtime num" id="cd-subtime">${cd.hours} saat · ${cd.mins} dk</div>`}
      </div>
      <div class="prog-track" style="height:6px"><div class="prog-fill" style="width:${cd.pct}%"></div></div>
      <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted)" class="num">
        <span>ÖSYM 2027 Resmî Takvimi</span>
        <span>Sezon ilerlemesi: <b>%${cd.pct}</b></span>
      </div>
    </section>
  `;
}

function getActiveSpiritItem() {
  const pool = spiritCat === "ALL" ? SAHIH_MOTIVATION : SAHIH_MOTIVATION.filter(x => x.cat === spiritCat);
  if (!pool.length) return SAHIH_MOTIVATION[0];
  // Rotates automatically every 2 days (Turkey UTC+3 day index)
  const trDayIdx = Math.floor((Date.now() + 3 * 3600000) / 86400000);
  const twoDaySlot = Math.floor(trDayIdx / 2);
  const idx = ((twoDaySlot + spiritOffset) % pool.length + pool.length) % pool.length;
  return pool[idx];
}

function renderSpiritCardHtml() {
  const item = getActiveSpiritItem();
  const cats = ["ALL", "İlim", "Aile & Dua", "Şifa & Fayda", "Sabır", "Vakit"];
  return `
    <section class="spirit-card" id="spirit-card-host">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="tag sage">🌿 ${escHtml(item.cat)}</span>
          <span class="tag">${escHtml(item.type)}</span>
        </div>
        <button type="button" class="mini-action" onclick="nextSpiritCard()">↻ Başka Gör</button>
      </div>
      <div class="spirit-quote serif">${escHtml(item.text)}</div>
      <div class="spirit-foot">
        <span class="spirit-source">📖 ${escHtml(item.source)}</span>
        <div class="chip-row">
          ${cats.map(c => `<button type="button" class="chip-btn" style="padding:3px 8px;font-size:10.5px" data-active="${spiritCat===c}" onclick="setSpiritCat('${c}')">${c === "ALL" ? "Tümü" : c}</button>`).join("")}
        </div>
      </div>
    </section>
  `;
}

function nextSpiritCard() {
  spiritOffset += 1;
  const el = document.getElementById("spirit-card-host");
  if (el) el.outerHTML = renderSpiritCardHtml();
}

function setSpiritCat(cat) {
  spiritCat = cat;
  spiritOffset = 0;
  const el = document.getElementById("spirit-card-host");
  if (el) el.outerHTML = renderSpiritCardHtml();
}

setInterval(() => {
  const daysEl = document.getElementById("cd-days");
  const subEl = document.getElementById("cd-subtime");
  if (!daysEl) return;
  const cd = getTytCountdownData();
  if (!cd.done) {
    daysEl.textContent = String(cd.days);
    if (subEl) subEl.textContent = `${cd.hours} saat · ${cd.mins} dk`;
  }
}, 60000);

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
    ${renderTytCountdownHtml()}
    ${renderSpiritCardHtml()}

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
      <div class="section-head" style="margin-bottom:10px">
        <div>
          <h2 class="section-title serif">Araçlar & Kısayollar</h2>
          <p class="section-sub">${owner ? "Simülatör, tekrar kartları, paylaşım ve özel Drive klasörlerin" : "Rapor ve sınav arşivi kısayolları"}</p>
        </div>
      </div>

      ${owner ? `
        <div class="hub-pills">
          <button class="hub-pill featured" onclick="setView('SIM')">
            <div class="hub-pill-left">
              <div class="hub-icon">🩺</div>
              <div style="min-width:0">
                <div class="hub-title">Devlet Tıp Simülatörü & Radar</div>
                <div class="hub-desc">2026 YÖK Atlas verisi + en hızlı net kazancı</div>
              </div>
            </div>
            <span class="hub-arrow">↗</span>
          </button>

          ${(DATA.flashcards || []).length ? `
            <button class="hub-pill" onclick="setView('CARDS')">
              <div class="hub-pill-left">
                <div class="hub-icon">🧠</div>
                <div style="min-width:0">
                  <div class="hub-title">Yanlış Soru Tekrarı (${getPendingFcCount()}/${DATA.flashcards.length})</div>
                  <div class="hub-desc">Ders bazlı flashcard & tuzak uyarıları</div>
                </div>
              </div>
              <span class="hub-arrow">↗</span>
            </button>
          ` : ""}
        </div>
      ` : ""}

      <div class="hub-util-bar">
        <button type="button" class="hub-util-btn" onclick="printReport()">🖨️ A4 / PDF Rapor</button>
        ${owner && DATA.share_url ? `
          <button type="button" class="hub-util-btn" onclick="copyShareLink(this)">🔗 Paylaşım Linki</button>
          <button type="button" class="hub-util-btn" onclick="toggleSharePreview(true)">👁️ Paylaşım Önizle</button>
        ` : ""}
      </div>

      ${owner && DATA.links && DATA.links.length ? `
        <details class="drive-accordion">
          <summary>
            <span>📂 Özel Google Drive Klasörleri (${DATA.links.length}) 🔐</span>
            <span style="font-size:11px;color:var(--muted)">Aç / Kapat ▾</span>
          </summary>
          <div class="drive-links-list">
            ${DATA.links.map(l => `
              <a class="drive-link-row" href="${l.url}" target="_blank" rel="noopener noreferrer">
                <span style="min-width:0"><b>${l.icon} ${l.title.replace("Google Drive — ", "")}</b> <span style="color:var(--muted);font-size:11.5px">· ${l.desc}</span></span>
                <span style="flex-shrink:0">↗</span>
              </a>
            `).join("")}
          </div>
        </details>
      ` : ""}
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

// --- Owner-Only: Tıp Hedefi Simülatörü & "En Hızlı Net Kazancı" Radarı ---
const SIM_SPECS = {
  TYT: [
    { k: "tr", l: "TYT Türkçe", max: 40, w: 1.32, share: 36 / 105, fcDers: ["Türkçe"] },
    { k: "sos", l: "TYT Sosyal", max: 20, w: 1.36, share: 17 / 105, fcDers: ["Coğrafya"] },
    { k: "mat", l: "TYT Matematik", max: 40, w: 1.32, share: 34 / 105, fcDers: ["Matematik", "Geometri"] },
    { k: "fen", l: "TYT Fen", max: 20, w: 1.36, share: 18 / 105, fcDers: ["Fizik", "Kimya", "Biyoloji"] }
  ],
  AYT: [
    { k: "mat", l: "AYT Matematik", max: 40, w: 3.00, share: 35 / 72, fcDers: ["Matematik", "Geometri"] },
    { k: "fiz", l: "AYT Fizik", max: 14, w: 2.85, share: 13 / 72, fcDers: ["Fizik"] },
    { k: "kim", l: "AYT Kimya", max: 13, w: 3.07, share: 12 / 72, fcDers: ["Kimya"] },
    { k: "biy", l: "AYT Biyoloji", max: 13, w: 3.07, share: 12 / 72, fcDers: ["Biyoloji"] }
  ]
};
let simVals = null;

function getOwnerObpNum() {
  if (!DATA || !DATA.profile || !DATA.profile.obp) return 450;
  const n = parseFloat(String(DATA.profile.obp).replace(",", "."));
  return Number.isNaN(n) ? 450 : n;
}

function getCurrent26SubjectAvgs() {
  const tyt26 = DATA.exams.filter(e => e.tur === "TYT" && !e.ozet && e.sezon === "2026-27");
  const ayt26 = DATA.exams.filter(e => e.tur === "AYT" && !e.ozet && e.sezon === "2026-27");
  const round25 = v => v === null ? 0 : Math.round(v * 4) / 4;
  return {
    tyt: {
      tr: round25(avg(tyt26.map(e => e.tr))) || 30,
      sos: round25(avg(tyt26.map(e => e.sos))) || 15,
      mat: round25(avg(tyt26.map(e => e.mat))) || 24,
      fen: round25(avg(tyt26.map(e => e.fen))) || 14
    },
    ayt: {
      mat: round25(avg(ayt26.map(e => e.mat))) || 32,
      fiz: round25(avg(ayt26.map(e => e.fiz))) || 10.5,
      kim: round25(avg(ayt26.map(e => e.kim))) || 10.75,
      biy: round25(avg(ayt26.map(e => e.biy))) || 8
    }
  };
}

function getScaledTargets(tytTgt, aytTgt) {
  const clamp = (v, m) => Math.round(Math.min(m, Math.max(0, v)) * 4) / 4;
  return {
    tyt: {
      tr: clamp(tytTgt * (36 / 105), 40),
      sos: clamp(tytTgt * (17 / 105), 20),
      mat: clamp(tytTgt * (34 / 105), 40),
      fen: clamp(tytTgt * (18 / 105), 20)
    },
    ayt: {
      mat: clamp(aytTgt * (35 / 72), 40),
      fiz: clamp(aytTgt * (13 / 72), 14),
      kim: clamp(aytTgt * (12 / 72), 13),
      biy: clamp(aytTgt * (12 / 72), 13)
    }
  };
}

// Real 2026 YÖK Atlas Devlet Tıp Benchmarks (Sadece Devlet — Sıfır Vakıf/Özel!)
const YOK_DEVLET_TIP_2026 = [
  { name: "İÜ-Cerrahpaşa Tıp (İng.)", score: 542.97, rank: 728 },
  { name: "Hacettepe Tıp (Türkçe)", score: 537.81, rank: 1586 },
  { name: "İÜ-Cerrahpaşa Tıp (Türkçe)", score: 535.36, rank: 2067 },
  { name: "İstanbul Üni. (Çapa) Tıp", score: 530.37, rank: 3392 },
  { name: "Marmara Tıp (İng.)", score: 525.20, rank: 5101 },
  { name: "İstanbul Medeniyet Tıp", score: 518.97, rank: 7888 },
  { name: "Selçuk Üniversitesi Tıp", score: 514.43, rank: 10263 },
  { name: "Necmettin Erbakan Üni. Tıp", score: 509.07, rank: 13482 },
  { name: "Devlet Tıp Ortancası (100 prg.)", score: 506.61, rank: 15114 },
  { name: "Ağrı İÇÜ Tıp (En Düşük Devlet)", score: 497.25, rank: 21679 }
];

// 2026 YÖK Atlas & ÖSYM SAY calibrated score & ranking estimator (Devlet Tıp odaklı)
function computeSimOutcome(vals) {
  const tytNet = vals.tyt.tr + vals.tyt.sos + vals.tyt.mat + vals.tyt.fen;
  const aytNet = vals.ayt.mat + vals.ayt.fiz + vals.ayt.kim + vals.ayt.biy;
  // Exact 2026 YKS anchor: 88.75 TYT + 53.00 AYT => 383.31 Ham SAY (+6.02 calibration offset)
  const hamRaw = 100 + 6.02
    + vals.tyt.tr * 1.32 + vals.tyt.sos * 1.36 + vals.tyt.mat * 1.32 + vals.tyt.fen * 1.36
    + vals.ayt.mat * 3.00 + vals.ayt.fiz * 2.85 + vals.ayt.kim * 3.07 + vals.ayt.biy * 3.07;
  const ham = Math.min(500, Math.max(100, hamRaw));
  const obpAdd = getOwnerObpNum() * 0.12;
  const ySay = Math.min(560, ham + obpAdd);

  // 22 verified 2026 YÖK Atlas / ÖSYM SAY placement anchor points
  const anchors = [
    [559.70, 1],
    [552.86, 65],
    [542.97, 728],
    [537.81, 1586],
    [535.36, 2067],
    [530.37, 3392],
    [525.20, 5101],
    [518.97, 7888],
    [514.43, 10263],
    [509.07, 13482],
    [506.61, 15114],
    [502.12, 18117],
    [499.56, 20012],
    [497.25, 21679],
    [486.20, 30623],
    [477.30, 38338],
    [465.44, 49111],
    [440.23, 73117],
    [402.25, 114158],
    [342.65, 170779],
    [303.11, 302096],
    [274.18, 406801]
  ];
  let estRank = 450000;
  if (ySay >= anchors[0][0]) estRank = anchors[0][1];
  else {
    for (let i = 0; i < anchors.length - 1; i++) {
      const [s1, r1] = anchors[i], [s2, r2] = anchors[i + 1];
      if (ySay <= s1 && ySay >= s2) {
        const t = (s1 - ySay) / (s1 - s2);
        estRank = Math.round(Math.exp(Math.log(r1) + t * (Math.log(r2) - Math.log(r1))));
        break;
      }
    }
  }

  // Strictly Devlet Tıp 2026 YÖK Atlas cutoffs (lowest state med: 497.25 / 21,679)
  let bandTitle = "";
  let bandSub = "";
  let bandOk = false;
  if (ySay >= 530.37) {
    bandTitle = "🏛️ Çapa / Cerrahpaşa Devlet Tıp Bandı (≤ 3.392)";
    bandSub = "2026 YÖK Atlas'a göre en üst devlet tıp fakülteleri menzilinde!";
    bandOk = true;
  } else if (ySay >= 514.43) {
    bandTitle = "🩺 Selçuk & Üst Devlet Tıp Bandı (≤ 10.263)";
    bandSub = `Selçuk Tıp (514,43) ve Necmettin Erbakan (509,07) üstündesin · Çapa'ya +${fmtNum(530.37 - ySay)} puan.`;
    bandOk = true;
  } else if (ySay >= 509.07) {
    bandTitle = "🩺 Necmettin Erbakan Devlet Tıp Bandı (≤ 13.482)";
    bandSub = `NEÜ Tıp (509,07) tutuyor · Selçuk Tıp'a +${fmtNum(514.43 - ySay)} puan kaldı.`;
    bandOk = true;
  } else if (ySay >= 497.25) {
    bandTitle = "✅ Devlet Tıp Sınırı Aşıldı (≤ 21.679 · 2026 YÖK Atlas)";
    bandSub = `En düşük devlet tıp (Ağrı İÇÜ: 497,25) geçildi · NEÜ Tıp'a +${fmtNum(509.07 - ySay)} puan kaldı.`;
    bandOk = true;
  } else {
    const gapPts = Math.max(0, 497.25 - ySay);
    const eqAyt = gapPts / 3.0;
    bandTitle = `📈 En Düşük Devlet Tıp'a (497,25 · 21.679) +${fmtNum(gapPts)} Puan`;
    bandSub = `Yaklaşık +${fmtNum(eqAyt)} AYT neti (veya +${fmtNum(gapPts / 1.33)} TYT neti) ile 2026 Devlet Tıp tabanına girilir.`;
    bandOk = false;
  }

  return { tytNet, aytNet, ham, obpAdd, ySay, estRank, bandTitle, bandSub, bandOk };
}

function renderYokRowsHtml(ySay) {
  return YOK_DEVLET_TIP_2026.map(u => {
    const ok = ySay >= u.score;
    const diff = u.score - ySay;
    return `
      <div class="yok-row ${ok ? 'reached' : ''}">
        <div style="min-width:0">
          <div style="font-weight:700">${ok ? "✅ " : ""}${u.name}</div>
          <div style="font-size:11px;color:var(--muted)" class="num">2026 YÖK Atlas: ${fmtNum(u.score)} puan · #${u.rank.toLocaleString("tr-TR")}</div>
        </div>
        <span class="tag ${ok ? 'sage' : ''} num" style="flex-shrink:0">${ok ? `+${fmtNum(ySay - u.score)}` : `-${fmtNum(diff)} puan`}</span>
      </div>
    `;
  }).join("");
}

function updateSimLive() {
  if (!isOwner() || !simVals) return;
  const o = computeSimOutcome(simVals);
  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt("sim-ysay", fmtNum(o.ySay));
  setTxt("sim-ham", `Ham ${fmtNum(o.ham)} + OBP ${fmtNum(o.obpAdd)}`);
  setTxt("sim-rank", `~${o.estRank.toLocaleString("tr-TR")}`);
  setTxt("sim-tyt-tot", `${fmtNum(o.tytNet)} / 120`);
  setTxt("sim-ayt-tot", `${fmtNum(o.aytNet)} / 80`);
  setTxt("sim-band-title", o.bandTitle);
  setTxt("sim-band-sub", o.bandSub);
  const bar = document.getElementById("sim-band-bar");
  if (bar) bar.classList.toggle("warn", !o.bandOk);
  const yokHost = document.getElementById("sim-yok-list");
  if (yokHost) yokHost.innerHTML = renderYokRowsHtml(o.ySay);
}

function onSimSlide(group, key, rawVal) {
  if (!isOwner() || !simVals) return;
  const v = parseFloat(rawVal);
  simVals[group][key] = Number.isNaN(v) ? 0 : v;
  const lbl = document.getElementById(`sim-val-${group}-${key}`);
  if (lbl) lbl.textContent = fmtNum(simVals[group][key]);
  updateSimLive();
}

function applySimPreset(preset) {
  if (!isOwner() || !DATA) return;
  if (preset === "CURRENT") {
    simVals = getCurrent26SubjectAvgs();
  } else if (preset === "TARGET") {
    simVals = getScaledTargets(DATA.targets.TYT, DATA.targets.AYT);
  } else if (preset === "DEVLET_MIN") {
    simVals = getScaledTargets(98, 68);
  } else if (preset === "DEVLET_MID") {
    simVals = getScaledTargets(104, 71);
  } else if (preset === "DEVLET_TOP") {
    simVals = getScaledTargets(110, 75);
  } else if (preset === "YKS2026") {
    simVals = {
      tyt: { tr: 33.75, sos: 15, mat: 22.5, fen: 17.5 },
      ayt: { mat: 21.5, fiz: 12.75, kim: 10.5, biy: 8.25 }
    };
  }
  renderSim();
}

function applySimAsTargets() {
  if (!isOwner() || !simVals || !DATA) return;
  const o = computeSimOutcome(simVals);
  DATA.targets.TYT = Math.round(o.tytNet * 100) / 100;
  DATA.targets.AYT = Math.round(o.aytNet * 100) / 100;
  localStorage.setItem(TARGETS_KEY, JSON.stringify({ TYT: DATA.targets.TYT, AYT: DATA.targets.AYT }));
  const btn = document.getElementById("sim-apply-tgt-btn");
  if (btn) {
    btn.textContent = `✓ Hedefler Güncellendi (${fmtNum(DATA.targets.TYT)} / ${fmtNum(DATA.targets.AYT)})`;
    setTimeout(() => { if (btn) btn.textContent = "🎯 Bu Netleri Hedef Yap"; }, 2500);
  }
}

function jumpToFcSubject(ders) {
  if (!isOwner()) return;
  state.fcSubject = ders;
  state.fcIndex = 0;
  state.fcRevealed = false;
  setView("CARDS");
}

function buildRadarItems() {
  const cur = getCurrent26SubjectAvgs();
  const tgts = getScaledTargets(DATA.targets.TYT, DATA.targets.AYT);
  const cards = DATA.flashcards || [];

  const topicMap = (dersList) => {
    const counts = {};
    let total = 0;
    for (const c of cards) {
      if (dersList.includes(c.ders)) {
        total++;
        const k = c.konu || c.ders;
        counts[k] = (counts[k] || 0) + 1;
      }
    }
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { total, top, primaryDers: dersList[0] };
  };

  const rows = [];
  for (const sp of SIM_SPECS.TYT) {
    const cVal = cur.tyt[sp.k];
    const tVal = tgts.tyt[sp.k];
    const gap = Math.max(0, tVal - cVal);
    rows.push({
      tur: "TYT", label: sp.l, max: sp.max, cur: cVal, tgt: tVal,
      gap, ptsGain: gap * sp.w, weight: sp.w, ...topicMap(sp.fcDers)
    });
  }
  for (const sp of SIM_SPECS.AYT) {
    const cVal = cur.ayt[sp.k];
    const tVal = tgts.ayt[sp.k];
    const gap = Math.max(0, tVal - cVal);
    rows.push({
      tur: "AYT", label: sp.l, max: sp.max, cur: cVal, tgt: tVal,
      gap, ptsGain: gap * sp.w, weight: sp.w, ...topicMap(sp.fcDers)
    });
  }
  return rows.sort((a, b) => b.ptsGain - a.ptsGain);
}

function renderSim() {
  const box = document.getElementById("view-sim");
  if (!box) return;
  if (!isOwner()) { box.innerHTML = ""; return; }
  if (!simVals) simVals = getCurrent26SubjectAvgs();

  const o = computeSimOutcome(simVals);
  const radar = buildRadarItems();

  const sliderBlock = (group, specs) => specs.map(sp => {
    const v = simVals[group][sp.k];
    return `
      <div class="sim-slider-row">
        <div class="sim-slider-head">
          <span><b>${sp.l}</b> <span style="font-size:11px;color:var(--muted)">(×${fmtNum(sp.w)} puan)</span></span>
          <span class="num" style="font-weight:700"><span id="sim-val-${group}-${sp.k}">${fmtNum(v)}</span> <span style="color:var(--muted);font-weight:500">/ ${sp.max}</span></span>
        </div>
        <input class="sim-range" type="range" min="0" max="${sp.max}" step="0.25" value="${v}" oninput="onSimSlide('${group}','${sp.k}',this.value)" />
      </div>
    `;
  }).join("");

  box.innerHTML = `
    <section class="sim-hero">
      <div class="section-head" style="margin-bottom:0">
        <div>
          <h2 class="section-title serif">🩺 Devlet Tıp Simülatörü (2026 YÖK Atlas) 🔐</h2>
          <p class="section-sub">${escHtml(DATA.profile.goal)} · OBP ${escHtml(DATA.profile.obp || "—")} · Yalnızca 100 Devlet Tıp programı (728 – 21.679)</p>
        </div>
        <button type="button" class="mini-action" onclick="setView('HUB')">← Özet'e Dön</button>
      </div>

      <div class="chip-row">
        <button type="button" class="chip-btn" onclick="applySimPreset('CURRENT')">📊 2026–27 Güncel</button>
        <button type="button" class="chip-btn" onclick="applySimPreset('TARGET')">🎯 Hedefim (${fmtNum(DATA.targets.TYT)}/${fmtNum(DATA.targets.AYT)})</button>
        <button type="button" class="chip-btn" onclick="applySimPreset('DEVLET_MIN')">🏥 Devlet Taban (98/68)</button>
        <button type="button" class="chip-btn" onclick="applySimPreset('DEVLET_MID')">🩺 Selçuk/NEÜ (104/71)</button>
        <button type="button" class="chip-btn" onclick="applySimPreset('DEVLET_TOP')">🏛️ Çapa/Cerrahpaşa (110/75)</button>
        <button type="button" class="chip-btn" onclick="applySimPreset('YKS2026')">📋 2026 YKS Gerçeğim</button>
      </div>

      <div class="sim-score-grid">
        <div class="sim-metric">
          <div class="sim-metric-l">Tahmini Y-SAY</div>
          <div class="sim-metric-v num" id="sim-ysay" style="color:var(--gold-strong)">${fmtNum(o.ySay)}</div>
          <div class="sim-metric-s num" id="sim-ham">Ham ${fmtNum(o.ham)} + OBP ${fmtNum(o.obpAdd)}</div>
        </div>
        <div class="sim-metric">
          <div class="sim-metric-l">2026 YÖK Sıra Bandı</div>
          <div class="sim-metric-v num" id="sim-rank" style="color:var(--sage)">~${o.estRank.toLocaleString("tr-TR")}</div>
          <div class="sim-metric-s">2026 YÖK Atlas SAY ölçeği</div>
        </div>
        <div class="sim-metric">
          <div class="sim-metric-l">Simüle TYT</div>
          <div class="sim-metric-v num" id="sim-tyt-tot">${fmtNum(o.tytNet)} / 120</div>
          <div class="sim-metric-s">Hedef: ${fmtNum(DATA.targets.TYT)}</div>
        </div>
        <div class="sim-metric">
          <div class="sim-metric-l">Simüle AYT</div>
          <div class="sim-metric-v num" id="sim-ayt-tot">${fmtNum(o.aytNet)} / 80</div>
          <div class="sim-metric-s">Hedef: ${fmtNum(DATA.targets.AYT)}</div>
        </div>
      </div>

      <div id="sim-band-bar" class="sim-band-bar ${o.bandOk ? '' : 'warn'}">
        <div>
          <div id="sim-band-title" style="font-size:14px;font-weight:800">${o.bandTitle}</div>
          <div id="sim-band-sub" style="font-size:12px;color:var(--fg-soft);margin-top:2px">${o.bandSub}</div>
        </div>
        <button type="button" class="mini-action" id="sim-apply-tgt-btn" onclick="applySimAsTargets()">🎯 Bu Netleri Hedef Yap</button>
      </div>
    </section>

    <section class="grid-2">
      <div class="card">
        <div class="section-head" style="margin-bottom:6px">
          <div>
            <h3 class="section-title serif">TYT Ders Kaydırıcıları</h3>
            <p class="section-sub">Her +1 TYT neti ≈ +1,33 Y-SAY puanı</p>
          </div>
        </div>
        ${sliderBlock("tyt", SIM_SPECS.TYT)}
      </div>
      <div class="card">
        <div class="section-head" style="margin-bottom:6px">
          <div>
            <h3 class="section-title serif">AYT Sayısal Kaydırıcıları</h3>
            <p class="section-sub">Her +1 AYT neti ≈ +3,00 Y-SAY puanı (2,25× kaldıraç!)</p>
          </div>
        </div>
        ${sliderBlock("ayt", SIM_SPECS.AYT)}
      </div>
    </section>

    <section class="card">
      <div class="section-head">
        <div>
          <h2 class="section-title serif">🏛️ 2026 YÖK Atlas Devlet Tıp Tabanları (Canlı Karşılaştırma)</h2>
          <p class="section-sub">Yalnızca devlet üniversiteleri (genel kontenjan · vakıf/özel hariç) · Kaydırıcıyı oynattıkça anlık güncellenir</p>
        </div>
      </div>
      <div id="sim-yok-list" class="yok-list">${renderYokRowsHtml(o.ySay)}</div>
    </section>

    <section class="card">
      <div class="section-head">
        <div>
          <h2 class="section-title serif">⚡ "En Hızlı Net Kazancı" Radarı</h2>
          <p class="section-sub">2026–27 ortalamaların × puan katsayısı × ${(DATA.flashcards || []).length} yanlış soru havuzun birleştirildi (en yüksek puan getirisi üstte)</p>
        </div>
      </div>
      <div class="grid-2">
        ${radar.map((r, idx) => `
          <div class="radar-item">
            <div class="radar-top">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="tag ${idx < 3 ? 'terra' : 'gold'}">#${idx + 1} Öncelik</span>
                <span style="font-size:14.5px;font-weight:700">${r.label}</span>
              </div>
              <span class="tag sage num">+${fmtNum(r.ptsGain)} puan potansiyel</span>
            </div>
            <div class="num" style="font-size:12.5px;color:var(--fg-soft)">
              Güncel <b>${fmtNum(r.cur)}</b> → Hedef <b>${fmtNum(r.tgt)}</b>
              <span style="color:var(--terra);font-weight:700;margin-left:6px">(Açık: ${fmtNum(r.gap)} net)</span>
            </div>
            ${r.top.length ? `
              <div style="font-size:11.5px;color:var(--muted)">Yanlış havuzundaki en sıcak konular (${r.total} kart):</div>
              <div class="radar-topics">
                ${r.top.map(([topic, cnt]) => `<span class="radar-topic-chip">${escHtml(topic)} (${cnt})</span>`).join("")}
              </div>
              <button type="button" class="mini-action" style="width:fit-content;margin-top:2px" onclick="jumpToFcSubject('${escHtml(r.primaryDers)}')">🧠 ${escHtml(r.primaryDers)} Tekrarına Git →</button>
            ` : `<div style="font-size:11.5px;color:var(--muted)">Bu derste bekleyen yanlış kart yok.</div>`}
          </div>
        `).join("")}
      </div>
    </section>
  `;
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
  } else if (state.view === "SIM") {
    renderSim();
  } else if (state.view === "OSYM") {
    renderOsymAndArchive();
  }
}

bootstrap();
