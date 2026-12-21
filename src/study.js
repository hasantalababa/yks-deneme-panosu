/* Lazy-loaded Study Module: Focus Timer, 8-Week Heatmap + 7-Day Bar Chart, Curriculum Progress Rings (Owner-Only) */

const STUDY_SESSIONS_KEY = "yks_study_sessions_v1";
const STUDY_CURRICULUM_KEY = "yks_study_curriculum_v1";

const STUDY_SUBJECTS = [
  { key: "TYT_MAT", label: "TYT Mat", color: "var(--c1)" },
  { key: "AYT_MAT", label: "AYT Mat", color: "var(--c4)" },
  { key: "AYT_FIZ", label: "AYT Fizik", color: "var(--c3)" },
  { key: "AYT_KIM", label: "AYT Kimya", color: "var(--c2)" },
  { key: "AYT_BIY", label: "AYT Biyoloji", color: "var(--sage)" },
  { key: "TYT_TR",  label: "TYT Türkçe", color: "var(--gold)" }
];

const DEFAULT_CURRICULUM = {
  TYT_MAT: [
    "Temel Kavramlar & Sayı Basamakları",
    "Bölme - Bölünebilme & EBOB-EKOK",
    "Rasyonel Sayılar & Basit Eşitsizlikler",
    "Mutlak Değer & Üslü - Köklü Sayılar",
    "Çarpanlara Ayırma & Oran-Orantı",
    "Problemler (Sayı, Kesir, Yaş, Yüzde, Hareket)",
    "Kümeler & Mantık & Fonksiyonlar",
    "Polinomlar & 2. Dereceden Denklemler",
    "Permütasyon - Kombinasyon - Olasılık",
    "Üçgenler & Çokgenler - Dörtgenler",
    "Çember - Daire & Katı Cisimler"
  ],
  AYT_MAT: [
    "Polinomlar & 2. Dereceden Denklemler",
    "Parabol & Eşitsizlikler",
    "Trigonometri",
    "Logaritma",
    "Diziler",
    "Limit ve Süreklilik",
    "Türev",
    "İntegral",
    "Analitik Geometri",
    "Çemberin Analitiği & Dönüşümler"
  ],
  AYT_FIZ: [
    "Vektörler & Bağıl Hareket & Newton Yasaları",
    "Bir Boyutta Sabit İvmeli Hareket & Atışlar",
    "İş - Güç - Enerji & İtme - Momentum",
    "Tork - Denge & Kütle Merkezi & Basit Makineler",
    "Çembersel Hareket & Basit Harmonik Hareket",
    "Elektrik Alan - Potansiyel & Sığa",
    "Manyetizma & İndüksiyon & Alternatif Akım",
    "Dalga Mekaniği & Elektromanyetik Dalgalar",
    "Atom Fiziği, Radyoaktivite & Modern Fizik"
  ],
  AYT_KIM: [
    "Modern Atom Teorisi & Periyodik Sistem",
    "Gazlar",
    "Sıvı Çözeltiler ve Çözünürlük",
    "Kimyasal Tepkimelerde Enerji",
    "Kimyasal Tepkimelerde Hız",
    "Kimyasal Denge & Asit-Baz & Çözünürlük Dengesi",
    "Kimya ve Elektrik (Redoks & Piller)",
    "Karbon Kimyasına Giriş",
    "Organik Bileşikler (Hidrokarbonlar & Fonksiyonel Gruplar)"
  ],
  AYT_BIY: [
    "Sinir Sistemi & Endokrin Sistem",
    "Duyu Organları & Destek-Hareket Sistemi",
    "Sindirim & Dolaşım & Solunum & Boşaltım",
    "Üreme Sistemi & Komünite-Popülasyon Ekolojisi",
    "Nükleik Asitler & Protein Sentezi (Genden Proteine)",
    "Canlılarda Enerji Dönüşümleri (Fotosentez & Solunum)",
    "Bitki Biyolojisi",
    "Canlılar ve Çevre / Biyoteknoloji"
  ],
  TYT_TR: [
    "Sözcükte & Cümlede Anlam",
    "Paragraf (Ana Düşünce, Yardımcı Düşünce, Yapı)",
    "Ses Bilgisi",
    "Yazım Kuralları",
    "Noktalama İşaretleri",
    "Sözcükte Yapı & Sözcük Türleri",
    "Fiiller & Fiilimsiler & Ek Fiil",
    "Cümlenin Ögeleri & Cümle Türleri",
    "Anlatım Bozuklukları"
  ]
};

const studyTimer = {
  mode: "UP",           // "UP" (Kronometre) | "DOWN" (Geri Sayım)
  presetMin: 40,        // 25 | 40 | 50 | 60
  subject: "AYT_MAT",
  running: false,
  startedAt: null,      // epoch ms when current running leg started
  accumulatedMs: 0,     // elapsed ms before current leg
  intervalId: null,
  selectedDay: null,    // YYYY-MM-DD selected on heatmap
  selectedCurrSubj: "AYT_MAT"
};

function todayIsoLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dateOffsetIso(daysAgo) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function loadStudySessions() {
  try {
    const arr = JSON.parse(localStorage.getItem(STUDY_SESSIONS_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function saveStudySessions(arr, skipSync) {
  localStorage.setItem(STUDY_SESSIONS_KEY, JSON.stringify(arr));
  if (!skipSync && typeof scheduleExtraCloudSync === "function") scheduleExtraCloudSync("study");
}

function loadCurriculum() {
  try {
    const saved = JSON.parse(localStorage.getItem(STUDY_CURRICULUM_KEY) || "null");
    if (saved && typeof saved === "object") {
      // Ensure every default subject key exists
      for (const s of STUDY_SUBJECTS) {
        if (!Array.isArray(saved[s.key])) {
          saved[s.key] = (DEFAULT_CURRICULUM[s.key] || []).map((t, i) => ({
            id: `${s.key}_${i + 1}`,
            title: t,
            done: false
          }));
        }
      }
      return saved;
    }
  } catch (_) {}
  const fresh = {};
  for (const s of STUDY_SUBJECTS) {
    fresh[s.key] = (DEFAULT_CURRICULUM[s.key] || []).map((t, i) => ({
      id: `${s.key}_${i + 1}`,
      title: t,
      done: false
    }));
  }
  saveCurriculum(fresh, true);
  return fresh;
}

function saveCurriculum(obj, skipSync) {
  localStorage.setItem(STUDY_CURRICULUM_KEY, JSON.stringify(obj));
  if (!skipSync && typeof scheduleExtraCloudSync === "function") scheduleExtraCloudSync("study");
}

function getStudySubjectMeta(key) {
  return STUDY_SUBJECTS.find(s => s.key === key) || { key, label: key, color: "var(--gold)" };
}

function fmtMins(mins) {
  const m = Math.max(0, Math.round(mins || 0));
  if (m < 60) return `${m} dk`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h} sa ${rem} dk` : `${h} sa`;
}

function fmtClock(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${String(h).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
}

function getTimerElapsedMs() {
  return studyTimer.accumulatedMs + (studyTimer.running && studyTimer.startedAt ? (Date.now() - studyTimer.startedAt) : 0);
}

function updateTimerDisplayOnly() {
  const disp = document.getElementById("study-clock-display");
  const sub = document.getElementById("study-clock-sub");
  if (!disp) return;
  const elapsedSec = Math.floor(getTimerElapsedMs() / 1000);
  if (studyTimer.mode === "DOWN") {
    const targetSec = studyTimer.presetMin * 60;
    const rem = Math.max(0, targetSec - elapsedSec);
    disp.textContent = fmtClock(rem);
    if (rem === 0 && studyTimer.running) {
      pauseStudyTimer();
      tapHaptic(30);
      if (sub) sub.textContent = "Hedef süre doldu! Bitir ve Kaydet'e dokunabilirsin.";
      return;
    }
    if (sub) sub.textContent = studyTimer.running ? `Geri sayım aktif · ${getStudySubjectMeta(studyTimer.subject).label}` : (elapsedSec > 0 ? "Duraklatıldı" : `${studyTimer.presetMin} dk geri sayım hazır`);
  } else {
    disp.textContent = fmtClock(elapsedSec);
    if (sub) sub.textContent = studyTimer.running ? `Kronometre çalışıyor · ${getStudySubjectMeta(studyTimer.subject).label}` : (elapsedSec > 0 ? "Duraklatıldı" : "Kronometre hazır");
  }
}

function ensureTimerTicker() {
  if (studyTimer.intervalId) clearInterval(studyTimer.intervalId);
  if (studyTimer.running) {
    studyTimer.intervalId = setInterval(() => {
      if (state.view === "STUDY") updateTimerDisplayOnly();
      else if (studyTimer.mode === "DOWN") {
        const elapsedSec = Math.floor(getTimerElapsedMs() / 1000);
        if (elapsedSec >= studyTimer.presetMin * 60) pauseStudyTimer();
      }
    }, 500);
  }
}

function setStudyTimerMode(mode) {
  if (studyTimer.running) pauseStudyTimer();
  studyTimer.mode = mode;
  studyTimer.accumulatedMs = 0;
  studyTimer.startedAt = null;
  tapHaptic(8);
  renderStudy();
}

function setStudyPreset(min) {
  if (studyTimer.running) pauseStudyTimer();
  studyTimer.mode = "DOWN";
  studyTimer.presetMin = min;
  studyTimer.accumulatedMs = 0;
  studyTimer.startedAt = null;
  tapHaptic(8);
  renderStudy();
}

function setStudySubject(key) {
  studyTimer.subject = key;
  tapHaptic(6);
  renderStudy();
}

function startOrResumeStudyTimer() {
  if (studyTimer.running) return;
  studyTimer.running = true;
  studyTimer.startedAt = Date.now();
  tapHaptic(12);
  ensureTimerTicker();
  renderStudy();
}

function pauseStudyTimer() {
  if (!studyTimer.running) return;
  studyTimer.accumulatedMs = getTimerElapsedMs();
  studyTimer.running = false;
  studyTimer.startedAt = null;
  if (studyTimer.intervalId) {
    clearInterval(studyTimer.intervalId);
    studyTimer.intervalId = null;
  }
  tapHaptic(8);
  renderStudy();
}

function resetStudyTimer() {
  if (studyTimer.intervalId) {
    clearInterval(studyTimer.intervalId);
    studyTimer.intervalId = null;
  }
  studyTimer.running = false;
  studyTimer.startedAt = null;
  studyTimer.accumulatedMs = 0;
  tapHaptic(8);
  renderStudy();
}

function finishAndSaveStudyTimer() {
  const totalSec = Math.floor(getTimerElapsedMs() / 1000);
  const mins = totalSec >= 30 ? Math.max(1, Math.round(totalSec / 60)) : 0;
  if (mins <= 0) {
    const st = document.getElementById("study-timer-status");
    if (st) st.textContent = "Kaydetmek için en az 30 saniye çalışmalısın (veya aşağıdan manuel dk ekle).";
    return;
  }
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const sessions = loadStudySessions();
  sessions.unshift({
    id: `ST-${Date.now().toString(36)}`,
    date: todayIsoLocal(),
    time: timeStr,
    subject: studyTimer.subject,
    minutes: mins,
    mode: studyTimer.mode
  });
  saveStudySessions(sessions);
  resetStudyTimer();
  tapHaptic(18);
  const st = document.getElementById("study-timer-status");
  if (st) st.textContent = `✓ ${getStudySubjectMeta(studyTimer.subject).label} · ${mins} dk bugüne kaydedildi.`;
}

function addManualStudyMinutes(minsOverride) {
  const input = document.getElementById("study-manual-min");
  const mins = minsOverride ? Number(minsOverride) : Number(input && input.value);
  if (!mins || mins < 1 || mins > 720) {
    const st = document.getElementById("study-timer-status");
    if (st) st.textContent = "1 ile 720 arasında geçerli bir dakika gir.";
    return;
  }
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const sessions = loadStudySessions();
  sessions.unshift({
    id: `ST-${Date.now().toString(36)}`,
    date: todayIsoLocal(),
    time: timeStr,
    subject: studyTimer.subject,
    minutes: Math.round(mins),
    mode: "MANUAL"
  });
  saveStudySessions(sessions);
  if (input && !minsOverride) input.value = "";
  tapHaptic(12);
  renderStudy();
  const st = document.getElementById("study-timer-status");
  if (st) st.textContent = `✓ +${Math.round(mins)} dk (${getStudySubjectMeta(studyTimer.subject).label}) eklendi.`;
}

function deleteStudySession(id) {
  const sessions = loadStudySessions().filter(s => s.id !== id);
  saveStudySessions(sessions);
  tapHaptic(8);
  renderStudy();
}

function selectHeatmapDay(iso) {
  studyTimer.selectedDay = iso;
  tapHaptic(6);
  renderStudy();
}

function selectCurriculumSubject(key) {
  studyTimer.selectedCurrSubj = key;
  tapHaptic(8);
  renderStudy();
}

function toggleCurriculumTopic(subjKey, topicId) {
  const curr = loadCurriculum();
  const list = curr[subjKey] || [];
  const item = list.find(t => t.id === topicId);
  if (item) {
    item.done = !item.done;
    saveCurriculum(curr);
    tapHaptic(8);
    renderStudy();
  }
}

function addCurriculumTopic(subjKey) {
  const inp = document.getElementById("study-new-topic");
  const title = (inp ? inp.value : "").trim();
  if (!title) return;
  const curr = loadCurriculum();
  if (!Array.isArray(curr[subjKey])) curr[subjKey] = [];
  curr[subjKey].push({
    id: `${subjKey}_${Date.now().toString(36)}`,
    title,
    done: false
  });
  saveCurriculum(curr);
  tapHaptic(10);
  renderStudy();
}

function deleteCurriculumTopic(subjKey, topicId) {
  const curr = loadCurriculum();
  if (!Array.isArray(curr[subjKey])) return;
  curr[subjKey] = curr[subjKey].filter(t => t.id !== topicId);
  saveCurriculum(curr);
  tapHaptic(8);
  renderStudy();
}

function computeHeatmapStats(sessions) {
  const byDay = {};
  for (const s of sessions) {
    if (!s.date) continue;
    if (!byDay[s.date]) byDay[s.date] = { total: 0, bySubj: {} };
    const m = Number(s.minutes || 0);
    byDay[s.date].total += m;
    byDay[s.date].bySubj[s.subject] = (byDay[s.date].bySubj[s.subject] || 0) + m;
  }

  const today = todayIsoLocal();
  const todayMins = byDay[today] ? byDay[today].total : 0;

  let last7Total = 0;
  const last7Days = [];
  const dayNames = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
  for (let i = 6; i >= 0; i--) {
    const iso = dateOffsetIso(i);
    const d = new Date(iso + "T12:00:00");
    const m = byDay[iso] ? byDay[iso].total : 0;
    last7Total += m;
    last7Days.push({ iso, label: dayNames[d.getDay()], mins: m, isToday: i === 0 });
  }

  // Active streak: consecutive days ending today (or yesterday if today is 0)
  let streak = 0;
  let offset = todayMins > 0 ? 0 : 1;
  while (true) {
    const iso = dateOffsetIso(offset);
    if (byDay[iso] && byDay[iso].total > 0) {
      streak++;
      offset++;
    } else {
      break;
    }
  }

  // 8-week Monday-Sunday grid (56 days aligned to Monday start)
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  const dowMon0 = (now.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const endOfThisWeekOffset = 6 - dowMon0; // future days in current week
  const weeks = [];
  // 8 weeks total ending with the current week
  for (let w = 7; w >= 0; w--) {
    const col = [];
    for (let r = 0; r < 7; r++) {
      const daysFromToday = (w * 7) + (dowMon0 - r);
      const d = new Date(now);
      d.setDate(now.getDate() - daysFromToday);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const isFuture = daysFromToday < 0;
      const mins = (!isFuture && byDay[iso]) ? byDay[iso].total : 0;
      let level = 0;
      if (mins >= 120) level = 4;
      else if (mins >= 60) level = 3;
      else if (mins >= 30) level = 2;
      else if (mins >= 1) level = 1;
      col.push({ iso, mins, level, isFuture, isToday: iso === today });
    }
    weeks.push(col);
  }

  return { byDay, today, todayMins, last7Total, last7Avg: Math.round(last7Total / 7), last7Days, streak, weeks };
}

function buildLast7BarSvg(last7Days, avgMin) {
  const W = 420;
  const H = 156;
  const padL = 28, padR = 14, padT = 22, padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxVal = Math.max(60, ...last7Days.map(d => d.mins));
  const step = plotW / 7;
  const barW = Math.min(32, step * 0.56);

  const avgY = padT + plotH - (avgMin / maxVal) * plotH;
  const bars = last7Days.map((d, idx) => {
    const x = padL + idx * step + (step - barW) / 2;
    const h = d.mins > 0 ? Math.max(4, (d.mins / maxVal) * plotH) : 2;
    const y = padT + plotH - h;
    const fill = d.isToday ? "var(--gold)" : (d.mins > 0 ? "var(--sage)" : "var(--border)");
    return `
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${fill}" opacity="${d.mins > 0 ? "0.92" : "0.55"}"></rect>
      ${d.mins > 0 ? `<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" fill="var(--fg-soft)" font-size="10.5" font-weight="700">${d.mins}</text>` : ""}
      <text x="${(x + barW / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="${d.isToday ? "var(--gold-strong)" : "var(--muted)"}" font-size="11" font-weight="${d.isToday ? "700" : "500"}">${d.label}</text>
    `;
  }).join("");

  return `
    <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:100%;height:auto;display:block" role="img" aria-label="Son 7 Gün Çalışma Grafiği">
      <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="var(--border)" stroke-width="1" />
      ${avgMin > 0 ? `
        <line x1="${padL}" y1="${avgY.toFixed(1)}" x2="${W - padR}" y2="${avgY.toFixed(1)}" stroke="var(--gold)" stroke-width="1.3" stroke-dasharray="4 4" opacity="0.75" />
        <text x="${W - padR}" y="${Math.max(12, avgY - 4).toFixed(1)}" text-anchor="end" fill="var(--gold-strong)" font-size="10" font-weight="700">Ort: ${avgMin} dk</text>
      ` : ""}
      ${bars}
    </svg>
  `;
}

function buildRingSvg(pct, color) {
  const size = 68;
  const stroke = 6.5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return `
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="study-ring-svg" aria-hidden="true">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--surface)" stroke-width="${stroke}" />
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
        stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})" />
      <text x="50%" y="53%" text-anchor="middle" dominant-baseline="middle" fill="var(--fg)" font-size="13.5" font-weight="700">%${pct}</text>
    </svg>
  `;
}

function renderStudy() {
  const box = document.getElementById("view-study");
  if (!box || !isOwner()) return;

  const sessions = loadStudySessions();
  const stats = computeHeatmapStats(sessions);
  const todaySessions = sessions.filter(s => s.date === stats.today);
  const curr = loadCurriculum();

  const elapsedSec = Math.floor(getTimerElapsedMs() / 1000);
  const clockVal = studyTimer.mode === "DOWN"
    ? fmtClock(Math.max(0, studyTimer.presetMin * 60 - elapsedSec))
    : fmtClock(elapsedSec);
  const hasElapsed = elapsedSec > 0;

  // Heatmap selected day detail
  const selIso = studyTimer.selectedDay || stats.today;
  const selDayObj = stats.byDay[selIso];
  const selBreakdown = selDayObj
    ? Object.entries(selDayObj.bySubj).map(([k, m]) => `${getStudySubjectMeta(k).label}: ${fmtMins(m)}`).join(" · ")
    : "Kayıtlı çalışma yok";

  // Curriculum totals
  let totalTopics = 0;
  let doneTopics = 0;
  const subjStats = STUDY_SUBJECTS.map(s => {
    const list = curr[s.key] || [];
    const done = list.filter(t => t.done).length;
    totalTopics += list.length;
    doneTopics += done;
    const pct = list.length ? Math.round((done / list.length) * 100) : 0;
    return { ...s, total: list.length, done, pct };
  });
  const overallPct = totalTopics ? Math.round((doneTopics / totalTopics) * 100) : 0;
  const activeSubjMeta = getStudySubjectMeta(studyTimer.selectedCurrSubj);
  const activeTopics = curr[studyTimer.selectedCurrSubj] || [];

  const rowLabels = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

  box.innerHTML = `
    <!-- Modül 1: Odak Sayacı & Kronometre -->
    <section class="card">
      <div class="section-head">
        <div>
          <h2 class="section-title serif">⏱️ Odak Sayacı & Kronometre</h2>
          <p class="section-sub">Dersini seç, süreyi başlat ve bitince doğrudan çalışma geçmişine işle</p>
        </div>
        <div class="seg-group" style="width:fit-content">
          <button type="button" class="seg-btn" data-active="${studyTimer.mode === "UP"}" onclick="setStudyTimerMode('UP')">Kronometre</button>
          <button type="button" class="seg-btn" data-active="${studyTimer.mode === "DOWN"}" onclick="setStudyTimerMode('DOWN')">Geri Sayım</button>
        </div>
      </div>

      ${studyTimer.mode === "DOWN" ? `
        <div class="chip-row" style="margin-bottom:12px">
          ${[25, 40, 50, 60].map(m => `
            <button type="button" class="chip-btn" data-active="${studyTimer.presetMin === m}" onclick="setStudyPreset(${m})">${m} dk</button>
          `).join("")}
        </div>
      ` : ""}

      <div class="chip-row" style="margin-bottom:14px">
        ${STUDY_SUBJECTS.map(s => `
          <button type="button" class="chip-btn" data-active="${studyTimer.subject === s.key}" onclick="setStudySubject('${s.key}')">${s.label}</button>
        `).join("")}
      </div>

      <div class="study-clock-box">
        <div id="study-clock-display" class="study-clock-num num">${clockVal}</div>
        <div id="study-clock-sub" class="study-clock-sub">
          ${studyTimer.running
            ? `${studyTimer.mode === "DOWN" ? "Geri sayım aktif" : "Kronometre çalışıyor"} · ${getStudySubjectMeta(studyTimer.subject).label}`
            : (hasElapsed ? "Duraklatıldı" : `${studyTimer.mode === "DOWN" ? `${studyTimer.presetMin} dk geri sayım` : "Kronometre"} hazır · ${getStudySubjectMeta(studyTimer.subject).label}`)}
        </div>
        <div class="study-btn-row">
          ${studyTimer.running
            ? `<button type="button" class="btn-secondary" onclick="pauseStudyTimer()">⏸ Duraklat</button>`
            : `<button type="button" class="btn-primary" onclick="startOrResumeStudyTimer()">${hasElapsed ? "▶ Devam Et" : "▶ Başlat"}</button>`}
          <button type="button" class="btn-primary" style="background:var(--sage);color:#fff" onclick="finishAndSaveStudyTimer()">✓ Bitir ve Kaydet</button>
          <button type="button" class="btn-secondary" onclick="resetStudyTimer()">↺ Sıfırla</button>
        </div>
      </div>

      <div class="study-manual-row">
        <span class="f-label" style="margin-right:4px">Hızlı Manuel Ekle (${getStudySubjectMeta(studyTimer.subject).label}):</span>
        <div class="chip-row">
          ${[15, 30, 45, 60].map(m => `<button type="button" class="mini-action" onclick="addManualStudyMinutes(${m})">+${m} dk</button>`).join("")}
        </div>
        <div style="display:flex;gap:6px;align-items:center">
          <input id="study-manual-min" class="f-input num" type="number" min="1" max="720" placeholder="dk" style="width:76px;padding:6px 10px;font-size:13px" />
          <button type="button" class="mini-action" style="background:var(--gold);color:var(--gold-fg);border-color:transparent" onclick="addManualStudyMinutes()">Ekle</button>
        </div>
      </div>
      <div id="study-timer-status" class="quick-status" style="margin-top:6px"></div>

      <div class="study-today-list">
        <div class="study-subhead">
          <span>Bugünün Oturumları (${fmtDateShort(stats.today)})</span>
          <b class="num" style="color:var(--gold-strong)">Toplam: ${fmtMins(stats.todayMins)}</b>
        </div>
        ${todaySessions.length ? todaySessions.map(s => {
          const meta = getStudySubjectMeta(s.subject);
          return `
            <div class="study-session-item">
              <div style="display:flex;align-items:center;gap:8px;min-width:0">
                <span class="dot" style="background:${meta.color};flex-shrink:0"></span>
                <span style="font-weight:600;color:var(--fg)">${escHtml(meta.label)}</span>
                <span class="num" style="color:var(--muted);font-size:12px">${escHtml(s.time || "")}</span>
              </div>
              <div style="display:flex;align-items:center;gap:10px;flex-shrink:0">
                <b class="num" style="color:var(--fg)">${fmtMins(s.minutes)}</b>
                <button type="button" class="study-del-btn" onclick="deleteStudySession('${s.id}')" title="Oturumu sil" aria-label="Oturumu sil">✕</button>
              </div>
            </div>
          `;
        }).join("") : `<div class="study-empty">Bugün henüz kaydedilmiş çalışma oturumu yok.</div>`}
      </div>
    </section>

    <!-- Modül 2: 8 Haftalık Çalışma Isı Tablosu & Son 7 Gün Grafiği -->
    <section class="card">
      <div class="section-head">
        <div>
          <h2 class="section-title serif">🔥 Çalışma Isısı & Son 7 Gün</h2>
          <p class="section-sub">Son 8 haftalık (56 gün) disiplin haritası ve haftalık tempo</p>
        </div>
      </div>

      <div class="study-kpi-3">
        <div class="kpi-mini">
          <div class="kpi-mini-label">Bugün</div>
          <div class="kpi-mini-val num" style="color:var(--gold-strong)">${fmtMins(stats.todayMins)}</div>
          <div class="kpi-mini-sub">${todaySessions.length} oturum</div>
        </div>
        <div class="kpi-mini">
          <div class="kpi-mini-label">Son 7 Gün</div>
          <div class="kpi-mini-val num" style="color:var(--sage)">${fmtMins(stats.last7Total)}</div>
          <div class="kpi-mini-sub">Günlük ort. ${fmtMins(stats.last7Avg)}</div>
        </div>
        <div class="kpi-mini">
          <div class="kpi-mini-label">Aktif Seri</div>
          <div class="kpi-mini-val num" style="color:var(--terra)">${stats.streak} gün</div>
          <div class="kpi-mini-sub">${stats.streak > 0 ? "Zinciri kırma!" : "Bugün başlat"}</div>
        </div>
      </div>

      <div class="study-heat-wrap">
        <div class="study-heat-labels">
          ${rowLabels.map(l => `<span>${l}</span>`).join("")}
        </div>
        <div class="study-heat-grid">
          ${stats.weeks.map(col => `
            <div class="study-heat-col">
              ${col.map(cell => cell.isFuture
                ? `<span class="heat-cell heat-future"></span>`
                : `<button type="button" class="heat-cell heat-l${cell.level} ${cell.iso === selIso ? "heat-selected" : ""} ${cell.isToday ? "heat-today" : ""}"
                    onclick="selectHeatmapDay('${cell.iso}')"
                    title="${cell.iso}: ${fmtMins(cell.mins)}"
                    aria-label="${cell.iso}: ${fmtMins(cell.mins)}"></button>`
              ).join("")}
            </div>
          `).join("")}
        </div>
      </div>

      <div class="study-heat-legend">
        <span>Az</span>
        <span class="heat-cell heat-l0" title="0 dk"></span>
        <span class="heat-cell heat-l1" title="1-29 dk"></span>
        <span class="heat-cell heat-l2" title="30-59 dk"></span>
        <span class="heat-cell heat-l3" title="60-119 dk"></span>
        <span class="heat-cell heat-l4" title="120+ dk"></span>
        <span>Çok (120+ dk)</span>
      </div>

      <div class="inspect-bar" style="margin-top:10px">
        <div>
          <div class="inspect-title">${fmtDateShort(selIso)} ${selIso === stats.today ? "(Bugün)" : ""}</div>
          <div class="inspect-meta">${escHtml(selBreakdown)}</div>
        </div>
        <div class="inspect-net num">${fmtMins(selDayObj ? selDayObj.total : 0)}</div>
      </div>

      <div style="margin-top:16px">
        <div class="study-subhead" style="margin-bottom:6px">
          <span>Son 7 Günlük Dağılım (dk)</span>
          <span style="font-size:11.5px;color:var(--muted)">Ort: ${stats.last7Avg} dk/gün</span>
        </div>
        ${buildLast7BarSvg(stats.last7Days, stats.last7Avg)}
      </div>
    </section>

    <!-- Modül 3: Müfredat Tamamlama Grafikleri -->
    <section class="card">
      <div class="section-head">
        <div>
          <h2 class="section-title serif">🎯 Müfredat Tamamlama</h2>
          <p class="section-sub">Ders halkasına dokun, biten konuları işaretle veya yeni konu ekle</p>
        </div>
        <span class="tag sage num">%${overallPct} · ${doneTopics}/${totalTopics}</span>
      </div>

      <div class="prog-track" style="margin-bottom:16px"><div class="prog-fill" style="width:${overallPct}%"></div></div>

      <div class="study-rings-grid">
        ${subjStats.map(s => `
          <button type="button" class="study-ring-card" data-active="${studyTimer.selectedCurrSubj === s.key}" onclick="selectCurriculumSubject('${s.key}')">
            ${buildRingSvg(s.pct, s.color)}
            <div class="study-ring-name">${s.label}</div>
            <div class="study-ring-meta num">${s.done} / ${s.total} konu</div>
          </button>
        `).join("")}
      </div>

      <div class="study-topics-panel">
        <div class="study-subhead" style="margin-bottom:10px">
          <span><b>${activeSubjMeta.label}</b> Konu Kontrol Listesi</span>
          <span class="num" style="font-size:12px;color:var(--muted)">${activeTopics.filter(t => t.done).length}/${activeTopics.length} tamamlandı</span>
        </div>

        <div class="study-topic-list">
          ${activeTopics.length ? activeTopics.map(t => `
            <div class="study-topic-row ${t.done ? "is-done" : ""}">
              <label class="study-topic-check">
                <input type="checkbox" ${t.done ? "checked" : ""} onchange="toggleCurriculumTopic('${studyTimer.selectedCurrSubj}', '${t.id}')" />
                <span>${escHtml(t.title)}</span>
              </label>
              <button type="button" class="study-del-btn" onclick="deleteCurriculumTopic('${studyTimer.selectedCurrSubj}', '${t.id}')" title="Konuyu sil" aria-label="Konuyu sil">✕</button>
            </div>
          `).join("") : `<div class="study-empty">Bu derste henüz konu yok. Aşağıdan ekleyebilirsin.</div>`}
        </div>

        <form class="study-add-topic" onsubmit="event.preventDefault();addCurriculumTopic('${studyTimer.selectedCurrSubj}')">
          <input id="study-new-topic" class="f-input" type="text" placeholder="${activeSubjMeta.label} için yeni konu ekle..." />
          <button type="submit" class="btn-primary" style="padding:10px 16px;white-space:nowrap">+ Ekle</button>
        </form>
      </div>
    </section>
  `;

  ensureTimerTicker();
}
