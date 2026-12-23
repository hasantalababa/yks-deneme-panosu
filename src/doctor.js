// Lazy-loaded Owner-Only Doctor Clinic (AI Examination & Prescription Module)
let activeDoctorReportId = null;

function formatDoctorDate(dateStr) {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr + "T12:00:00");
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
  } catch (_) {
    return dateStr;
  }
}

function getDoctorSourceLabel(src) {
  if (src === "auto-ai") return "🤖 Otomatik AI Muayene";
  if (src === "auto-stat") return "📊 Otomatik Klinik Özet";
  return "🩺 Başhekim Muayenesi";
}

function selectDoctorReport(id) {
  activeDoctorReportId = id;
  if (typeof tapHaptic === "function") tapHaptic(6);
  renderDoctor();
  const el = document.getElementById("view-doctor");
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function printDoctorReport(id) {
  const reports = Array.isArray(DATA?.doctor_reports) ? DATA.doctor_reports : [];
  const rep = reports.find(r => r.id === id) || reports[0];
  if (!rep) return;
  const host = document.getElementById("print-report");
  if (!host) { window.print(); return; }

  const rx = rep.prescription || {};
  const netTargets = Array.isArray(rx.net_targets) ? rx.net_targets : [];
  const speedList = Array.isArray(rx.speed_protocol) ? rx.speed_protocol : [];
  const adviceList = Array.isArray(rx.advice) ? rx.advice : [];
  const findings = Array.isArray(rep.findings) ? rep.findings : [];
  const vitals = Array.isArray(rep.vitals) ? rep.vitals : [];

  const html = `
    <div class="pr-head">
      <div>
        <h1 class="pr-title">🩺 YKS Klinik Muayene & Reçete Çıktısı</h1>
        <div class="pr-sub">${escHtml(DATA?.profile?.owner || "")} · ${escHtml(DATA?.profile?.goal || "")} · Rapor: ${escHtml(rep.id || "")}</div>
      </div>
      <div style="text-align:right;font-size:10px;color:#475569">
        <div><b>Muayene Tarihi:</b> ${escHtml(formatDoctorDate(rep.date))} ${rep.time ? escHtml(rep.time) : ""}</div>
        <div>Durum: <b>${escHtml(rep.status_badge || "—")}</b></div>
      </div>
    </div>

    ${vitals.length ? `
      <div class="pr-kpis">
        ${vitals.map(v => `
          <div class="pr-kpi">
            <div class="pr-kpi-l">${escHtml(v.label)}</div>
            <div class="pr-kpi-v">${escHtml(v.value)}</div>
            <div class="pr-kpi-s">${escHtml(v.note || "")}</div>
          </div>
        `).join("")}
      </div>
    ` : ""}

    <div class="pr-sec">
      <h3>Doktor Değerlendirmesi — ${escHtml(rep.title || "Klinik Muayene")}</h3>
      <p style="font-size:11.5px;line-height:1.55;margin:6px 0 0;color:#1e293b">${escHtml(rep.summary || "")}</p>
    </div>

    ${findings.length ? `
      <div class="pr-sec pr-grid-2">
        ${findings.map(f => `
          <div class="pr-box">
            <h3>${f.type === "warning" ? "⚠️" : "✅"} ${escHtml(f.title || "")}</h3>
            <ul style="margin:6px 0 0;padding-left:16px;font-size:10.5px;line-height:1.5">
              ${(f.items || []).map(it => `<li>${escHtml(it)}</li>`).join("")}
            </ul>
          </div>
        `).join("")}
      </div>
    ` : ""}

    <div class="pr-sec">
      <h3>💊 Reçete & Tavsiye Protokolü</h3>
      ${netTargets.length ? `
        <table class="pr-tbl" style="margin-bottom:10px">
          <thead><tr><th>Alan / Ders</th><th>Hedef Doz</th><th>Klinik Açıklama</th></tr></thead>
          <tbody>
            ${netTargets.map(nt => `<tr><td><b>${escHtml(nt.subject)}</b></td><td><b>${escHtml(nt.target)}</b></td><td>${escHtml(nt.detail || "")}</td></tr>`).join("")}
          </tbody>
        </table>
      ` : ""}
      ${speedList.length ? `
        <div style="margin-bottom:8px">
          <div style="font-size:10.5px;font-weight:700;margin-bottom:3px">⏱️ Hız & Süre Protokolü</div>
          <ul style="margin:0;padding-left:16px;font-size:10.5px;line-height:1.5">
            ${speedList.map(s => `<li>${escHtml(s)}</li>`).join("")}
          </ul>
        </div>
      ` : ""}
      ${adviceList.length ? `
        <div>
          <div style="font-size:10.5px;font-weight:700;margin-bottom:3px">📋 Haftalık Tavsiyeler</div>
          <ul style="margin:0;padding-left:16px;font-size:10.5px;line-height:1.5">
            ${adviceList.map(a => `<li>${escHtml(a)}</li>`).join("")}
          </ul>
        </div>
      ` : ""}
      ${rep.next_checkup ? `
        <div style="margin-top:8px;padding-top:6px;border-top:1px dashed #cbd5e1;font-size:10.5px;color:#334155">
          <b>🔎 Bir Sonraki Muayene Odağı:</b> ${escHtml(rep.next_checkup)}
        </div>
      ` : ""}
    </div>
  `;

  if (typeof openReportPreview === "function") {
    openReportPreview(rep.title || "Klinik Muayene Raporu", html);
  } else {
    ensureModule("report", "./report.min.js")
      .then(() => {
        if (typeof openReportPreview === "function") openReportPreview(rep.title || "Klinik Muayene Raporu", html);
        else { host.innerHTML = html; window.print(); }
      })
      .catch(() => { host.innerHTML = html; window.print(); });
  }
}

function renderDoctor() {
  const host = document.getElementById("view-doctor");
  if (!host) return;
  const reports = Array.isArray(DATA?.doctor_reports) ? DATA.doctor_reports : [];

  if (!reports.length) {
    host.innerHTML = `
      <section class="card doc-empty">
        <div style="font-size:36px;margin-bottom:8px">🩺</div>
        <h2 class="section-title serif">Henüz Muayene Kaydı Yok</h2>
        <p class="section-sub" style="max-width:460px;margin:8px auto 0">
          Yeni bir deneme eklendiğinde veya haftalık otomatik muayene çalıştığında ilk klinik değerlendirmen ve reçeten burada görünecek.
        </p>
      </section>
    `;
    return;
  }

  const rep = reports.find(r => r.id === activeDoctorReportId) || reports[0];
  activeDoctorReportId = rep.id;

  const tone = ["sage", "gold", "terra"].includes(rep.status_tone) ? rep.status_tone : "sage";
  const totalExamsNow = (DATA?.exams?.length || 0) + (DATA?.branch_exams?.length || 0);
  const newSince = rep.exam_count_snapshot ? Math.max(0, totalExamsNow - rep.exam_count_snapshot) : 0;
  const vitals = Array.isArray(rep.vitals) ? rep.vitals : [];
  const findings = Array.isArray(rep.findings) ? rep.findings : [];
  const rx = rep.prescription || {};
  const netTargets = Array.isArray(rx.net_targets) ? rx.net_targets : [];
  const speedList = Array.isArray(rx.speed_protocol) ? rx.speed_protocol : [];
  const adviceList = Array.isArray(rx.advice) ? rx.advice : [];

  host.innerHTML = `
    <section class="card doc-hero">
      <div class="doc-hero-top">
        <div>
          <div class="doc-badges">
            <span class="tag ${tone}">${escHtml(rep.status_badge || "Muayene")}</span>
            <span class="doc-source-pill">${escHtml(getDoctorSourceLabel(rep.source))}</span>
            ${newSince > 0 ? `<span class="doc-delta-pill">+${newSince} yeni deneme eklendi</span>` : ""}
          </div>
          <h2 class="doc-title serif">${escHtml(rep.title || "Klinik Muayene Raporu")}</h2>
          <div class="doc-meta">
            <span>📅 ${escHtml(formatDoctorDate(rep.date))}${rep.time ? " · " + escHtml(rep.time) : ""}</span>
            ${rep.exam_count_snapshot ? `<span class="num">· ${rep.exam_count_snapshot} sınav verisi üzerinden</span>` : ""}
          </div>
        </div>
        <button type="button" class="btn-secondary doc-print-btn" onclick="printDoctorReport('${escHtml(rep.id)}')">
          🖨️ Muayene Çıktısı
        </button>
      </div>

      ${vitals.length ? `
        <div class="doc-vitals">
          ${vitals.map(v => `
            <div class="doc-vital-card">
              <div class="doc-vital-label">${escHtml(v.label)}</div>
              <div class="doc-vital-val num">${escHtml(v.value)}</div>
              ${v.note ? `<div class="doc-vital-note">${escHtml(v.note)}</div>` : ""}
            </div>
          `).join("")}
        </div>
      ` : ""}

      <div class="doc-narrative">
        <div class="doc-narrative-head">🩺 Doktorun Notu</div>
        <p>${escHtml(rep.summary || "")}</p>
      </div>
    </section>

    ${findings.length ? `
      <section class="doc-findings-grid">
        ${findings.map(f => {
          const isWarn = f.type === "warning";
          return `
            <div class="card doc-finding-card ${isWarn ? "is-warn" : "is-pos"}">
              <div class="doc-finding-head">
                <span>${isWarn ? "⚠️" : "✅"}</span>
                <h3 class="serif">${escHtml(f.title || (isWarn ? "Riskli Semptomlar" : "Güçlü Değerler"))}</h3>
              </div>
              <ul class="doc-list">
                ${(f.items || []).map(it => `<li>${escHtml(it)}</li>`).join("")}
              </ul>
            </div>
          `;
        }).join("")}
      </section>
    ` : ""}

    <section class="card doc-rx-card">
      <div class="doc-rx-head">
        <div>
          <div class="doc-rx-kicker">KİŞİSEL REÇETE & TAVSİYE</div>
          <h3 class="section-title serif">Bu Haftanın Protokolü</h3>
        </div>
        <span class="doc-rx-mark serif">℞</span>
      </div>

      ${netTargets.length ? `
        <div class="doc-rx-block">
          <div class="doc-rx-sub">🎯 Net Dozajı (Ders Bazlı Hedefler)</div>
          <div class="doc-targets-grid">
            ${netTargets.map(nt => `
              <div class="doc-target-item">
                <div class="doc-target-top">
                  <span class="doc-target-subj">${escHtml(nt.subject)}</span>
                  <span class="tag sage num">${escHtml(nt.target)}</span>
                </div>
                ${nt.detail ? `<div class="doc-target-detail">${escHtml(nt.detail)}</div>` : ""}
              </div>
            `).join("")}
          </div>
        </div>
      ` : ""}

      ${speedList.length ? `
        <div class="doc-rx-block">
          <div class="doc-rx-sub">⏱️ Hız & Süre Protokolü</div>
          <ul class="doc-list">
            ${speedList.map(s => `<li>${escHtml(s)}</li>`).join("")}
          </ul>
        </div>
      ` : ""}

      ${adviceList.length ? `
        <div class="doc-rx-block">
          <div class="doc-rx-sub">📋 Tavsiyeler</div>
          <ul class="doc-list">
            ${adviceList.map(a => `<li>${escHtml(a)}</li>`).join("")}
          </ul>
        </div>
      ` : ""}

      ${rep.next_checkup ? `
        <div class="doc-rx-block">
          <div class="doc-rx-sub">🔎 Bir Sonraki Muayene Odağı</div>
          <p style="margin:0;font-size:13px;line-height:1.55;color:var(--fg-soft)">${escHtml(rep.next_checkup)}</p>
        </div>
      ` : ""}
    </section>

    <section class="card">
      <div class="section-head" style="margin-bottom:10px">
        <div>
          <h3 class="section-title serif">Muayene Arşivi</h3>
          <p class="section-sub">Geçmiş değerlendirmeler ve otomatik haftalık raporlar (${reports.length} kayıt)</p>
        </div>
      </div>
      <div class="doc-archive-list">
        ${reports.map(r => {
          const isAct = r.id === rep.id;
          const rTone = ["sage", "gold", "terra"].includes(r.status_tone) ? r.status_tone : "sage";
          return `
            <button type="button" class="doc-archive-row ${isAct ? "active" : ""}" onclick="selectDoctorReport('${escHtml(r.id)}')">
              <div class="doc-archive-main">
                <div class="doc-archive-title">${escHtml(r.title || "Muayene")}</div>
                <div class="doc-archive-meta">
                  <span>${escHtml(formatDoctorDate(r.date))}</span>
                  <span>·</span>
                  <span>${escHtml(getDoctorSourceLabel(r.source))}</span>
                </div>
              </div>
              <span class="tag ${rTone}">${escHtml(r.status_badge || "Rapor")}</span>
            </button>
          `;
        }).join("")}
      </div>
    </section>
  `;
}
