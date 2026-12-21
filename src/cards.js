// Lazy-loaded Owner-Only Module: Wrong-Question Flashcard Review (98 Cards)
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
  if (typeof scheduleExtraCloudSync === "function") scheduleExtraCloudSync("cards");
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
  if (typeof scheduleExtraCloudSync === "function") scheduleExtraCloudSync("cards", true);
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
