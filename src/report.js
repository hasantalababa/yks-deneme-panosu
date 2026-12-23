// Lazy-loaded A4 / PDF Counselor Report Generator with Preview, Sync Print & Share/Download
function buildPrintDocumentHtml(title, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escHtml(title)}</title>
<style>
  @page { size: A4 portrait; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px; background: #fff; color: #111827; font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif; font-size: 11px; }
  .pr-sheet { max-width: 820px; margin: 0 auto; }
  .pr-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; border-bottom: 2px solid #1E293B; padding-bottom: 8px; margin-bottom: 12px; }
  .pr-title { font-size: 20px; font-weight: 800; margin: 0; color: #0F172A; }
  .pr-sub { font-size: 11px; color: #475569; margin-top: 3px; }
  .pr-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
  .pr-kpi { border: 1px solid #CBD5E1; border-radius: 8px; padding: 8px 10px; background: #F8FAFC; }
  .pr-kpi-l { font-size: 9.5px; text-transform: uppercase; letter-spacing: .04em; color: #64748B; font-weight: 700; }
  .pr-kpi-v { font-size: 17px; font-weight: 800; color: #0F172A; margin-top: 2px; }
  .pr-kpi-s { font-size: 9.5px; color: #475569; margin-top: 2px; }
  .pr-sec { margin-bottom: 14px; break-inside: avoid; }
  .pr-sec h3 { font-size: 13px; font-weight: 800; margin: 0 0 6px 0; color: #0F172A; border-left: 3px solid #2563EB; padding-left: 7px; }
  .pr-tbl { width: 100%; border-collapse: collapse; font-size: 10px; }
  .pr-tbl th, .pr-tbl td { border-bottom: 1px solid #E2E8F0; padding: 4px 6px; text-align: left; }
  .pr-tbl th { background: #F1F5F9; font-weight: 700; color: #334155; }
  .pr-tbl td.r, .pr-tbl th.r { text-align: right; font-variant-numeric: tabular-nums; }
  .pr-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .pr-box { border: 1px solid #CBD5E1; border-radius: 8px; padding: 8px 10px; }
  .pr-foot { margin-top: 10px; font-size: 9px; color: #64748B; text-align: right; border-top: 1px solid #E2E8F0; padding-top: 6px; }
  @media print { body { padding: 0; } .no-print { display: none !important; } }
</style>
</head>
<body>
  <div class="pr-sheet">${bodyHtml}</div>
</body>
</html>`;
}

let __lastReportMeta = { title: "YKS-Raporu", html: "" };

function openReportPreview(title, innerHtml) {
  const host = document.getElementById("print-report");
  if (host) host.innerHTML = innerHtml;
  __lastReportMeta = { title: title || "YKS-Raporu", html: innerHtml };

  const drawer = document.getElementById("theme-drawer");
  if (drawer) drawer.classList.add("hidden");

  let modal = document.getElementById("report-preview-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "report-preview-modal";
    modal.className = "modal-backdrop report-preview-backdrop";
    modal.onclick = (e) => { if (e.target === modal) closeReportPreview(); };
    document.body.appendChild(modal);
  }
  modal.innerHTML = `
    <div class="report-preview-shell" role="dialog" aria-modal="true" aria-label="${escHtml(title)}">
      <div class="report-preview-bar">
        <div class="report-preview-title">🖨️ ${escHtml(title)}</div>
        <div class="report-preview-actions">
          <button type="button" class="btn-primary report-bar-btn" onclick="triggerSyncPrint()">🖨️ Yazdır / PDF Kaydet</button>
          <button type="button" class="btn-secondary report-bar-btn" onclick="downloadReportHtml()">📥 İndir / Paylaş</button>
          <button type="button" class="icon-btn" onclick="closeReportPreview()" aria-label="Kapat">✕</button>
        </div>
      </div>
      <div class="report-preview-scroll">
        <div class="report-preview-paper">${innerHtml}</div>
      </div>
    </div>
  `;
  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeReportPreview() {
  const modal = document.getElementById("report-preview-modal");
  if (modal) modal.classList.add("hidden");
  document.body.style.overflow = "";
}

function triggerSyncPrint() {
  // Synchronous inside click handler so iOS Safari / Chrome never block print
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
  const tytAll = exams.filter(e => e.tur === "TYT");
  const aytAll = exams.filter(e => e.tur === "AYT");
  const tyt26 = tytAll.filter(e => e.sezon === "2026-27");
  const ayt26 = aytAll.filter(e => e.sezon === "2026-27");
  const tyt24 = tytAll.filter(e => e.sezon === "2024-25" && !e.osym);
  const ayt24 = aytAll.filter(e => e.sezon === "2024-25" && !e.osym);
  const tytAvg26 = avg(tyt26.map(e => e.toplam));
  const aytAvg26 = avg(ayt26.map(e => e.toplam));
  const tytAvg24 = avg(tyt24.map(e => e.toplam));
  const aytAvg24 = avg(ayt24.map(e => e.toplam));
  const tytBest = tytAll.length ? tytAll.reduce((a, b) => b.toplam > a.toplam ? b : a, tytAll[0]) : null;
  const aytBest = aytAll.length ? aytAll.reduce((a, b) => b.toplam > a.toplam ? b : a, aytAll[0]) : null;
  const yksOsym = (DATA.osym_official || []).filter(o => o.group === "YKS");
  const recentExams = [...exams].sort((a, b) => (b.tarih + b.id).localeCompare(a.tarih + a.id)).slice(0, 18);
  const today = new Date().toLocaleDateString("tr-TR", { year: "numeric", month: "long", day: "numeric" });

  const fmtDiff = (a, b) => (a !== null && b !== null) ? `${a - b >= 0 ? "+" : ""}${fmtNum(a - b)}` : "—";
  const fmtGap = (target, val) => (target != null && val !== null) ? fmtNum(target - val) : "—";

  const subRow = (tur, specs) => {
    const s1 = exams.filter(e => e.tur === tur && !e.ozet && e.sezon === "2024-25");
    const s2 = exams.filter(e => e.tur === tur && !e.ozet && e.sezon === "2026-27");
    return specs.map(sp => {
      const a1 = avg(s1.map(e => e[sp.k]));
      const a2 = avg(s2.map(e => e[sp.k]));
      const diff = (a1 !== null && a2 !== null) ? a2 - a1 : null;
      return `<tr><td>${sp.l} (${sp.m})</td><td class="r">${fmtNum(a1)}</td><td class="r"><b>${fmtNum(a2)}</b></td><td class="r">${diff !== null ? (diff >= 0 ? "+" : "") + fmtNum(diff) : "—"}</td></tr>`;
    }).join("");
  };

  const html = `
    <div class="pr-head">
      <div>
        <h1 class="pr-title">YKS Gelişim & Deneme Raporu</h1>
        <div class="pr-sub">${escHtml(DATA.profile?.owner || "")} · ${escHtml(isOwner() ? (DATA.profile?.goal || "") : "Hedef: Tıp (Sayısal)")} · Hedef Net: ${DATA.targets?.TYT ?? "—"} TYT / ${DATA.targets?.AYT ?? "—"} AYT</div>
      </div>
      <div style="text-align:right;font-size:10px;color:#475569">
        <div><b>Rapor Tarihi:</b> ${today}</div>
        <div>Kayıt: ${exams.length} YKS/MSÜ sınavı</div>
      </div>
    </div>

    <div class="pr-kpis">
      <div class="pr-kpi">
        <div class="pr-kpi-l">2026–27 TYT Ort.</div>
        <div class="pr-kpi-v">${fmtNum(tytAvg26)}</div>
        <div class="pr-kpi-s">Hedef ${DATA.targets?.TYT ?? "—"} (Fark: ${fmtGap(DATA.targets?.TYT, tytAvg26)})</div>
      </div>
      <div class="pr-kpi">
        <div class="pr-kpi-l">2026–27 AYT Ort.</div>
        <div class="pr-kpi-v">${fmtNum(aytAvg26)}</div>
        <div class="pr-kpi-s">Hedef ${DATA.targets?.AYT ?? "—"} (Fark: ${fmtGap(DATA.targets?.AYT, aytAvg26)})</div>
      </div>
      <div class="pr-kpi">
        <div class="pr-kpi-l">En Yüksek Netler</div>
        <div class="pr-kpi-v">${fmtNum(tytBest?.toplam)} / ${fmtNum(aytBest?.toplam)}</div>
        <div class="pr-kpi-s">TYT Zirve / AYT Zirve</div>
      </div>
      <div class="pr-kpi">
        <div class="pr-kpi-l">2 Yıllık Sıçrama</div>
        <div class="pr-kpi-v">${fmtDiff(tytAvg26, tytAvg24)} / ${fmtDiff(aytAvg26, aytAvg24)}</div>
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

  openReportPreview("YKS Gelişim & Deneme Raporu", html);
}
