const STORAGE_KEY = "yks_pano_key_v1";
const THEME_KEY = "yks_pano_theme_v2";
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
const BRANCH_KEY = "yks_pano_branch_v1";
const ERROR_TAGS_KEY = "yks_pano_error_tags_v1";
const BRANCH_TARGETS_KEY = "yks_pano_branch_targets_v1";
const STUDY_SESSIONS_STORAGE = "yks_study_sessions_v1";
const STUDY_CURRICULUM_STORAGE = "yks_study_curriculum_v1";
const GH_TOKEN_KEY = "yks_pano_gh_pat_v1";
const CLOUD_META_KEY = "yks_pano_cloud_meta_v1";
let cloudSyncing = false;
let extraSyncTimer = null;
let extraForceFlags = { study: false, cards: false, branch_targets: false };
let editingExamId = null;
let editingBranchId = null;
let lastTimelineSig = "";
let lastSubSig = "";
function resetChartMemo() { lastTimelineSig = ""; lastSubSig = ""; }
function tapHaptic(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (_) {} }
let state = {
  view: "HUB", lastExamView: "ALL", season: "ALL", asc: true, selectedId: null, subSelectedId: null,
  search: "", tableSearch: "", tableFilter: "ALL", tableSortNet: false,
  subTableOpen: false, archiveOpen: false,
  archiveFilter: "ALL", archiveSortNet: false,
  branchFilter: "ALL", branchSelectedId: null, branchListExpanded: false,
  fcSubject: "ALL", fcOnlyPending: true, fcSearch: "", fcIndex: 0, fcRevealed: false, fcOrder: null
};

function isExamView(v) {
  return v === "ALL" || v === "TYT" || v === "AYT" || v === "OSYM";
}

function getTargetLevel(val, target) {
  if (val === null || val === undefined || Number.isNaN(val) || !target || target <= 0) {
    return { key: "neutral", color: "var(--muted)", soft: "var(--surface)", bar: "var(--muted)", label: "—", pct: 0 };
  }
  const ratio = val / target;
  const pct = Math.max(0, Math.round(ratio * 100));
  if (ratio >= 0.90) {
    return { key: "good", color: "var(--lvl-good)", soft: "var(--lvl-good-soft)", bar: "var(--lvl-good)", label: "Hedefe yakın", pct };
  }
  if (ratio >= 0.75) {
    return { key: "mid", color: "var(--lvl-mid)", soft: "var(--lvl-mid-soft)", bar: "var(--lvl-mid-bar)", label: "Orta mesafe", pct };
  }
  return { key: "bad", color: "var(--lvl-bad)", soft: "var(--lvl-bad-soft)", bar: "var(--lvl-bad)", label: "Hedefe uzak", pct };
}

function getOfficialBadgeLabel(d) {
  const txt = `${d?.ad || ""} ${d?.yayin || ""}`;
  if (/msü/i.test(txt)) return "MSÜ";
  if (/kpss/i.test(txt)) return "KPSS";
  if (/dhbt/i.test(txt)) return "DHBT";
  return "YKS";
}

function syncNetworkBadge() {
  const online = navigator.onLine !== false;
  const bar = document.getElementById("offline-bar");
  if (bar) bar.classList.toggle("hidden", online);
  const badge = document.getElementById("build-badge");
  if (badge) {
    const ver = DATA && DATA.app_version ? ` · ${DATA.app_version}` : "";
    const build = DATA && DATA.build_id ? ` · #${DATA.build_id}` : "";
    badge.textContent = (online ? "Durum: Çevrimiçi" : "Durum: Çevrimdışı") + ver + build;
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

window.addEventListener("online", () => {
  syncNetworkBadge();
  if (typeof updateCloudUI === "function") updateCloudUI();
  if (typeof flushPendingToCloud === "function" && isRealOwner() && hasCloudSync() && getPendingSyncCount() > 0) {
    flushPendingToCloud({ silent: true }).catch(() => {});
  }
});
window.addEventListener("offline", () => {
  syncNetworkBadge();
  if (typeof updateCloudUI === "function") updateCloudUI();
});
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
  const mode = savedMode || "light";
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

// AES-256-GCM Encryption & Decryption (Web Crypto API)
function b64ToBytes(b64) {
  const bin = atob(String(b64).replace(/\s+/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToB64(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
function utf8ToB64(str) {
  return bytesToB64(new TextEncoder().encode(str));
}
function b64ToUtf8(b64) {
  return new TextDecoder().decode(b64ToBytes(b64));
}
async function gzipBytes(rawBytes) {
  if (typeof CompressionStream !== "function") return null;
  const cs = new CompressionStream("gzip");
  const writer = cs.writable.getWriter();
  writer.write(rawBytes);
  writer.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}
async function gunzipBytes(gzBytes) {
  if (typeof DecompressionStream !== "function") {
    throw new Error("Bu tarayıcı sıkıştırılmış veriyi (gzip) desteklemiyor.");
  }
  const ds = new DecompressionStream("gzip");
  const writer = ds.writable.getWriter();
  writer.write(gzBytes);
  writer.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}
function idbOpenCrypto() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("no idb")); return; }
    const req = indexedDB.open("yks_pano_crypto_v1", 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("keys")) db.createObjectStore("keys");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("idb open failed"));
  });
}
async function idbGetKey(cacheId) {
  try {
    const db = await idbOpenCrypto();
    return await new Promise((resolve) => {
      const tx = db.transaction("keys", "readonly");
      const req = tx.objectStore("keys").get(cacheId);
      req.onsuccess = () => { db.close(); resolve(req.result || null); };
      req.onerror = () => { db.close(); resolve(null); };
    });
  } catch (_) { return null; }
}
async function idbPutKey(cacheId, key) {
  try {
    const db = await idbOpenCrypto();
    await new Promise((resolve) => {
      const tx = db.transaction("keys", "readwrite");
      tx.objectStore("keys").put(key, cacheId);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    });
  } catch (_) {}
}
async function getPassFingerprint(passphrase) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(passphrase));
  return bytesToB64(new Uint8Array(buf)).slice(0, 16);
}
async function deriveAesKeyCached(passphrase, salt, iterations, usages) {
  const fp = await getPassFingerprint(passphrase);
  const saltB64 = bytesToB64(salt);
  const cacheId = `${saltB64}:${iterations}:${fp}:${usages.join(",")}`;
  const cached = await idbGetKey(cacheId);
  if (cached) return cached;
  const keyMat = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMat,
    { name: "AES-GCM", length: 256 },
    false,
    usages
  );
  await idbPutKey(cacheId, key);
  return key;
}
async function decryptBundle(bundle, passphrase) {
  const salt = b64ToBytes(bundle.salt);
  const iv = b64ToBytes(bundle.iv);
  const ct = b64ToBytes(bundle.ciphertext);
  const iterations = bundle.iterations || 250000;
  const key = await deriveAesKeyCached(passphrase, salt, iterations, ["decrypt"]);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
  const plainBytes = bundle.gz ? await gunzipBytes(new Uint8Array(plainBuf)) : new Uint8Array(plainBuf);
  return JSON.parse(new TextDecoder().decode(plainBytes));
}
async function encryptBundle(payloadObj, passphrase) {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const iterations = 250000;
  const keyMat = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMat,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
  const plainJson = JSON.stringify(payloadObj);
  const rawBytes = enc.encode(plainJson);
  const gz = await gzipBytes(rawBytes);
  const bytesToEnc = gz || rawBytes;
  const ctBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytesToEnc);
  const checkBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ctBuf);
  const checkBytes = gz ? await gunzipBytes(new Uint8Array(checkBuf)) : new Uint8Array(checkBuf);
  const check = JSON.parse(new TextDecoder().decode(checkBytes));
  if (!check || check.role !== payloadObj.role || (check.exams || []).length !== (payloadObj.exams || []).length) {
    throw new Error("Şifreleme doğrulama hatası!");
  }
  const bundle = {
    v: gz ? 2 : 1,
    gz: !!gz,
    role_hint: payloadObj.role,
    build_id: payloadObj.build_id,
    alg: "AES-256-GCM",
    kdf: "PBKDF2-SHA256",
    iterations,
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    ciphertext: bytesToB64(new Uint8Array(ctBuf))
  };
  return { plainJson, bundle };
}

const SHARE_STORAGE_KEY = "yks_pano_share_key_v1";
function isRealOwner() { return !!(DATA && DATA.role !== "share"); }
function isOwner() { return isRealOwner() && !sharePreview; }

function toggleSharePreview(forceVal) {
  if (!isRealOwner()) return;
  sharePreview = (typeof forceVal === "boolean") ? forceVal : !sharePreview;
  if (sharePreview && (state.view === "CARDS" || state.view === "SIM" || state.view === "STUDY" || state.view === "DOCTOR")) state.view = "HUB";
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
  if (typeof updateCloudUI === "function") updateCloudUI();
  requestAnimationFrame(() => syncMobileNavIndicator(true));
}

async function fetchLatestOwnerBundleFromApi() {
  const token = (localStorage.getItem(GH_TOKEN_KEY) || "").trim();
  if (!token || navigator.onLine === false) return null;
  let meta = null;
  try { meta = JSON.parse(localStorage.getItem(CLOUD_META_KEY) || "null"); } catch (_) {}
  if (!meta || !meta.app_repo) return null;
  const branch = meta.branch || "main";
  const url = `https://api.github.com/repos/${meta.app_repo}/contents/data.enc.json?ref=${encodeURIComponent(branch)}&_=${Date.now()}`;
  const res = await fetch(url, {
    headers: { "Authorization": `Bearer ${token}`, "Accept": "application/vnd.github+json" },
    cache: "no-store"
  });
  if (!res.ok) return null;
  const json = await res.json();
  if (!json || !json.content) return null;
  return JSON.parse(b64ToUtf8(json.content));
}

async function tryUnlockFile(filePath, passphrase, storageKey, persist) {
  let bundle = null;
  if (filePath === "./data.enc.json") {
    try { bundle = await fetchLatestOwnerBundleFromApi(); } catch (_) { bundle = null; }
  }
  if (!bundle) {
    const res = await fetch(filePath, { cache: "no-store" });
    if (!res.ok) throw new Error("Veri dosyası okunamadı.");
    bundle = await res.json();
  }
  const decoded = await decryptBundle(bundle, passphrase);
  if (persist && storageKey) localStorage.setItem(storageKey, passphrase);
  DATA = decoded;
  applyDecodedOwnerExtras(decoded);
  baseExams = null;
  baseTargets = null;
  sharePreview = false;
  document.getElementById("lock-screen").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");
  document.getElementById("mobile-nav").classList.remove("hidden");
  const lb = document.getElementById("lock-btn");
  if (lb) lb.classList.remove("hidden");
  bootDashboard();
  if (decoded && decoded.role !== "share" && typeof flushPendingToCloud === "function") {
    if (hasCloudSync() && navigator.onLine !== false && getPendingSyncCount() > 0) {
      setTimeout(() => { flushPendingToCloud({ silent: true }).catch(() => {}); }, 600);
    }
  }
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
  // Check #k=... (Owner), #t=... (Device Cloud Sync Token), or #s=... (Share) magic hash unlock
  let ownerHash = "", shareHash = "", ghHash = "";
  if (location.hash) {
    const params = new URLSearchParams(location.hash.slice(1));
    ownerHash = (params.get("k") || "").trim();
    shareHash = (params.get("s") || "").trim();
    ghHash = (params.get("t") || "").trim();
    if (ownerHash || shareHash || ghHash) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }
  if (ghHash && !shareHash) {
    try { localStorage.setItem(GH_TOKEN_KEY, ghHash); } catch (_) {}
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

async function saveTargets() {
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
  resetChartMemo();
  render();
  if (hasCloudSync() && navigator.onLine !== false) {
    if (st) st.textContent = "☁️ Hedefler sisteme işleniyor...";
    try {
      await pushCloudMutation(remote => {
        remote.targets = { TYT: DATA.targets.TYT, AYT: DATA.targets.AYT };
        return { shareChanged: true, vaultTargets: { TYT: DATA.targets.TYT, AYT: DATA.targets.AYT } };
      }, `pwa: hedefler güncellendi (TYT ${DATA.targets.TYT} · AYT ${DATA.targets.AYT})`);
      localStorage.removeItem(TARGETS_KEY);
      if (st) st.textContent = `☁️ Hedefler tüm cihazlara işlendi (TYT ${fmtNum(DATA.targets.TYT)} · AYT ${fmtNum(DATA.targets.AYT)})`;
      setTimeout(closeTargetModal, 900);
      return;
    } catch (_) {}
  }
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
  resetChartMemo();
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
    if (nearest !== hoveredBtn) tapHaptic(5);
    btns.forEach(b => b.classList.toggle("drag-hover", b === nearest));
    return nearest;
  };

  let activePointerId = null;

  nav.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    hoveredBtn = null;
    activePointerId = e.pointerId;
  });

  nav.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    if (!moved && Math.abs(e.clientX - startX) > 6) {
      moved = true;
      if (activePointerId !== null) {
        try { nav.setPointerCapture(activePointerId); } catch (_) {}
      }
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

// Universal Apple Liquid Glass sliding pill + drag-to-scrub for .desktop-nav, .seg-group, and single-select .chip-row
const slideBoundSet = new WeakSet();
const slidePrevRectMap = new WeakMap();
let slideObserverReady = false;
let slideRaf = 0;

function getSlideButtons(el) {
  if (el.matches(".desktop-nav")) return [...el.querySelectorAll(":scope > .nav-pill")].filter(b => !b.classList.contains("hidden") && b.offsetWidth > 0);
  if (el.matches(".seg-group")) return [...el.querySelectorAll(":scope > .seg-btn")].filter(b => !b.classList.contains("hidden") && b.offsetWidth > 0);
  if (el.matches(".chip-row")) return [...el.querySelectorAll(":scope > .chip-btn")].filter(b => !b.classList.contains("hidden") && b.offsetWidth > 0);
  return [];
}

function positionSlidePill(el, ind, targetBtn, instant) {
  const w = targetBtn.offsetWidth;
  const x = targetBtn.offsetLeft;
  if (instant) {
    const prev = ind.style.transition;
    ind.style.transition = "none";
    ind.style.width = `${w}px`;
    ind.style.transform = `translate3d(${x}px, 0, 0)`;
    ind.offsetHeight;
    ind.style.transition = prev || "";
  } else {
    ind.style.width = `${w}px`;
    ind.style.transform = `translate3d(${x}px, 0, 0)`;
  }
  slidePrevRectMap.set(el, { w, x });
}

function syncSlidingGroup(el, forceInstant, forceSnap) {
  if (!el || el.offsetWidth === 0) return;
  if (el.dataset.dragging === "1" || el.classList.contains("dragging")) return;
  const btns = getSlideButtons(el);
  if (btns.length < 2) return;
  if (el.id === "q-error-tags" || el.id === "q-brans-seri-chips" || el.id === "subtable-chips") return;
  const actives = btns.filter(b => b.dataset.active === "true");
  if (actives.length !== 1) return;

  const active = actives[0];
  let ind = el.querySelector(":scope > .slide-pill");
  const isNew = !ind;
  if (isNew) {
    ind = document.createElement("span");
    ind.className = "slide-pill";
    ind.setAttribute("aria-hidden", "true");
    el.insertBefore(ind, el.firstChild);
    el.classList.add("is-sliding");
  }

  const isCompactSeg = el.matches(".desktop-nav") || el.matches(".seg-group");
  const overflows = !isCompactSeg && el.scrollWidth > el.clientWidth + 4;
  const canDrag = isCompactSeg || !overflows;
  if (el.classList.contains("can-drag") !== canDrag) {
    el.classList.toggle("can-drag", canDrag);
  }

  ind.style.opacity = "1";
  const prev = slidePrevRectMap.get(el);
  const changed = !prev || Math.abs(prev.x - active.offsetLeft) > 0.5 || Math.abs(prev.w - active.offsetWidth) > 0.5;
  if (isNew || forceInstant || forceSnap || changed) {
    const instant = Boolean(forceInstant || isNew || (!prev && !forceSnap));
    positionSlidePill(el, ind, active, instant);
    if (overflows && !isNew && prev && Math.abs(prev.x - active.offsetLeft) > 0.5) {
      try { active.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" }); } catch (_) {}
    }
  }

  if (!slideBoundSet.has(el)) {
    slideBoundSet.add(el);
    bindSlidingDrag(el);
  }
}

function bindSlidingDrag(el) {
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startBtn = null;
  let hoveredBtn = null;
  let suppressClickUntil = 0;
  let isProgrammaticClick = false;
  let pointerId = null;

  const pickByClientX = (clientX) => {
    const ind = el.querySelector(":scope > .slide-pill");
    const btns = getSlideButtons(el);
    if (!ind || !btns.length) return null;
    const rect = el.getBoundingClientRect();
    const relX = clientX - rect.left + el.scrollLeft;

    let nearest = btns[0], bestDist = Infinity;
    for (const b of btns) {
      const center = b.offsetLeft + b.offsetWidth / 2;
      const d = Math.abs(relX - center);
      if (d < bestDist) { bestDist = d; nearest = b; }
    }
    const minLeft = btns[0].offsetLeft;
    const maxRight = btns[btns.length - 1].offsetLeft + btns[btns.length - 1].offsetWidth;
    const targetW = nearest.offsetWidth;
    const clampedX = Math.max(minLeft, Math.min(maxRight - targetW, relX - targetW / 2));
    ind.style.width = `${targetW}px`;
    ind.style.transform = `translate3d(${clampedX}px, 0, 0)`;
    slidePrevRectMap.set(el, { w: targetW, x: clampedX });

    if (nearest !== hoveredBtn) {
      tapHaptic(5);
      btns.forEach(b => b.classList.toggle("drag-hover", b === nearest));
    }
    return nearest;
  };

  const onWindowMove = (e) => {
    if (!dragging) return;
    if (pointerId !== null && e.pointerId !== undefined && e.pointerId !== pointerId) return;
    if (!moved && Math.abs(e.clientX - startX) > 4) {
      moved = true;
      el.dataset.dragging = "1";
      el.classList.add("dragging");
    }
    if (moved) {
      if (e.cancelable) e.preventDefault();
      hoveredBtn = pickByClientX(e.clientX);
    }
  };

  const onWindowEnd = (e) => {
    if (!dragging) return;
    if (pointerId !== null && e.pointerId !== undefined && e.pointerId !== pointerId) return;
    dragging = false;
    window.removeEventListener("pointermove", onWindowMove);
    window.removeEventListener("pointerup", onWindowEnd);
    window.removeEventListener("pointercancel", onWindowEnd);

    const wasMoved = moved;
    const endX = (typeof e.clientX === "number" && e.clientX !== 0) ? e.clientX : null;
    const target = wasMoved ? (endX !== null ? (pickByClientX(endX) || hoveredBtn) : hoveredBtn) : null;
    const prevStart = startBtn;

    delete el.dataset.dragging;
    el.classList.remove("dragging");
    const btns = getSlideButtons(el);
    btns.forEach(b => b.classList.remove("drag-hover"));
    moved = false;
    hoveredBtn = null;
    startBtn = null;
    pointerId = null;

    if (wasMoved) {
      if (target && target !== prevStart) {
        isProgrammaticClick = true;
        try {
          target.click();
        } finally {
          isProgrammaticClick = false;
        }
      }
      suppressClickUntil = Date.now() + 320;
      syncSlidingGroup(el, false, true);
      requestAnimationFrame(() => syncSlidingGroup(el, false, true));
    }
  };

  el.addEventListener("pointerdown", (e) => {
    if (!el.classList.contains("can-drag")) return;
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    pointerId = e.pointerId;
    hoveredBtn = null;
    startBtn = getSlideButtons(el).find(b => b.dataset.active === "true") || null;
    window.addEventListener("pointermove", onWindowMove, { passive: false });
    window.addEventListener("pointerup", onWindowEnd);
    window.addEventListener("pointercancel", onWindowEnd);
  });

  // iOS Safari WebKit guard: prevent page scroll / back-swipe from stealing horizontal pill drag
  el.addEventListener("touchmove", (e) => {
    if (!dragging || !el.classList.contains("can-drag")) return;
    const t = e.touches && e.touches[0];
    if (t && (moved || Math.abs(t.clientX - startX) > 4)) {
      if (e.cancelable) e.preventDefault();
    }
  }, { passive: false });

  el.addEventListener("click", (e) => {
    if (!isProgrammaticClick && Date.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}

function syncAllSlidingIndicators(forceInstant) {
  document.querySelectorAll(".desktop-nav, .seg-group, .chip-row").forEach(el => {
    syncSlidingGroup(el, forceInstant, false);
  });
}

function scheduleSlidingSync(forceInstant) {
  if (slideRaf) return;
  slideRaf = requestAnimationFrame(() => {
    slideRaf = 0;
    syncAllSlidingIndicators(forceInstant);
  });
}

function initUniversalSlidingControls() {
  if (slideObserverReady) return;
  slideObserverReady = true;
  const obs = new MutationObserver((mutations) => {
    let relevant = false;
    for (const m of mutations) {
      if (m.type === "attributes" && m.attributeName === "class") {
        const t = m.target;
        if (t && t.classList && (t.classList.contains("dragging") || t.classList.contains("drag-hover") || t.dataset?.dragging === "1")) continue;
        if (t && (t.matches?.(".seg-btn,.nav-pill,.chip-btn,.desktop-nav,.seg-group,.chip-row") && !t.classList.contains("hidden"))) {
          continue;
        }
      }
      relevant = true;
      break;
    }
    if (relevant) scheduleSlidingSync(false);
  });
  obs.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-active", "class"]
  });
  window.addEventListener("resize", () => scheduleSlidingSync(true));
  scheduleSlidingSync(true);
}

function bootDashboard() {
  resetChartMemo();
  if (isRealOwner()) {
    mergeDraftsIntoData();
    applySavedTargets();
  }
  syncNetworkBadge();
  applyRoleUI();
  initDraggableMobileNav();
  initUniversalSlidingControls();
  initChartTapFullscreen();

  const dExams = document.getElementById("dtab-exams");
  if (dExams) dExams.textContent = `Denemeler (${DATA.exams.length})`;
  const cardCount = (DATA.flashcards || []).length;
  const dCards = document.getElementById("dtab-cards");
  if (dCards) dCards.textContent = cardCount ? `Tekrar (${cardCount})` : "Tekrar";
  const docCount = (DATA.doctor_reports || []).length;
  const dDoc = document.getElementById("dtab-doctor");
  if (dDoc) dDoc.textContent = docCount ? `Doktor (${docCount})` : "Doktor";
  document.getElementById("footer-updated").textContent = `Güncelleme: ${DATA.updated_at} · ${DATA.exams.length} kayıt`;
  render();
  requestAnimationFrame(() => {
    syncMobileNavIndicator(true);
    syncAllSlidingIndicators(true);
  });
}

function updateExamsFilterBar(v) {
  document.querySelectorAll("#exam-filter-pills [data-exf]").forEach(el => {
    el.dataset.active = String(el.dataset.exf === v);
  });
  const hint = document.getElementById("exams-filter-count");
  if (!hint || !DATA) return;
  if (v === "ALL") hint.textContent = `${DATA.exams.length} deneme · tüm kayıtlar`;
  else if (v === "TYT") hint.textContent = `${DATA.exams.filter(e => e.tur === "TYT").length} TYT / MSÜ`;
  else if (v === "AYT") hint.textContent = `${DATA.exams.filter(e => e.tur === "AYT").length} AYT Sayısal`;
  else if (v === "OSYM") {
    const yksN = (DATA.osym_official || []).filter(o => o.group === "YKS").length;
    const kpssN = isOwner() ? (DATA.osym_official || []).filter(o => o.group === "KPSS_DHBT").length : 0;
    hint.textContent = kpssN ? `${yksN} YKS/MSÜ · ${kpssN} KPSS/DHBT` : `${yksN} Resmî YKS/MSÜ`;
  }
}

function setExamFilter(f) {
  if (!isExamView(f)) f = "ALL";
  state.archiveFilter = f === "OSYM" ? "OSYM" : "ALL";
  setView(f);
}

function setView(v) {
  if (v === "EXAMS") v = state.lastExamView || "ALL";
  if ((v === "CARDS" || v === "SIM" || v === "STUDY" || v === "DOCTOR") && !isOwner()) v = "HUB";
  const prevView = state.view;
  const changed = prevView !== v;
  const stayingInExams = isExamView(prevView) && isExamView(v);
  state.view = v;
  if (isExamView(v)) state.lastExamView = v;
  state.selectedId = null;
  state.subSelectedId = null;
  state.branchFilter = "ALL";
  if (changed) tapHaptic(8);
  document.querySelectorAll("[data-view]").forEach(el => {
    const isAct = el.dataset.view === v || (el.dataset.view === "EXAMS" && isExamView(v));
    el.dataset.active = String(isAct);
  });

  const vHub = document.getElementById("view-hub");
  const vExams = document.getElementById("view-exams");
  const vCharts = document.getElementById("view-charts");
  const vOsym = document.getElementById("view-osym");
  const vCards = document.getElementById("view-cards");
  const vSim = document.getElementById("view-sim");
  const vStudy = document.getElementById("view-study");
  const vDoctor = document.getElementById("view-doctor");

  const topActive = v === "HUB" ? vHub : (isExamView(v) ? vExams : (v === "CARDS" ? vCards : (v === "STUDY" ? vStudy : (v === "DOCTOR" ? vDoctor : vSim))));
  [vHub, vExams, vCards, vSim, vStudy, vDoctor].forEach(el => {
    if (!el) return;
    el.classList.toggle("hidden", el !== topActive);
    if (!stayingInExams || el !== vExams) el.classList.remove("view-enter");
  });

  if (isExamView(v)) {
    const showCharts = (v === "TYT" || v === "AYT");
    if (vCharts) vCharts.classList.toggle("hidden", !showCharts);
    if (vOsym) vOsym.classList.toggle("hidden", showCharts);
    updateExamsFilterBar(v);
  }

  if (topActive && !stayingInExams) {
    void topActive.offsetWidth;
    topActive.classList.add("view-enter");
  }
  render();
  requestAnimationFrame(() => {
    syncMobileNavIndicator(false);
    syncAllSlidingIndicators(false);
  });
  if (!stayingInExams) window.scrollTo({ top: 0, behavior: "smooth" });
}

function setSeason(s) {
  state.season = s;
  state.selectedId = null;
  state.subSelectedId = null;
  document.querySelectorAll("[data-season]").forEach(el => {
    el.dataset.active = String(el.dataset.season === s);
  });
  render();
  requestAnimationFrame(() => syncAllSlidingIndicators(false));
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

// All Arabic texts verified verbatim against api.alquran.cloud (quran-simple / Tanzil) and Sahih hadith collections (Bukhari, Muslim, Tirmidhi, Abu Dawud, Ibn Majah)
const SAHIH_MOTIVATION = [
  // 1. İlim & Gayret
  { cat: "İlim", type: "Ayet-i Kerîme", ar: "رَبِّ زِدْنِي عِلْمًا", text: "«Rabbim! İlmimi artır.»", source: "Kur'an-ı Kerim · Tâhâ, 20/114" },
  { cat: "İlim", type: "Ayet-i Kerîme", ar: "قُلْ هَلْ يَسْتَوِي الَّذِينَ يَعْلَمُونَ وَالَّذِينَ لَا يَعْلَمُونَ ۗ إِنَّمَا يَتَذَكَّرُ أُولُو الْأَلْبَابِ", text: "«De ki: Hiç bilenlerle bilmeyenler bir olur mu? Ancak akıl sahipleri öğüt alır.»", source: "Kur'an-ı Kerim · Zümer, 39/9" },
  { cat: "İlim", type: "Ayet-i Kerîme", ar: "وَأَنْ لَيْسَ لِلْإِنْسَانِ إِلَّا مَا سَعَىٰ ۝ وَأَنَّ سَعْيَهُ سَوْفَ يُرَىٰ", text: "«Bilsin ki insan için kendi çalışmasından başka bir şey yoktur. Ve çalışması da ileride görülecektir.»", source: "Kur'an-ı Kerim · Necm, 53/39–40" },
  { cat: "İlim", type: "Sahih Hadis", ar: "مَنْ سَلَكَ طَرِيقًا يَلْتَمِسُ فِيهِ عِلْمًا سَهَّلَ اللَّهُ لَهُ بِهِ طَرِيقًا إِلَى الْجَنَّةِ", text: "«Kim ilim elde etmek için bir yola girerse, Allah ona cennete giden yolu kolaylaştırır.»", source: "Sahîh-i Müslim, Zikir 38 (2699)" },
  { cat: "İlim", type: "Sahih Hadis", ar: "اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلاً مُتَقَبَّلاً", text: "«Allah'ım! Senden faydalı ilim, temiz rızık ve kabul olunmuş amel isterim.»", source: "İbn Mâce, İkâmet 32 (925 · Sahih)" },
  { cat: "İlim", type: "Sahih Hadis", ar: "مَنْ يُرِدِ اللَّهُ بِهِ خَيْرًا يُفَقِّهْهُ فِي الدِّينِ", text: "«Allah kimin hakkında hayır dilerse ona dinde derin anlayış (fıkıh) verir.»", source: "Sahîh-i Buhârî, İlim 10 (71) · Müslim, İmâre 175" },
  { cat: "İlim", type: "Ayet-i Kerîme", ar: "يَرْفَعِ اللَّهُ الَّذِينَ آمَنُوا مِنْكُمْ وَالَّذِينَ أُوتُوا الْعِلْمَ دَرَجَاتٍ", text: "«Allah, içinizden iman edenlerin ve kendilerine ilim verilenlerin derecelerini yükseltir.»", source: "Kur'an-ı Kerim · Mücâdele, 58/11" },
  { cat: "İlim", type: "Sahih Hadis", ar: "اللَّهُمَّ انْفَعْنِي بِمَا عَلَّمْتَنِي وَعَلِّمْنِي مَا يَنْفَعُنِي وَزِدْنِي عِلْمًا", text: "«Allah'ım! Bana öğrettiklerinle beni faydalandır, bana fayda verecek ilmi öğret ve ilmimi artır.»", source: "Tirmizî, Deavât 128 (3599 · Sahih)" },

  // 2. Aile, Anne-Baba & Evlat Duaları
  { cat: "Aile & Dua", type: "Ayet-i Kerîme", ar: "رَبَّنَا هَبْ لَنَا مِنْ أَزْوَاجِنَا وَذُرِّيَّاتِنَا قُرَّةَ أَعْيُنٍ وَاجْعَلْنَا لِلْمُتَّقِينَ إِمَامًا", text: "«Rabbimiz! Bize eşlerimizden ve nesillerimizden göz aydınlığı lütfet; bizi takvâ sahiplerine önder eyle.»", source: "Kur'an-ı Kerim · Furkân, 25/74" },
  { cat: "Aile & Dua", type: "Ayet-i Kerîme", ar: "رَبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا", text: "«Rabbim! Küçüklüğümde beni merhametle yetiştirdikleri gibi, sen de anne ve babama merhamet et.»", source: "Kur'an-ı Kerim · İsrâ, 17/24" },
  { cat: "Aile & Dua", type: "Ayet-i Kerîme", ar: "رَبِّ اجْعَلْنِي مُقِيمَ الصَّلَاةِ وَمِنْ ذُرِّيَّتِي ۚ رَبَّنَا وَتَقَبَّلْ دُعَاءِ ۝ رَبَّنَا اغْفِرْ لِي وَلِوَالِدَيَّ وَلِلْمُؤْمِنِينَ يَوْمَ يَقُومُ الْحِسَابُ", text: "«Rabbim! Beni ve soyumdan gelecekleri namazı dosdoğru kılanlardan eyle. Rabbimiz, duamı kabul buyur! Rabbimiz, hesap günü beni, anne-babamı ve tüm müminleri bağışla.»", source: "Kur'an-ı Kerim · İbrâhim, 14/40–41" },
  { cat: "Aile & Dua", type: "Ayet-i Kerîme", ar: "رَبِّ أَوْزِعْنِي أَنْ أَشْكُرَ نِعْمَتَكَ الَّتِي أَنْعَمْتَ عَلَيَّ وَعَلَىٰ وَالِدَيَّ وَأَنْ أَعْمَلَ صَالِحًا تَرْضَاهُ وَأَصْلِحْ لِي فِي ذُرِّيَّتِي", text: "«Rabbim! Bana ve anne-babama verdiğin nimete şükretmemi, hoşnut olacağın salih amel işlememi nasip et; soyumu da benim için ıslah eyle.»", source: "Kur'an-ı Kerim · Ahkâf, 46/15" },
  { cat: "Aile & Dua", type: "Ayet-i Kerîme", ar: "رَبِّ هَبْ لِي مِنْ لَدُنْكَ ذُرِّيَّةً طَيِّبَةً ۖ إِنَّكَ سَمِيعُ الدُّعَاءِ", text: "«Rabbim! Bana katından temiz bir nesil bağışla. Şüphesiz sen duayı hakkıyla işitensin.»", source: "Kur'an-ı Kerim · Âl-i İmrân, 3/38" },
  { cat: "Aile & Dua", type: "Sahih Hadis", ar: "إِذَا مَاتَ الإِنْسَانُ انْقَطَعَ عَنْهُ عَمَلُهُ إِلاَّ مِنْ ثَلاَثَةٍ إِلاَّ مِنْ صَدَقَةٍ جَارِيَةٍ أَوْ عِلْمٍ يُنْتَفَعُ بِهِ أَوْ وَلَدٍ صَالِحٍ يَدْعُو لَهُ", text: "«İnsan öldüğünde üç şey dışında amel defteri kapanır: kesintisiz sadaka (sadaka-i câriye), kendisinden faydalanılan ilim ve kendisine dua eden salih evlat.»", source: "Sahîh-i Müslim, Vasiyyet 14 (1631)" },
  { cat: "Aile & Dua", type: "Sahih Hadis", ar: "خَيْرُكُمْ خَيْرُكُمْ لأَهْلِهِ", text: "«Sizin en hayırlınız, ailesine karşı en hayırlı olanınızdır.»", source: "Tirmizî, Menâkıb 63 (3895 · Sahih)" },

  // 3. Şifa Niyeti & İnsanlığa Fayda (Tıp)
  { cat: "Şifa & Fayda", type: "Ayet-i Kerîme", ar: "وَمَنْ أَحْيَاهَا فَكَأَنَّمَا أَحْيَا النَّاسَ جَمِيعًا", text: "«Kim bir canı kurtarırsa, bütün insanları kurtarmış gibi olur.»", source: "Kur'an-ı Kerim · Mâide, 5/32" },
  { cat: "Şifa & Fayda", type: "Ayet-i Kerîme", ar: "وَإِذَا مَرِضْتُ فَهُوَ يَشْفِينِ", text: "«Hastalandığım zaman bana şifa veren O'dur.»", source: "Kur'an-ı Kerim · Şuarâ, 26/80" },
  { cat: "Şifa & Fayda", type: "Sahih Hadis", ar: "مَا أَنْزَلَ اللَّهُ دَاءً إِلاَّ أَنْزَلَ لَهُ شِفَاءً", text: "«Allah indirdiği her derdin mutlaka devasını da indirmiştir.»", source: "Sahîh-i Buhârî, Tıb 1 (5678)" },
  { cat: "Şifa & Fayda", type: "Sahih Hadis", ar: "مَنْ نَفَّسَ عَنْ مُؤْمِنٍ كُرْبَةً مِنْ كُرَبِ الدُّنْيَا نَفَّسَ اللَّهُ عَنْهُ كُرْبَةً مِنْ كُرَبِ يَوْمِ الْقِيَامَةِ ... وَاللَّهُ فِي عَوْنِ الْعَبْدِ مَا كَانَ الْعَبْدُ فِي عَوْنِ أَخِيهِ", text: "«Kim bir müminin dünya sıkıntılarından birini giderirse, Allah da onun kıyamet günü sıkıntılarından birini giderir. Kul kardeşinin yardımında olduğu sürece Allah da o kulun yardımcısıdır.»", source: "Sahîh-i Müslim, Zikir 38 (2699)" },
  { cat: "Şifa & Fayda", type: "Sahih Hadis", ar: "الرَّاحِمُونَ يَرْحَمُهُمُ الرَّحْمَنُ ارْحَمُوا مَنْ فِي الأَرْضِ يَرْحَمْكُمْ مَنْ فِي السَّمَاءِ", text: "«Merhamet edenlere Rahmân da merhamet eder. Siz yeryüzündekilere merhamet edin ki göktekiler de size merhamet etsin.»", source: "Tirmizî, Birr 16 (1924) · Ebû Dâvûd, Edeb 58 (Sahih)" },
  { cat: "Şifa & Fayda", type: "Sahih Hadis", ar: "أَذْهِبِ الْبَاسَ رَبَّ النَّاسِ، اشْفِ وَأَنْتَ الشَّافِي لاَ شِفَاءَ إِلاَّ شِفَاؤُكَ، شِفَاءً لاَ يُغَادِرُ سَقَمًا", text: "«Ey insanların Rabbi! Sıkıntıyı gider, şifa ver; şifa veren ancak sensin. Senin şifandan başka şifa yoktur; geride hiçbir hastalık bırakmayan bir şifa ihsan eyle.»", source: "Sahîh-i Buhârî, Merdâ 20 (5675) · Müslim, Selâm 46 (2191)" },
  { cat: "Şifa & Fayda", type: "Ayet-i Kerîme", ar: "وَنُنَزِّلُ مِنَ الْقُرْآنِ مَا هُوَ شِفَاءٌ وَرَحْمَةٌ لِلْمُؤْمِنِينَ", text: "«Biz Kur'an'dan, iman edenler için şifa ve rahmet olan şeyler indiriyoruz.»", source: "Kur'an-ı Kerim · İsrâ, 17/82" },

  // 4. Sabır, Tevekkül & Sekînet
  { cat: "Sabır", type: "Ayet-i Kerîme", ar: "فَإِنَّ مَعَ الْعُسْرِ يُسْرًا ۝ إِنَّ مَعَ الْعُسْرِ يُسْرًا", text: "«Şüphesiz zorlukla beraber bir kolaylık vardır. Gerçekten zorlukla beraber bir kolaylık vardır.»", source: "Kur'an-ı Kerim · İnşirâh, 94/5–6" },
  { cat: "Sabır", type: "Ayet-i Kerîme", ar: "لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا", text: "«Allah hiçbir kimseyi gücünün yetmeyeceği bir şeyle yükümlü tutmaz.»", source: "Kur'an-ı Kerim · Bakara, 2/286" },
  { cat: "Sabır", type: "Ayet-i Kerîme", ar: "أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ", text: "«Bilesiniz ki kalpler ancak Allah'ı anmakla huzur bulur.»", source: "Kur'an-ı Kerim · Ra'd, 13/28" },
  { cat: "Sabır", type: "Ayet-i Kerîme", ar: "وَمَنْ يَتَوَكَّلْ عَلَى اللَّهِ فَهُوَ حَسْبُهُ", text: "«Kim Allah'a tevekkül ederse, O kendisine yeter.»", source: "Kur'an-ı Kerim · Talâk, 65/3" },
  { cat: "Sabır", type: "Ayet-i Kerîme", ar: "فَإِذَا عَزَمْتَ فَتَوَكَّلْ عَلَى اللَّهِ ۚ إِنَّ اللَّهَ يُحِبُّ الْمُتَوَكِّلِينَ", text: "«Bir işe karar verdiğin zaman artık Allah'a dayanıp güven; çünkü Allah kendisine tevekkül edenleri sever.»", source: "Kur'an-ı Kerim · Âl-i İmrân, 3/159" },
  { cat: "Sabır", type: "Ayet-i Kerîme", ar: "يَا أَيُّهَا الَّذِينَ آمَنُوا اسْتَعِينُوا بِالصَّبْرِ وَالصَّلَاةِ ۚ إِنَّ اللَّهَ مَعَ الصَّابِرِينَ", text: "«Ey iman edenler! Sabır ve namazla yardım dileyin. Şüphesiz Allah sabredenlerle beraberdir.»", source: "Kur'an-ı Kerim · Bakara, 2/153" },
  { cat: "Sabır", type: "Sahih Hadis", ar: "عَجَبًا لأَمْرِ الْمُؤْمِنِ إِنَّ أَمْرَهُ كُلَّهُ خَيْرٌ وَلَيْسَ ذَاكَ لأَحَدٍ إِلاَّ لِلْمُؤْمِنِ إِنْ أَصَابَتْهُ سَرَّاءُ شَكَرَ فَكَانَ خَيْرًا لَهُ وَإِنْ أَصَابَتْهُ ضَرَّاءُ صَبَرَ فَكَانَ خَيْرًا لَهُ", text: "«Müminin hâli ne hoştur! Her işi kendisi için hayırdır: Bolluğa kavuşursa şükreder hayır olur, darlığa düşerse sabreder yine hayır olur.»", source: "Sahîh-i Müslim, Zühd 64 (2999)" },
  { cat: "Sabır", type: "Sahih Hadis", ar: "احْرِصْ عَلَى مَا يَنْفَعُكَ وَاسْتَعِنْ بِاللَّهِ وَلاَ تَعْجِزْ", text: "«Sana fayda verecek şeye gayret göster, Allah'tan yardım dile ve acizliğe düşme.»", source: "Sahîh-i Müslim, Kader 34 (2664)" },

  // 5. Vakit Bereketi & İstikrar
  { cat: "Vakit", type: "Sahih Hadis", ar: "أَحَبُّ الأَعْمَالِ إِلَى اللَّهِ تَعَالَى أَدْوَمُهَا وَإِنْ قَلَّ", text: "«Allah'a en sevimli amel, az da olsa devamlı yapılandır.»", source: "Sahîh-i Buhârî, Rikâk 18 (6464) · Müslim, Müsâfirîn 218 (783)" },
  { cat: "Vakit", type: "Sahih Hadis", ar: "نِعْمَتَانِ مَغْبُونٌ فِيهِمَا كَثِيرٌ مِنَ النَّاسِ، الصِّحَّةُ وَالْفَرَاغُ", text: "«İki nimet vardır ki insanların çoğu bunlar hususunda aldanmıştır: sağlık ve boş vakit.»", source: "Sahîh-i Buhârî, Rikâk 1 (6412)" },
  { cat: "Vakit", type: "Sahih Hadis", ar: "إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى", text: "«Ameller ancak niyetlere göredir; herkese niyet ettiği şeyin karşılığı vardır.»", source: "Sahîh-i Buhârî, Bed'ü'l-Vahy 1 (1) · Müslim, İmâre 155" },
  { cat: "Vakit", type: "Ayet-i Kerîme", ar: "وَالَّذِينَ جَاهَدُوا فِينَا لَنَهْدِيَنَّهُمْ سُبُلَنَا", text: "«Bizim uğrumuzda cihad (gayret) edenlere gelince, elbette onlara yollarımızı gösteririz.»", source: "Kur'an-ı Kerim · Ankebût, 29/69" },
  { cat: "Vakit", type: "Ayet-i Kerîme", ar: "رَبِّ أَدْخِلْنِي مُدْخَلَ صِدْقٍ وَأَخْرِجْنِي مُخْرَجَ صِدْقٍ وَاجْعَلْ لِي مِنْ لَدُنْكَ سُلْطَانًا نَصِيرًا", text: "«Rabbim! Gireceğim yere doğrulukla girmemi, çıkacağım yerden doğrulukla çıkmamı sağla ve bana katından yardımcı bir güç ver.»", source: "Kur'an-ı Kerim · İsrâ, 17/80" },
  { cat: "Vakit", type: "Ayet-i Kerîme", ar: "وَالْعَصْرِ ۝ إِنَّ الْإِنْسَانَ لَفِي خُسْرٍ ۝ إِلَّا الَّذِينَ آمَنُوا وَعَمِلُوا الصَّالِحَاتِ وَتَوَاصَوْا بِالْحَقِّ وَتَوَاصَوْا بِالصَّبْرِ", text: "«Asra yemin olsun ki insan gerçekten ziyandadır. Ancak iman edip salih amel işleyenler, birbirlerine hakkı ve sabrı tavsiye edenler müstesna.»", source: "Kur'an-ı Kerim · Asr, 103/1–3" }
];

function getTytCountdownData() {
  const now = new Date();
  const diffMs = TYT_2027_TARGET.getTime() - now.getTime();
  const totalSpan = TYT_2027_TARGET.getTime() - TYT_SEASON_START.getTime();
  const elapsed = Math.max(0, Math.min(totalSpan, now.getTime() - TYT_SEASON_START.getTime()));
  const pct = Math.max(0, Math.min(100, Math.round((elapsed / totalSpan) * 100)));
  if (diffMs <= 0) {
    return { done: true, days: 0, pct: 100 };
  }
  const days = Math.ceil(diffMs / 86400000);
  return { done: false, days, pct };
}

function renderCompactSummaryCardHtml(tytAvg26, aytAvg26) {
  const cd = getTytCountdownData();
  const tytTgt = DATA.targets.TYT;
  const aytTgt = DATA.targets.AYT;
  const tytGap = tytAvg26 !== null ? (tytTgt - tytAvg26) : null;
  const aytGap = aytAvg26 !== null ? (aytTgt - aytAvg26) : null;
  const tytLvl = getTargetLevel(tytAvg26, tytTgt);
  const aytLvl = getTargetLevel(aytAvg26, aytTgt);
  const fmtGap = (g) => {
    if (g === null) return "—";
    if (g <= 0) return `Hedef +${fmtNum(Math.abs(g))}`;
    return `Hedefe -${fmtNum(g)}`;
  };
  return `
    <section class="compact-summary-card" id="compact-summary-card">
      <div class="cs-grid">
        <div class="cs-cell cs-days">
          <div class="cs-label">⏳ 2027 YKS'ye Kalan</div>
          <div class="cs-val-row num">
            <span class="cs-big" id="cd-days">${cd.done ? "Bugün!" : cd.days}</span>
            ${cd.done ? "" : `<span class="cs-unit">gün</span>`}
          </div>
          <div class="cs-sub num">19 Haz 2027 · Sezon %${cd.pct}</div>
          <div class="prog-track" style="height:5px;margin-top:6px"><div class="prog-fill" style="width:${cd.pct}%;background:var(--gold)"></div></div>
        </div>

        <button type="button" class="cs-cell cs-metric" onclick="setExamFilter('TYT')">
          <div class="cs-label">TYT Ortalaması</div>
          <div class="cs-val-row num">
            <span class="cs-big" style="color:${tytLvl.color}">${fmtNum(tytAvg26)}</span>
            <span class="cs-unit">/ ${fmtNum(tytTgt)}</span>
          </div>
          <span class="cs-gap-pill num" style="background:${tytLvl.soft};color:${tytLvl.color}">${fmtGap(tytGap)} net</span>
        </button>

        <button type="button" class="cs-cell cs-metric" onclick="setExamFilter('AYT')">
          <div class="cs-label">AYT Ortalaması</div>
          <div class="cs-val-row num">
            <span class="cs-big" style="color:${aytLvl.color}">${fmtNum(aytAvg26)}</span>
            <span class="cs-unit">/ ${fmtNum(aytTgt)}</span>
          </div>
          <span class="cs-gap-pill num" style="background:${aytLvl.soft};color:${aytLvl.color}">${fmtGap(aytGap)} net</span>
        </button>
      </div>
      <div class="cs-foot">
        <span class="leg-item"><span class="dot" style="background:var(--lvl-good)"></span>Yakın (≥%90)</span>
        <span class="leg-item"><span class="dot" style="background:var(--lvl-mid-bar)"></span>Orta (%75–89)</span>
        <span class="leg-item"><span class="dot" style="background:var(--lvl-bad)"></span>Uzak (&lt;%75)</span>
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
          <span class="tag gold">🌿 ${escHtml(item.cat)}</span>
          <span class="tag">${escHtml(item.type)}</span>
        </div>
        <button type="button" class="mini-action" onclick="nextSpiritCard()">↻ Başka Gör</button>
      </div>
      ${item.ar ? `
        <div class="spirit-ar-frame">
          <div class="spirit-ar-ornament" aria-hidden="true">✦</div>
          <div class="spirit-ar" dir="rtl" lang="ar">${escHtml(item.ar)}</div>
          <div class="spirit-ar-ornament" aria-hidden="true">✦</div>
        </div>
      ` : ""}
      <div class="spirit-quote serif">${escHtml(item.text)}</div>
      <div class="spirit-foot">
        <span class="spirit-source">📖 ${escHtml(item.source)}</span>
        <div class="chip-row">
          ${cats.map(c => `<button type="button" class="chip-btn" style="padding:3px 9px;font-size:11px" data-active="${spiritCat===c}" onclick="setSpiritCat('${c}')">${c === "ALL" ? "Tümü" : c}</button>`).join("")}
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

function renderRecent3SummaryHtml(tytAll, aytAll, owner) {
  const errMap = owner ? loadErrorTagsMap() : {};
  const makeBox = (tur, list) => {
    const last3 = list.slice(-3);
    if (!last3.length) return "";
    const latest = last3[last3.length - 1];
    const prev = last3.length >= 2 ? last3[last3.length - 2] : null;
    const mean = avg(last3.map(e => e.toplam));
    const delta = prev ? Math.round((latest.toplam - prev.toplam) * 100) / 100 : null;
    let topTagHtml = "";
    if (owner) {
      const counts = {};
      for (const e of last3) {
        const tags = errMap[e.id] || e.tags || [];
        for (const tid of tags) counts[tid] = (counts[tid] || 0) + 1;
      }
      const bestTag = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      if (bestTag) {
        const td = ERROR_TAGS.find(x => x.id === bestTag[0]);
        if (td) topTagHtml = `<span class="tag terra" style="font-size:10px;padding:1px 7px">${td.icon} ${td.label}${bestTag[1] > 1 ? ` ×${bestTag[1]}` : ""}</span>`;
      }
    }
    const deltaBadge = delta !== null
      ? `<span class="tag ${delta >= 0 ? 'sage' : 'terra'}" style="font-size:10.5px;padding:1px 7px">${delta >= 0 ? "+" : ""}${fmtNum(delta)} ${delta >= 0 ? "↑" : "↓"}</span>`
      : "";
    return `
      <div class="recent3-box" onclick="setExamFilter('${tur}')">
        <div class="recent3-head">
          <span>${tur === "TYT" ? "TYT / MSÜ" : "AYT Sayısal"} · Son ${last3.length} Deneme</span>
          ${deltaBadge}
        </div>
        <div class="recent3-nums num">
          ${last3.map((e, i) => `<span class="recent3-chip ${i === last3.length - 1 ? 'is-last' : ''}">${fmtNum(e.toplam)}</span>`).join(`<span style="color:var(--muted);font-size:11px">→</span>`)}
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:11.5px;color:var(--muted)" class="num">
          <span>Ort: <b style="color:var(--fg)">${fmtNum(mean)}</b> · Son: ${escHtml(latest.yayin)}</span>
          ${topTagHtml}
        </div>
      </div>
    `;
  };
  const inner = makeBox("TYT", tytAll) + makeBox("AYT", aytAll);
  if (!inner) return "";
  return `
    <section class="card" style="padding:14px 16px">
      <div class="section-head" style="margin-bottom:10px">
        <div>
          <h2 class="section-title serif">Son 3 Deneme Özeti</h2>
          <p class="section-sub">Kısa dönem momentum, ortalama ve en sık kayıp nedeni</p>
        </div>
      </div>
      <div class="recent3-grid">${inner}</div>
    </section>
  `;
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
  const tytLvl = getTargetLevel(tytAvg26, DATA.targets.TYT);

  const aytAvg26 = avg(ayt26.map(e => e.toplam));
  const aytAvg24 = avg(ayt24.map(e => e.toplam));
  const aytBest = aytAll.reduce((a, b) => b.toplam > a.toplam ? b : a);
  const aytPct = Math.min(100, Math.round((aytAvg26 / DATA.targets.AYT) * 100));
  const aytLvl = getTargetLevel(aytAvg26, DATA.targets.AYT);

  const owner = isOwner();
  box.innerHTML = `
    ${renderCompactSummaryCardHtml(tytAvg26, aytAvg26)}
    ${renderSpiritCardHtml()}

    <section class="grid-2">
      <div class="hero-card">
        <div class="hero-top">
          <span class="tag">TYT · 2026–27 Ortalaması</span>
          ${owner
            ? `<button type="button" class="tag target-editable" style="background:${tytLvl.soft};color:${tytLvl.color}" onclick="openTargetModal('TYT')" title="TYT hedefini değiştir">Hedef: ${fmtNum(DATA.targets.TYT)} (%${tytLvl.pct}) ✎</button>`
            : `<span class="tag" style="background:${tytLvl.soft};color:${tytLvl.color}">Hedef: ${fmtNum(DATA.targets.TYT)} (%${tytLvl.pct})</span>`}
        </div>
        <div>
          <span class="big-num num" style="color:${tytLvl.color}">${fmtNum(tytAvg26)}</span>
          <span class="big-denom num" ${owner ? `style="cursor:pointer" onclick="openTargetModal('TYT')" title="Hedefi düzenle"` : ""}>/ ${fmtNum(DATA.targets.TYT)} net</span>
        </div>
        <div class="prog-track"><div class="prog-fill" style="width:${tytPct}%;background:${tytLvl.bar}"></div></div>
        <div class="journey-strip num">
          <span>11. Sınıf <b>${DATA.profile.grade11_tyt_avg}</b></span> →
          <span>12. Sınıf <b>${fmtNum(tytAvg24)}</b></span> →
          <span>2026 YKS <b>88,75</b></span> →
          <span>Rekor <b>${fmtNum(tytBest.toplam)}</b></span>
        </div>
      </div>

      <div class="hero-card">
        <div class="hero-top">
          <span class="tag">AYT Sayısal · 2026–27</span>
          ${owner
            ? `<button type="button" class="tag target-editable" style="background:${aytLvl.soft};color:${aytLvl.color}" onclick="openTargetModal('AYT')" title="AYT hedefini değiştir">Hedef: ${fmtNum(DATA.targets.AYT)} (%${aytLvl.pct}) ✎</button>`
            : `<span class="tag" style="background:${aytLvl.soft};color:${aytLvl.color}">Hedef: ${fmtNum(DATA.targets.AYT)} (%${aytLvl.pct})</span>`}
        </div>
        <div>
          <span class="big-num num" style="color:${aytLvl.color}">${fmtNum(aytAvg26)}</span>
          <span class="big-denom num" ${owner ? `style="cursor:pointer" onclick="openTargetModal('AYT')" title="Hedefi düzenle"` : ""}>/ ${fmtNum(DATA.targets.AYT)} net</span>
        </div>
        <div class="prog-track"><div class="prog-fill" style="width:${aytPct}%;background:${aytLvl.bar}"></div></div>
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
          <div class="kpi-mini-val num" style="color:var(--s1)">▲ +${fmtNum(tytAvg26 - tytAvg24)}</div>
          <div class="kpi-mini-sub">12. snf ${fmtNum(tytAvg24)} → ${fmtNum(tytAvg26)}</div>
        </div>
      `}
      <div class="kpi-mini">
        <div class="kpi-mini-label">TYT Tüm Zamanlar</div>
        <div class="kpi-mini-val num" style="color:${getTargetLevel(tytBest.toplam, DATA.targets.TYT).color}">${fmtNum(tytBest.toplam)}</div>
        <div class="kpi-mini-sub">${tytBest.yayin} · ${fmtDateShort(tytBest.tarih)}</div>
      </div>
      <div class="kpi-mini">
        <div class="kpi-mini-label">2026 YKS Y-SAY</div>
        <div class="kpi-mini-val num" style="color:var(--official)">73.117</div>
        <div class="kpi-mini-sub">TYT 88,75 · AYT 53,00</div>
      </div>
    </section>

    ${renderRecent3SummaryHtml(tytAll, aytAll, owner)}

    <section class="card">
      <div class="section-head" style="margin-bottom:10px">
        <div>
          <h2 class="section-title serif">Araçlar & Kısayollar</h2>
          <p class="section-sub">${owner ? "Simülatör, tekrar kartları, paylaşım ve özel Drive klasörlerin" : "Rapor ve sınav arşivi kısayolları"}</p>
        </div>
      </div>

      ${owner ? `
        <div class="hub-pills">
          <button class="hub-pill featured" onclick="setView('DOCTOR')">
            <div class="hub-pill-left">
              <div class="hub-icon">🩺</div>
              <div style="min-width:0">
                <div class="hub-title">Doktor Muayenesi & Reçete (${(DATA.doctor_reports || []).length})</div>
                <div class="hub-desc">Haftalık yapay zekâ teşhisi · bulgular · net reçetesi</div>
              </div>
            </div>
            <span class="hub-arrow">↗</span>
          </button>

          <button class="hub-pill featured" onclick="setView('STUDY')">
            <div class="hub-pill-left">
              <div class="hub-icon">⏱️</div>
              <div style="min-width:0">
                <div class="hub-title">Odak Sayacı, Isı Tablosu & Müfredat</div>
                <div class="hub-desc">Kronometre · 8 haftalık çalışma ısısı · konu halkaları</div>
              </div>
            </div>
            <span class="hub-arrow">↗</span>
          </button>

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
        ${owner ? `<button type="button" class="hub-util-btn" onclick="openCloudModal()">${hasCloudSync() ? (getPendingSyncCount() > 0 ? `☁️ Senkronla (${getPendingSyncCount()})` : "☁️ Bulut Aktif ✓") : "☁️ Bulut Senkron Kur"}</button>` : ""}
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
  const avgLvl = getTargetLevel(avg26, tgt);
  const lastLvl = getTargetLevel(last ? last.toplam : null, tgt);
  const gapVal = last ? (tgt - last.toplam) : null;

  document.getElementById("kpi-strip").innerHTML = `
    <div class="kpi-mini">
      <div class="kpi-mini-label">2026–27 Ort.</div>
      <div class="kpi-mini-val num" style="color:${avgLvl.color}">${fmtNum(avg26)}</div>
      <div class="kpi-mini-sub">12. sınıf ort: ${fmtNum(avg24)} · %${avgLvl.pct}</div>
    </div>
    <div class="kpi-mini">
      <div class="kpi-mini-label">Sezon Sıçraması</div>
      <div class="kpi-mini-val num" style="color:var(--s1)">${jump !== null ? (jump >= 0 ? "▲ +" : "▼ ") + fmtNum(jump) : "—"}</div>
      <div class="kpi-mini-sub">Rekor: ${best ? fmtNum(best.toplam) + " (" + best.yayin + ")" : "—"}</div>
    </div>
    <div class="kpi-mini">
      <div class="kpi-mini-label">Son Sınav</div>
      <div class="kpi-mini-val num" style="color:${lastLvl.color}">${last ? fmtNum(last.toplam) : "—"}</div>
      <div class="kpi-mini-sub">${last ? last.yayin + " · " + fmtDateShort(last.tarih) : "—"}</div>
    </div>
    <div class="kpi-mini ${isOwner() ? 'kpi-clickable' : ''}" ${isOwner() ? `onclick="openTargetModal('${tur}')" title="Hedef neti düzenle"` : ""}>
      <div class="kpi-mini-label">Hedef (${fmtNum(tgt)})${isOwner() ? " ✎" : ""}</div>
      <div class="kpi-mini-val num" style="color:${lastLvl.color}">${gapVal !== null ? (gapVal <= 0 ? "+" + fmtNum(Math.abs(gapVal)) : "-" + fmtNum(gapVal)) : "—"}</div>
      <div class="kpi-mini-sub">Rekora kalan: ${best ? ((tgt - best.toplam) <= 0 ? "+" + fmtNum(Math.abs(tgt - best.toplam)) : "-" + fmtNum(tgt - best.toplam)) : "—"}</div>
    </div>
  `;
}

function formatExamBreakdownHtml(d) {
  return d.ozet
    ? "Genel özet tablo (ders kırılımı yok)"
    : (d.tur === "TYT"
        ? `TR <b>${fmtNum(d.tr)}</b> · SOS <b>${fmtNum(d.sos)}</b> · MAT <b>${fmtNum(d.mat)}</b>${d.geo !== null ? ` (Geo ${fmtNum(d.geo)})` : ""} · FEN <b>${fmtNum(d.fen)}</b>`
        : `MAT <b>${fmtNum(d.mat)}</b>${d.geo !== null ? ` (Geo ${fmtNum(d.geo)})` : ""} · FİZ <b>${fmtNum(d.fiz)}</b> · KİM <b>${fmtNum(d.kim)}</b> · BİY <b>${fmtNum(d.biy)}</b>`);
}

function renderInspect(d) {
  const box = document.getElementById("inspect-box");
  if (!d) { box.innerHTML = ""; return; }
  const subText = formatExamBreakdownHtml(d);
  const lvl = getTargetLevel(d.toplam, DATA.targets[d.tur]);
  const activeTags = isOwner() ? getExamErrorTags(d.id) : [];
  const tagRow = isOwner() ? `
    <div class="inspect-tags">
      <span style="font-size:11px;font-weight:700;color:var(--muted)">Hata etiketi:</span>
      ${ERROR_TAGS.map(tg => `<button type="button" class="etag-chip" data-active="${activeTags.includes(tg.id)}" onclick="toggleExamErrorTag('${d.id}','${tg.id}')">${tg.icon} ${tg.label}</button>`).join("")}
    </div>
  ` : "";
  box.innerHTML = `
    <div style="min-width:0;flex:1">
      <div class="inspect-title">${d.osym ? `<span class="tag official" style="margin-right:6px;padding:2px 7px">🏛️ ${getOfficialBadgeLabel(d)}</span>` : ""}${escHtml(d.yayin)} — ${escHtml(d.ad)}</div>
      <div class="inspect-meta">${d.tarih} · ${d.sezon}${d.rank && d.rank !== "—" ? " · " + escHtml(d.rank) : ""} · <span style="color:${lvl.color};font-weight:700">%${lvl.pct} (${lvl.label})</span></div>
      <div style="margin-top:5px" class="num">${subText}</div>
    </div>
    <div class="inspect-net num" style="color:${lvl.color}">${fmtNum(d.toplam)} <span style="font-size:12px;font-weight:600;color:var(--muted)">net</span></div>
    ${tagRow}
  `;
}

function buildTimelineSvg(tur, data, selectedId) {
  const tgt = DATA.targets[tur];
  const W = Math.max(680, data.length * 46 + 96);
  const H = 304;
  const pad = { top: 44, right: 36, bottom: 62, left: 42 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const nets = data.map(d => d.toplam);
  const minVal = Math.max(0, Math.floor((Math.min(...nets) - 8) / 5) * 5);
  const maxVal = Math.min(tur === "TYT" ? 120 : 80, Math.max(tgt + 7, Math.ceil((Math.max(...nets) + 6) / 5) * 5));

  const xAt = i => data.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (data.length - 1)) * plotW;
  const yAt = v => pad.top + plotH - ((v - minVal) / (maxVal - minVal || 1)) * plotH;

  let svg = "";
  const step = (maxVal - minVal) > 50 ? 10 : 5;
  for (let v = minVal; v <= maxVal; v += step) {
    const y = yAt(v);
    svg += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 3" />`;
    svg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="var(--muted)">${v}</text>`;
  }

  // Highlight 2026-27 zone (background tint & vertical divider; label sits in top header band)
  const idx26 = data.findIndex(d => d.sezon === "2026-27");
  if (idx26 > 0) {
    const xDiv = (xAt(idx26 - 1) + xAt(idx26)) / 2;
    svg += `<rect x="${xDiv}" y="${pad.top}" width="${W - pad.right - xDiv}" height="${plotH}" fill="var(--s1)" opacity="0.06" rx="6" />`;
    svg += `<line x1="${xDiv}" y1="${pad.top}" x2="${xDiv}" y2="${pad.top + plotH}" stroke="var(--s1)" stroke-width="1.3" stroke-dasharray="5 4" opacity="0.65" />`;
  }

  // Target line (unified rule: green = target)
  const yTgt = yAt(tgt);
  svg += `<line x1="${pad.left}" y1="${yTgt}" x2="${W - pad.right}" y2="${yTgt}" stroke="var(--lvl-good)" stroke-width="1.8" stroke-dasharray="6 4" />`;
  svg += `<text x="${W - pad.right - 2}" y="${yTgt - 5}" text-anchor="end" fill="var(--lvl-good)" font-weight="700" style="font-size:10.5px">Hedef ${fmtNum(tgt)}</text>`;

  // Segments by season (neutral palette so green/yellow/red belong strictly to target distance)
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
    svg += `<line x1="${xAt(a)}" y1="${yAt(data[a].toplam)}" x2="${xAt(b)}" y2="${yAt(data[b].toplam)}" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="4 4" opacity="0.5" />`;
  }

  let lastHeaderRight = pad.left - 6;
  segs.forEach((seg, sIdx) => {
    const sz = data[seg[0]].sezon;
    const col = sz === "2026-27" ? "var(--s1)" : (sz === "2025-26" ? "var(--s2)" : "var(--s4)");
    if (seg.length >= 2) {
      const pts = seg.map(i => `${xAt(i)},${yAt(data[i].toplam)}`).join(" ");
      svg += `<polyline fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${pts}" opacity="0.88" />`;
    }
    // Per-season average line (computed strictly from this season's exams; only when >= 2 exams)
    const segAvg = seg.length >= 2 ? avg(seg.map(i => data[i].toplam)) : null;
    if (segAvg !== null) {
      const xStart = segs.length === 1 || sIdx === 0
        ? pad.left
        : (xAt(segs[sIdx - 1][segs[sIdx - 1].length - 1]) + xAt(seg[0])) / 2 + 4;
      const xEnd = segs.length === 1 || sIdx === segs.length - 1
        ? W - pad.right
        : (xAt(seg[seg.length - 1]) + xAt(segs[sIdx + 1][0])) / 2 - 4;
      const yAvg = yAt(segAvg);
      const spanW = xEnd - xStart;
      svg += `<line x1="${xStart}" y1="${yAvg}" x2="${xEnd}" y2="${yAvg}" stroke="${col}" stroke-width="1.6" stroke-dasharray="3 3" opacity="0.78" />`;

      // Dedicated top header badge (outside plot area so it NEVER collides with data points or Hedef)
      const shortSz = sz.slice(2).replace("-", "–");
      const labelTxt = spanW >= 105 ? `${shortSz} Ort ${fmtNum(segAvg)}` : `Ort ${fmtNum(segAvg)}`;
      const pillW = Math.max(58, labelTxt.length * 6.3 + 14);
      const pillH = 18;
      const pillY = 10;
      let pillX = sIdx === segs.length - 1
        ? Math.min(W - pad.right - pillW, Math.max(xStart + 2, xEnd - pillW))
        : Math.max(xStart + 2, (xStart + xEnd) / 2 - pillW / 2);
      if (pillX < lastHeaderRight + 6) pillX = lastHeaderRight + 6;
      if (pillX + pillW <= W - pad.right + 4) {
        lastHeaderRight = pillX + pillW;
        svg += `<rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="5" fill="var(--card)" stroke="${col}" stroke-width="1" stroke-opacity="0.55" />`;
        svg += `<text x="${pillX + pillW / 2}" y="${pillY + 12.5}" text-anchor="middle" fill="${col}" font-weight="700" style="font-size:10px">${labelTxt}</text>`;
      }
    }
  });

  // Non-overlapping date & publisher label thinning (minimum 72px spacing; always keep first & last)
  const dx = data.length > 1 ? plotW / (data.length - 1) : plotW;
  const labelStride = Math.max(1, Math.ceil(72 / Math.max(1, dx)));

  // Points (fill color strictly follows target-distance rule: green / yellow / red)
  let prevValBelow = false;
  data.forEach((d, i) => {
    const cx = xAt(i), cy = yAt(d.toplam);
    const lvl = getTargetLevel(d.toplam, tgt);
    const col = lvl.color;
    const isSel = d.id === selectedId;
    const isLast = i === data.length - 1;
    const showDateLabel = data.length <= 1 || i === 0 || isLast || (i % labelStride === 0 && (data.length - 1 - i) >= Math.ceil(labelStride * 0.65));
    const shape = d.osym
      ? `<rect x="${cx - 6}" y="${cy - 6}" width="12" height="12" transform="rotate(45 ${cx} ${cy})" fill="${col}" stroke="var(--official)" stroke-width="2.3" />`
      : `<circle cx="${cx}" cy="${cy}" r="${isSel ? 6.6 : 5}" fill="${d.ozet ? 'var(--card)' : col}" stroke="${d.ozet ? col : 'var(--card)'}" stroke-width="${d.ozet ? 2.5 : 2}" />`;

    // Smart label placement: avoid top edge, target line label, and close neighbors
    let putBelow = false;
    if (cy < pad.top + 18) {
      putBelow = true;
    } else if (isLast && Math.abs(cy - yTgt) < 18) {
      putBelow = true;
    } else if (i > 0 && dx < 60 && Math.abs(yAt(data[i - 1].toplam) - cy) < 16 && !prevValBelow) {
      putBelow = true;
    }
    prevValBelow = putBelow;
    const valY = putBelow ? cy + 19 : cy - 11;

    svg += `
      <g style="cursor:pointer" data-eid="${d.id}">
        ${isSel ? `<circle cx="${cx}" cy="${cy}" r="11.5" fill="${col}" opacity="0.22" />` : ""}
        <circle cx="${cx}" cy="${cy}" r="16" fill="transparent" />
        ${shape}
        <text x="${cx}" y="${valY}" text-anchor="middle" fill="var(--fg)" font-weight="${isSel || d.osym ? 700 : 600}" style="font-size:10.8px">${fmtNum(d.toplam)}</text>
        ${showDateLabel ? `
          <line x1="${cx}" y1="${pad.top + plotH}" x2="${cx}" y2="${pad.top + plotH + 5}" stroke="var(--border)" stroke-width="1" />
          <text x="${cx}" y="${H - pad.bottom + 18}" text-anchor="middle" fill="var(--muted)" style="font-size:10.8px">${fmtDateShort(d.tarih)}</text>
          <text x="${cx}" y="${H - pad.bottom + 34}" text-anchor="middle" fill="var(--muted)" style="font-size:10.3px">${escHtml(d.yayin.slice(0, 10))}</text>
        ` : ""}
      </g>
    `;
  });

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;min-width:${W}px;height:auto;display:block">${svg}</svg>`;
}

function renderTimeline(tur) {
  const data = getFiltered(tur);
  document.getElementById("timeline-title").textContent = `${tur === "TYT" ? "TYT / MSÜ (120 Soru)" : "AYT Sayısal (80 Soru)"} Zaman Çizgisi`;
  const wrap = document.getElementById("timeline-svg");
  if (!data.length) {
    lastTimelineSig = "";
    wrap.innerHTML = `<div style="padding:32px;text-align:center;color:var(--muted);font-size:13px">Bu sezonda sınav yok.</div>`;
    renderInspect(null);
    return;
  }

  let selected = data.find(x => x.id === state.selectedId) || data[data.length - 1];
  state.selectedId = selected.id;
  renderInspect(selected);

  const tgt = DATA.targets[tur];
  const sig = `${tur}|${state.season}|${tgt}|${data.map(d => d.id + ":" + d.toplam).join(",")}`;
  if (sig === lastTimelineSig && wrap.querySelector("svg")) {
    return;
  }
  lastTimelineSig = sig;

  wrap.innerHTML = buildTimelineSvg(tur, data, state.selectedId);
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
  const tgtRatio = DATA.targets[tur] / (tur === "TYT" ? 120 : 80);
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
    const subTgt = sp.m * tgtRatio;
    const lvl = getTargetLevel(a2, subTgt);
    const diffStr = diff !== null ? `${diff >= 0 ? "▲ +" : "▼ "}${fmtNum(diff)}` : "—";
    return `
      <div class="sbar-item">
        <div class="sbar-head">
          <span><b>${sp.l}</b> <span style="color:var(--muted)">(${sp.m})</span></span>
          <span class="num">
            <span style="color:var(--muted)">${fmtNum(a1)}</span> → <b style="color:${lvl.color}">${fmtNum(a2)}</b>
            <span style="color:var(--fg-soft);font-weight:600;margin-left:5px;font-size:11.5px">(${diffStr})</span>
          </span>
        </div>
        <div class="sbar-tracks">
          <div class="sbar-bg"><div class="sbar-fill-old" style="width:${p1}%"></div></div>
          <div class="sbar-bg tall"><div class="sbar-fill-new" style="width:${p2}%;background:${lvl.bar}"></div></div>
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
      <div class="sub-inspect-title">${d.osym ? "🏛️ " : ""}${escHtml(d.yayin)} — ${escHtml(d.ad)}</div>
      <div style="font-size:11px;color:var(--muted)" class="num">${d.tarih} · Toplam <b>${fmtNum(d.toplam)}</b> net</div>
    </div>
    <div class="sub-inspect-vals num">
      ${series.map(s => `<span><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${s.c};margin-right:3px"></span>${s.l} ${fmtNum(d[s.k])}</span>`).join("")}
    </div>
  `;
}

function getSubSeries(tur) {
  return tur === "TYT"
    ? [
        { k: "tr", l: "TR", c: "var(--s1)" },
        { k: "mat", l: "MAT", c: "var(--s2)" },
        { k: "fen", l: "FEN", c: "var(--s3)" },
        { k: "sos", l: "SOS", c: "var(--s4)" }
      ]
    : [
        { k: "mat", l: "MAT", c: "var(--s1)" },
        { k: "fiz", l: "FİZ", c: "var(--s2)" },
        { k: "kim", l: "KİM", c: "var(--s3)" },
        { k: "biy", l: "BİY", c: "var(--s4)" }
      ];
}

function renderSubChart(tur) {
  const data = getFiltered(tur).filter(d => !d.ozet);
  const series = getSubSeries(tur);

  document.getElementById("sub-legend").innerHTML = series.map(s =>
    `<span class="leg-item"><span class="dot" style="background:${s.c}"></span>${s.l}</span>`
  ).join("");

  const box = document.getElementById("sub-svg");
  if (!data.length) {
    lastSubSig = "";
    box.innerHTML = `<div style="padding:28px;text-align:center;color:var(--muted);font-size:12.5px">Ders kırılımlı deneme yok.</div>`;
    renderSubInspect(null, series);
    return;
  }

  let active = data.find(d => d.id === state.subSelectedId) || data[data.length - 1];
  state.subSelectedId = active.id;
  renderSubInspect(active, series);

  const subSig = `${tur}|${state.season}|${data.map(d => d.id + ":" + d.toplam).join(",")}`;
  if (subSig === lastSubSig && box.querySelector("svg")) {
    return;
  }
  lastSubSig = subSig;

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
  svg += `<line id="sub-guide" x1="${ax}" y1="${pad.top}" x2="${ax}" y2="${pad.top + plotH}" stroke="var(--s1)" stroke-width="1.3" stroke-dasharray="3 3" opacity="0.7" />`;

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

function toggleSubTableOpen(forceOpen) {
  state.subTableOpen = typeof forceOpen === "boolean" ? forceOpen : !state.subTableOpen;
  tapHaptic(6);
  if (state.view === "TYT" || state.view === "AYT") renderSubTable(state.view);
}

function renderSubTable(tur) {
  const allFiltered = [...getFiltered(tur)];
  let base = [...allFiltered];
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

  const titleEl = document.getElementById("subtable-title");
  const sumEl = document.getElementById("subtable-summary");
  const togEl = document.getElementById("subtable-toggle");
  const pillEl = document.getElementById("subtable-toggle-pill");
  const bodyWrap = document.getElementById("subtable-collapse");

  if (titleEl) {
    titleEl.textContent = `${tur === "TYT" ? "TYT / MSÜ" : "AYT Sayısal"} Genel Denemeler (${base.length}${base.length !== totalInSeason ? " / " + totalInSeason : ""})`;
  }
  if (sumEl) {
    if (allFiltered.length) {
      const latest = allFiltered[allFiltered.length - 1];
      const best = allFiltered.reduce((a, b) => b.toplam > a.toplam ? b : a);
      sumEl.textContent = `Son: ${fmtNum(latest.toplam)} (${latest.yayin}) · Rekor: ${fmtNum(best.toplam)} · ${state.subTableOpen ? "Gizlemek için dokun" : "Tüm listeyi görmek için dokun"}`;
    } else {
      sumEl.textContent = "Bu sezonda genel deneme kaydı yok";
    }
  }
  if (togEl) togEl.setAttribute("aria-expanded", String(!!state.subTableOpen));
  if (pillEl) pillEl.innerHTML = `${state.subTableOpen ? "Kapat" : "Listeyi Aç"} <span class="chev">▾</span>`;
  if (bodyWrap) bodyWrap.classList.toggle("hidden", !state.subTableOpen);

  if (!state.subTableOpen) return;

  const head = document.getElementById("subtable-head");
  const body = document.getElementById("subtable-body");
  const owner = isOwner();

  if (!base.length) {
    head.innerHTML = "";
    body.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:20px">Aramana uyan deneme bulunamadı.</td></tr>`;
    return;
  }

  const delBtn = d => (owner && (d.draft || d.source === "pwa"))
    ? ` <button type="button" class="mini-action" style="margin-left:4px;padding:2px 6px;font-size:10.5px" onclick="event.stopPropagation();editExamRecord('${d.id}')" title="Düzenle" aria-label="Denemeyi düzenle">✎</button><button type="button" class="mini-action" style="margin-left:4px;padding:2px 7px;font-size:10.5px" onclick="event.stopPropagation();deleteExamRecord('${d.id}')">Sil</button>`
    : "";

  const tgt = DATA.targets[tur];
  if (tur === "TYT") {
    head.innerHTML = `<tr><th>Tarih</th><th>Sınav</th><th class="r">TR</th><th class="r">SOS</th><th class="r">MAT</th><th class="r">FEN</th><th class="r">Toplam</th></tr>`;
    body.innerHTML = base.map(d => {
      const lvl = getTargetLevel(d.toplam, tgt);
      return `
      <tr style="cursor:pointer" onclick="focusExamOnChart('${d.id}')">
        <td class="nowrap num" style="color:var(--muted)">${d.tarih}</td>
        <td>
          <div style="font-weight:600">${d.osym ? `<span class="tag official" style="margin-right:5px;padding:1px 6px;font-size:10px">🏛️ ${getOfficialBadgeLabel(d)}</span>` : ""}${escHtml(d.yayin)} — ${escHtml(d.ad)}${d.draft ? ' <span class="tag sage" style="font-size:10px;padding:1px 6px">⏳ Bekliyor</span>' : ""}${delBtn(d)}</div>
          <div style="font-size:11px;color:var(--muted)">${d.sezon}${d.ozet ? " · Özet tablo" : (d.rank && d.rank !== "—" ? " · " + escHtml(d.rank) : "")}</div>
        </td>
        <td class="r num">${fmtNum(d.tr)}</td>
        <td class="r num">${fmtNum(d.sos)}</td>
        <td class="r num" style="font-weight:600">${fmtNum(d.mat)}</td>
        <td class="r num">${fmtNum(d.fen)}</td>
        <td class="r num" style="font-weight:700;color:${lvl.color}">${fmtNum(d.toplam)}</td>
      </tr>
    `;
    }).join("");
  } else {
    head.innerHTML = `<tr><th>Tarih</th><th>Sınav</th><th class="r">MAT</th><th class="r">FİZ</th><th class="r">KİM</th><th class="r">BİY</th><th class="r">Toplam</th></tr>`;
    body.innerHTML = base.map(d => {
      const lvl = getTargetLevel(d.toplam, tgt);
      return `
      <tr style="cursor:pointer" onclick="focusExamOnChart('${d.id}')">
        <td class="nowrap num" style="color:var(--muted)">${d.tarih}</td>
        <td>
          <div style="font-weight:600">${d.osym ? `<span class="tag official" style="margin-right:5px;padding:1px 6px;font-size:10px">🏛️ ${getOfficialBadgeLabel(d)}</span>` : ""}${escHtml(d.yayin)} — ${escHtml(d.ad)}${d.draft ? ' <span class="tag sage" style="font-size:10px;padding:1px 6px">⏳ Bekliyor</span>' : ""}${delBtn(d)}</div>
          <div style="font-size:11px;color:var(--muted)">${d.sezon}${d.ozet ? " · Özet tablo" : (d.rank && d.rank !== "—" ? " · " + escHtml(d.rank) : "")}</div>
        </td>
        <td class="r num" style="font-weight:600">${fmtNum(d.mat)}</td>
        <td class="r num">${fmtNum(d.fiz)}</td>
        <td class="r num">${fmtNum(d.kim)}</td>
        <td class="r num">${fmtNum(d.biy)}</td>
        <td class="r num" style="font-weight:700;color:${lvl.color}">${fmtNum(d.toplam)}</td>
      </tr>
    `;
    }).join("");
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
    const fill = it.type === "DHBT" ? "var(--s2)" : (i === 1 ? "var(--s1)" : "var(--s3)");
    centers.push({ x: cx, y: yTop, it });

    svg += `
      <rect x="${cx - barW / 2}" y="${yTop}" width="${barW}" height="${h}" rx="12" fill="${fill}" opacity="0.9" />
      <text x="${cx}" y="${yTop - 10}" text-anchor="middle" fill="var(--fg)" font-weight="700" style="font-size:13px">${fmtNum(it.score)} puan</text>
      <text x="${cx}" y="${yTop + 20}" text-anchor="middle" fill="#FFFFFF" font-weight="700" style="font-size:11px">${it.badge}</text>
      <text x="${cx}" y="${H - pad.bottom + 20}" text-anchor="middle" fill="var(--fg)" font-weight="700">${it.shortLabel}</text>
      <text x="${cx}" y="${H - pad.bottom + 36}" text-anchor="middle" fill="var(--muted)">${it.date} · ${it.netStr}</text>
    `;
  });

  if (centers.length >= 2) {
    const pts = centers.map(c => `${c.x},${c.y - 26}`).join(" ");
    svg += `<polyline fill="none" stroke="var(--s4)" stroke-width="1.6" stroke-dasharray="4 4" opacity="0.7" points="${pts}" />`;
  }

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:680px;height:auto;display:block;margin:0 auto">${svg}</svg>`;
}

function renderMiniTrendSvg(tur) {
  const data = DATA.exams.filter(e => e.tur === tur);
  if (!data.length) return `<div style="padding:20px;text-align:center;color:var(--muted);font-size:12px">Kayıt yok.</div>`;
  const tgt = DATA.targets[tur];
  const W = 400, H = 158;
  const pad = { top: 18, right: 16, bottom: 30, left: 34 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const nets = data.map(d => d.toplam);
  const minVal = Math.max(0, Math.floor((Math.min(...nets) - 6) / 5) * 5);
  const maxVal = Math.min(tur === "TYT" ? 120 : 80, Math.max(tgt + 4, Math.ceil((Math.max(...nets) + 4) / 5) * 5));
  const xAt = i => data.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (data.length - 1)) * plotW;
  const yAt = v => pad.top + plotH - ((v - minVal) / (maxVal - minVal || 1)) * plotH;

  let svg = "";
  const yTgt = yAt(tgt);
  svg += `<line x1="${pad.left}" y1="${yTgt}" x2="${W - pad.right}" y2="${yTgt}" stroke="var(--lvl-good)" stroke-width="1.4" stroke-dasharray="5 4" />`;
  svg += `<text x="${W - pad.right - 2}" y="${yTgt - 4}" text-anchor="end" fill="var(--lvl-good)" font-weight="700" style="font-size:10px">Hedef ${fmtNum(tgt)}</text>`;
  svg += `<text x="${pad.left - 6}" y="${yAt(maxVal) + 4}" text-anchor="end" fill="var(--muted)" style="font-size:10px">${maxVal}</text>`;
  svg += `<text x="${pad.left - 6}" y="${yAt(minVal) + 4}" text-anchor="end" fill="var(--muted)" style="font-size:10px">${minVal}</text>`;

  // Per-season trend polylines & per-season average lines
  const mSegs = [];
  let mCur = [];
  data.forEach((d, i) => {
    if (mCur.length && data[mCur[mCur.length - 1]].sezon !== d.sezon) {
      mSegs.push(mCur); mCur = [i];
    } else mCur.push(i);
  });
  if (mCur.length) mSegs.push(mCur);

  for (let s = 0; s < mSegs.length - 1; s++) {
    const a = mSegs[s][mSegs[s].length - 1], b = mSegs[s + 1][0];
    svg += `<line x1="${xAt(a)}" y1="${yAt(data[a].toplam)}" x2="${xAt(b)}" y2="${yAt(data[b].toplam)}" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3" opacity="0.45" />`;
  }

  mSegs.forEach((seg, sIdx) => {
    const sz = data[seg[0]].sezon;
    const col = sz === "2026-27" ? "var(--s1)" : (sz === "2025-26" ? "var(--s2)" : "var(--s4)");
    if (seg.length >= 2) {
      const pts = seg.map(i => `${xAt(i)},${yAt(data[i].toplam)}`).join(" ");
      svg += `<polyline fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${pts}" opacity="0.85" />`;
    }
    const segAvg = seg.length >= 2 ? avg(seg.map(i => data[i].toplam)) : null;
    if (segAvg !== null) {
      const xStart = mSegs.length === 1 || sIdx === 0
        ? pad.left
        : (xAt(mSegs[sIdx - 1][mSegs[sIdx - 1].length - 1]) + xAt(seg[0])) / 2 + 2;
      const xEnd = mSegs.length === 1 || sIdx === mSegs.length - 1
        ? W - pad.right
        : (xAt(seg[seg.length - 1]) + xAt(mSegs[sIdx + 1][0])) / 2 - 2;
      const yAvg = yAt(segAvg);
      svg += `<line x1="${xStart}" y1="${yAvg}" x2="${xEnd}" y2="${yAvg}" stroke="${col}" stroke-width="1.3" stroke-dasharray="2.5 2.5" opacity="0.8" />`;
      if (sIdx === mSegs.length - 1) {
        const shortSz = sz.slice(2).replace("-", "–");
        svg += `<text x="${pad.left + 2}" y="${pad.top - 5}" text-anchor="start" fill="${col}" font-weight="700" style="font-size:9.5px">${shortSz} Ort ${fmtNum(segAvg)}</text>`;
      }
    }
  });

  data.forEach((d, i) => {
    const cx = xAt(i), cy = yAt(d.toplam);
    const lvl = getTargetLevel(d.toplam, tgt);
    if (d.osym) {
      svg += `<rect x="${cx - 4}" y="${cy - 4}" width="8" height="8" transform="rotate(45 ${cx} ${cy})" fill="${lvl.color}" stroke="var(--official)" stroke-width="1.6" />`;
    } else {
      svg += `<circle cx="${cx}" cy="${cy}" r="${i === data.length - 1 ? 4.4 : 3.2}" fill="${lvl.color}" stroke="var(--card)" stroke-width="1.3" />`;
    }
  });

  // Non-overlapping date ticks (at most 4 ticks)
  const tickStep = Math.max(1, Math.ceil((data.length - 1) / 3));
  data.forEach((d, i) => {
    const isLast = i === data.length - 1;
    if (i === 0 || isLast || (i % tickStep === 0 && (data.length - 1 - i) >= Math.ceil(tickStep * 0.6))) {
      const anchor = i === 0 ? "start" : (isLast ? "end" : "middle");
      svg += `<text x="${xAt(i)}" y="${H - 8}" text-anchor="${anchor}" fill="var(--muted)" style="font-size:10px">${fmtDateShort(d.tarih)}</text>`;
    }
  });

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">${svg}</svg>`;
}

function getArchiveRows(forcedMode) {
  const mode = forcedMode || (state.view === "OSYM" ? "OSYM" : "ALL");
  const q = (state.search || "").toLowerCase().trim();
  let rows = DATA.exams.filter(e => {
    if (mode === "OSYM" && !e.osym) return false;
    if (q && !(e.yayin + " " + e.ad + " " + e.tur + " " + e.tarih + " " + e.sezon + " " + (e.osym ? "ösym " + getOfficialBadgeLabel(e) : "")).toLowerCase().includes(q)) return false;
    return true;
  });
  rows = [...rows];
  if (state.archiveSortNet) rows.sort((a, b) => b.toplam - a.toplam);
  else rows.reverse();
  return rows;
}

function toggleArchiveOpen(forceOpen) {
  state.archiveOpen = typeof forceOpen === "boolean" ? forceOpen : !state.archiveOpen;
  tapHaptic(6);
  const tog = document.getElementById("archive-toggle");
  const pill = document.getElementById("archive-toggle-pill");
  const body = document.getElementById("archive-collapse");
  if (tog) tog.setAttribute("aria-expanded", String(!!state.archiveOpen));
  if (pill) pill.innerHTML = `${state.archiveOpen ? "Kapat" : "Listeyi Aç"} <span class="chev">▾</span>`;
  if (body) body.classList.toggle("hidden", !state.archiveOpen);
  if (state.archiveOpen) renderArchiveRows();
}

function renderArchiveRows() {
  const tbody = document.getElementById("archive-tbody");
  const titleEl = document.getElementById("archive-title");
  if (!tbody) return;
  const isOsymOnly = state.view === "OSYM";
  const rows = getArchiveRows(isOsymOnly ? "OSYM" : "ALL");
  if (titleEl) titleEl.textContent = isOsymOnly ? `Resmî ÖSYM YKS / MSÜ Kayıtları (${rows.length})` : `Genel Denemeler Arşivi (${rows.length})`;
  if (!state.archiveOpen) return;
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:20px">Aramana uyan sınav bulunamadı.</td></tr>`;
    return;
  }
  const owner = isOwner();
  tbody.innerHTML = rows.map(d => {
    const lvl = getTargetLevel(d.toplam, DATA.targets[d.tur]);
    const officialTag = d.osym ? `<span class="tag official" style="margin-left:4px">🏛️ ${getOfficialBadgeLabel(d)}</span>` : "";
    return `
    <tr style="cursor:pointer" onclick="setExamFilter('${d.tur}');setTimeout(()=>focusExamOnChart('${d.id}'),40)">
      <td class="nowrap num" style="color:var(--muted)">${d.tarih}</td>
      <td class="nowrap">
        <span class="tag ${d.draft ? 'sage' : (d.sezon === '2026-27' ? 'gold' : '')}">${d.draft ? '⏳ ' : ''}${d.tur}</span>${officialTag}
      </td>
      <td>
        <div style="font-weight:600">${escHtml(d.yayin)} — ${escHtml(d.ad)} ${(d.draft || d.source === "pwa") && owner ? `<button type="button" class="mini-action" style="margin-left:6px;padding:2px 6px;font-size:10.5px" onclick="event.stopPropagation();editExamRecord('${d.id}')" title="Düzenle" aria-label="Denemeyi düzenle">✎</button><button type="button" class="mini-action" style="margin-left:4px;padding:2px 7px;font-size:10.5px" onclick="event.stopPropagation();deleteExamRecord('${d.id}')">Sil</button>` : ""}</div>
        <div style="font-size:11px;color:var(--muted)">${d.ozet ? "Özet tablo (ders detayı yok)" : (d.tur === "TYT" ? `TR ${fmtNum(d.tr)} · SOS ${fmtNum(d.sos)} · MAT ${fmtNum(d.mat)} · FEN ${fmtNum(d.fen)}` : `MAT ${fmtNum(d.mat)} · FİZ ${fmtNum(d.fiz)} · KİM ${fmtNum(d.kim)} · BİY ${fmtNum(d.biy)}`)}</div>
      </td>
      <td class="r num" style="font-weight:700;color:${lvl.color}">${fmtNum(d.toplam)}</td>
    </tr>
  `;
  }).join("");
}

function toggleArchiveSortNet() {
  state.archiveSortNet = !state.archiveSortNet;
  const btn = document.getElementById("archive-sort-net");
  if (btn) btn.dataset.active = String(state.archiveSortNet);
  renderArchiveRows();
}

function renderOsymAndArchive(mode) {
  const m = mode || (state.view === "OSYM" ? "OSYM" : "ALL");
  const box = document.getElementById("view-osym");
  const yksOsym = DATA.osym_official.filter(o => o.group === "YKS");
  const kpssDhbt = DATA.osym_official.filter(o => o.group === "KPSS_DHBT");
  const owner = isOwner();

  const tytAll = DATA.exams.filter(e => e.tur === "TYT");
  const aytAll = DATA.exams.filter(e => e.tur === "AYT");
  const tyt26 = tytAll.filter(e => e.sezon === "2026-27");
  const ayt26 = aytAll.filter(e => e.sezon === "2026-27");
  const tytAvg = avg(tyt26.map(e => e.toplam));
  const aytAvg = avg(ayt26.map(e => e.toplam));
  const tytLvl = getTargetLevel(tytAvg, DATA.targets.TYT);
  const aytLvl = getTargetLevel(aytAvg, DATA.targets.AYT);
  const lastTyt = tytAll[tytAll.length - 1];
  const lastAyt = aytAll[aytAll.length - 1];

  const overviewHtml = m === "ALL" ? `
    <section class="grid-2">
      <div class="card">
        <div class="section-head" style="margin-bottom:8px">
          <div>
            <h2 class="section-title serif">TYT / MSÜ Trendi</h2>
            <p class="section-sub num">26–27 Ort: <b style="color:${tytLvl.color}">${fmtNum(tytAvg)}</b> / ${fmtNum(DATA.targets.TYT)} (%${tytLvl.pct})</p>
          </div>
          <div style="display:flex;gap:6px;align-items:center">
            <button type="button" class="mini-action fs-trigger fs-icon-only" onclick="openChartFullscreen('mini-tyt')" title="Tam ekran aç" aria-label="TYT tam ekran grafik"><svg class="fs-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></button>
            <button type="button" class="mini-action" onclick="setExamFilter('TYT')">Detay →</button>
          </div>
        </div>
        <div class="mini-trend-wrap" onclick="openChartFullscreen('mini-tyt')" title="Tam ekran açmak için dokun">
          ${renderMiniTrendSvg("TYT")}
        </div>
      </div>

      <div class="card">
        <div class="section-head" style="margin-bottom:8px">
          <div>
            <h2 class="section-title serif">AYT Sayısal Trendi</h2>
            <p class="section-sub num">26–27 Ort: <b style="color:${aytLvl.color}">${fmtNum(aytAvg)}</b> / ${fmtNum(DATA.targets.AYT)} (%${aytLvl.pct})</p>
          </div>
          <div style="display:flex;gap:6px;align-items:center">
            <button type="button" class="mini-action fs-trigger fs-icon-only" onclick="openChartFullscreen('mini-ayt')" title="Tam ekran aç" aria-label="AYT tam ekran grafik"><svg class="fs-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></button>
            <button type="button" class="mini-action" onclick="setExamFilter('AYT')">Detay →</button>
          </div>
        </div>
        <div class="mini-trend-wrap" onclick="openChartFullscreen('mini-ayt')" title="Tam ekran açmak için dokun">
          ${renderMiniTrendSvg("AYT")}
        </div>
      </div>
    </section>

    ${owner ? `<section id="overview-branch-section" class="card owner-only"></section>` : ""}

    <section class="card" style="padding:14px 16px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
          <span style="font-size:12.5px;font-weight:700">🏛️ Resmî Sınavlar:</span>
          <span class="tag official">YKS (${yksOsym.filter(o => /yks/i.test(o.category)).length})</span>
          <span class="tag official">MSÜ (${yksOsym.filter(o => /msü/i.test(o.category)).length})</span>
          ${owner && kpssDhbt.length ? `
            <span class="tag official">KPSS (${kpssDhbt.filter(o => /kpss/i.test(o.category)).length})</span>
            <span class="tag official">DHBT (${kpssDhbt.filter(o => /dhbt/i.test(o.category)).length})</span>
          ` : ""}
        </div>
        <button type="button" class="mini-action" onclick="setExamFilter('OSYM')">Resmî Karneleri Gör →</button>
      </div>
    </section>
  ` : `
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
              <span class="tag official">🏛️ ${escHtml(o.category)}</span>
              <span style="font-size:11.5px;color:var(--muted)" class="num">${o.date}</span>
            </div>
            <div style="font-size:15.5px;font-weight:700">${escHtml(o.title)}</div>
            <div style="font-size:13px;font-weight:700;color:var(--gold-strong)" class="num">${escHtml(o.headline)}</div>
            <div style="font-size:12px;color:var(--fg-soft)" class="num">${escHtml(o.details)}</div>
            <div style="font-size:11.5px;color:var(--muted)" class="num">${escHtml(o.rank)}</div>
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
        <div style="display:flex;gap:6px;align-items:center">
          <span class="tag official">KPSS / DHBT</span>
          <button type="button" class="mini-action fs-trigger" onclick="openChartFullscreen('kpss')" aria-label="KPSS grafiğini tam ekran aç"><svg class="fs-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg><span>Tam Ekran</span></button>
        </div>
      </div>
      <div class="chart-scroll chart-tap-fs" data-fs-kind="kpss" id="kpss-svg-wrap" style="margin-bottom:14px">
        ${renderKpssDhbtChart(DATA.kpss_dhbt_chart)}
      </div>
      <div class="grid-2">
        ${kpssDhbt.map(o => `
          <div class="osym-card ${o.highlight ? 'highlight' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <span class="tag ${o.highlight ? 'gold' : 'official'}">${escHtml(o.category)}</span>
              <span style="font-size:11.5px;color:var(--muted)" class="num">${o.date}</span>
            </div>
            <div style="font-size:15px;font-weight:700">${escHtml(o.title)}</div>
            <div style="font-size:13px;font-weight:700;color:var(--gold-strong)" class="num">${escHtml(o.headline)}</div>
            <div style="font-size:12px;color:var(--fg-soft)" class="num">${escHtml(o.details)}</div>
            <div style="font-size:11.5px;color:var(--muted)" class="num">${escHtml(o.rank)}</div>
          </div>
        `).join("")}
      </div>
    </section>
    ` : ""}
  `;

  const archiveCount = getArchiveRows(m === "OSYM" ? "OSYM" : "ALL").length;
  const archiveSub = m === "OSYM"
    ? `Resmî YKS ve MSÜ kayıtları · Görmek için dokun`
    : `Son TYT: ${lastTyt ? fmtNum(lastTyt.toplam) : "—"} · Son AYT: ${lastAyt ? fmtNum(lastAyt.toplam) : "—"} · Arama & yedek için aç`;

  box.innerHTML = `
    ${overviewHtml}
    <section class="card collapsible-card">
      <button type="button" class="collapse-head" id="archive-toggle" aria-expanded="${state.archiveOpen}" onclick="toggleArchiveOpen()">
        <div style="min-width:0;text-align:left">
          <h2 id="archive-title" class="section-title serif">${m === "OSYM" ? `Resmî ÖSYM YKS / MSÜ Kayıtları (${archiveCount})` : `Genel Denemeler Arşivi (${archiveCount})`}</h2>
          <p class="section-sub">${archiveSub}</p>
        </div>
        <span class="collapse-pill" id="archive-toggle-pill">${state.archiveOpen ? "Kapat" : "Listeyi Aç"} <span class="chev">▾</span></span>
      </button>
      <div id="archive-collapse" class="collapse-body ${state.archiveOpen ? "" : "hidden"}">
        <div class="tbl-tools" style="margin-bottom:10px">
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
            <button type="button" class="chip-btn" id="archive-sort-net" data-active="${state.archiveSortNet}" onclick="toggleArchiveSortNet()">Net ↓</button>
            ${owner ? `<button type="button" class="mini-action" onclick="exportCSV()">⬇ CSV</button><button type="button" class="mini-action" onclick="exportJSON()">⬇ JSON</button>` : ""}
          </div>
          <input class="search-box" type="search" placeholder="Örn: Özdebir, MSÜ, YKS, 2026..." value="${state.search.replace(/"/g, '&quot;')}" oninput="state.search=this.value;renderArchiveRows()" />
        </div>
        <div class="tbl-wrap">
          <table>
            <thead><tr><th>Tarih</th><th>Tür / Etiket</th><th>Sınav</th><th class="r">Toplam</th></tr></thead>
            <tbody id="archive-tbody"></tbody>
          </table>
        </div>
      </div>
    </section>
  `;
  if (m === "ALL" && owner) renderBranchSection("ALL", "overview-branch-section");
  if (state.archiveOpen) renderArchiveRows();
}

// --- Fullscreen Rotatable Chart Viewer ---
let chartFsRotated = false;
let chartFsBound = false;

function initChartTapFullscreen() {
  if (chartFsBound) return;
  chartFsBound = true;
  document.addEventListener("click", (e) => {
    const scroller = e.target.closest(".chart-tap-fs");
    if (!scroller) return;
    // Let direct data-point taps inspect without forcing fullscreen; tapping chart area/background or KPSS chart opens fullscreen
    const kind = scroller.dataset.fsKind;
    if (kind !== "kpss" && (e.target.closest("g[data-eid]") || e.target.closest("rect[data-subcol]"))) return;
    openChartFullscreen(kind);
  });
  document.addEventListener("dblclick", (e) => {
    const scroller = e.target.closest(".chart-tap-fs");
    if (!scroller) return;
    openChartFullscreen(scroller.dataset.fsKind);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeChartFullscreen();
  });
}

function showChartFsInfo(d, mode, series) {
  const info = document.getElementById("chart-fs-info");
  if (!info || !d) return;
  info.classList.remove("hidden");
  if (mode === "sub" && series) {
    info.innerHTML = `
      <div style="min-width:0">
        <b>${d.osym ? "🏛️ " : ""}${escHtml(d.yayin)} — ${escHtml(d.ad)}</b>
        <span style="color:var(--muted);margin-left:6px" class="num">${d.tarih} · Toplam ${fmtNum(d.toplam)} net</span>
      </div>
      <div class="sub-inspect-vals num">
        ${series.map(s => `<span><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${s.c};margin-right:3px"></span>${s.l} ${fmtNum(d[s.k])}</span>`).join("")}
      </div>
    `;
  } else {
    const lvl = getTargetLevel(d.toplam, DATA.targets[d.tur]);
    info.innerHTML = `
      <div style="min-width:0">
        <b>${d.osym ? `🏛️ ${getOfficialBadgeLabel(d)} · ` : ""}${escHtml(d.yayin)} — ${escHtml(d.ad)}</b>
        <div style="font-size:11.5px;color:var(--muted)" class="num">${d.tarih} · ${d.sezon} · ${formatExamBreakdownHtml(d)}</div>
      </div>
      <div class="num" style="font-size:18px;font-weight:800;color:${lvl.color};white-space:nowrap">${fmtNum(d.toplam)} net <span style="font-size:11px;font-weight:700">(%${lvl.pct})</span></div>
    `;
  }
}

function openChartFullscreen(kind) {
  const overlay = document.getElementById("chart-fs");
  const titleEl = document.getElementById("chart-fs-title");
  const subEl = document.getElementById("chart-fs-sub");
  const legEl = document.getElementById("chart-fs-legend");
  const stage = document.getElementById("chart-fs-stage");
  const info = document.getElementById("chart-fs-info");
  if (!overlay || !stage || !DATA) return;

  chartFsRotated = false;
  overlay.classList.remove("fs-rotated");
  const rotBtn = document.getElementById("chart-fs-rotate-btn");
  if (rotBtn) rotBtn.textContent = "⟳ Yatay Çevir";
  if (info) { info.classList.add("hidden"); info.innerHTML = ""; }
  legEl.innerHTML = "";

  const targetLegendHtml = `
    <span class="leg-item"><span class="dot" style="background:var(--lvl-good)"></span>Yakın (≥%90)</span>
    <span class="leg-item"><span class="dot" style="background:var(--lvl-mid-bar)"></span>Orta (%75–89)</span>
    <span class="leg-item"><span class="dot" style="background:var(--lvl-bad)"></span>Uzak (&lt;%75)</span>
    <span class="leg-item"><span class="diamond"></span>Resmî ÖSYM</span>
    <span class="leg-item"><span class="dash-line"></span>Hedef</span>
    <span class="leg-item"><span class="avg-line"></span>Dönem Ort.</span>
  `;

  if (kind === "timeline" || kind === "mini-tyt" || kind === "mini-ayt") {
    const tur = kind === "mini-tyt" ? "TYT" : (kind === "mini-ayt" ? "AYT" : (state.view === "AYT" ? "AYT" : "TYT"));
    const list = kind === "timeline" ? getFiltered(tur) : DATA.exams.filter(e => e.tur === tur);
    if (!list.length) return;
    titleEl.textContent = `${tur === "TYT" ? "TYT / MSÜ (120 Soru)" : "AYT Sayısal (80 Soru)"} Zaman Çizgisi`;
    subEl.textContent = "Noktaya dokunarak detayı gör · Sağa-sola kaydırabilir veya yatay çevirebilirsin";
    legEl.innerHTML = targetLegendHtml;
    const sel = list.find(x => x.id === state.selectedId) || list[list.length - 1];
    stage.innerHTML = buildTimelineSvg(tur, list, sel.id);
    showChartFsInfo(sel, "timeline");
    stage.querySelectorAll("g[data-eid]").forEach(g => {
      const pick = () => {
        const found = list.find(x => x.id === g.dataset.eid);
        if (found) showChartFsInfo(found, "timeline");
      };
      g.addEventListener("pointerdown", pick);
      g.addEventListener("click", pick);
    });
    requestAnimationFrame(() => { stage.scrollLeft = stage.scrollWidth; });
  } else if (kind === "sub") {
    const tur = state.view === "AYT" ? "AYT" : "TYT";
    const srcSvg = document.querySelector("#sub-svg svg");
    if (!srcSvg) return;
    const list = getFiltered(tur).filter(d => !d.ozet);
    const series = getSubSeries(tur);
    titleEl.textContent = `${tur} Ders Gelişim Eğrileri`;
    subEl.textContent = "Bir sınav sütununa dokunarak ders netlerini gör";
    legEl.innerHTML = series.map(s => `<span class="leg-item"><span class="dot" style="background:${s.c}"></span>${s.l}</span>`).join("");
    stage.innerHTML = "";
    const clone = srcSvg.cloneNode(true);
    clone.style.minWidth = "560px";
    stage.appendChild(clone);
    const sel = list.find(x => x.id === state.subSelectedId) || list[list.length - 1];
    if (sel) showChartFsInfo(sel, "sub", series);
    clone.querySelectorAll("rect[data-subcol]").forEach(r => {
      const pick = () => {
        const found = list.find(x => x.id === r.dataset.subcol);
        if (found) showChartFsInfo(found, "sub", series);
      };
      r.addEventListener("pointerdown", pick);
      r.addEventListener("click", pick);
    });
  } else if (kind === "kpss") {
    const srcSvg = document.querySelector("#kpss-svg-wrap svg");
    if (!srcSvg) return;
    titleEl.textContent = "KPSS & DHBT Puan Grafiği";
    subEl.textContent = "Bağımsız resmî sınav sonuçları";
    stage.innerHTML = "";
    const clone = srcSvg.cloneNode(true);
    clone.style.maxWidth = "none";
    clone.style.minWidth = "620px";
    stage.appendChild(clone);
  } else {
    return;
  }

  overlay.classList.remove("hidden");
  document.body.style.overflow = "hidden";
  tapHaptic(8);
}

async function toggleChartFsRotate() {
  const overlay = document.getElementById("chart-fs");
  const btn = document.getElementById("chart-fs-rotate-btn");
  if (!overlay) return;
  chartFsRotated = !chartFsRotated;
  tapHaptic(8);
  // Try native Screen Orientation API first; always apply CSS rotation fallback when portrait viewport
  try {
    if (chartFsRotated && screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock("landscape");
      overlay.classList.remove("fs-rotated");
      if (btn) btn.textContent = "⟳ Dikey Dön";
      return;
    } else if (!chartFsRotated && screen.orientation && screen.orientation.unlock) {
      screen.orientation.unlock();
    }
  } catch (_) {
    // Fallback to CSS 90deg landscape rotation (works on iOS Safari, iPad & desktop)
  }
  overlay.classList.toggle("fs-rotated", chartFsRotated);
  if (btn) btn.textContent = chartFsRotated ? "⟳ Dikey Dön" : "⟳ Yatay Çevir";
}

function closeChartFullscreen() {
  const overlay = document.getElementById("chart-fs");
  if (!overlay || overlay.classList.contains("hidden")) return;
  overlay.classList.add("hidden");
  overlay.classList.remove("fs-rotated");
  chartFsRotated = false;
  document.body.style.overflow = "";
  try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {}
}

// --- Features #1 (D/Y Auto-Net), #2 (Branch Exams & Per-Series Charts), #5 (Error Tag Analytics), #6 (Direct Cloud Sync) ---
const DRAFTS_KEY = "yks_pano_drafts_v1";
const BRANCH_SUBJECTS = [
  { key: "TYT_TR", group: "TYT", label: "TYT Türkçe", short: "Türkçe", max: 40 },
  { key: "TYT_PAR", group: "TYT", label: "TYT Paragraf", short: "Paragraf", max: 20 },
  { key: "TYT_MAT", group: "TYT", label: "TYT Matematik", short: "Mat", max: 40 },
  { key: "TYT_GEO", group: "TYT", label: "TYT Geometri", short: "Geometri", max: 10 },
  { key: "TYT_FEN", group: "TYT", label: "TYT Fen Bilimleri", short: "Fen", max: 20 },
  { key: "TYT_SOS", group: "TYT", label: "TYT Sosyal", short: "Sosyal", max: 20 },
  { key: "AYT_MAT", group: "AYT", label: "AYT Matematik", short: "AYT Mat", max: 40 },
  { key: "AYT_FIZ", group: "AYT", label: "AYT Fizik", short: "Fizik", max: 14 },
  { key: "AYT_KIM", group: "AYT", label: "AYT Kimya", short: "Kimya", max: 13 },
  { key: "AYT_BIY", group: "AYT", label: "AYT Biyoloji", short: "Biyoloji", max: 13 }
];
const BRANCH_SERIES_PRESETS = {
  TYT_MAT: [
    { label: "Genel", soru: 40 },
    { label: "İlk 12 Konu", soru: 12 },
    { label: "Problemler", soru: 12 },
    { label: "Geometri", soru: 10 }
  ],
  TYT_TR: [
    { label: "Genel", soru: 40 },
    { label: "Paragraf", soru: 20 },
    { label: "Dil Bilgisi", soru: 12 }
  ],
  TYT_PAR: [
    { label: "Genel", soru: 20 },
    { label: "Hız", soru: 25 }
  ],
  TYT_GEO: [
    { label: "Genel", soru: 10 },
    { label: "Üçgenler", soru: 12 }
  ],
  TYT_FEN: [
    { label: "Genel", soru: 20 },
    { label: "Fizik", soru: 7 },
    { label: "Kimya", soru: 7 },
    { label: "Biyoloji", soru: 6 }
  ],
  TYT_SOS: [
    { label: "Genel", soru: 20 },
    { label: "Tarih", soru: 5 },
    { label: "Coğrafya", soru: 5 },
    { label: "Felsefe", soru: 5 },
    { label: "Din", soru: 5 }
  ],
  AYT_MAT: [
    { label: "Genel", soru: 40 },
    { label: "LTİ", soru: 12 },
    { label: "Trigonometri", soru: 10 },
    { label: "Logaritma-Diziler", soru: 10 }
  ],
  AYT_FIZ: [
    { label: "Genel", soru: 14 },
    { label: "Mekanik", soru: 12 },
    { label: "Elektrik-Manyetizma", soru: 12 }
  ],
  AYT_KIM: [
    { label: "Genel", soru: 13 },
    { label: "Organik Kimya", soru: 12 },
    { label: "Denge-Hız", soru: 10 }
  ],
  AYT_BIY: [
    { label: "Genel", soru: 13 },
    { label: "Sistemler", soru: 12 },
    { label: "Genden Proteine", soru: 10 }
  ]
};
const ERROR_TAGS = [
  { id: "sure", icon: "⏱️", label: "Süre Yetmedi", tip: "En çok kayıp süre yönetiminde: branş denemelerinde kronometre tut ve 1,5 dk kuralıyla turlama yap." },
  { id: "dikkat", icon: "👀", label: "Dikkat Hatası", tip: "Dikkat hatası önde: soru kökündeki olumsuz ifadelerin altını çiz ve her bölüm sonunda 3 dk kontrol bırak." },
  { id: "bilgi", icon: "📚", label: "Bilgi Eksiği", tip: "Bilgi eksiği baskın: yanlış çıkan alt kazanımları Tekrar kartlarına ekleyip 15 dk özet tekrarı yap." },
  { id: "stres", icon: "😰", label: "Sınav Stresi", tip: "Sınav stresi etkili: denemeye en güvendiğin dersten başla, ilk 5 soruda ritim kazanıp temposunu sabitle." }
];

let quickTur = "TYT";
let quickInputMode = "NET";
let quickErrorTags = [];
let baseExams = null;
let errSyncTimer = null;

function slugifyTr(str) {
  return String(str || "")
    .replace(/İ/g, "i").replace(/I/g, "i").replace(/ı/g, "i")
    .replace(/ğ/gi, "g").replace(/ü/gi, "u").replace(/ş/gi, "s")
    .replace(/ö/gi, "o").replace(/ç/gi, "c")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function getBranchSeriesKey(b) {
  const sSlug = slugifyTr(b.seri || "");
  const norm = (!sSlug || sSlug === "genel") ? "genel" : sSlug;
  return `${b.dersKey}::${norm}`;
}

function getBranchSeriesTitle(b) {
  const sp = BRANCH_SUBJECTS.find(x => x.key === b.dersKey);
  const rawShort = sp ? sp.short : (b.dersLabel || b.dersKey);
  const baseLabel = sp ? (rawShort.startsWith(sp.group) ? rawShort : `${sp.group} ${rawShort}`) : rawShort;
  const seri = (b.seri || "").trim();
  if (seri && seri.toLowerCase() !== "genel") {
    if (seri.toLowerCase() === "türkçe branş denemesi") return b.yayin ? `${baseLabel} · ${b.yayin}` : baseLabel;
    return `${baseLabel} · ${seri}`;
  }
  return sp ? sp.label : baseLabel;
}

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
    return !baseExams.some(be =>
      be.id === dr.id ||
      (be.tarih === dr.tarih && be.tur === dr.tur && Math.abs(be.toplam - dr.toplam) < 0.01 && (be.yayin || "").toLowerCase() === (dr.yayin || "").toLowerCase())
    );
  });
  DATA.exams = [...baseExams, ...drafts].sort((a, b) => (a.tarih + a.id).localeCompare(b.tarih + b.id));
}

// --- Feature #6: Direct Zero-Server Encrypted Cloud Sync (GitHub Contents API) ---
function getCloudToken() {
  return (localStorage.getItem(GH_TOKEN_KEY) || "").trim();
}
function getCloudConfig() {
  if (DATA && DATA.cloud_sync && DATA.cloud_sync.app_repo) return DATA.cloud_sync;
  try { return JSON.parse(localStorage.getItem(CLOUD_META_KEY) || "null"); }
  catch (_) { return null; }
}
function hasCloudSync() {
  const cfg = getCloudConfig();
  return !!(isRealOwner() && getCloudToken() && cfg && cfg.app_repo);
}
function getPendingSyncCount() {
  if (!isRealOwner()) return 0;
  const base = baseExams || (DATA ? DATA.exams : []);
  const pendingDrafts = loadDrafts().filter(dr =>
    !base.some(be => be.id === dr.id || (be.tarih === dr.tarih && be.tur === dr.tur && Math.abs(be.toplam - dr.toplam) < 0.01 && (be.yayin || "").toLowerCase() === (dr.yayin || "").toLowerCase()))
  );
  const syncedBr = (DATA && Array.isArray(DATA.branch_exams)) ? DATA.branch_exams : [];
  const pendingBr = loadLocalBranches().filter(lb =>
    !syncedBr.some(sb => sb.id === lb.id || (sb.tarih === lb.tarih && getBranchSeriesKey(sb) === getBranchSeriesKey(lb) && Math.abs(sb.net - lb.net) < 0.01))
  );
  return pendingDrafts.length + pendingBr.length;
}
function updateCloudUI() {
  const dot = document.getElementById("cloud-dot");
  const btn = document.getElementById("palette-btn");
  const dBtn = document.getElementById("drawer-cloud-btn");
  const connected = hasCloudSync();
  const pending = getPendingSyncCount();
  if (dot) {
    dot.classList.remove("is-on", "is-pending", "is-syncing");
    if (cloudSyncing) dot.classList.add("is-syncing");
    else if (pending > 0) dot.classList.add("is-pending");
    else if (connected) dot.classList.add("is-on");
  }
  if (btn) {
    if (!isOwner()) {
      btn.title = "Ayarlar ve Temalar";
    } else {
      btn.title = cloudSyncing
        ? "Ayarlar ve Temalar · Buluta işleniyor..."
        : (connected
            ? (pending > 0 ? `Ayarlar ve Temalar · ${pending} kayıt senkron bekliyor` : "Ayarlar ve Temalar · Bulut Aktif ✓")
            : "Ayarlar ve Temalar · Bulut Senkronu Kur");
    }
  }
  if (dBtn) {
    dBtn.textContent = connected
      ? (pending > 0 ? `☁️ Senkronla (${pending})` : "☁️ Bulut Aktif ✓")
      : "☁️ Bulut Senkron Kur";
  }
  updateQuickModalSyncUI();
}
function updateQuickModalSyncUI() {
  const banner = document.getElementById("quick-cloud-banner");
  const sub = document.getElementById("quick-sync-sub");
  const saveBtn = document.getElementById("q-save-btn");
  const connected = hasCloudSync();
  const online = navigator.onLine !== false;
  if (sub) {
    sub.textContent = connected
      ? (online ? "Doğrudan sisteme işlenir · Tüm yönetici cihazları anında güncellenir" : "Çevrimdışı · Cihaza kaydedilir, internet gelince otomatik işlenir")
      : "Net veya D/Y gir · Bulut bağlanırsa tek tıkla sisteme işlenir";
  }
  if (banner) {
    if (!connected) {
      banner.classList.remove("hidden", "is-on");
      banner.classList.add("is-off");
      banner.innerHTML = `<span>☁️ Bulut bağlı değil — kayıt şimdilik bu cihazda tutulur.</span><button type="button" class="mini-action" onclick="openCloudModal()">Bağla (30 sn)</button>`;
    } else if (!online) {
      banner.classList.remove("hidden", "is-on");
      banner.classList.add("is-off");
      banner.innerHTML = `<span>📡 Çevrimdışı — kaydedince kuyruğa alınır, online olunca işlenir.</span>`;
    } else {
      banner.classList.remove("hidden", "is-off");
      banner.classList.add("is-on");
      banner.innerHTML = `<span>☁️ <b>Bulut Senkron Aktif</b> · Kaydettiğin an sisteme ve diğer cihazlara işlenir</span>`;
    }
  }
  if (saveBtn) {
    if (editingExamId || editingBranchId) {
      saveBtn.textContent = connected ? "☁️ Değişiklikleri Kaydet" : "Değişiklikleri Kaydet";
    } else if (quickTur === "BRANS") {
      saveBtn.textContent = connected ? "☁️ Branşı Sisteme İşle" : "Branşa Kaydet";
    } else {
      saveBtn.textContent = connected ? "☁️ Kaydet & Sisteme İşle" : "Grafikte Gör (Taslak)";
    }
  }
}

async function ghGetFile(repo, filePath, branch, token) {
  const url = `https://api.github.com/repos/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}&_=${Date.now()}`;
  const res = await fetch(url, {
    headers: { "Authorization": `Bearer ${token}`, "Accept": "application/vnd.github+json" },
    cache: "no-store"
  });
  if (!res.ok) {
    const err = new Error(`GitHub okuma hatası (${res.status})`);
    err.status = res.status;
    throw err;
  }
  const j = await res.json();
  return { sha: j.sha, text: b64ToUtf8(j.content || "") };
}

async function ghPutFile(repo, filePath, branch, text, sha, message, token) {
  const url = `https://api.github.com/repos/${repo}/contents/${filePath}`;
  const body = { message, content: utf8ToB64(text), branch };
  if (sha) body.sha = sha;
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Accept": "application/vnd.github+json",
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    let msg = `GitHub yazma hatası (${res.status})`;
    try { const ej = await res.json(); if (ej && ej.message) msg = ej.message; } catch (_) {}
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return await res.json();
}

function buildIsolatedSharePayloadFromOwner(ownerData) {
  const shareExams = (ownerData.exams || [])
    .filter(e => e.tur === "TYT" || e.tur === "AYT")
    .map(e => ({
      id: e.id, tarih: e.tarih, sezon: e.sezon, tur: e.tur, yayin: e.yayin, ad: e.ad,
      toplam: e.toplam, ozet: !!e.ozet, osym: !!e.osym,
      rank: e.rank || "—",
      alt: (e.alt || "—").replace(/·\s*OBP:[^·|]*/gi, "").trim() || "—",
      geo: e.geo ?? null,
      ...(e.tur === "TYT"
        ? { tr: e.tr ?? null, sos: e.sos ?? null, mat: e.mat ?? null, fen: e.fen ?? null }
        : { mat: e.mat ?? null, fiz: e.fiz ?? null, kim: e.kim ?? null, biy: e.biy ?? null })
    }));
  const yksOfficial = (ownerData.osym_official || []).filter(o => o.group === "YKS");
  return {
    role: "share",
    build_id: ownerData.build_id,
    updated_at: ownerData.updated_at,
    profile: {
      title: ownerData.profile?.title || "YKS Üssü",
      owner: ownerData.profile?.owner || "",
      goal: "Hedef: Tıp (Sayısal)",
      diploma: null,
      obp: null,
      grade11_tyt_avg: ownerData.profile?.grade11_tyt_avg || "57,25"
    },
    targets: { TYT: ownerData.targets?.TYT ?? 105, AYT: ownerData.targets?.AYT ?? 72 },
    links: [],
    osym_official: yksOfficial,
    exams: shareExams
  };
}

function buildVaultExamRecord(rec, examId) {
  if (rec.isBranch || rec.dersKey) {
    const tur = rec.group === "AYT" ? "AYT-Brans" : "TYT-Brans";
    const entry = { soru: Number(rec.soru || 40), net: Number(rec.net) };
    if (rec.dogru !== null && rec.dogru !== undefined) {
      entry.d = Number(rec.dogru);
      entry.y = Number(rec.yanlis ?? 0);
      entry.b = Math.max(0, entry.soru - entry.d - entry.y);
    }
    const subKey = slugifyTr(rec.dersLabel || rec.dersKey || "brans") || "brans";
    return {
      id: examId,
      tarih: rec.tarih,
      tur,
      yayin: rec.yayin || "Genel",
      ad: rec.ad || "",
      ders_key: rec.dersKey,
      ders_ad: rec.dersLabel || getBranchSeriesTitle(rec),
      seri: (rec.seri || "Genel").trim() || "Genel",
      soru_sayisi: Number(rec.soru || 40),
      sure_dk: rec.sure ?? null,
      dogru: rec.dogru ?? null,
      yanlis: rec.yanlis ?? null,
      hata_etiketleri: Array.isArray(rec.tags) ? rec.tags : [],
      dersler: { [subKey]: entry },
      toplam_net: Number(rec.net),
      toplam_dogru: rec.dogru ?? null,
      toplam_yanlis: rec.yanlis ?? null,
      toplam_bos: entry.b ?? null,
      notlar: rec.notlar || "",
      pwa_id: rec.id
    };
  }
  const dersler = {};
  const addSub = (k, val, maxQ, dyKey) => {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return;
    const obj = { net: Number(val), soru: maxQ };
    const det = rec.dyDetail && rec.dyDetail[dyKey];
    if (det && det.d !== null && det.d !== undefined) {
      obj.d = Number(det.d);
      obj.y = Number(det.y ?? 0);
      obj.b = Math.max(0, maxQ - obj.d - obj.y);
    }
    dersler[k] = obj;
  };
  if (rec.tur === "TYT") {
    addSub("turkce", rec.tr, 40, "tr");
    addSub("sosyal", rec.sos, 20, "sos");
    addSub("matematik", rec.mat, 40, "mat");
    addSub("fen", rec.fen, 20, "fen");
  } else {
    addSub("matematik", rec.mat, 40, "mat");
    addSub("fizik", rec.fiz, 14, "fiz");
    addSub("kimya", rec.kim, 13, "kim");
    addSub("biyoloji", rec.biy, 13, "biy");
  }
  const out = {
    id: examId,
    tarih: rec.tarih,
    tur: rec.tur,
    yayin: rec.yayin || "Genel",
    ad: rec.ad || `${rec.tur} Denemesi`,
    dersler,
    toplam_net: Number(rec.toplam),
    toplam_dogru: null,
    toplam_yanlis: null,
    toplam_bos: null,
    hata_etiketleri: Array.isArray(rec.tags) ? rec.tags : [],
    notlar: (rec.alt && rec.alt !== "Telefondan hızlı taslak girişi") ? rec.alt : "",
    pwa_id: rec.id
  };
  if (rec.geo !== null && rec.geo !== undefined) {
    out.alt_dersler = { geometri: { net: Number(rec.geo) } };
  }
  return out;
}

async function syncVaultBestEffort(vaultOps, commitMsg, cfg, token) {
  if (!cfg || !cfg.vault_repo || !cfg.vault_data_path || !vaultOps) return false;
  try {
    const branch = cfg.branch || "main";
    const vf = await ghGetFile(cfg.vault_repo, cfg.vault_data_path, branch, token);
    const db = JSON.parse(vf.text);
    if (!Array.isArray(db.denemeler)) db.denemeler = [];
    let changed = false;

    if (vaultOps.targets) {
      db.hedef_netler = { ...(db.hedef_netler || {}), ...vaultOps.targets };
      changed = true;
    }
    if (Array.isArray(vaultOps.deleteIds) && vaultOps.deleteIds.length) {
      const delSet = new Set(vaultOps.deleteIds);
      const before = db.denemeler.length;
      db.denemeler = db.denemeler.filter(e => !delSet.has(e.id) && !delSet.has(e.pwa_id));
      if (db.denemeler.length !== before) changed = true;
    }
    if (Array.isArray(vaultOps.editExams)) {
      for (const ex of vaultOps.editExams) {
        const idx = db.denemeler.findIndex(e => e.id === ex.id || e.pwa_id === ex.id);
        if (idx >= 0) {
          db.denemeler[idx] = buildVaultExamRecord(ex, db.denemeler[idx].id);
          changed = true;
        }
      }
    }
    if (Array.isArray(vaultOps.editBranches)) {
      for (const br of vaultOps.editBranches) {
        const idx = db.denemeler.findIndex(e => e.id === br.id || e.pwa_id === br.id);
        if (idx >= 0) {
          db.denemeler[idx] = buildVaultExamRecord({ ...br, isBranch: true }, db.denemeler[idx].id);
          changed = true;
        }
      }
    }
    if (Array.isArray(vaultOps.addExams)) {
      for (const ex of vaultOps.addExams) {
        const exists = db.denemeler.some(e =>
          e.id === ex.id || e.pwa_id === ex.id ||
          (e.tarih === ex.tarih && e.tur === ex.tur && Math.abs(Number(e.toplam_net) - Number(ex.toplam)) < 0.01 && (e.yayin || "").toLowerCase() === (ex.yayin || "").toLowerCase())
        );
        if (!exists) {
          db.last_id = Number(db.last_id || db.denemeler.length) + 1;
          const nextId = "DNM-" + String(db.last_id).padStart(3, "0");
          db.denemeler.push(buildVaultExamRecord(ex, nextId));
          changed = true;
        }
      }
    }
    if (Array.isArray(vaultOps.addBranches)) {
      for (const br of vaultOps.addBranches) {
        const bTur = br.group === "AYT" ? "AYT-Brans" : "TYT-Brans";
        const exists = db.denemeler.some(e =>
          e.id === br.id || e.pwa_id === br.id ||
          (e.tarih === br.tarih && e.tur === bTur && e.ders_key === br.dersKey && slugifyTr(e.seri || "") === slugifyTr(br.seri || "") && Math.abs(Number(e.toplam_net) - Number(br.net)) < 0.01)
        );
        if (!exists) {
          db.last_id = Number(db.last_id || db.denemeler.length) + 1;
          const nextId = "DNM-" + String(db.last_id).padStart(3, "0");
          db.denemeler.push(buildVaultExamRecord(br, nextId));
          changed = true;
        }
      }
    }
    if (!changed) return true;
    db.updated_at = new Date().toISOString().slice(0, 10);
    await ghPutFile(cfg.vault_repo, cfg.vault_data_path, branch, JSON.stringify(db, null, 2) + "\n", vf.sha, commitMsg, token);
    return true;
  } catch (_) {
    return false;
  }
}

async function pushCloudMutation(mutatorFn, commitMsg) {
  const token = getCloudToken();
  const cfg = getCloudConfig();
  const ownerKey = (localStorage.getItem(STORAGE_KEY) || "").trim();
  if (!token || !cfg || !cfg.app_repo || !ownerKey) {
    throw new Error("Bulut senkronu yapılandırılmamış.");
  }
  const branch = cfg.branch || "main";
  cloudSyncing = true;
  updateCloudUI();

  try {
    let lastResult = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const rf = await ghGetFile(cfg.app_repo, "data.enc.json", branch, token);
      const remoteBundle = JSON.parse(rf.text);
      const remoteData = await decryptBundle(remoteBundle, ownerKey);
      if (!Array.isArray(remoteData.exams)) remoteData.exams = [];
      if (!Array.isArray(remoteData.branch_exams)) remoteData.branch_exams = [];
      if (!remoteData.error_tags || typeof remoteData.error_tags !== "object") remoteData.error_tags = {};
      if (!remoteData.branch_targets || typeof remoteData.branch_targets !== "object") remoteData.branch_targets = {};

      const meta = mutatorFn(remoteData) || {};
      const nowIso = new Date().toISOString();
      remoteData.build_id = nowIso.slice(2, 16).replace(/[-:T]/g, "");
      remoteData.updated_at = nowIso.slice(0, 10);
      remoteData.exams.sort((a, b) => (a.tarih + a.id).localeCompare(b.tarih + b.id));
      remoteData.branch_exams.sort((a, b) => (b.tarih + b.id).localeCompare(a.tarih + a.id));

      const encOwner = await encryptBundle(remoteData, ownerKey);
      try {
        await ghPutFile(cfg.app_repo, "data.enc.json", branch, JSON.stringify(encOwner.bundle, null, 2), rf.sha, commitMsg, token);
      } catch (putErr) {
        if (putErr.status === 409 && attempt === 0) continue;
        throw putErr;
      }

      // Update share bundle if general exams or targets changed (strictly isolated!)
      let shareUpdated = false;
      if (meta.shareChanged && remoteData.share_url) {
        const m = String(remoteData.share_url).match(/#s=(.+)$/);
        if (m && m[1]) {
          try {
            const shareKey = m[1].trim();
            const sf = await ghGetFile(cfg.app_repo, "data.share.enc.json", branch, token);
            const sharePayload = buildIsolatedSharePayloadFromOwner(remoteData);
            const encShare = await encryptBundle(sharePayload, shareKey);
            await ghPutFile(cfg.app_repo, "data.share.enc.json", branch, JSON.stringify(encShare.bundle, null, 2), sf.sha, `${commitMsg} (paylaşım)`, token);
            shareUpdated = true;
          } catch (_) {}
        }
      }

      // Best-effort vault repo sync
      const vaultSynced = await syncVaultBestEffort({
        addExams: meta.addExams,
        addBranches: meta.addBranches,
        editExams: meta.editExams,
        editBranches: meta.editBranches,
        deleteIds: meta.deleteIds,
        targets: meta.vaultTargets
      }, commitMsg, cfg, token);

      // Update live in-memory DATA cleanly
      DATA = remoteData;
      baseExams = [...remoteData.exams];
      baseTargets = { TYT: remoteData.targets.TYT, AYT: remoteData.targets.AYT };
      if (remoteData.error_tags) {
        saveErrorTagsMap({ ...remoteData.error_tags, ...loadErrorTagsMap() });
      }
      if (remoteData.branch_targets) {
        saveBranchTargets({ ...remoteData.branch_targets });
      }
      lastResult = { ok: true, shareUpdated, vaultSynced, build_id: remoteData.build_id };
      break;
    }
    return lastResult;
  } finally {
    cloudSyncing = false;
    updateCloudUI();
  }
}

function mergeStudySessions(remoteArr, localArr) {
  const out = [];
  const seen = new Set();
  const keyOf = s => s && (s.id || `${s.date || ""}|${s.subject || ""}|${s.duration || s.mins || ""}|${s.startedAt || ""}`);
  for (const src of [remoteArr || [], localArr || []]) {
    for (const item of src) {
      if (!item) continue;
      const k = keyOf(item);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(item);
    }
  }
  return out;
}

function mergeCurriculum(remoteObj, localObj) {
  const out = {};
  const keys = new Set([...Object.keys(remoteObj || {}), ...Object.keys(localObj || {})]);
  for (const k of keys) {
    const rList = Array.isArray(remoteObj?.[k]) ? remoteObj[k] : [];
    const lList = Array.isArray(localObj?.[k]) ? localObj[k] : [];
    const byId = new Map();
    for (const it of rList) {
      if (it && it.id) byId.set(it.id, { ...it });
    }
    for (const it of lList) {
      if (!it || !it.id) continue;
      if (byId.has(it.id)) {
        const prev = byId.get(it.id);
        byId.set(it.id, { ...prev, ...it, done: !!(prev.done || it.done) });
      } else {
        byId.set(it.id, { ...it });
      }
    }
    out[k] = [...byId.values()];
  }
  return out;
}

function applyDecodedOwnerExtras(decoded) {
  if (!decoded || decoded.role === "share") return;
  if (decoded.cloud_sync && decoded.cloud_sync.app_repo) {
    try { localStorage.setItem(CLOUD_META_KEY, JSON.stringify(decoded.cloud_sync)); } catch (_) {}
  }
  if (decoded.error_tags && typeof decoded.error_tags === "object") {
    saveErrorTagsMap({ ...decoded.error_tags, ...loadErrorTagsMap() });
  }
  if (decoded.branch_targets && typeof decoded.branch_targets === "object") {
    saveBranchTargets({ ...decoded.branch_targets, ...loadBranchTargets() });
  }
  if (Array.isArray(decoded.study_sessions) && decoded.study_sessions.length) {
    let localSess = [];
    try { localSess = JSON.parse(localStorage.getItem(STUDY_SESSIONS_STORAGE) || "[]"); } catch (_) {}
    try { localStorage.setItem(STUDY_SESSIONS_STORAGE, JSON.stringify(mergeStudySessions(decoded.study_sessions, localSess))); } catch (_) {}
  }
  if (decoded.study_curriculum && typeof decoded.study_curriculum === "object" && Object.keys(decoded.study_curriculum).length) {
    let localCur = {};
    try { localCur = JSON.parse(localStorage.getItem(STUDY_CURRICULUM_STORAGE) || "{}"); } catch (_) {}
    try { localStorage.setItem(STUDY_CURRICULUM_STORAGE, JSON.stringify(mergeCurriculum(decoded.study_curriculum, localCur))); } catch (_) {}
  }
  if (decoded.flashcard_progress && typeof decoded.flashcard_progress === "object") {
    saveFcProgress({ ...decoded.flashcard_progress, ...loadFcProgress() });
  }
}

function scheduleExtraCloudSync(kind, forceReplace) {
  if (!isOwner() || !hasCloudSync() || navigator.onLine === false) return;
  if (forceReplace && kind && extraForceFlags[kind] !== undefined) extraForceFlags[kind] = true;
  clearTimeout(extraSyncTimer);
  extraSyncTimer = setTimeout(() => {
    const forceCards = !!extraForceFlags.cards;
    const forceStudy = !!extraForceFlags.study;
    const forceBrTargets = !!extraForceFlags.branch_targets;
    extraForceFlags = { study: false, cards: false, branch_targets: false };
    flushPendingToCloud({
      silent: true,
      forceStudyAndCards: true,
      replaceCards: forceCards,
      replaceStudy: forceStudy,
      replaceBranchTargets: forceBrTargets
    }).catch(() => {});
  }, 1800);
}

async function flushPendingToCloud(opts) {
  const silent = !!(opts && opts.silent);
  const forceExtras = !!(opts && opts.forceStudyAndCards);
  if (!hasCloudSync() || navigator.onLine === false) return { ok: false, reason: "offline" };
  const pendingDrafts = loadDrafts();
  const pendingBranches = loadLocalBranches();
  let savedTargets = null;
  try { savedTargets = JSON.parse(localStorage.getItem(TARGETS_KEY) || "null"); } catch (_) {}
  const errMap = loadErrorTagsMap();
  const brTargets = loadBranchTargets();
  let localSess = [];
  let localCur = {};
  try { localSess = JSON.parse(localStorage.getItem(STUDY_SESSIONS_STORAGE) || "[]"); } catch (_) {}
  try { localCur = JSON.parse(localStorage.getItem(STUDY_CURRICULUM_STORAGE) || "{}"); } catch (_) {}
  const localFc = loadFcProgress();

  if (!pendingDrafts.length && !pendingBranches.length && !savedTargets && !forceExtras) {
    return { ok: true, empty: true };
  }

  const res = await pushCloudMutation(remote => {
    let shareChanged = false;
    const addedExams = [];
    const addedBranches = [];

    for (const dr of pendingDrafts) {
      const clean = { ...dr, draft: false, source: "pwa", rank: dr.rank === "Yerel Taslak" ? "—" : (dr.rank || "—") };
      delete clean.dyDetail;
      const exists = remote.exams.some(e =>
        e.id === clean.id ||
        (e.tarih === clean.tarih && e.tur === clean.tur && Math.abs(e.toplam - clean.toplam) < 0.01 && (e.yayin || "").toLowerCase() === (clean.yayin || "").toLowerCase())
      );
      if (!exists) {
        remote.exams.push(clean);
        addedExams.push(dr);
        shareChanged = true;
      }
    }
    for (const br of pendingBranches) {
      const clean = { ...br, local: false, source: "pwa" };
      const exists = remote.branch_exams.some(b =>
        b.id === clean.id ||
        (b.tarih === clean.tarih && getBranchSeriesKey(b) === getBranchSeriesKey(clean) && Math.abs(b.net - clean.net) < 0.01)
      );
      if (!exists) {
        remote.branch_exams.push(clean);
        addedBranches.push(br);
      }
    }
    if (savedTargets && savedTargets.TYT && savedTargets.AYT) {
      remote.targets = { TYT: Number(savedTargets.TYT), AYT: Number(savedTargets.AYT) };
      shareChanged = true;
    }
    remote.error_tags = { ...(remote.error_tags || {}), ...errMap };
    remote.branch_targets = (opts && opts.replaceBranchTargets)
      ? { ...brTargets }
      : { ...(remote.branch_targets || {}), ...brTargets };
    if (forceExtras || localSess.length) {
      remote.study_sessions = (opts && opts.replaceStudy)
        ? [...localSess]
        : mergeStudySessions(remote.study_sessions || [], localSess);
    }
    if (forceExtras || Object.keys(localCur).length) {
      remote.study_curriculum = (opts && opts.replaceStudy)
        ? { ...localCur }
        : mergeCurriculum(remote.study_curriculum || {}, localCur);
    }
    if (forceExtras || Object.keys(localFc).length) {
      remote.flashcard_progress = (opts && opts.replaceCards)
        ? { ...localFc }
        : { ...(remote.flashcard_progress || {}), ...localFc };
    }

    return {
      shareChanged,
      addExams: addedExams,
      addBranches: addedBranches,
      vaultTargets: savedTargets || null
    };
  }, `pwa: senkron (${pendingDrafts.length} genel, ${pendingBranches.length} branş)`);

  saveDrafts([]);
  saveLocalBranches([]);
  if (savedTargets) localStorage.removeItem(TARGETS_KEY);
  mergeDraftsIntoData();
  resetChartMemo();
  if (pendingDrafts.length || pendingBranches.length || savedTargets || !silent) {
    bootDashboard();
  }
  if (!silent) updateCloudUI();
  return res;
}

function openCloudModal() {
  if (!isOwner()) return;
  const drawer = document.getElementById("theme-drawer");
  if (drawer) drawer.classList.add("hidden");
  const st = document.getElementById("cloud-modal-status");
  if (st) st.textContent = "";
  const modal = document.getElementById("cloud-modal");
  if (modal) modal.classList.remove("hidden");
  if (typeof renderCloudModal === "function") {
    renderCloudModal();
    return;
  }
  const host = document.getElementById("cloud-modal-body");
  if (host) host.innerHTML = `<div style="padding:18px;text-align:center;color:var(--muted);font-size:13px">☁️ Bulut ayarları yükleniyor...</div>`;
  ensureModule("cloud", "./cloud.min.js")
    .then(() => { if (typeof renderCloudModal === "function") renderCloudModal(); })
    .catch(() => { if (host) host.innerHTML = `<div style="padding:18px;text-align:center;color:var(--terra);font-size:13px">Bulut modülü yüklenemedi. İnternet bağlantını kontrol et.</div>`; });
}
function closeCloudModal() {
  const modal = document.getElementById("cloud-modal");
  if (modal) modal.classList.add("hidden");
}

// --- Feature #5: Error Tags Persistence & Live Toggling (Owner-Only) ---
function loadErrorTagsMap() {
  try { return JSON.parse(localStorage.getItem(ERROR_TAGS_KEY) || "{}"); }
  catch (_) { return {}; }
}
function saveErrorTagsMap(map) {
  localStorage.setItem(ERROR_TAGS_KEY, JSON.stringify(map));
}
function getExamErrorTags(id) {
  const map = loadErrorTagsMap();
  return Array.isArray(map[id]) ? map[id] : [];
}
function toggleExamErrorTag(id, tagId) {
  if (!isOwner() || !id) return;
  const map = loadErrorTagsMap();
  const cur = new Set(Array.isArray(map[id]) ? map[id] : []);
  if (cur.has(tagId)) cur.delete(tagId); else cur.add(tagId);
  if (cur.size) map[id] = [...cur]; else delete map[id];
  saveErrorTagsMap(map);
  tapHaptic(6);
  const found = DATA && DATA.exams.find(x => x.id === id);
  if (found) renderInspect(found);
  if (state.view === "TYT" || state.view === "AYT") renderErrorAnalytics(state.view);
  if (hasCloudSync() && navigator.onLine !== false) {
    clearTimeout(errSyncTimer);
    errSyncTimer = setTimeout(() => {
      const latestMap = loadErrorTagsMap();
      pushCloudMutation(remote => {
        remote.error_tags = { ...(remote.error_tags || {}), ...latestMap };
        if (!latestMap[id]) delete remote.error_tags[id];
        return { shareChanged: false };
      }, `pwa: hata etiketi güncellendi (${id})`).catch(() => {});
    }, 1500);
  }
}

function renderErrorAnalytics(tur) {
  const host = document.getElementById("error-analytics-section");
  if (!host) return;
  if (!isOwner()) { host.classList.add("hidden"); return; }
  host.classList.remove("hidden");
  const map = loadErrorTagsMap();
  const validIds = new Set([
    ...DATA.exams.filter(e => e.tur === tur).map(e => e.id),
    ...getAllBranches(tur).map(b => b.id)
  ]);
  const counts = {};
  ERROR_TAGS.forEach(t => { counts[t.id] = 0; });
  let taggedExamCount = 0;
  let totalHits = 0;
  for (const [id, tags] of Object.entries(map)) {
    if (!validIds.has(id) || !Array.isArray(tags) || !tags.length) continue;
    taggedExamCount += 1;
    for (const t of tags) {
      if (counts[t] !== undefined) { counts[t] += 1; totalHits += 1; }
    }
  }
  const ranked = [...ERROR_TAGS].map(t => ({ ...t, count: counts[t.id], pct: totalHits ? Math.round((counts[t.id] / totalHits) * 100) : 0 }))
    .sort((a, b) => b.count - a.count);
  const top = ranked[0];

  host.innerHTML = `
    <div class="section-head">
      <div>
        <h2 class="section-title serif">🔍 Hata Etiketi Mini Analizi (${tur}) 🔐</h2>
        <p class="section-sub">${taggedExamCount ? `${taggedExamCount} etiketli sınav/branş kaydından net kaybı dağılımı` : "Grafikte herhangi bir denemeye dokunup alttaki hata etiketlerini işaretle"}</p>
      </div>
      ${taggedExamCount ? `<span class="tag terra">${taggedExamCount} kayıt</span>` : `<span class="tag">Hazır</span>`}
    </div>
    ${!taggedExamCount ? `
      <div style="font-size:12.5px;color:var(--muted);line-height:1.5">
        Henüz <b>${tur}</b> için hata etiketi işaretlenmedi. Yukarıdaki zaman çizgisinden bir sınava dokunup <b>⏱️ Süre</b>, <b>👀 Dikkat</b>, <b>📚 Bilgi</b> veya <b>😰 Stres</b> seçtiğinde burada otomatik kayıp analizi oluşur.
      </div>
    ` : `
      <div class="err-bars">
        ${ranked.map(r => `
          <div>
            <div class="err-bar-head">
              <span><b>${r.icon} ${r.label}</b></span>
              <span class="num"><b>${r.count}</b> kez <span style="color:var(--muted)">(%${r.pct})</span></span>
            </div>
            <div class="sbar-bg tall"><div class="sbar-fill-new" style="width:${r.pct}%;background:${r.id === top.id ? 'var(--terra)' : 'var(--c1)'}"></div></div>
          </div>
        `).join("")}
      </div>
      <div class="err-insight">
        <b>Koçluk Notu (${top.icon} ${top.label} · %${top.pct}):</b> ${top.tip}
      </div>
    `}
  `;
}

// --- Feature #2: Branch Exam Tracker & Dynamic Per-Series Progress Charts ---
function loadLocalBranches() {
  try { return JSON.parse(localStorage.getItem(BRANCH_KEY) || "[]"); }
  catch (_) { return []; }
}
function saveLocalBranches(arr) {
  localStorage.setItem(BRANCH_KEY, JSON.stringify(arr));
}
function getAllBranches(group) {
  if (!isOwner()) return [];
  const synced = (DATA && Array.isArray(DATA.branch_exams)) ? DATA.branch_exams : [];
  const local = loadLocalBranches().filter(lb =>
    !synced.some(sb => sb.id === lb.id || (sb.tarih === lb.tarih && getBranchSeriesKey(sb) === getBranchSeriesKey(lb) && Math.abs(sb.net - lb.net) < 0.01))
  );
  let all = [...synced, ...local].map(b => ({
    ...b,
    seri: (b.seri || "Genel").trim() || "Genel",
    seriesKey: getBranchSeriesKey(b),
    seriesTitle: getBranchSeriesTitle(b)
  }));
  if (group && group !== "ALL") all = all.filter(b => b.group === group);
  return all.sort((a, b) => (b.tarih + b.id).localeCompare(a.tarih + a.id));
}

async function deleteBranchExam(id) {
  if (!isOwner() || !id) return;
  const localList = loadLocalBranches();
  const isLocal = localList.some(b => b.id === id);
  if (isLocal) saveLocalBranches(localList.filter(b => b.id !== id));
  const map = loadErrorTagsMap();
  if (map[id]) { delete map[id]; saveErrorTagsMap(map); }
  if (DATA && Array.isArray(DATA.branch_exams)) {
    DATA.branch_exams = DATA.branch_exams.filter(b => b.id !== id);
  }
  if (state.branchSelectedId === id) state.branchSelectedId = null;
  refreshActiveBranchView();
  updateCloudUI();
  if (!isLocal && hasCloudSync() && navigator.onLine !== false) {
    try {
      await pushCloudMutation(remote => {
        remote.branch_exams = (remote.branch_exams || []).filter(b => b.id !== id);
        if (remote.error_tags && remote.error_tags[id]) delete remote.error_tags[id];
        return { shareChanged: false, deleteIds: [id] };
      }, `pwa: branş denemesi silindi (${id})`);
    } catch (_) {}
  }
}

function setBranchFilter(key) {
  state.branchFilter = key;
  state.branchSelectedId = null;
  state.branchListExpanded = false;
  tapHaptic(6);
  refreshActiveBranchView();
}

function selectBranchPoint(id) {
  state.branchSelectedId = id;
  tapHaptic(5);
  refreshActiveBranchView();
}

function toggleBranchListExpanded() {
  state.branchListExpanded = !state.branchListExpanded;
  refreshActiveBranchView();
}

function openQuickAddForSeries(dersKey, seri, soru) {
  openQuickAdd("BRANS");
  const sel = document.getElementById("q-brans-ders");
  if (sel && dersKey) sel.value = dersKey;
  onBranchSubjectChange();
  const seriInp = document.getElementById("q-brans-seri");
  if (seriInp) seriInp.value = (seri && seri !== "Genel") ? seri : "";
  const soruInp = document.getElementById("q-brans-soru");
  if (soruInp && soru) soruInp.value = String(soru);
  syncBranchSeriesChipHighlight();
  renderQuickSubjectFields();
}

function loadBranchTargets() {
  try { return JSON.parse(localStorage.getItem(BRANCH_TARGETS_KEY) || "{}"); }
  catch (_) { return {}; }
}
function saveBranchTargets(map) {
  localStorage.setItem(BRANCH_TARGETS_KEY, JSON.stringify(map));
}
function setBranchSeriesTarget(seriesKey, maxSoru, title) {
  if (!isOwner() || !seriesKey) return;
  const map = loadBranchTargets();
  const cur = map[seriesKey];
  const raw = prompt(`${title || "Branş serisi"} hedef neti (0–${maxSoru}, temizlemek için boş bırak):`, cur !== undefined ? String(cur) : "");
  if (raw === null) return;
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed) {
    delete map[seriesKey];
  } else {
    const val = parseFloat(trimmed);
    if (Number.isNaN(val) || val < 0 || val > maxSoru) {
      alert(`Lütfen 0 ile ${maxSoru} arasında geçerli bir net gir.`);
      return;
    }
    map[seriesKey] = Math.round(val * 100) / 100;
  }
  saveBranchTargets(map);
  if (typeof scheduleExtraCloudSync === "function") scheduleExtraCloudSync("branch_targets", true);
  refreshActiveBranchView();
}

function computeBranchVsGeneralDiagnostics(scope, seriesList) {
  if (!DATA || !Array.isArray(DATA.exams) || !seriesList.length) return [];
  const MAP = {
    TYT_TR: { tur: "TYT", k: "tr", max: 40, label: "TYT Türkçe" },
    TYT_MAT: { tur: "TYT", k: "mat", max: 40, label: "TYT Mat" },
    TYT_FEN: { tur: "TYT", k: "fen", max: 20, label: "TYT Fen" },
    TYT_SOS: { tur: "TYT", k: "sos", max: 20, label: "TYT Sosyal" },
    AYT_MAT: { tur: "AYT", k: "mat", max: 40, label: "AYT Mat" },
    AYT_FIZ: { tur: "AYT", k: "fiz", max: 14, label: "AYT Fizik" },
    AYT_KIM: { tur: "AYT", k: "kim", max: 13, label: "AYT Kimya" },
    AYT_BIY: { tur: "AYT", k: "biy", max: 13, label: "AYT Biyoloji" }
  };
  const last3Cache = {};
  const getLast3Pct = (spec) => {
    if (!last3Cache[spec.tur]) {
      last3Cache[spec.tur] = DATA.exams.filter(e => e.tur === spec.tur && !e.ozet).slice(-3);
    }
    const rows = last3Cache[spec.tur].filter(e => e[spec.k] !== null && e[spec.k] !== undefined);
    if (!rows.length) return null;
    const meanNet = avg(rows.map(e => e[spec.k]));
    return meanNet !== null ? (meanNet / spec.max) * 100 : null;
  };
  const out = [];
  const seenDers = new Set();
  for (const s of seriesList) {
    const spec = MAP[s.dersKey];
    if (!spec || s.pct === null) continue;
    if (scope !== "ALL" && spec.tur !== scope) continue;
    if (seenDers.has(s.dersKey)) continue;
    const genPct = getLast3Pct(spec);
    if (genPct === null) continue;
    seenDers.add(s.dersKey);
    const brPct = Math.round(s.pct);
    const gPct = Math.round(genPct);
    const gap = brPct - gPct;
    if (gap >= 15) {
      out.push({
        cls: "is-warn",
        html: `<b>⏱️ ${escHtml(spec.label)} Kıyaslaması:</b> Branşta <b>%${brPct}</b> (${escHtml(s.seri)}), son 3 genel denemede <b>%${gPct}</b> → <b>${gap} puan</b> fark var. Bilgi sağlam; süre/turlama yönetimine odaklanılabilir.`
      });
    } else if (gap <= -12) {
      out.push({
        cls: "is-good",
        html: `<b>💡 ${escHtml(spec.label)} Kıyaslaması:</b> Son 3 genel denemede <b>%${gPct}</b>, branşta <b>%${brPct}</b>. Zor branş serisi çözüyor olabilirsin; genel deneme performansın güçlü.`
      });
    } else {
      out.push({
        cls: "is-good",
        html: `<b>✓ ${escHtml(spec.label)} Kıyaslaması:</b> Branş <b>%${brPct}</b> ↔ Son 3 genel <b>%${gPct}</b> — dengeli yansıma.`
      });
    }
    if (out.length >= 2) break;
  }
  return out;
}

function renderBranchSeriesSvg(itemsChrono, compact, selectedId, targetNet) {
  const W = compact ? 360 : (itemsChrono.length <= 4 ? 360 : Math.max(540, itemsChrono.length * 64 + 80));
  const H = compact ? 132 : 210;
  const pad = compact
    ? { top: 22, right: 18, bottom: 26, left: 32 }
    : { top: 28, right: 26, bottom: 38, left: 40 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const hasTarget = typeof targetNet === "number" && !Number.isNaN(targetNet) && targetNet > 0;
  const maxSoru = Math.max(...itemsChrono.map(b => Number(b.soru || 20)), hasTarget ? targetNet : 1, 1);
  const nets = itemsChrono.map(b => Number(b.net));
  const rawMin = Math.min(...nets, ...(hasTarget ? [targetNet] : []));
  const rawMax = Math.max(...nets, ...(hasTarget ? [targetNet] : []));
  const span = Math.max(2, rawMax - rawMin);
  const minVal = Math.max(0, Math.floor(rawMin - Math.max(1.5, span * 0.25)));
  const maxVal = Math.min(maxSoru, Math.max(minVal + 2, Math.ceil(rawMax + Math.max(1.5, span * 0.2))));

  const xAt = i => itemsChrono.length === 1
    ? pad.left + plotW / 2
    : pad.left + (i / (itemsChrono.length - 1)) * plotW;
  const yAt = v => pad.top + plotH - ((v - minVal) / (maxVal - minVal)) * plotH;

  const gradId = "bg-" + slugifyTr(itemsChrono[0]?.seriesKey || "s") + (compact ? "-c" : "-f");
  let svg = `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--c1)" stop-opacity="0.22"/><stop offset="100%" stop-color="var(--c1)" stop-opacity="0.01"/></linearGradient></defs>`;

  const ticks = compact ? 3 : 4;
  for (let t = 0; t <= ticks; t++) {
    const v = minVal + ((maxVal - minVal) * t) / ticks;
    const y = yAt(v);
    svg += `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-dasharray="3 3" />`;
    svg += `<text x="${pad.left - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="var(--muted)" style="font-size:${compact ? 9.5 : 10.5}px">${fmtNum(Math.round(v * 10) / 10)}</text>`;
  }

  if (hasTarget) {
    const ty = yAt(targetNet);
    svg += `<line x1="${pad.left}" y1="${ty.toFixed(1)}" x2="${W - pad.right}" y2="${ty.toFixed(1)}" stroke="var(--lvl-good)" stroke-width="1.5" stroke-dasharray="6 4" opacity="0.9" />`;
    if (!compact) {
      svg += `<text x="${pad.left + 4}" y="${(ty - 5).toFixed(1)}" text-anchor="start" fill="var(--lvl-good)" style="font-size:10px;font-weight:700">Hedef: ${fmtNum(targetNet)}</text>`;
    }
  }

  const avgNet = avg(nets);
  if (avgNet !== null && itemsChrono.length >= 2) {
    const ay = yAt(avgNet);
    svg += `<line x1="${pad.left}" y1="${ay.toFixed(1)}" x2="${W - pad.right}" y2="${ay.toFixed(1)}" stroke="var(--gold-strong)" stroke-width="1.3" stroke-dasharray="4 4" opacity="0.8" />`;
    if (!compact) {
      svg += `<text x="${W - pad.right}" y="${(ay - 5).toFixed(1)}" text-anchor="end" fill="var(--gold-strong)" style="font-size:10px;font-weight:700">Ort: ${fmtNum(avgNet)}</text>`;
    }
  }

  const pts = itemsChrono.map((b, i) => ({ x: xAt(i), y: yAt(Number(b.net)), b }));

  if (pts.length >= 2) {
    const polyPts = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const areaPts = `${pts[0].x.toFixed(1)},${(pad.top + plotH).toFixed(1)} ${polyPts} ${pts[pts.length - 1].x.toFixed(1)},${(pad.top + plotH).toFixed(1)}`;
    svg += `<polygon points="${areaPts}" fill="url(#${gradId})" />`;
    svg += `<polyline fill="none" stroke="var(--c1)" stroke-width="${compact ? 2.2 : 2.6}" stroke-linejoin="round" stroke-linecap="round" points="${polyPts}" />`;
  }

  pts.forEach((p, idx) => {
    const isSel = !compact && p.b.id === selectedId;
    const isLast = idx === pts.length - 1;
    const r = compact ? (isLast ? 4.2 : 3.2) : (isSel ? 6.5 : 4.8);
    const fill = isSel ? "var(--terra)" : (isLast ? "var(--gold-strong)" : "var(--c1)");
    const showVal = !compact || pts.length <= 7 || isLast || idx === 0;
    const clickAttr = compact ? "" : ` style="cursor:pointer" onclick="selectBranchPoint('${p.b.id}')"`;

    svg += `<g${clickAttr}>`;
    if (!compact) svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="16" fill="transparent" />`;
    svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${fill}" stroke="var(--card)" stroke-width="1.8" />`;
    if (showVal) {
      svg += `<text x="${p.x.toFixed(1)}" y="${(p.y - (compact ? 7 : 10)).toFixed(1)}" text-anchor="middle" fill="${isSel ? 'var(--terra)' : 'var(--fg)'}" style="font-size:${compact ? 9.5 : 11}px;font-weight:700">${fmtNum(p.b.net)}</text>`;
    }
    const showDate = !compact || pts.length <= 5 || idx === 0 || isLast;
    if (showDate) {
      const lbl = p.b.ad && !compact && p.b.ad.length <= 10 ? p.b.ad : fmtDateShort(p.b.tarih).replace(/\s*'\d+/, "");
      svg += `<text x="${p.x.toFixed(1)}" y="${(H - (compact ? 7 : 12)).toFixed(1)}" text-anchor="middle" fill="var(--muted)" style="font-size:${compact ? 9 : 10}px">${escHtml(lbl)}</text>`;
    }
    svg += `</g>`;
  });

  if (pts.length === 1 && compact) {
    svg += `<text x="${(pad.left + plotW / 2).toFixed(1)}" y="${(pad.top + plotH - 6).toFixed(1)}" text-anchor="middle" fill="var(--muted)" style="font-size:9.5px">2. denemeyi ekleyince eğri çizilir</text>`;
  }

  const minW = (compact || itemsChrono.length <= 4) ? 240 : Math.min(W, 480);
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;min-width:${minW}px;height:auto;display:block">${svg}</svg>`;
}

function refreshActiveBranchView() {
  if (state.view === "ALL") {
    renderBranchSection("ALL", "overview-branch-section");
  } else if (state.view === "TYT" || state.view === "AYT") {
    renderBranchSection(state.view, "branch-section");
    renderErrorAnalytics(state.view);
  }
}

function renderBranchSection(tur, targetHostId) {
  const host = document.getElementById(targetHostId || "branch-section");
  if (!host) return;
  if (!isOwner()) { host.classList.add("hidden"); return; }
  host.classList.remove("hidden");

  const scope = tur || "ALL";
  const all = getAllBranches(scope);
  const brTargets = loadBranchTargets();
  // Group into distinct dynamic series (e.g., "TYT Mat · İlk 12 Konu", "TYT Paragraf", etc.)
  const seriesMap = new Map();
  for (const b of all) {
    if (!seriesMap.has(b.seriesKey)) {
      seriesMap.set(b.seriesKey, {
        key: b.seriesKey,
        title: b.seriesTitle,
        dersKey: b.dersKey,
        seri: b.seri,
        defaultSoru: b.soru,
        itemsDesc: []
      });
    }
    seriesMap.get(b.seriesKey).itemsDesc.push(b);
  }
  const seriesList = [...seriesMap.values()].map(s => {
    const chrono = [...s.itemsDesc].sort((a, b) => (a.tarih + a.id).localeCompare(b.tarih + b.id));
    const latest = chrono[chrono.length - 1];
    const prev = chrono.length >= 2 ? chrono[chrono.length - 2] : null;
    const delta = prev ? Math.round((latest.net - prev.net) * 100) / 100 : null;
    const best = chrono.reduce((a, b) => b.net > a.net ? b : a);
    const mean = avg(chrono.map(x => x.net));
    const pct = avg(chrono.map(x => x.soru > 0 ? (x.net / x.soru) * 100 : null));
    const targetNet = typeof brTargets[s.key] === "number" ? brTargets[s.key] : null;
    const pubSet = [...new Set(chrono.map(x => (x.yayin || "").trim()).filter(Boolean))];
    const missingPubs = pubSet.filter(p => !s.title.toLowerCase().includes(p.toLowerCase()));
    const pubLabel = missingPubs.join(" · ");
    return { ...s, chrono, latest, delta, best, mean, pct, targetNet, pubLabel };
  });

  if (state.branchFilter !== "ALL" && !seriesMap.has(state.branchFilter)) {
    state.branchFilter = "ALL";
  }

  const activeSeries = state.branchFilter !== "ALL" ? seriesList.find(s => s.key === state.branchFilter) : null;
  const filtered = activeSeries ? activeSeries.itemsDesc : all;
  const avgNet = avg(filtered.map(b => b.net));
  const avgPct = avg(filtered.map(b => b.soru > 0 ? (b.net / b.soru) * 100 : null));
  const best = filtered.length ? filtered.reduce((a, b) => (b.net / (b.soru || 1)) > (a.net / (a.soru || 1)) ? b : a) : null;
  const durations = filtered.map(b => b.sure).filter(x => x !== null && x !== undefined && x > 0);
  const avgDur = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;
  const errMap = loadErrorTagsMap();
  const diagnostics = computeBranchVsGeneralDiagnostics(scope, activeSeries ? [activeSeries] : seriesList);

  let focusHtml = "";
  if (activeSeries) {
    const selItem = activeSeries.chrono.find(x => x.id === state.branchSelectedId) || activeSeries.latest;
    const selPct = selItem.soru > 0 ? Math.round((selItem.net / selItem.soru) * 100) : 0;
    const selDy = (selItem.dogru !== null && selItem.dogru !== undefined) ? ` · ${selItem.dogru}D ${selItem.yanlis ?? 0}Y` : "";
    const selTags = errMap[selItem.id] || selItem.tags || [];
    const safeTitle = escHtml(activeSeries.title).replace(/'/g, "\\'");
    focusHtml = `
      <div class="branch-focus-box">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <button type="button" class="mini-action" onclick="setBranchFilter('ALL')">← Tüm Seriler</button>
            <b style="font-size:14.5px">${escHtml(activeSeries.title)}${activeSeries.pubLabel ? ` <span style="font-size:11.5px;font-weight:500;color:var(--muted)">· ${escHtml(activeSeries.pubLabel)}</span>` : ""}</b>
            <span class="tag gold">${activeSeries.chrono.length} deneme</span>
            <button type="button" class="mini-action" onclick="setBranchSeriesTarget('${activeSeries.key}',${activeSeries.defaultSoru},'${safeTitle}')" title="Grafik hedef net çizgisini ayarla">${activeSeries.targetNet !== null ? `Hedef: ${fmtNum(activeSeries.targetNet)} ✎` : "+ Hedef"}</button>
          </div>
          <button type="button" class="mini-action" style="background:var(--gold);color:var(--gold-fg);border-color:transparent" onclick="openQuickAddForSeries('${activeSeries.dersKey}','${escHtml(activeSeries.seri).replace(/'/g, "\\'")}',${activeSeries.defaultSoru})">+ Bu Seriye Ekle</button>
        </div>
        <div class="branch-chart-wrap">${renderBranchSeriesSvg(activeSeries.chrono, false, selItem.id, activeSeries.targetNet)}</div>
        <div class="inspect-bar" style="margin-top:0">
          <div style="min-width:0">
            <div style="font-weight:700;font-size:13px">${escHtml(selItem.yayin)}${selItem.ad ? " — " + escHtml(selItem.ad) : ""} <span style="color:var(--muted);font-weight:500">· ${fmtDateShort(selItem.tarih)}</span></div>
            <div style="font-size:11.5px;color:var(--muted)" class="num">
              <b>${fmtNum(selItem.net)} / ${selItem.soru}</b> (%${selPct})${selDy}${selItem.sure ? ` · ⏱️ ${selItem.sure} dk` : ""}${selItem.notlar ? ` · ${escHtml(selItem.notlar)}` : ""}
            </div>
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
            ${selTags.map(tid => { const td = ERROR_TAGS.find(x => x.id === tid); return td ? `<span class="tag terra" style="font-size:10.5px;padding:2px 8px">${td.icon} ${td.label}</span>` : ""; }).join("")}
            <button type="button" class="mini-action" style="padding:3px 7px;font-size:10.5px" onclick="editBranchExam('${selItem.id}')" title="Düzenle" aria-label="Branş kaydını düzenle">✎</button>
            <button type="button" class="mini-action" style="padding:3px 8px;font-size:10.5px" onclick="deleteBranchExam('${selItem.id}')">Sil</button>
          </div>
        </div>
      </div>
    `;
  } else if (seriesList.length) {
    focusHtml = `
      <div class="branch-series-grid">
        ${seriesList.map(s => {
          const dTxt = s.delta !== null
            ? `<span class="tag ${s.delta >= 0 ? 'sage' : 'terra'}" style="font-size:10.5px">${s.delta >= 0 ? "+" : ""}${fmtNum(s.delta)} ${s.delta >= 0 ? "↑" : "↓"}</span>`
            : `<span class="tag gold" style="font-size:10.5px">${fmtNum(s.latest.net)}/${s.latest.soru}</span>`;
          const sDurs = s.chrono.map(b => b.sure).filter(x => x !== null && x !== undefined && x > 0);
          const sAvgDur = sDurs.length ? Math.round((sDurs.reduce((a, b) => a + b, 0) / sDurs.length) * 10) / 10 : null;
          const durChip = sAvgDur !== null ? ` · Ort ${fmtNum(sAvgDur)} dk` : "";
          return `
            <div class="branch-series-card" onclick="setBranchFilter('${s.key}')">
              <div class="branch-series-head">
                <div style="min-width:0">
                  <div class="branch-series-title">${escHtml(s.title)}${s.pubLabel ? ` <span style="font-size:11px;font-weight:500;color:var(--muted);white-space:nowrap">· ${escHtml(s.pubLabel)}</span>` : ""}</div>
                  <div class="branch-series-sub num">${s.chrono.length} deneme · Ort ${fmtNum(s.mean)}/${s.latest.soru} (%${s.pct !== null ? Math.round(s.pct) : "—"})${s.targetNet !== null ? ` · Hedef ${fmtNum(s.targetNet)}` : ""}</div>
                </div>
                ${dTxt}
              </div>
              <div class="branch-chart-wrap">${renderBranchSeriesSvg(s.chrono, true, null, s.targetNet)}</div>
              <div class="branch-series-foot num">
                <span>Rekor: <b style="color:var(--sage)">${fmtNum(s.best.net)}</b> · Son: <b>${fmtNum(s.latest.net)}</b>${durChip}</span>
                <span style="color:var(--gold-strong);font-weight:700">Grafiği Aç →</span>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  const shownList = state.branchListExpanded ? filtered : filtered.slice(0, 5);
  const diagHtml = (activeSeries && diagnostics.length)
    ? `<div class="diag-list">${diagnostics.map(d => `<div class="diag-banner ${d.cls}">${d.html}</div>`).join("")}</div>`
    : "";

  host.innerHTML = `
    <div class="section-head">
      <div>
        <h2 class="section-title serif">${scope === "ALL" ? "Branş Denemeleri" : scope + " Branş Denemeleri"}</h2>
        <p class="section-sub num">${all.length} deneme · ${seriesList.length} seri</p>
      </div>
      <button type="button" class="mini-action" style="background:var(--gold);color:var(--gold-fg);border-color:transparent" onclick="openQuickAdd('BRANS')">+ Ekle</button>
    </div>

    ${!all.length ? `
      <div style="display:flex;flex-direction:column;gap:10px">
        <div style="font-size:12.5px;color:var(--muted);line-height:1.55">
          Henüz ${scope === "ALL" ? "" : `<b>${scope}</b> `}branş denemesi eklenmedi. Yeni bir seri eklediğinde burada kendi grafiği oluşur.
        </div>
        <div class="chip-row">
          ${scope !== "AYT" ? `
            <button type="button" class="chip-btn" onclick="openQuickAddForSeries('TYT_MAT','İlk 12 Konu',12)">+ TYT Mat · İlk 12 Konu</button>
            <button type="button" class="chip-btn" onclick="openQuickAddForSeries('TYT_MAT','Problemler',12)">+ TYT Mat · Problemler</button>
            <button type="button" class="chip-btn" onclick="openQuickAddForSeries('TYT_TR','Paragraf',20)">+ TYT Paragraf</button>
            <button type="button" class="chip-btn" onclick="openQuickAddForSeries('TYT_FEN','Genel',20)">+ TYT Fen</button>
          ` : `
            <button type="button" class="chip-btn" onclick="openQuickAddForSeries('AYT_MAT','Genel',40)">+ AYT Matematik</button>
            <button type="button" class="chip-btn" onclick="openQuickAddForSeries('AYT_FIZ','Genel',14)">+ AYT Fizik</button>
            <button type="button" class="chip-btn" onclick="openQuickAddForSeries('AYT_KIM','Organik Kimya',12)">+ AYT Organik Kimya</button>
            <button type="button" class="chip-btn" onclick="openQuickAddForSeries('AYT_BIY','Sistemler',12)">+ AYT Biyoloji</button>
          `}
        </div>
      </div>
    ` : `
      <div class="chip-row" style="margin-bottom:12px">
        <button type="button" class="chip-btn" data-active="${state.branchFilter==='ALL'}" onclick="setBranchFilter('ALL')">Tümü (${all.length})</button>
        ${seriesList.map(s => `<button type="button" class="chip-btn" data-active="${state.branchFilter===s.key}" onclick="setBranchFilter('${s.key}')">${escHtml(s.title)}${s.pubLabel ? ` <span style="opacity:.68;font-weight:500">· ${escHtml(s.pubLabel)}</span>` : ""} (${s.chrono.length})</button>`).join("")}
      </div>

      ${diagHtml}
      ${focusHtml}

      ${activeSeries ? `
      <div class="grid-4" style="margin-bottom:12px">
        <div class="kpi-mini">
          <div class="kpi-mini-label">Deneme Sayısı</div>
          <div class="kpi-mini-val num">${filtered.length}</div>
          <div class="kpi-mini-sub">${escHtml(activeSeries.title)}${activeSeries.pubLabel ? ` · ${escHtml(activeSeries.pubLabel)}` : ""}</div>
        </div>
        <div class="kpi-mini">
          <div class="kpi-mini-label">Ortalama Net</div>
          <div class="kpi-mini-val num">${fmtNum(avgNet)}</div>
          <div class="kpi-mini-sub">Başarı: %${avgPct !== null ? Math.round(avgPct) : "—"}</div>
        </div>
        <div class="kpi-mini">
          <div class="kpi-mini-label">En Yüksek</div>
          <div class="kpi-mini-val num" style="color:var(--sage)">${best ? fmtNum(best.net) + "/" + best.soru : "—"}</div>
          <div class="kpi-mini-sub">${best ? escHtml(best.yayin) : "—"}</div>
        </div>
        <div class="kpi-mini">
          <div class="kpi-mini-label">Ort. Süre</div>
          <div class="kpi-mini-val num">${avgDur !== null ? avgDur + " dk" : "—"}</div>
          <div class="kpi-mini-sub">${durations.length ? durations.length + " süreli kayıt" : "Süre girilmedi"}</div>
        </div>
      </div>
      ` : ""}
    `}
  `;
}

// --- Upgraded Quick Exam Modal (TYT / AYT / Branş + Series × Net / D-Y + Error Tags + Direct Cloud Sync) ---
function populateBranchSelect() {
  const sel = document.getElementById("q-brans-ders");
  if (!sel || sel.options.length > 0) return;
  const tytOpts = BRANCH_SUBJECTS.filter(s => s.group === "TYT").map(s => `<option value="${s.key}">${s.label} (${s.max} soru)</option>`).join("");
  const aytOpts = BRANCH_SUBJECTS.filter(s => s.group === "AYT").map(s => `<option value="${s.key}">${s.label} (${s.max} soru)</option>`).join("");
  sel.innerHTML = `<optgroup label="TYT Branş">${tytOpts}</optgroup><optgroup label="AYT Sayısal Branş">${aytOpts}</optgroup>`;
}

function getSelectedBranchSpec() {
  const key = document.getElementById("q-brans-ders")?.value || "TYT_MAT";
  return BRANCH_SUBJECTS.find(s => s.key === key) || BRANCH_SUBJECTS[0];
}

function renderBranchSeriesChips() {
  const host = document.getElementById("q-brans-seri-chips");
  if (!host) return;
  const sp = getSelectedBranchSpec();
  const presets = BRANCH_SERIES_PRESETS[sp.key] || [{ label: "Genel", soru: sp.max }];
  // Also include any custom series user already created for this subject
  const existing = getAllBranches().filter(b => b.dersKey === sp.key);
  const seen = new Set(presets.map(p => slugifyTr(p.label)));
  const combined = [...presets];
  for (const ex of existing) {
    const sl = slugifyTr(ex.seri);
    if (sl && !seen.has(sl)) {
      seen.add(sl);
      combined.push({ label: ex.seri, soru: ex.soru });
    }
  }
  const curVal = slugifyTr(document.getElementById("q-brans-seri")?.value || "genel") || "genel";
  host.innerHTML = combined.map(p => {
    const isAct = slugifyTr(p.label) === curVal;
    return `<button type="button" class="chip-btn" data-sp="${escHtml(p.label)}" data-active="${isAct}" onclick="pickBranchSeriesPreset('${escHtml(p.label).replace(/'/g, "\\'")}',${p.soru})">${escHtml(p.label)} (${p.soru})</button>`;
  }).join("");
}

function pickBranchSeriesPreset(label, soru) {
  const inp = document.getElementById("q-brans-seri");
  if (inp) inp.value = label === "Genel" ? "" : label;
  const soruInp = document.getElementById("q-brans-soru");
  if (soruInp && soru) soruInp.value = String(soru);
  syncBranchSeriesChipHighlight();
  renderQuickSubjectFields();
  recalcQuickTotal();
}

function syncBranchSeriesChipHighlight() {
  const curVal = slugifyTr(document.getElementById("q-brans-seri")?.value || "genel") || "genel";
  document.querySelectorAll("#q-brans-seri-chips [data-sp]").forEach(el => {
    el.dataset.active = String(slugifyTr(el.dataset.sp) === curVal);
  });
}

function onBranchSubjectChange() {
  const sp = getSelectedBranchSpec();
  const soruInp = document.getElementById("q-brans-soru");
  if (soruInp) soruInp.value = String(sp.max);
  const seriInp = document.getElementById("q-brans-seri");
  if (seriInp) seriInp.value = "";
  renderBranchSeriesChips();
  renderQuickSubjectFields();
  recalcQuickTotal();
}

function getQuickSubjectSpecs() {
  if (quickTur === "BRANS") {
    const sp = getSelectedBranchSpec();
    const maxSoru = Math.max(1, parseInt(document.getElementById("q-brans-soru")?.value, 10) || sp.max);
    const seri = (document.getElementById("q-brans-seri")?.value || "").trim();
    const lbl = seri && seri.toLowerCase() !== "genel" ? `${sp.short} · ${seri}` : sp.label;
    return [{ key: "brans", id: "qs-brans", label: lbl, max: maxSoru }];
  }
  if (quickTur === "TYT") {
    return [
      { key: "tr", id: "qs-tr", label: "Türkçe", max: 40 },
      { key: "sos", id: "qs-sos", label: "Sosyal", max: 20 },
      { key: "mat", id: "qs-mat", label: "Matematik", max: 40 },
      { key: "fen", id: "qs-fen", label: "Fen", max: 20 }
    ];
  }
  return [
    { key: "mat", id: "qs-mat", label: "AYT Mat", max: 40 },
    { key: "fiz", id: "qs-fiz", label: "Fizik", max: 14 },
    { key: "kim", id: "qs-kim", label: "Kimya", max: 13 },
    { key: "biy", id: "qs-biy", label: "Biyoloji", max: 13 }
  ];
}

function renderQuickSubjectFields() {
  const host = document.getElementById("q-subjects");
  const specs = getQuickSubjectSpecs();
  if (quickInputMode === "DY") {
    host.innerHTML = `
      <div class="dy-list">
        ${specs.map(f => `
          <div class="dy-row" id="dyrow-${f.key}">
            <div class="dy-subj">${escHtml(f.label)}<small>Max ${f.max} soru</small></div>
            <input id="${f.id}-d" class="dy-inp num" type="number" min="0" max="${f.max}" step="1" placeholder="D" aria-label="${escHtml(f.label)} Doğru" oninput="recalcQuickTotal()" />
            <input id="${f.id}-y" class="dy-inp num" type="number" min="0" max="${f.max}" step="1" placeholder="Y" aria-label="${escHtml(f.label)} Yanlış" oninput="recalcQuickTotal()" />
            <div class="dy-net-badge num" id="dynet-${f.key}">— net</div>
          </div>
        `).join("")}
      </div>
    `;
  } else {
    host.innerHTML = specs.map(f => `
      <div class="f-group">
        <label class="f-label" for="${f.id}">${escHtml(f.label)} (${f.max})</label>
        <input id="${f.id}" class="f-input num" type="number" step="0.25" max="${f.max}" placeholder="Net" oninput="recalcQuickTotal()" />
      </div>
    `).join("");
  }
}

function renderQuickErrorTags() {
  const host = document.getElementById("q-error-tags");
  if (!host) return;
  host.innerHTML = ERROR_TAGS.map(tg => `
    <button type="button" class="etag-chip" data-active="${quickErrorTags.includes(tg.id)}" onclick="toggleQuickErrorTag('${tg.id}')">${tg.icon} ${tg.label}</button>
  `).join("");
}

function toggleQuickErrorTag(tagId) {
  if (quickErrorTags.includes(tagId)) quickErrorTags = quickErrorTags.filter(x => x !== tagId);
  else quickErrorTags.push(tagId);
  renderQuickErrorTags();
}

function setQuickInputMode(mode) {
  quickInputMode = mode;
  document.getElementById("q-mode-net").dataset.active = (mode === "NET");
  document.getElementById("q-mode-dy").dataset.active = (mode === "DY");
  renderQuickSubjectFields();
  document.getElementById("q-toplam").value = "";
}

function setQuickTur(t) {
  quickTur = t;
  document.getElementById("q-tur-tyt").dataset.active = (t === "TYT");
  document.getElementById("q-tur-ayt").dataset.active = (t === "AYT");
  document.getElementById("q-tur-brans").dataset.active = (t === "BRANS");
  const brBox = document.getElementById("q-branch-box");
  const geoWrap = document.getElementById("q-geo-wrap");
  if (t === "BRANS") {
    populateBranchSelect();
    if (brBox) brBox.classList.remove("hidden");
    if (geoWrap) geoWrap.classList.add("hidden");
    const sp = getSelectedBranchSpec();
    const soruInp = document.getElementById("q-brans-soru");
    if (soruInp && !soruInp.value) soruInp.value = String(sp.max);
    renderBranchSeriesChips();
  } else {
    if (brBox) brBox.classList.add("hidden");
    if (geoWrap) geoWrap.classList.remove("hidden");
  }
  updateQuickModalSyncUI();
  renderQuickSubjectFields();
  document.getElementById("q-toplam").value = "";
}

function computeSubjectValues() {
  const specs = getQuickSubjectSpecs();
  const out = {};
  let sum = 0;
  let filled = 0;
  let overLimit = false;
  for (const f of specs) {
    if (quickInputMode === "DY") {
      const dRaw = document.getElementById(`${f.id}-d`)?.value;
      const yRaw = document.getElementById(`${f.id}-y`)?.value;
      const d = dRaw !== "" && dRaw !== undefined ? parseFloat(dRaw) : NaN;
      const y = yRaw !== "" && yRaw !== undefined ? parseFloat(yRaw) : NaN;
      const rowEl = document.getElementById(`dyrow-${f.key}`);
      const badgeEl = document.getElementById(`dynet-${f.key}`);
      if (!Number.isNaN(d) || !Number.isNaN(y)) {
        const dv = Number.isNaN(d) ? 0 : d;
        const yv = Number.isNaN(y) ? 0 : y;
        const bad = dv < 0 || yv < 0 || (dv + yv) > f.max;
        if (bad) overLimit = true;
        const net = Math.round((dv - yv / 4) * 100) / 100;
        out[f.key] = { net, d: dv, y: yv, bad };
        sum += net;
        filled += 1;
        if (rowEl) rowEl.classList.toggle("dy-err", bad);
        if (badgeEl) badgeEl.textContent = bad ? `⚠️ >${f.max}` : `${fmtNum(net)} net`;
      } else {
        out[f.key] = { net: null, d: null, y: null, bad: false };
        if (rowEl) rowEl.classList.remove("dy-err");
        if (badgeEl) badgeEl.textContent = "— net";
      }
    } else {
      const v = parseFloat(document.getElementById(f.id)?.value);
      if (!Number.isNaN(v)) {
        out[f.key] = { net: Math.round(v * 100) / 100, d: null, y: null, bad: false };
        sum += v;
        filled += 1;
      } else {
        out[f.key] = { net: null, d: null, y: null, bad: false };
      }
    }
  }
  return { out, sum: Math.round(sum * 100) / 100, filled, overLimit };
}

function recalcQuickTotal() {
  const res = computeSubjectValues();
  if (res.filled > 0) {
    document.getElementById("q-toplam").value = res.sum.toString();
  }
}

function openQuickAdd(initialTur) {
  if (!isOwner()) return;
  editingExamId = null;
  editingBranchId = null;
  const titleEl = document.getElementById("quick-title");
  if (titleEl) titleEl.textContent = "Hızlı Deneme Girişi";
  document.getElementById("q-tarih").value = new Date().toISOString().slice(0, 10);
  document.getElementById("q-yayin").value = "";
  document.getElementById("q-ad").value = "";
  document.getElementById("q-geo").value = "";
  document.getElementById("q-toplam").value = "";
  document.getElementById("q-not").value = "";
  const sureEl = document.getElementById("q-brans-sure");
  if (sureEl) sureEl.value = "";
  const seriEl = document.getElementById("q-brans-seri");
  if (seriEl) seriEl.value = "";
  document.getElementById("quick-status").textContent = "";
  quickErrorTags = [];
  renderQuickErrorTags();
  populateBranchSelect();
  if (initialTur === "BRANS" && state.view === "AYT") {
    const sel = document.getElementById("q-brans-ders");
    if (sel) sel.value = "AYT_MAT";
  } else if (initialTur === "BRANS") {
    const sel = document.getElementById("q-brans-ders");
    if (sel) sel.value = "TYT_MAT";
  }
  const targetTur = initialTur || (state.view === "AYT" ? "AYT" : "TYT");
  setQuickTur(targetTur);
  if (targetTur === "BRANS") onBranchSubjectChange();
  updateQuickModalSyncUI();
  document.getElementById("quick-modal").classList.remove("hidden");
}

function editExamRecord(id) {
  if (!isOwner() || !id || !DATA) return;
  const ex = (DATA.exams || []).find(e => e.id === id);
  if (!ex) return;
  openQuickAdd(ex.tur);
  editingExamId = ex.id;
  editingBranchId = null;
  const titleEl = document.getElementById("quick-title");
  if (titleEl) titleEl.textContent = "Denemeyi Düzenle";
  document.getElementById("q-tarih").value = ex.tarih || new Date().toISOString().slice(0, 10);
  document.getElementById("q-yayin").value = ex.yayin || "";
  document.getElementById("q-ad").value = ex.ad || "";
  document.getElementById("q-geo").value = (ex.geo !== null && ex.geo !== undefined) ? String(ex.geo) : "";
  document.getElementById("q-not").value = (ex.alt && ex.alt !== "—" && ex.alt !== "Telefondan hızlı taslak girişi") ? ex.alt : "";
  quickErrorTags = [...(loadErrorTagsMap()[ex.id] || ex.tags || [])];
  renderQuickErrorTags();
  setQuickInputMode("NET");
  setQuickTur(ex.tur);
  const subKeys = ex.tur === "TYT" ? ["tr", "sos", "mat", "fen"] : ["mat", "fiz", "kim", "biy"];
  for (const k of subKeys) {
    const el = document.getElementById(`qs-${k}`);
    if (el && ex[k] !== null && ex[k] !== undefined) el.value = String(ex[k]);
  }
  document.getElementById("q-toplam").value = String(ex.toplam ?? "");
  updateQuickModalSyncUI();
}

function editBranchExam(id) {
  if (!isOwner() || !id) return;
  const br = getAllBranches("ALL").find(b => b.id === id);
  if (!br) return;
  openQuickAdd("BRANS");
  editingBranchId = br.id;
  editingExamId = null;
  const titleEl = document.getElementById("quick-title");
  if (titleEl) titleEl.textContent = "Branş Denemesini Düzenle";
  document.getElementById("q-tarih").value = br.tarih || new Date().toISOString().slice(0, 10);
  document.getElementById("q-yayin").value = br.yayin || "";
  document.getElementById("q-ad").value = br.ad || "";
  const sel = document.getElementById("q-brans-ders");
  if (sel && br.dersKey) sel.value = br.dersKey;
  onBranchSubjectChange();
  const seriEl = document.getElementById("q-brans-seri");
  if (seriEl) seriEl.value = (br.seri && br.seri !== "Genel") ? br.seri : "";
  const soruEl = document.getElementById("q-brans-soru");
  if (soruEl && br.soru) soruEl.value = String(br.soru);
  const sureEl = document.getElementById("q-brans-sure");
  if (sureEl) sureEl.value = (br.sure !== null && br.sure !== undefined) ? String(br.sure) : "";
  document.getElementById("q-not").value = br.notlar || "";
  quickErrorTags = [...(loadErrorTagsMap()[br.id] || br.tags || [])];
  renderQuickErrorTags();
  syncBranchSeriesChipHighlight();
  if (br.dogru !== null && br.dogru !== undefined) {
    setQuickInputMode("DY");
    const dEl = document.getElementById("qs-brans-d");
    const yEl = document.getElementById("qs-brans-y");
    if (dEl) dEl.value = String(br.dogru);
    if (yEl) yEl.value = String(br.yanlis ?? 0);
    recalcQuickTotal();
  } else {
    setQuickInputMode("NET");
    const nEl = document.getElementById("qs-brans");
    if (nEl) nEl.value = String(br.net ?? "");
    document.getElementById("q-toplam").value = String(br.net ?? "");
  }
  updateQuickModalSyncUI();
}

function closeQuickAdd() {
  editingExamId = null;
  editingBranchId = null;
  document.getElementById("quick-modal").classList.add("hidden");
}

function readQuickForm() {
  const tarih = document.getElementById("q-tarih").value || new Date().toISOString().slice(0, 10);
  const yayin = (document.getElementById("q-yayin").value || "Genel").trim();
  const notlar = (document.getElementById("q-not").value || "").trim();
  const calc = computeSubjectValues();
  if (calc.overLimit) return { error: "Doğru + Yanlış toplamı dersin soru sayısını geçemez!" };

  let toplam = parseFloat(document.getElementById("q-toplam").value);
  if (Number.isNaN(toplam) && calc.filled > 0) toplam = calc.sum;
  if (Number.isNaN(toplam)) return null;
  toplam = Math.round(toplam * 100) / 100;

  if (quickTur === "BRANS") {
    const sp = getSelectedBranchSpec();
    const seri = (document.getElementById("q-brans-seri")?.value || "").trim() || "Genel";
    const soru = Math.max(1, parseInt(document.getElementById("q-brans-soru")?.value, 10) || sp.max);
    const sureRaw = parseInt(document.getElementById("q-brans-sure")?.value, 10);
    const ad = (document.getElementById("q-ad").value || "").trim();
    const bInfo = calc.out.brans || {};
    const existingBr = editingBranchId ? getAllBranches("ALL").find(b => b.id === editingBranchId) : null;
    const rec = {
      isBranch: true,
      id: editingBranchId || ("BRANS-" + Date.now().toString(36)),
      tarih,
      group: sp.group,
      dersKey: sp.key,
      dersLabel: sp.label,
      seri,
      soru,
      sure: Number.isNaN(sureRaw) ? null : sureRaw,
      yayin,
      ad,
      net: toplam,
      dogru: bInfo.d ?? null,
      yanlis: bInfo.y ?? null,
      tags: [...quickErrorTags],
      notlar,
      local: existingBr ? !!existingBr.local : true,
      source: existingBr ? (existingBr.source || "pwa") : "pwa"
    };
    rec.seriesKey = getBranchSeriesKey(rec);
    rec.seriesTitle = getBranchSeriesTitle(rec);
    return rec;
  }

  const ad = (document.getElementById("q-ad").value || `${quickTur} Denemesi`).trim();
  const geoRaw = parseFloat(document.getElementById("q-geo").value);
  const geo = Number.isNaN(geoRaw) ? null : geoRaw;
  const existingEx = editingExamId && DATA ? (DATA.exams || []).find(e => e.id === editingExamId) : null;
  const rec = {
    id: editingExamId || ("PWA-" + Date.now().toString(36)),
    tarih,
    sezon: tarih >= "2026-08-01" ? "2026-27" : (tarih >= "2025-07-01" ? "2025-26" : "2024-25"),
    tur: quickTur,
    yayin,
    ad,
    geo,
    osym: existingEx ? !!existingEx.osym : false,
    draft: existingEx ? !!existingEx.draft : true,
    source: existingEx ? (existingEx.source || "pwa") : "pwa",
    rank: existingEx ? (existingEx.rank || "—") : "Yerel Taslak",
    alt: notlar || (existingEx ? (existingEx.alt || "—") : "Telefondan hızlı taslak girişi"),
    tags: [...quickErrorTags],
    dyDetail: calc.out
  };

  if (quickTur === "TYT") {
    rec.tr = calc.out.tr?.net ?? null;
    rec.sos = calc.out.sos?.net ?? null;
    rec.mat = calc.out.mat?.net ?? null;
    rec.fen = calc.out.fen?.net ?? null;
    rec.ozet = [rec.tr, rec.sos, rec.mat, rec.fen].every(x => x === null);
  } else {
    rec.mat = calc.out.mat?.net ?? null;
    rec.fiz = calc.out.fiz?.net ?? null;
    rec.kim = calc.out.kim?.net ?? null;
    rec.biy = calc.out.biy?.net ?? null;
    rec.ozet = [rec.mat, rec.fiz, rec.kim, rec.biy].every(x => x === null);
  }
  rec.toplam = toplam;
  return rec;
}

async function saveQuickDraft() {
  if (!isOwner()) return;
  const st = document.getElementById("quick-status");
  const saveBtn = document.getElementById("q-save-btn");
  const wasEditingExam = !!editingExamId;
  const wasEditingBranch = !!editingBranchId;
  const rec = readQuickForm();
  if (!rec) {
    st.style.color = "var(--terra)";
    st.textContent = "En azından toplam net veya ders D/Y bilgisi girmelisin.";
    return;
  }
  if (rec.error) {
    st.style.color = "var(--terra)";
    st.textContent = "⚠️ " + rec.error;
    return;
  }
  const errMap = loadErrorTagsMap();
  if (rec.tags && rec.tags.length) errMap[rec.id] = rec.tags;
  else if (wasEditingExam || wasEditingBranch) delete errMap[rec.id];
  saveErrorTagsMap(errMap);

  // 1. Instant local update (zero lag, works offline too)
  let updatedSyncedDirect = false;
  if (rec.isBranch) {
    const list = loadLocalBranches();
    const lIdx = list.findIndex(b => b.id === rec.id);
    if (wasEditingBranch && lIdx >= 0) {
      list[lIdx] = rec;
      saveLocalBranches(list);
    } else if (wasEditingBranch && DATA && Array.isArray(DATA.branch_exams)) {
      const sIdx = DATA.branch_exams.findIndex(b => b.id === rec.id);
      if (sIdx >= 0) { DATA.branch_exams[sIdx] = { ...rec, local: false }; updatedSyncedDirect = true; }
      else { list.push(rec); saveLocalBranches(list); }
    } else {
      list.push(rec);
      saveLocalBranches(list);
    }
    state.branchFilter = rec.seriesKey;
    state.branchSelectedId = rec.id;
    if (state.view !== "ALL" && state.view !== rec.group) setView(rec.group);
    refreshActiveBranchView();
  } else {
    const drafts = loadDrafts();
    const dIdx = drafts.findIndex(d => d.id === rec.id);
    if (wasEditingExam && dIdx >= 0) {
      drafts[dIdx] = rec;
      saveDrafts(drafts);
    } else if (wasEditingExam && baseExams && baseExams.some(e => e.id === rec.id)) {
      baseExams = baseExams.map(e => e.id === rec.id ? { ...rec, draft: false } : e);
      updatedSyncedDirect = true;
    } else {
      drafts.push(rec);
      saveDrafts(drafts);
    }
    mergeDraftsIntoData();
    resetChartMemo();
    bootDashboard();
    setView(rec.tur);
  }
  updateCloudUI();

  // 2. Direct Cloud Sync if configured & online
  if (hasCloudSync() && navigator.onLine !== false) {
    if (saveBtn) saveBtn.disabled = true;
    st.style.color = "var(--muted)";
    st.textContent = "☁️ Sisteme ve tüm yönetici cihazlarına işleniyor...";
    try {
      let res = null;
      if (updatedSyncedDirect) {
        if (rec.isBranch) {
          const clean = { ...rec, local: false };
          res = await pushCloudMutation(remote => {
            const idx = (remote.branch_exams || []).findIndex(b => b.id === clean.id);
            if (idx >= 0) remote.branch_exams[idx] = clean; else remote.branch_exams.push(clean);
            if (clean.tags && clean.tags.length) remote.error_tags[clean.id] = clean.tags;
            else if (remote.error_tags) delete remote.error_tags[clean.id];
            return { shareChanged: false, editBranches: [clean] };
          }, `pwa: branş güncellendi (${rec.id})`);
        } else {
          const clean = { ...rec, draft: false };
          delete clean.dyDetail;
          res = await pushCloudMutation(remote => {
            const idx = (remote.exams || []).findIndex(e => e.id === clean.id);
            if (idx >= 0) remote.exams[idx] = clean; else remote.exams.push(clean);
            if (clean.tags && clean.tags.length) remote.error_tags[clean.id] = clean.tags;
            else if (remote.error_tags) delete remote.error_tags[clean.id];
            return { shareChanged: true, editExams: [rec] };
          }, `pwa: deneme güncellendi (${rec.id})`);
        }
        mergeDraftsIntoData();
        resetChartMemo();
        bootDashboard();
      } else {
        res = await flushPendingToCloud({ silent: false });
      }
      st.style.color = "var(--sage)";
      if (wasEditingExam || wasEditingBranch) {
        st.textContent = `☁️ Değişiklikler sisteme işlendi!${res && res.vaultSynced ? " (Uygulama + Beyin)" : ""}`;
      } else if (rec.isBranch) {
        st.textContent = `☁️ ${rec.seriesTitle} branşı sisteme işlendi!${res && res.vaultSynced ? " (Uygulama + Beyin)" : " (Tüm cihazlarda aktif)"}`;
      } else {
        st.textContent = `☁️ ${rec.tur} denemesi sisteme işlendi!${res && res.vaultSynced ? " (Uygulama + Paylaşım + Beyin)" : " (Tüm cihazlarda aktif)"}`;
      }
      setTimeout(closeQuickAdd, 1050);
    } catch (e) {
      st.style.color = "var(--gold-strong)";
      st.textContent = `✓ Cihaza kaydedildi (Bulut kuyruğunda: ${e.message || "ağ hatası"})`;
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
    return;
  }

  st.style.color = "var(--sage)";
  st.textContent = (wasEditingExam || wasEditingBranch)
    ? "✓ Değişiklikler bu cihaza kaydedildi."
    : (rec.isBranch
      ? `✓ ${rec.seriesTitle} eklendi ve grafiği açıldı! (Bulut bağlanınca otomatik işlenir)`
      : "✓ Grafiğe eklendi! Tüm cihazlara otomatik işlemek için yukarıdan ☁️ Bulut Senkronu açabilirsin.");
  if (wasEditingExam || wasEditingBranch) setTimeout(closeQuickAdd, 900);
}

async function copyQuickForChat() {
  if (!isOwner()) return;
  const st = document.getElementById("quick-status");
  const rec = readQuickForm();
  if (!rec || rec.error) {
    st.style.color = "var(--terra)";
    st.textContent = rec && rec.error ? "⚠️ " + rec.error : "Kopyalamak için önce net veya D/Y gir.";
    return;
  }
  const tagText = (rec.tags && rec.tags.length)
    ? ` | Hata: ${rec.tags.map(id => ERROR_TAGS.find(t => t.id === id)?.label || id).join(", ")}`
    : "";

  let msg = "";
  if (rec.isBranch) {
    const dyPart = rec.dogru !== null ? ` (${rec.dogru}D ${rec.yanlis ?? 0}Y)` : "";
    const surePart = rec.sure ? ` | Süre: ${rec.sure} dk` : "";
    const notPart = rec.notlar ? ` | Not: ${rec.notlar}` : "";
    msg = `deneme ekle — ${rec.tarih} | ${rec.group}-Brans | ${rec.seriesTitle} (${rec.soru} soru) | ${rec.yayin}${rec.ad ? " " + rec.ad : ""} | Net: ${rec.net}${dyPart}${surePart}${tagText}${notPart}`;
  } else {
    const fmtSub = (lbl, key, val) => {
      if (val === null || val === undefined) return `${lbl}: -`;
      const det = rec.dyDetail && rec.dyDetail[key];
      const dy = (det && det.d !== null) ? ` (${det.d}D ${det.y ?? 0}Y)` : "";
      return `${lbl}: ${val}${dy}`;
    };
    const dersLine = rec.ozet
      ? `Toplam Net: ${rec.toplam}`
      : (rec.tur === "TYT"
          ? `${fmtSub("Türkçe", "tr", rec.tr)}, ${fmtSub("Sosyal", "sos", rec.sos)}, ${fmtSub("Mat", "mat", rec.mat)}${rec.geo !== null ? ` (Geo: ${rec.geo})` : ""}, ${fmtSub("Fen", "fen", rec.fen)} → Toplam: ${rec.toplam}`
          : `${fmtSub("Mat", "mat", rec.mat)}${rec.geo !== null ? ` (Geo: ${rec.geo})` : ""}, ${fmtSub("Fizik", "fiz", rec.fiz)}, ${fmtSub("Kimya", "kim", rec.kim)}, ${fmtSub("Biyo", "biy", rec.biy)} → Toplam: ${rec.toplam}`);
    msg = `deneme ekle — ${rec.tarih} | ${rec.tur} | ${rec.yayin} ${rec.ad} | ${dersLine}${tagText}${rec.alt && rec.alt !== "Telefondan hızlı taslak girişi" ? ` | Not: ${rec.alt}` : ""}`;
  }
  try {
    await navigator.clipboard.writeText(msg);
    st.style.color = "var(--sage)";
    st.textContent = "✓ Panoya kopyalandı! Sohbete yapıştırıp gönderdiğinde kalıcı kaydedilir.";
  } catch (_) {
    prompt("Kopyalamak için seç:", msg);
  }
}

async function deleteExamRecord(id) {
  if (!isOwner() || !id) return;
  const localDrafts = loadDrafts();
  const wasDraft = localDrafts.some(d => d.id === id);
  if (wasDraft) saveDrafts(localDrafts.filter(d => d.id !== id));
  if (baseExams) baseExams = baseExams.filter(e => e.id !== id);
  if (DATA && Array.isArray(DATA.exams)) DATA.exams = DATA.exams.filter(e => e.id !== id);
  const map = loadErrorTagsMap();
  if (map[id]) { delete map[id]; saveErrorTagsMap(map); }
  mergeDraftsIntoData();
  resetChartMemo();
  bootDashboard();
  if (!wasDraft && hasCloudSync() && navigator.onLine !== false) {
    try {
      await pushCloudMutation(remote => {
        remote.exams = (remote.exams || []).filter(e => e.id !== id);
        if (remote.error_tags && remote.error_tags[id]) delete remote.error_tags[id];
        return { shareChanged: true, deleteIds: [id] };
      }, `pwa: deneme silindi (${id})`);
    } catch (_) {}
  }
}
function deleteLocalDraft(id) { return deleteExamRecord(id); }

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
  let studySessions = [];
  let curriculum = {};
  try { studySessions = JSON.parse(localStorage.getItem("yks_study_sessions_v1") || "[]"); } catch (_) {}
  try { curriculum = JSON.parse(localStorage.getItem("yks_study_curriculum_v1") || "{}"); } catch (_) {}
  const out = {
    exported_at: new Date().toISOString(),
    profile: DATA.profile,
    targets: DATA.targets,
    osym_official: DATA.osym_official,
    exams: DATA.exams,
    branch_exams: getAllBranches(),
    error_tags: loadErrorTagsMap(),
    study_sessions: studySessions,
    curriculum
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

// --- Lazy-Load Module Engine (Loads cards / sim / study / report / cloud on demand) ---
const __loadedMods = new Set();
const __loadingMods = new Map();
function ensureModule(name, src) {
  if (name === "cards" && typeof renderCards === "function") return Promise.resolve();
  if (name === "sim" && typeof renderSim === "function") return Promise.resolve();
  if (name === "study" && typeof renderStudy === "function") return Promise.resolve();
  if (name === "report" && typeof renderAndPrintReport === "function") return Promise.resolve();
  if (name === "cloud" && typeof renderCloudModal === "function") return Promise.resolve();
  if (__loadedMods.has(name)) return Promise.resolve();
  if (__loadingMods.has(name)) return __loadingMods.get(name);
  const p = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    const ver = (typeof DATA !== "undefined" && DATA && DATA.build_id) ? `?b=${encodeURIComponent(DATA.build_id)}` : "";
    s.src = src + ver;
    s.async = true;
    s.onload = () => { __loadedMods.add(name); __loadingMods.delete(name); resolve(); };
    s.onerror = () => { __loadingMods.delete(name); reject(new Error(name + " yüklenemedi")); };
    document.head.appendChild(s);
  });
  __loadingMods.set(name, p);
  return p;
}

// --- Priority #5: Clean A4 PDF / Counselor Report (Lazy-loaded from report.min.js) ---
function printReport() {
  if (!DATA) return;
  if (typeof renderAndPrintReport === "function") {
    renderAndPrintReport();
    return;
  }
  ensureModule("report", "./report.min.js")
    .then(() => { if (typeof renderAndPrintReport === "function") renderAndPrintReport(); else window.print(); })
    .catch(() => { alert("Rapor modülü yüklenemedi. İnternet bağlantını kontrol et."); });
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
    renderBranchSection(state.view);
    renderErrorAnalytics(state.view);
  } else if (state.view === "CARDS") {
    if (typeof renderCards === "function") {
      renderCards();
    } else {
      const vc = document.getElementById("view-cards");
      if (vc) vc.innerHTML = `<section class="card" style="text-align:center;padding:32px;color:var(--muted)">🧠 Tekrar modülü yükleniyor...</section>`;
      ensureModule("cards", "./cards.min.js")
        .then(() => { if (state.view === "CARDS" && typeof renderCards === "function") renderCards(); })
        .catch(() => { if (vc) vc.innerHTML = `<section class="card" style="text-align:center;padding:24px;color:var(--terra)">Tekrar modülü yüklenemedi. İnternet bağlantını kontrol et.</section>`; });
    }
  } else if (state.view === "SIM") {
    if (typeof renderSim === "function") {
      renderSim();
    } else {
      const vs = document.getElementById("view-sim");
      if (vs) vs.innerHTML = `<section class="card" style="text-align:center;padding:32px;color:var(--muted)">🩺 Devlet Tıp Simülatörü yükleniyor...</section>`;
      ensureModule("sim", "./sim.min.js")
        .then(() => { if (state.view === "SIM" && typeof renderSim === "function") renderSim(); })
        .catch(() => { if (vs) vs.innerHTML = `<section class="card" style="text-align:center;padding:24px;color:var(--terra)">Simülatör modülü yüklenemedi. İnternet bağlantını kontrol et.</section>`; });
    }
  } else if (state.view === "STUDY") {
    if (typeof renderStudy === "function") {
      renderStudy();
    } else {
      const vst = document.getElementById("view-study");
      if (vst) vst.innerHTML = `<section class="card" style="text-align:center;padding:32px;color:var(--muted)">⏱️ Çalışma & Müfredat modülü yükleniyor...</section>`;
      ensureModule("study", "./study.min.js")
        .then(() => { if (state.view === "STUDY" && typeof renderStudy === "function") renderStudy(); })
        .catch(() => { if (vst) vst.innerHTML = `<section class="card" style="text-align:center;padding:24px;color:var(--terra)">Çalışma modülü yüklenemedi. İnternet bağlantını kontrol et.</section>`; });
    }
  } else if (state.view === "DOCTOR") {
    if (typeof renderDoctor === "function") {
      renderDoctor();
    } else {
      const vd = document.getElementById("view-doctor");
      if (vd) vd.innerHTML = `<section class="card" style="text-align:center;padding:32px;color:var(--muted)">🩺 Doktor muayene odası hazırlanıyor...</section>`;
      ensureModule("doctor", "./doctor.min.js")
        .then(() => { if (state.view === "DOCTOR" && typeof renderDoctor === "function") renderDoctor(); })
        .catch(() => { if (vd) vd.innerHTML = `<section class="card" style="text-align:center;padding:24px;color:var(--terra)">Doktor modülü yüklenemedi. İnternet bağlantını kontrol et.</section>`; });
    }
  } else if (state.view === "ALL" || state.view === "OSYM") {
    renderOsymAndArchive(state.view);
  }
}

bootstrap();
