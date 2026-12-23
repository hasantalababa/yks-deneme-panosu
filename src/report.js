// Lazy-loaded A4 / PDF Counselor Report Generator (Self-styled Preview + Sync Print + Share/Download)
const REPORT_SHARED_CSS = `
html.rp-lock, body.rp-lock {
  overflow: hidden !important;
  overscroll-behavior: none !important;
}
.rp-overlay {
  position: fixed !important;
  top: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  left: 0 !important;
  width: 100% !important;
  height: 100% !important;
  z-index: 9999 !important;
  background: rgba(15, 23, 42, 0.78) !important;
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  padding: 12px !important;
  overflow: hidden !important;
  overscroll-behavior: contain !important;
  touch-action: none;
}
.rp-overlay.hidden { display: none !important; }
.rp-shell {
  width: min(920px, 100%);
  height: min(92%, 920px);
  max-height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  overflow: hidden;
  background: #ffffff;
  color: #0f172a;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
  touch-action: auto;
}
.rp-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 11px 14px;
  background: #f8fafc;
  border-bottom: 1px solid #cbd5e1;
  flex: 0 0 auto;
}
.rp-bar-title {
  font-weight: 800;
  font-size: 13.5px;
  color: #0f172a;
  display: flex;
  align-items: center;
  gap: 6px;
}
.rp-bar-actions { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.rp-btn {
  appearance: none;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #0f172a;
  font-size: 12px;
  font-weight: 700;
  padding: 7px 12px;
  border-radius: 9px;
  cursor: pointer;
  white-space: nowrap;
}
.rp-btn-primary {
  background: #0f172a;
  color: #ffffff;
  border-color: #0f172a;
}
.rp-btn-close {
  width: 32px;
  height: 32px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
}
.rp-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  touch-action: pan-y;
  padding: 14px 14px 36px;
  background: #e2e8f0;
}
.rp-paper {
  max-width: 794px;
  margin: 0 auto;
  background: #ffffff;
  color: #111827;
  padding: 22px 24px;
  border-radius: 10px;
  box-shadow: 0 6px 24px rgba(15, 23, 42, 0.14);
  font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
  font-size: 11.5px;
  line-height: 1.45;
}
.pr-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 12px;
  flex-wrap: wrap;
  border-bottom: 2px solid #1E293B;
  padding-bottom: 8px;
  margin-bottom: 12px;
}
.pr-title { font-size: 19px; font-weight: 800; margin: 0; color: #0F172A; }
.pr-sub { font-size: 11px; color: #475569; margin-top: 3px; }
.pr-summary-box {
  background: #F8FAFC;
  border: 1px solid #CBD5E1;
  border-left: 4px solid #2563EB;
  border-radius: 8px;
  padding: 9px 12px;
  margin-bottom: 12px;
  font-size: 11px;
  color: #1E293B;
  line-height: 1.5;
}
.pr-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 13px;
}
.pr-kpi {
  border: 1px solid #CBD5E1;
  border-radius: 8px;
  padding: 8px 10px;
  background: #F8FAFC;
}
.pr-kpi-l { font-size: 9px; text-transform: uppercase; letter-spacing: .04em; color: #64748B; font-weight: 700; }
.pr-kpi-v { font-size: 16px; font-weight: 800; color: #0F172A; margin-top: 2px; font-variant-numeric: tabular-nums; }
.pr-kpi-s { font-size: 9.5px; color: #475569; margin-top: 2px; }
.pr-sec { margin-bottom: 13px; break-inside: avoid; }
.pr-sec h3 { font-size: 12.5px; font-weight: 800; margin: 0 0 6px 0; color: #0F172A; border-left: 3px solid #2563EB; padding-left: 7px; }
.pr-tbl-wrap { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; touch-action: pan-x pan-y; }
.pr-tbl { width: 100%; border-collapse: collapse; font-size: 10px; min-width: 300px; }
.pr-tbl th, .pr-tbl td { border-bottom: 1px solid #E2E8F0; padding: 4.5px 6px; text-align: left; color: #111827; vertical-align: top; }
.pr-tbl th { background: #F1F5F9; font-weight: 700; color: #334155; white-space: nowrap; }
.pr-tbl td.r, .pr-tbl th.r { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pr-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.pr-box { border: 1px solid #CBD5E1; border-radius: 8px; padding: 8px 10px; background: #ffffff; }
.pr-box-pos { border-top: 3px solid #16A34A; }
.pr-box-focus { border-top: 3px solid #D97706; }
.pr-ul { margin: 5px 0 0; padding-left: 16px; font-size: 10.5px; line-height: 1.5; color: #1E293B; }
.pr-ul li { margin-bottom: 3px; }
.pr-bar-track { width: 54px; height: 7px; background: #E2E8F0; border-radius: 99px; overflow: hidden; display: inline-block; vertical-align: middle; margin-left: 5px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pr-bar-fill { display: block; height: 100%; background: #2563EB; border-radius: 99px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pr-bar-fill.good { background: #16A34A; }
.pr-bar-fill.warn { background: #D97706; }
.pr-foot { margin-top: 10px; font-size: 9px; color: #64748B; text-align: right; border-top: 1px solid #E2E8F0; padding-top: 6px; }
@media (max-width: 640px) {
  .rp-overlay { padding: 0 !important; }
  .rp-shell { width: 100% !important; height: 100% !important; max-height: 100% !important; border-radius: 0 !important; }
  .rp-bar { padding: calc(10px + env(safe-area-inset-top, 0px)) 12px 10px; }
  .rp-scroll { padding: 8px 8px calc(44px + env(safe-area-inset-bottom, 0px)); }
  .rp-paper { padding: 14px 12px; border-radius: 8px; }
  .pr-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pr-grid-2 { grid-template-columns: 1fr; }
}
@media print {
  @page { size: A4 portrait; margin: 12mm 11mm; }
  html, body { background: #FFFFFF !important; color: #111827 !important; overflow: visible !important; }
  body::before, body > *:not(#print-report) { display: none !important; }
  #print-report { display: block !important; background: #FFFFFF !important; color: #111827 !important; }
  .pr-kpis { grid-template-columns: repeat(4, minmax(0, 1fr)) !important; }
  .pr-grid-2 { grid-template-columns: 1fr 1fr !important; }
  .pr-tbl-wrap { overflow: visible !important; }
}
`;

function ensureReportStyleTag() {
  let st = document.getElementById("report-preview-style");
  if (!st) {
    st = document.createElement("style");
    st.id = "report-preview-style";
    document.head.appendChild(st);
  }
  st.textContent = REPORT_SHARED_CSS;
}

function buildPrintDocumentHtml(title, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escHtml(title)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 18px; background: #fff; color: #111827; font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif; font-size: 11px; }
  .pr-sheet { max-width: 820px; margin: 0 auto; }
  ${REPORT_SHARED_CSS}
  @media print { body { padding: 0; } }
</style>
</head>
<body>
  <div class="pr-sheet">${bodyHtml}</div>
</body>
</html>`;
}

let __lastReportMeta = { title: "YKS-Raporu", html: "" };

function openReportPreview(title, innerHtml) {
  ensureReportStyleTag();
  const host = document.getElementById("print-report");
  if (host) host.innerHTML = innerHtml;
  __lastReportMeta = { title: title || "YKS-Raporu", html: innerHtml };

  const drawer = document.getElementById("theme-drawer");
  if (drawer) drawer.classList.add("hidden");

  let modal = document.getElementById("report-preview-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "report-preview-modal";
    modal.className = "rp-overlay";
    modal.onclick = (e) => { if (e.target === modal) closeReportPreview(); };
    document.body.appendChild(modal);
  } else {
    modal.className = "rp-overlay";
  }

  modal.innerHTML = `
    <div class="rp-shell" role="dialog" aria-modal="true" aria-label="${escHtml(title)}">
      <div class="rp-bar">
        <div class="rp-bar-title">📄 ${escHtml(title)}</div>
        <div class="rp-bar-actions">
          <button type="button" class="rp-btn rp-btn-primary" onclick="triggerSyncPrint()">🖨️ Yazdır / PDF</button>
          <button type="button" class="rp-btn" onclick="downloadReportHtml()">📥 İndir / Paylaş</button>
          <button type="button" class="rp-btn rp-btn-close" onclick="closeReportPreview()" aria-label="Kapat">✕</button>
        </div>
      </div>
      <div class="rp-scroll">
        <div class="rp-paper">${innerHtml}</div>
      </div>
    </div>
  `;
  modal.classList.remove("hidden");
  document.documentElement.classList.add("rp-lock");
  document.body.classList.add("rp-lock");
  const sc = modal.querySelector(".rp-scroll");
  if (sc) sc.scrollTop = 0;
}

function closeReportPreview() {
  const modal = document.getElementById("report-preview-modal");
  if (modal) modal.classList.add("hidden");
  document.documentElement.classList.remove("rp-lock");
  document.body.classList.remove("rp-lock");
}

function triggerSyncPrint() {
  window.print();
}

async function downloadReportHtml() {
  const fullHtml = buildPrintDocumentHtml(__lastReportMeta.title, __lastReportMeta.html);
  const safeName = (__lastReportMeta.title || "yks-rapor")
    .toLowerCase()
    .replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s")
    .replace(/ı/g, "i").replace(/ö/g, "o").replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") + ".html";
  const blob = new Blob([fullHtml], { type: "text/html;charset=utf-8" });

  try {
    const file = new File([blob], safeName, { type: "text/html" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ title: __lastReportMeta.title, files: [file] });
      return;
    }
  } catch (_) {}

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
}

function renderAndPrintReport() {
  if (!DATA) return;
  const exams = Array.isArray(DATA.exams) ? DATA.exams : [];
  const byDateDesc = [...exams].sort((a, b) => (b.tarih + b.id).localeCompare(a.tarih + a.id));
  const tytAll = byDateDesc.filter(e => e.tur === "TYT");
  const aytAll = byDateDesc.filter(e => e.tur === "AYT");
  const tyt26 = tytAll.filter(e => e.sezon === "2026-27");
  const ayt26 = aytAll.filter(e => e.sezon === "2026-27");
  const tyt24 = tytAll.filter(e => e.sezon === "2024-25" && !e.osym);
  const ayt24 = aytAll.filter(e => e.sezon === "2024-25" && !e.osym);

  const tytAvg26 = avg(tyt26.map(e => e.toplam));
  const aytAvg26 = avg(ayt26.map(e => e.toplam));
  const tytAvg24 = avg(tyt24.map(e => e.toplam));
  const aytAvg24 = avg(ayt24.map(e => e.toplam));
  const tytLast3 = avg(tyt26.slice(0, 3).map(e => e.toplam));
  const tytBest = tytAll.length ? tytAll.reduce((a, b) => b.toplam > a.toplam ? b : a, tytAll[0]) : null;
  const aytBest = aytAll.length ? aytAll.reduce((a, b) => b.toplam > a.toplam ? b : a, aytAll[0]) : null;
  const yksOsym = (DATA.osym_official || []).filter(o => o.group === "YKS");
  const recentExams = byDateDesc.slice(0, 18);
  const today = new Date().toLocaleDateString("tr-TR", { year: "numeric", month: "long", day: "numeric" });

  const fmtDiff = (a, b) => (a !== null && b !== null) ? `${a - b >= 0 ? "+" : ""}${fmtNum(a - b)}` : "—";
  const fmtGap = (target, val) => (target != null && val !== null) ? fmtNum(Math.max(0, target - val)) : "—";

  const tytSpecs = [
    { k: "tr", l: "Türkçe", m: 40 },
    { k: "mat", l: "Matematik", m: 40 },
    { k: "fen", l: "Fen", m: 20 },
    { k: "sos", l: "Sosyal", m: 20 }
  ];
  const aytSpecs = [
    { k: "mat", l: "AYT Mat", m: 40 },
    { k: "fiz", l: "Fizik", m: 14 },
    { k: "kim", l: "Kimya", m: 13 },
    { k: "biy", l: "Biyoloji", m: 13 }
  ];

  const calcSubjects = (tur, specs) => {
    const s1 = exams.filter(e => e.tur === tur && !e.ozet && e.sezon === "2024-25");
    const s2 = exams.filter(e => e.tur === tur && !e.ozet && e.sezon === "2026-27");
    return specs.map(sp => {
      const a1 = avg(s1.map(e => e[sp.k]));
      const vals2 = s2.map(e => e[sp.k]).filter(v => v !== null && v !== undefined && !Number.isNaN(Number(v)));
      const a2 = avg(vals2);
      const best2 = vals2.length ? Math.max(...vals2) : null;
      const diff = (a1 !== null && a2 !== null) ? a2 - a1 : null;
      const pct = a2 !== null ? Math.max(0, Math.min(100, Math.round((a2 / sp.m) * 100))) : 0;
      return { ...sp, tur, a1, a2, best2, diff, pct, room: a2 !== null ? sp.m - a2 : 0 };
    });
  };

  const tytSubs = calcSubjects("TYT", tytSpecs);
  const aytSubs = calcSubjects("AYT", aytSpecs);
  const allSubs = [...tytSubs, ...aytSubs].filter(s => s.a2 !== null);
  const strongSubs = [...allSubs].sort((a, b) => b.pct - a.pct).slice(0, 3);
  const focusSubs = [...allSubs].sort((a, b) => b.room - a.room).slice(0, 3);

  const renderSubRows = (list) => list.map(sp => {
    const barCls = sp.pct >= 78 ? "good" : (sp.pct < 65 ? "warn" : "");
    return `
      <tr>
        <td><b>${sp.l}</b> <span style="color:#64748B">(${sp.m})</span></td>
        <td class="r">${fmtNum(sp.a1)}</td>
        <td class="r"><b>${fmtNum(sp.a2)}</b></td>
        <td class="r">${fmtNum(sp.best2)}</td>
        <td class="r">${sp.diff !== null ? (sp.diff >= 0 ? "+" : "") + fmtNum(sp.diff) : "—"}</td>
        <td class="r">${sp.pct}%<span class="pr-bar-track"><span class="pr-bar-fill ${barCls}" style="width:${sp.pct}%"></span></span></td>
      </tr>
    `;
  }).join("");

  const trendText = (tytLast3 !== null && tytAvg26 !== null)
    ? (tytLast3 >= tytAvg26 + 0.5 ? `Son 3 TYT ortalaması (${fmtNum(tytLast3)}) sezon ortalamasının üzerinde — form yükselişte.` : `Son 3 TYT ortalaması (${fmtNum(tytLast3)}) sezon ortalamasına paralel seyrediyor.`)
    : "";

  const summarySentence = `2026–27 sezonunda ${tyt26.length} TYT (ort. ${fmtNum(tytAvg26)}, zirve ${fmtNum(tytBest?.toplam)}) ve ${ayt26.length} AYT (ort. ${fmtNum(aytAvg26)}, zirve ${fmtNum(aytBest?.toplam)}) genel denemesi kayıtlı. ` +
    `Hedefe (${DATA.targets?.TYT ?? "—"} TYT / ${DATA.targets?.AYT ?? "—"} AYT) zirve netlere göre ${fmtGap(DATA.targets?.TYT, tytBest?.toplam)} TYT ve ${fmtGap(DATA.targets?.AYT, aytBest?.toplam)} AYT net mesafe kaldı. ${trendText}`;

  const html = `
    <div class="pr-head">
      <div>
        <h1 class="pr-title">YKS Gelişim & Deneme Raporu</h1>
        <div class="pr-sub">${escHtml(DATA.profile?.owner || "")} · ${escHtml(isOwner() ? (DATA.profile?.goal || "") : "Hedef: Tıp (Sayısal)")} · Hedef: ${DATA.targets?.TYT ?? "—"} TYT / ${DATA.targets?.AYT ?? "—"} AYT</div>
      </div>
      <div style="text-align:right;font-size:10px;color:#475569">
        <div><b>Rapor Tarihi:</b> ${today}</div>
        <div>Toplam: ${exams.length} genel sınav (${tyt26.length} TYT · ${ayt26.length} AYT bu sezon)</div>
      </div>
    </div>

    <div class="pr-summary-box">
      <b>Genel Değerlendirme:</b> ${escHtml(summarySentence)}
    </div>

    <div class="pr-kpis">
      <div class="pr-kpi">
        <div class="pr-kpi-l">2026–27 TYT Ort.</div>
        <div class="pr-kpi-v">${fmtNum(tytAvg26)}</div>
        <div class="pr-kpi-s">Zirve: ${fmtNum(tytBest?.toplam)} · Hedef: ${DATA.targets?.TYT ?? "—"}</div>
      </div>
      <div class="pr-kpi">
        <div class="pr-kpi-l">2026–27 AYT Ort.</div>
        <div class="pr-kpi-v">${fmtNum(aytAvg26)}</div>
        <div class="pr-kpi-s">Zirve: ${fmtNum(aytBest?.toplam)} · Hedef: ${DATA.targets?.AYT ?? "—"}</div>
      </div>
      <div class="pr-kpi">
        <div class="pr-kpi-l">Son 3 TYT Formu</div>
        <div class="pr-kpi-v">${fmtNum(tytLast3)}</div>
        <div class="pr-kpi-s">Sezon ort. farkı: ${fmtDiff(tytLast3, tytAvg26)}</div>
      </div>
      <div class="pr-kpi">
        <div class="pr-kpi-l">2 Yıllık Sıçrama</div>
        <div class="pr-kpi-v">${fmtDiff(tytAvg26, tytAvg24)} / ${fmtDiff(aytAvg26, aytAvg24)}</div>
        <div class="pr-kpi-s">2024–25 → 2026–27 (TYT / AYT)</div>
      </div>
    </div>

    <div class="pr-sec pr-grid-2">
      <div class="pr-box">
        <h3>TYT Ders Analizi (24–25 → 26–27)</h3>
        <div class="pr-tbl-wrap">
          <table class="pr-tbl">
            <thead><tr><th>Ders</th><th class="r">24–25</th><th class="r">26–27</th><th class="r">Zirve</th><th class="r">Fark</th><th class="r">Başarı</th></tr></thead>
            <tbody>${renderSubRows(tytSubs)}</tbody>
          </table>
        </div>
      </div>
      <div class="pr-box">
        <h3>AYT Sayısal Ders Analizi</h3>
        <div class="pr-tbl-wrap">
          <table class="pr-tbl">
            <thead><tr><th>Ders</th><th class="r">24–25</th><th class="r">26–27</th><th class="r">Zirve</th><th class="r">Fark</th><th class="r">Başarı</th></tr></thead>
            <tbody>${renderSubRows(aytSubs)}</tbody>
          </table>
        </div>
      </div>
    </div>

    ${allSubs.length ? `
      <div class="pr-sec pr-grid-2">
        <div class="pr-box pr-box-pos">
          <h3>En Güçlü Alanlar (2026–27)</h3>
          <ul class="pr-ul">
            ${strongSubs.map(s => `<li><b>${s.tur} ${s.l}:</b> Ort. <b>${fmtNum(s.a2)} / ${s.m}</b> (%${s.pct} başarı · zirve ${fmtNum(s.best2)})</li>`).join("")}
          </ul>
        </div>
        <div class="pr-box pr-box-focus">
          <h3>En Yüksek Net Kazanç Potansiyeli</h3>
          <ul class="pr-ul">
            ${focusSubs.map(s => `<li><b>${s.tur} ${s.l}:</b> Ort. ${fmtNum(s.a2)} / ${s.m} — masada <b>+${fmtNum(s.room)} net</b> alan var</li>`).join("")}
          </ul>
        </div>
      </div>
    ` : ""}

    <div class="pr-sec">
      <h3>Resmî ÖSYM YKS & MSÜ Sonuçları (2025–2026)</h3>
      <div class="pr-tbl-wrap">
        <table class="pr-tbl">
          <thead><tr><th>Sınav</th><th>Tarih</th><th>Sonuç</th><th>Detay</th><th>Sıralama</th></tr></thead>
          <tbody>
            ${yksOsym.map(o => `<tr><td><b>${escHtml(o.category)}</b></td><td>${escHtml(o.date)}</td><td><b>${escHtml(o.headline)}</b></td><td>${escHtml(o.details)}</td><td>${escHtml(o.rank)}</td></tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="pr-sec">
      <h3>Son 18 YKS / MSÜ Deneme Kaydı (Yeniden Eskiye)</h3>
      <div class="pr-tbl-wrap">
        <table class="pr-tbl">
          <thead><tr><th>Tarih</th><th>Tür</th><th>Yayın & Deneme</th><th>Kırılım</th><th class="r">Toplam</th></tr></thead>
          <tbody>
            ${recentExams.map(d => `
              <tr>
                <td style="white-space:nowrap">${escHtml(d.tarih)}</td>
                <td><b>${escHtml(d.tur)}</b></td>
                <td>${escHtml(d.yayin)} — ${escHtml(d.ad)}</td>
                <td>${d.ozet ? "Özet tablo" : (d.tur === "TYT" ? `TR ${fmtNum(d.tr)} · SOS ${fmtNum(d.sos)} · MAT ${fmtNum(d.mat)} · FEN ${fmtNum(d.fen)}` : `MAT ${fmtNum(d.mat)} · FİZ ${fmtNum(d.fiz)} · KİM ${fmtNum(d.kim)} · BİY ${fmtNum(d.biy)}`)}</td>
                <td class="r"><b>${fmtNum(d.toplam)}</b></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="pr-foot">YKS Üssü · Yalnızca YKS/MSÜ sınav verilerini içerir (özel klasörler ve bağımsız sınavlar dahil değildir).</div>
  `;

  openReportPreview("YKS Gelişim & Deneme Raporu", html);
}
