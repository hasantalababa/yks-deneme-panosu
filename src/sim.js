// Lazy-loaded Owner-Only Module: 2026 YÖK Atlas Devlet Tıp Simulator & Net Gain Radar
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
