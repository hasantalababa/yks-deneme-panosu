// Lazy-loaded Owner-Only Cloud Sync Modal UI
function renderCloudModal() {
  const host = document.getElementById("cloud-modal-body");
  if (!host) return;
  const connected = hasCloudSync();
  const cfg = getCloudConfig() || {};
  const pending = getPendingSyncCount();
  const appRepoName = (cfg.app_repo || "").split("/")[1] || "uygulama-deposu";
  const vaultRepoName = (cfg.vault_repo || "").split("/")[1] || "kasa-deposu";

  if (connected) {
    host.innerHTML = `
      <div class="cloud-status-box">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <b>☁️ Bağlantı Aktif</b>
          <span class="tag sage">Hazır</span>
        </div>
        <div style="color:var(--fg-soft)">Bu cihazdan eklediğin her genel deneme, branş denemesi, hedef, hata etiketi, <b>çalışma oturumu, müfredat tiki ve tekrar kartı</b> AES-256 + gzip şifreli olarak doğrudan sisteme işlenir ve tüm yönetici cihazlarına düşer.</div>
        <div style="font-size:11.5px;color:var(--muted)" class="num">
          Bekleyen kayıt: <b>${pending}</b> · Son derleme: <b>#${DATA?.build_id || "—"}</b>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn-primary" onclick="manualCloudSync()">🔄 Şimdi Senkronla & Yenile</button>
        <button type="button" class="btn-secondary" onclick="copyDevicePairingLink(this)">📱 Diğer Cihaza Aktar</button>
      </div>
      <div style="font-size:11.5px;color:var(--muted);line-height:1.45">
        <b>Diğer Cihaza Aktar:</b> Telefon ↔ iPad arasında tek tıkla kurulum linki kopyalar. Bu linki <b>yalnızca kendi cihazına</b> gönder, kimseyle paylaşma.
      </div>
      <div style="display:flex;justify-content:flex-end">
        <button type="button" class="mini-action" style="color:var(--terra)" onclick="disconnectCloud()">Bağlantıyı Kes (Bu Cihaz)</button>
      </div>
    `;
  } else {
    host.innerHTML = `
      <div class="cloud-status-box">
        <b>1 dakikada tek seferlik kurulum ($0 ücretsiz)</b>
        <ol class="cloud-steps">
          <li>Aşağıdaki butona basıp GitHub'da yeni bir <b>Fine-grained Token</b> oluştur.</li>
          <li><b>Repository access → Only select repositories</b> seçip <code>${escHtml(appRepoName)}</code> ve <code>${escHtml(vaultRepoName)}</code> depolarını işaretle.</li>
          <li><b>Permissions → Repository permissions → Contents</b> ayarını <b>Read and write</b> yap, token'ı üretip aşağıya yapıştır.</li>
        </ol>
        <div style="margin-top:4px">
          <a class="mini-action" style="display:inline-flex;text-decoration:none;background:var(--gold);color:var(--gold-fg);border-color:transparent" href="https://github.com/settings/personal-access-tokens/new?name=YKS-Ussu-Senkron&description=YKS+Ussu+direkt+deneme+senkronu" target="_blank" rel="noopener noreferrer">🔑 GitHub Token Sayfasını Aç ↗</a>
        </div>
      </div>
      <div class="f-group">
        <label class="f-label" for="cloud-pat-input">GitHub Token (yalnızca bu cihazda gizli saklanır)</label>
        <input id="cloud-pat-input" class="f-input" type="password" placeholder="github_pat_..." autocomplete="off" />
      </div>
      <div class="modal-actions">
        <button type="button" class="btn-primary" onclick="saveCloudToken()">Test Et & Bağla</button>
        <button type="button" class="btn-secondary" onclick="closeCloudModal()">Şimdilik Geç</button>
      </div>
      ${pending > 0 ? `<div style="font-size:12px;color:var(--gold-strong)">⏳ Bu cihazda <b>${pending}</b> bekleyen kayıt var — bağlanır bağlanmaz hepsi otomatik işlenecek.</div>` : ""}
    `;
  }
}

async function saveCloudToken() {
  const inp = document.getElementById("cloud-pat-input");
  const st = document.getElementById("cloud-modal-status");
  const token = (inp?.value || "").trim();
  const cfg = getCloudConfig();
  if (!token) {
    st.style.color = "var(--terra)";
    st.textContent = "Önce GitHub token'ını yapıştır.";
    return;
  }
  if (!cfg || !cfg.app_repo) {
    st.style.color = "var(--terra)";
    st.textContent = "Bulut depo bilgisi bulunamadı. Sayfayı yenileyip tekrar dene.";
    return;
  }
  st.style.color = "var(--muted)";
  st.textContent = "Bağlantı ve yazma yetkisi test ediliyor...";
  try {
    const res = await fetch(`https://api.github.com/repos/${cfg.app_repo}`, {
      headers: { "Authorization": `Bearer ${token}`, "Accept": "application/vnd.github+json" },
      cache: "no-store"
    });
    if (!res.ok) throw new Error("Token geçersiz veya depo erişimi yok (" + res.status + ").");
    const info = await res.json();
    if (info.permissions && info.permissions.push === false) {
      throw new Error("Token'da 'Contents: Read and write' izni açık değil.");
    }
    localStorage.setItem(GH_TOKEN_KEY, token);
    updateCloudUI();
    if (getPendingSyncCount() > 0) {
      st.textContent = "✓ Bağlandı! Bekleyen kayıtlar sisteme işleniyor...";
      await flushPendingToCloud({ silent: true });
    }
    renderCloudModal();
    st.style.color = "var(--sage)";
    st.textContent = "✓ Bulut senkron bağlandı! Artık her kayıt tüm cihazlara otomatik işlenir.";
  } catch (e) {
    st.style.color = "var(--terra)";
    st.textContent = "⚠️ " + (e.message || "Bağlantı kurulamadı.");
  }
}

function disconnectCloud() {
  localStorage.removeItem(GH_TOKEN_KEY);
  updateCloudUI();
  renderCloudModal();
  const st = document.getElementById("cloud-modal-status");
  if (st) {
    st.style.color = "var(--muted)";
    st.textContent = "Bu cihazın bulut bağlantısı kesildi.";
  }
}

async function manualCloudSync() {
  const st = document.getElementById("cloud-modal-status");
  if (st) { st.style.color = "var(--muted)"; st.textContent = "☁️ Senkronize ediliyor..."; }
  try {
    await flushPendingToCloud({ silent: false, forceStudyAndCards: true });
    const ownerKey = (localStorage.getItem(STORAGE_KEY) || "").trim();
    const freshBundle = await fetchLatestOwnerBundleFromApi();
    if (freshBundle && ownerKey) {
      const decoded = await decryptBundle(freshBundle, ownerKey);
      applyDecodedOwnerExtras(decoded);
      DATA = decoded;
      baseExams = [...(decoded.exams || [])];
      baseTargets = { TYT: decoded.targets.TYT, AYT: decoded.targets.AYT };
      resetChartMemo();
      bootDashboard();
    }
    renderCloudModal();
    if (st) {
      st.style.color = "var(--sage)";
      st.textContent = `✓ Güncel! (${DATA.exams.length} genel · ${(DATA.branch_exams || []).length} branş · ${Object.keys(loadFcProgress()).filter(k => loadFcProgress()[k] === "good").length} kart)`;
    }
  } catch (e) {
    if (st) { st.style.color = "var(--terra)"; st.textContent = "⚠️ " + (e.message || "Senkron başarısız."); }
  }
}

async function copyDevicePairingLink(btnEl) {
  const ownerKey = (localStorage.getItem(STORAGE_KEY) || "").trim();
  const token = getCloudToken();
  if (!ownerKey || !token) return;
  const base = location.origin + location.pathname;
  const url = `${base}#k=${encodeURIComponent(ownerKey)}&t=${encodeURIComponent(token)}`;
  const orig = btnEl ? btnEl.textContent : "";
  try {
    await navigator.clipboard.writeText(url);
    if (btnEl) {
      btnEl.textContent = "✓ Kopyalandı (Gizli Tut!)";
      setTimeout(() => { btnEl.textContent = orig; }, 2600);
    }
  } catch (_) {
    prompt("Sadece kendi diğer cihazında aç (gizli link):", url);
  }
}
