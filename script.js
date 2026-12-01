// ---------- Visible errors (so problems explain themselves) ----------
function showErr(m) { const e = document.getElementById('err'); if (e) { e.textContent = m; e.hidden = false; } }
window.addEventListener('error', ev => showErr('Something went wrong: ' + ev.message + '. If it mentions WORDS, replace words.js with the new version and refresh.'));
if (typeof WORDS === 'undefined') showErr('words.js is the old version (or missing). Replace it with the new words.js, then hard-refresh.');

// ---------- Levels ----------
const strip = w => w.replace(/^(le|la|l')\s?/i, '');
const LEVELS = [
  { name: 'Nouns',               desc: 'Everyday nouns, with le / la',      pool: () => WORDS.nouns1, prompt: 'Type the word you hear (with le / la).' },
  { name: 'Harder nouns',        desc: 'Longer words, more accents',        pool: () => WORDS.nouns2, prompt: 'Type the word you hear (with le / la / l\').' },
  { name: 'Adverbs & prepositions', desc: 'Small words that trip you up',   pool: () => WORDS.small,  prompt: 'Type the word you hear.' },
  { name: 'Everything mixed',    desc: 'Nouns, verbs, adverbs, prepositions', pool: () => [...WORDS.nouns1, ...WORDS.nouns2, ...WORDS.small, ...WORDS.verbs], prompt: 'Type the word you hear.' },
  { name: 'Guess the article',   desc: 'You hear "chien" → write "le chien"', pool: () => [...WORDS.nouns1, ...WORDS.nouns2], say: strip, prompt: 'You hear the noun alone. Write it with le, la or l\'.' },
  { name: 'Dictation',           desc: 'One short sentence',                pool: () => WORDS.sentences, sentence: true, prompt: 'Write the whole sentence.' }
];
const ACCENTS = ['é','è','ê','à','â','ç','ô','î','û','ù','œ','ë','ï','æ'].slice(0, 14);

// ---------- Speech (mobile-safe, self-healing) ----------
let keep = null, speakId = 0, wd = null;
const allVoices = () => ('speechSynthesis' in window ? speechSynthesis.getVoices() || [] : []);
const isFr = v => v.lang.replace('_', '-').toLowerCase().startsWith('fr');
function frVoices() {
  // Rank French voices: natural/neural > Google (Chrome's best) > known female names > on-device > the rest
  const female = /am[ée]lie|audrey|aur[ée]lie|hortense|julie|denise|vivienne|eloise|brigitte|marie|c[ée]line|chantal|virginie|sylvie|fr-fr-x-(frc|frb|fra)|female/i;
  const male = /thomas|henri|paul|claude|antoine|nicolas|jacques|male(?!.*fe)|fr-fr-x-(frd)/i;
  const score = v => {
    let n = /natural|neural|online|enhanced|premium/i.test(v.name) ? 0 : /google/i.test(v.name) ? 1 : female.test(v.name) ? 2 : v.localService ? 4 : 3;
    if (male.test(v.name) && !female.test(v.name)) n += 5;
    if (!/fr-fr/i.test(v.lang.replace('_', '-'))) n += 0.5;
    return n;
  };
  return allVoices().filter(isFr).sort((a, b) => score(a) - score(b));
}
function pickVoice() { return frVoices()[0] || null; }
function voiceOrder() {
  let list = frVoices();
  let pref = null; try { pref = localStorage.getItem('voiceName'); } catch {}
  const chosen = pref && allVoices().find(v => v.name === pref);
  if (chosen) list = [chosen, ...list.filter(v => v !== chosen)];
  return [...list, null]; // null = let the phone use its own default (what the first version did)
}
if ('speechSynthesis' in window) {
  speechSynthesis.onvoiceschanged = () => { pickVoice(); fillVoiceList(); };
  let tries = 0; const t = setInterval(() => { fillVoiceList(); if (allVoices().length || ++tries > 20) clearInterval(t); }, 250);
}
function speak(text, slow) {
  if (!('speechSynthesis' in window)) return showVoiceNote('This browser cannot speak. Try Chrome or Safari.');
  const ss = speechSynthesis, id = ++speakId, order = voiceOrder();
  clearTimeout(wd);
  if (ss.speaking || ss.pending) ss.cancel();
  ss.resume();
  const attempt = i => {
    if (id !== speakId) return;
    const u = new SpeechSynthesisUtterance(text), v = order[i];
    u.lang = 'fr-FR'; u.volume = 1; u.rate = slow ? 0.6 : 0.95;
    if (v) u.voice = v;
    let started = 0;
    const retry = () => { if (id === speakId && i + 1 < order.length) { clearTimeout(wd); ss.cancel(); attempt(i + 1); return true; } return false; };
    u.onstart = () => { started = Date.now(); clearTimeout(wd); };
    u.onend = () => { if (started && Date.now() - started < 150 && text.length > 4) retry(); }; // "played" instantly = silent voice
    u.onerror = e => { if (e.error !== 'canceled' && e.error !== 'interrupted' && !retry()) showVoiceNote('Speech error: ' + e.error); };
    clearTimeout(wd); wd = setTimeout(() => { if (!started) retry(); }, 1800); // never started = dead voice
    keep = u; // stops mobile browsers garbage-collecting it
    ss.speak(u);
  };
  attempt(0);
}
function showVoiceNote(t) { const n = $('voiceNote'); n.textContent = t; n.hidden = false; }
function fillVoiceList() {
  const sel = $('voiceSel'); if (!sel) return;
  const vs = allVoices(); if (!vs.length || sel.dataset.n == vs.length) return; sel.dataset.n = vs.length;
  let pref = null; try { pref = localStorage.getItem('voiceName'); } catch {}
  const sorted = [...vs].sort((a, b) => isFr(b) - isFr(a));
  sel.innerHTML = '<option value="">Auto (recommended)</option>' + sorted.map(v => `<option value="${esc(v.name)}"${v.name === pref ? ' selected' : ''}>${isFr(v) ? '🇫🇷 ' : ''}${esc(v.name)} (${esc(v.lang)})</option>`).join('');
}
function beep() {
  try {
    const C = window.AudioContext || window.webkitAudioContext, c = new C(), o = c.createOscillator(), g = c.createGain();
    o.frequency.value = 440; g.gain.value = 0.3; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.5);
  } catch { showVoiceNote('Could not play a test tone in this browser.'); }
}

// ---------- State ----------
let level = 0, queue = [], idx = 0, right = 0, misses = [], answered = false, timer = null, practice = false;
const $ = id => document.getElementById(id);
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
let log = []; try { log = JSON.parse(localStorage.getItem('errlog') || '[]'); } catch {}
const saveLog = () => store.set('errlog', JSON.stringify(log.slice(-200)));
const norm = (s, sentence) => {
  s = s.normalize('NFC').replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
  return sentence ? s.replace(/\s*([.!?…])+$/, '').replace(/\s+([?!:;])/g, '$1') : s;
};
const noAccents = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// ---------- Menu ----------
function renderMenu() {
  $('levels').innerHTML = '';
  LEVELS.forEach((L, i) => {
    const b = document.createElement('button');
    b.className = 'lvl';
    const best = store.get('best' + i);
    b.innerHTML = `<span><b>Level ${i + 1} · ${L.name}</b><small>${L.desc}</small></span><span class="best">${best ? 'Best ' + best + '%' : ''}</span>`;
    b.onclick = () => start(i);
    $('levels').appendChild(b);
  });
  show('menu'); renderLog();
}
function show(id) { ['menu', 'game', 'done'].forEach(s => $(s).hidden = s !== id); }

// ---------- Game ----------
function shuffle(a) { for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; }
function start(i) {
  const L = LEVELS[i];
  let pool = shuffle([...new Set(L.pool())]);
  const n = +$('roundLen').value; if (n) pool = pool.slice(0, n);
  begin(pool.map(a => ({ answer: a, say: L.say ? L.say(a) : a, sentence: !!L.sentence })), i, `Level ${i + 1} · ${L.name}`, L.prompt);
}
function practiceList(items) {
  const seen = new Set();
  const q = items.filter(e => !seen.has(e.answer) && seen.add(e.answer)).map(e => ({ answer: e.answer, say: e.say, sentence: e.sentence }));
  if (q.length) begin(shuffle(q), -1, 'Practice missed words', 'Type what you hear.');
}
function begin(q, i, name, prompt) {
  level = i; practice = i < 0; queue = q; idx = 0; right = 0; misses = [];
  $('levelName').textContent = name; $('prompt').textContent = prompt; $('score').textContent = '';
  $('voiceNote').hidden = true;
  show('game'); ask();
  if ('speechSynthesis' in window) setTimeout(() => { if (!pickVoice()) showVoiceNote("No French voice found on this device, so it may read words with an English accent. Install one in Settings → Text-to-speech (Android) or Accessibility → Spoken Content → Voices (iPhone)."); }, 1500);
}
function ask() {
  answered = false; clearTimeout(timer);
  $('answer').value = ''; $('answer').disabled = false; $('check').disabled = false; $('check').textContent = 'Check';
  $('feedback').className = 'feedback'; $('feedback').innerHTML = '';
  $('progress').textContent = `${idx + 1} / ${queue.length}`;
  $('answer').focus({ preventScroll: true });
  speak(queue[idx].say);
}
function category(mine, target, sentence) {
  if (noAccents(mine) === noAccents(target)) return 'Accent';
  if (!sentence && strip(mine) === strip(target)) return 'Article'; // right noun, wrong/missing article
  if (!sentence && noAccents(strip(mine)) === noAccents(strip(target))) return 'Article';
  return 'Spelling';
}
function check() {
  if (answered) return next();
  const q = queue[idx], fb = $('feedback');
  const mine = norm($('answer').value, q.sentence), target = norm(q.answer, q.sentence);
  if (!mine) return;
  answered = true; $('answer').disabled = true;
  if (mine === target) {
    right++; fb.className = 'feedback ok'; fb.textContent = '✓ Correct !';
    if (practice) { log = log.filter(e => e.answer !== q.answer); saveLog(); renderLog(); }
    timer = setTimeout(next, 1100);
  } else {
    const cat = category(mine, target, q.sentence);
    const entry = { heard: q.say, mine: $('answer').value.trim(), answer: q.answer, cat, say: q.say, sentence: q.sentence, t: Date.now() };
    misses.push(entry); log.push(entry); saveLog(); renderLog();
    fb.className = 'feedback bad';
    fb.innerHTML = `✗ ${cat === 'Accent' ? 'So close – check the accents' : cat === 'Article' ? 'Check the article (le / la / l\')' : 'Not quite'}<span class="fix">${q.answer}</span><button class="ghost next">Next →</button>`;
    fb.querySelector('.next').onclick = next;
    fb.querySelector('.next').focus({ preventScroll: true });
  }
  $('check').textContent = 'Next →';
  $('score').textContent = `Score: ${right} / ${idx + 1}`;
}
function next() {
  clearTimeout(timer);
  if (++idx < queue.length) return ask();
  const pct = Math.round(right / queue.length * 100);
  let extra = '';
  if (!practice) { const prev = +store.get('best' + level) || 0; if (pct > prev) { store.set('best' + level, pct); extra = ' – new best!'; } }
  $('finalScore').textContent = `${right} out of ${queue.length} (${pct}%)${extra}`;
  $('misses').innerHTML = misses.length ? '<p>To practise:</p><ul>' + misses.map(m => `<li>${esc(m.answer)}<span>${esc(m.mine)}</span></li>`).join('') + '</ul>' : '<p>Parfait ! No mistakes.</p>';
  $('practice').hidden = !misses.length;
  show('done'); renderLog();
}

// ---------- Error log ----------
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function renderLog() {
  $('logCount').textContent = log.length ? `(${log.length})` : '';
  $('logPractice').disabled = $('logClear').disabled = !log.length;
  $('logList').innerHTML = log.length ? [...log].reverse().map((e, k) => `<li>
    <button class="replay" data-i="${log.length - 1 - k}" aria-label="Hear it again">🔊</button>
    <div><div><span class="tag ${e.cat}">${e.cat}</span> <b>${esc(e.answer)}</b></div>
    <small>heard “${esc(e.heard)}” · you wrote <s>${esc(e.mine)}</s></small></div></li>`).join('') : '<li class="empty">No mistakes yet. Nice.</li>';
}
$('logList').addEventListener('click', e => { const b = e.target.closest('.replay'); if (b) speak(log[+b.dataset.i].say); });
$('logClear').onclick = () => { if (confirm('Clear the whole error log?')) { log = []; saveLog(); renderLog(); } };
$('logPractice').onclick = () => practiceList(log);
$('practice').onclick = () => practiceList(misses);

// ---------- Wiring ----------
ACCENTS.forEach(c => {
  const b = document.createElement('button'); b.textContent = c; b.type = 'button';
  b.addEventListener('pointerdown', e => e.preventDefault()); // keep keyboard open on mobile
  b.onclick = () => { const a = $('answer'); if (a.disabled) return; a.setRangeText(c, a.selectionStart, a.selectionEnd, 'end'); a.focus(); };
  $('accents').appendChild(b);
});
$('check').onclick = check;
$('answer').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); check(); } });
$('hear').onclick = () => speak(queue[idx].say);
$('slow').onclick = () => speak(queue[idx].say, true);
$('back').onclick = () => { clearTimeout(timer); if ('speechSynthesis' in window) speechSynthesis.cancel(); renderMenu(); };
$('again').onclick = () => (level < 0 ? practiceList(log) : start(level));
$('toMenu').onclick = renderMenu;
document.addEventListener('keydown', e => { if (e.key === 'Enter' && answered && !$('game').hidden && document.activeElement === document.body) next(); });
$('voiceSel').onchange = e => { try { localStorage.setItem('voiceName', e.target.value); } catch {} };
$('testVoice').onclick = () => speak('Bonjour, ça va ?');
$('testBeep').onclick = beep;
fillVoiceList();
renderMenu();
