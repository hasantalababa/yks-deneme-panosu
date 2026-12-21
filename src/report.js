// Lazy-loaded A4 / PDF Counselor Report Generator
function renderAndPrintReport() {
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
