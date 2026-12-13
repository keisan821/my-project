'use strict';
/* べびすま — 赤ちゃん向け「本物っぽい」スマホあそびアプリ */

const $ = (s, r = document) => r.querySelector(s);
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

/* ---------------- 設定 ---------------- */
const settings = Object.assign(
  { sound: true, voice: true, vibe: true, fullscreen: true, deadMm: 10 },
  JSON.parse(localStorage.getItem('bs-settings') || '{}')
);
const saveSettings = () => localStorage.setItem('bs-settings', JSON.stringify(settings));

/* ---------------- サウンド ---------------- */
const S = { ctx: null, master: null, noise: null, lastT: -1, lastWall: 0 };
let clipSrc = null;
function dropCtx() {
  if (clipSrc) { try { clipSrc.stop(); } catch (e) { } clipSrc = null; }
  if (S.ctx) { try { S.ctx.close(); } catch (e) { } }
  S.ctx = null; S.lastT = -1;
}
function ac() {
  // iOS：裏に回して戻ると、'running' なのに時間が止まって無音になることがある → 作り直す
  if (S.ctx) {
    const st = S.ctx.state, now = performance.now();
    if (st === 'interrupted' || st === 'closed') dropCtx();
    else if (st === 'running') {
      if (S.ctx.currentTime === S.lastT && now - S.lastWall > 400) dropCtx();
      else if (S.ctx.currentTime !== S.lastT) { S.lastT = S.ctx.currentTime; S.lastWall = now; }
    }
  }
  if (!S.ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    S.ctx = new C();
    S.master = S.ctx.createGain(); S.master.gain.value = 0.7; S.master.connect(S.ctx.destination);
    const len = S.ctx.sampleRate; const buf = S.ctx.createBuffer(1, len, S.ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    S.noise = buf; S.lastT = -1; S.lastWall = performance.now();
    setAudioSession('playback');
  }
  // iOSはマイク使用後などに 'interrupted' になることがあるので running 以外は全部起こす
  if (S.ctx.state !== 'running' && S.ctx.state !== 'closed') { const r = S.ctx.resume(); if (r && r.catch) r.catch(() => { }); }
  return S.ctx;
}
// iOS 17+：音の扱いを「再生専用」に（マイク使用後に音が小さく/出なくなるのを防ぐ。消音スイッチ中でも鳴る）
function setAudioSession(t) { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch (e) { } }
setAudioSession('playback');
// 録音のあとはオーディオを作り直す（録音で作った声のデータはそのまま使える）
function resetAudio() { dropCtx(); setAudioSession('playback'); ac(); }
function tone(f, d = .25, type = 'sine', v = .25, when = 0, slideTo) {
  if (!settings.sound) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime + when;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); g.connect(S.master); o.start(t); o.stop(t + d + 0.05);
}
function noise(d = .5, v = .4, freq = 800, when = 0) {
  if (!settings.sound) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime + when;
  const src = c.createBufferSource(); src.buffer = S.noise;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(80, t + d);
  const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(f); f.connect(g); g.connect(S.master); src.start(t); src.stop(t + d + .05);
}
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
const sfx = {
  tap: () => tone(1200, .05, 'sine', .12),
  open: () => { tone(660, .12, 'sine', .15); tone(990, .15, 'sine', .12, .06); },
  close: () => { tone(880, .1, 'sine', .12); tone(587, .14, 'sine', .12, .05); },
  unlock: () => [0, 4, 7, 12].forEach((n, i) => tone(midi(72 + n), .35, 'sine', .15, i * .06)),
  pop: () => tone(rand(500, 900), .12, 'sine', .35, 0, rand(1400, 2000)),
  blip: () => tone(rand(300, 500), .15, 'triangle', .18, 0, rand(700, 900)),
  boing: () => tone(200, .4, 'triangle', .3, 0, 700),
  swish: () => noise(.25, .15, 3000),
  boom: () => { noise(1.1, .5, 1200); tone(90, .5, 'sine', .4, 0, 40); },
  whistle: () => tone(500, .9, 'sine', .06, 0, 1400),
  giggle: () => [0, 3, 7, 12, 7, 12].forEach((n, i) => tone(midi(76 + n), .12, 'triangle', .15, i * .07)),
  chime: () => [0, 4, 7, 12, 16].forEach((n, i) => tone(midi(72 + n), .5, 'sine', .15, i * .1)),
};
const DTMF = { 1: [697, 1209], 2: [697, 1336], 3: [697, 1477], 4: [770, 1209], 5: [770, 1336], 6: [770, 1477], 7: [852, 1209], 8: [852, 1336], 9: [852, 1477], '*': [941, 1209], 0: [941, 1336], '#': [941, 1477] };
function dtmf(k) { const p = DTMF[k]; if (!p) return; tone(p[0], .18, 'sine', .15); tone(p[1], .18, 'sine', .15); }

/* 読み上げ：端末の日本語音声から、なるべく自然な声（拡張/プレミアム）を男女別に選ぶ */
const FEMALE_RE = /kyoko|o-?ren|nanami|haruka|ayumi|mizuki|sayaka|female|女性|google/i;
const MALE_RE = /otoya|hattori|ichiro|keita|daichi|naoki|male(?!.*female)|男性/i;
let jaVoices = [];
const voiceQuality = v => (/premium|プレミアム/i.test(v.name + v.voiceURI) ? 3 : /enhanced|拡張|高品質|neural/i.test(v.name + v.voiceURI) ? 2 : 1) + (v.localService ? .5 : 0);
function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  jaVoices = speechSynthesis.getVoices().filter(v => /^ja/i.test(v.lang)).sort((a, b) => voiceQuality(b) - voiceQuality(a));
  if (typeof fillVoiceSelects === 'function') fillVoiceSelects();
}
if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; setTimeout(loadVoices, 800); }
function pickVoice(gender) {
  const chosen = settings[gender === 'm' ? 'voiceM' : 'voiceF'];
  if (chosen) { const v = jaVoices.find(x => x.voiceURI === chosen); if (v) return v; }
  const re = gender === 'm' ? MALE_RE : FEMALE_RE;
  return jaVoices.find(v => re.test(v.name)) || null;
}
// gender: 'f' | 'm'。男性の声が端末にない時は少しだけ低くして代用
function speak(text, { gender = 'f', pitch = 1.05, rate = .95 } = {}) {
  if (!settings.voice || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text).replace(/[〜~]/g, 'ー'));
    let v = pickVoice(gender);
    if (!v && gender === 'm') { v = pickVoice('f') || jaVoices[0] || null; pitch = Math.min(pitch, .85); }
    if (!v) v = jaVoices[0] || null;
    u.lang = 'ja-JP'; u.pitch = pitch; u.rate = rate; if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (e) { /* ignore */ }
}
/* ---------------- パパ・ママの録音ボイス ----------------
   録音はこの端末の IndexedDB にだけ保存（ネットには送らない） */
const SPEAKERS = { mama: 'ママ', papa: 'パパ', baaba: 'ばあば', jiiji: 'じいじ' };
const PHRASES = [
  { id: 'greet', text: s => `もしもし、${SPEAKERS[s]}だよ`, use: 'でんわ：でたとき' },
  { id: 'genki', text: () => 'げんき？', use: 'でんわ' },
  { id: 'nani', text: () => 'なにしてるの？', use: 'でんわ' },
  { id: 'suki', text: () => 'だいすきだよ', use: 'でんわ' },
  { id: 'iiko', text: () => 'いいこだね', use: 'でんわ' },
  { id: 'asobo', text: () => 'いっしょに あそぼうね', use: 'でんわ' },
  { id: 'name', text: () => '（あかちゃんの なまえ）ちゃーん！', use: 'でんわ' },
  { id: 'free1', text: () => 'すきな ことば ①', use: 'でんわ（自由に）' },
  { id: 'free2', text: () => 'すきな ことば ②', use: 'でんわ（自由に）' },
  { id: 'free3', text: () => 'すきな ことば ③', use: 'でんわ（自由に）' },
  { id: 'bye', text: () => 'ばいばーい', use: 'でんわ：きるとき' },
  { id: 'inai', text: () => 'いないいない…', use: 'いないいないばあ' },
  { id: 'baa', text: () => 'ばあ！', use: 'いないいないばあ' },
];
const TALK_IDS = ['genki', 'nani', 'suki', 'iiko', 'asobo', 'name', 'free1', 'free2', 'free3'];
const clips = new Map();          // "mama:greet" -> { buf, start, end, gain }
const VDB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('no idb'));
      const r = indexedDB.open('bebisuma', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('voices');
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async tx(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => { const t = db.transaction('voices', mode); const st = t.objectStore('voices'); const out = fn(st); t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error); });
  },
  put(k, v) { return this.tx('readwrite', st => st.put(v, k)); },
  del(k) { return this.tx('readwrite', st => st.delete(k)); },
  async all() {
    const db = await this.open();
    return new Promise((res, rej) => {
      const out = []; const t = db.transaction('voices', 'readonly'); const c = t.objectStore('voices').openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, cur.value]); cur.continue(); } else res(out); };
      c.onerror = () => rej(c.error);
    });
  },
};
function decodeClip(key, arrayBuf) {
  const c = ac(); if (!c) return Promise.resolve();
  return new Promise((res, rej) => c.decodeAudioData(arrayBuf, res, rej)).then(buf => {
    // 前後の無音を切り、音量をそろえる
    const d = buf.getChannelData(0); let peak = 0;
    for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
    const th = Math.max(.01, peak * .08); let a = 0, b = d.length - 1;
    while (a < d.length && Math.abs(d[a]) < th) a++;
    while (b > a && Math.abs(d[b]) < th) b--;
    const sr = buf.sampleRate;
    const start = Math.max(0, a / sr - .08), end = Math.min(buf.duration, b / sr + .15);
    clips.set(key, { buf, start, end: end > start ? end : buf.duration, gain: peak > 0 ? Math.min(5, .9 / peak) : 1 });
  }).catch(e => console.warn('decode failed', key, e));
}
async function loadClips() {
  try {
    const rows = await VDB.all();
    rows.filter(([k]) => k.startsWith('photo:')).forEach(([k, v]) => photos.set(k.slice(6), v.url));
    await Promise.all(rows.filter(([k]) => !k.startsWith('photo:')).map(([k, v]) => decodeClip(k, v.data.slice(0))));
  } catch (e) { /* 録音なし */ }
}
// 家族の顔写真（正方形に切り抜いた JPEG の data URL）
const photos = new Map();
// 画像ファイル → 中央を正方形に切り抜いて小さくする
function squarePhoto(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const S2 = 360, cv = document.createElement('canvas'); cv.width = cv.height = S2;
      const m = Math.min(img.naturalWidth, img.naturalHeight);
      // 顔は上のほうにあることが多いので、縦長の写真は少し上寄りで切る
      const sx = (img.naturalWidth - m) / 2, sy = Math.max(0, (img.naturalHeight - m) * .3);
      cv.getContext('2d').drawImage(img, sx, sy, m, m, 0, 0, S2, S2);
      URL.revokeObjectURL(url); res(cv.toDataURL('image/jpeg', .85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('image')); };
    img.src = url;
  });
}
const avatarHtml = (c, cls) => {
  const ph = c[5] && photos.get(c[5]);
  return ph ? `<div class="avatar photo ${cls}" style="background-image:url(${ph})"></div>` : `<div class="avatar ${cls}">${c[0]}</div>`;
};
const hasClip = (spk, id) => clips.has(`${spk}:${id}`);
function stopClip() { if (clipSrc) { try { clipSrc.stop(); } catch (e) { } clipSrc = null; } }
// 再生できたら長さ（秒）を返す。なければ 0
function playClip(spk, id, force) {
  const r = clips.get(`${spk}:${id}`); if (!r) return 0;
  if (!force && (!settings.sound || !settings.voice)) return 0;
  const c = ac(); if (!c) return 0;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  stopClip();
  const src = c.createBufferSource(), g = c.createGain();
  src.buffer = r.buf; g.gain.value = r.gain; src.connect(g); g.connect(S.master);
  src.start(0, r.start, r.end - r.start); clipSrc = src;
  return r.end - r.start;
}
const recordedTalk = spk => TALK_IDS.filter(id => hasClip(spk, id));
const speakersWith = ids => Object.keys(SPEAKERS).filter(spk => ids.some(id => hasClip(spk, id)));

const buzz = p => { if (settings.vibe && navigator.vibrate) try { navigator.vibrate(p); } catch (e) { } };

/* ---------------- 「閉じこめ」機能（全画面・スリープ防止・戻るブロック） ---------------- */
let exiting = false;
const isStandalone = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
function goFullscreen(force) {
  if (exiting || (!settings.fullscreen && !force)) return;
  if (document.fullscreenElement || document.webkitFullscreenElement) return;
  if (isStandalone() && !force) return;
  const d = document.documentElement;
  const req = d.requestFullscreen || d.webkitRequestFullscreen;
  if (!req) return;
  try {
    const p = req.call(d, { navigationUI: 'hide' });
    if (p && p.then) p.then(() => { try { screen.orientation.lock('portrait').catch(() => { }); } catch (e) { } }).catch(() => { });
  } catch (e) { }
}
function leaveFullscreen() {
  try { if (document.fullscreenElement) document.exitFullscreen(); else if (document.webkitFullscreenElement) document.webkitExitFullscreen(); } catch (e) { }
}
let wakeLock = null;
async function keepAwake() {
  if (exiting || wakeLock || !('wakeLock' in navigator)) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch (e) { }
}
// ホームに戻る/他のアプリに切り替える → 音を閉じる。戻ってきて最初にさわった時に新しく作り直す
function onLeave() { dropCtx(); if ('speechSynthesis' in window) speechSynthesis.cancel(); }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') onLeave();
  else { keepAwake(); setAudioSession('playback'); }
});
window.addEventListener('pagehide', onLeave);
window.addEventListener('pageshow', e => { if (e.persisted) onLeave(); });
const armBackTrap = () => { try { history.pushState({ bs: Date.now() }, '', location.href); } catch (e) { } };
window.addEventListener('popstate', () => {
  if (exiting) return;
  armBackTrap();
  if (state === 'app') closeApp();
});
window.addEventListener('beforeunload', e => { if (!exiting) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());
document.addEventListener('touchmove', e => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });
document.addEventListener('keydown', e => { if (!e.target.closest('.overlay')) e.preventDefault(); });

/* ---------------- 時計 ---------------- */
const WD = ['日', '月', '火', '水', '木', '金', '土'];
function tick() {
  const d = new Date();
  const t = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  $('#sbTime').textContent = t; $('#lockTime').textContent = t;
  $('#lockDate').textContent = `${d.getMonth() + 1}月${d.getDate()}日 ${WD[d.getDay()]}曜日`;
}
tick(); setInterval(tick, 5000);

/* ---------------- データ ---------------- */
const ANIMALS = [
  ['🐶', 'いぬ', 'わんわん', '#f4a261'], ['🐱', 'ねこ', 'にゃーん', '#e9c46a'], ['🐮', 'うし', 'もーもー', '#8ecae6'],
  ['🐷', 'ぶた', 'ぶーぶー', '#ff8fab'], ['🐸', 'かえる', 'けろけろ', '#52b788'], ['🐘', 'ぞう', 'ぱおーん', '#9d8df1'],
  ['🦁', 'らいおん', 'がおー', '#fb8500'], ['🐔', 'にわとり', 'こけこっこー', '#e76f51'], ['🐵', 'おさる', 'うっきっきー', '#bc6c25'],
  ['🐭', 'ねずみ', 'ちゅうちゅう', '#90a4ae'], ['🐰', 'うさぎ', 'ぴょんぴょん', '#f9a8d4'], ['🦆', 'あひる', 'があがあ', '#4cc9f0'],
  ['🐻', 'くま', 'がおがお', '#a47148'], ['🐑', 'ひつじ', 'めえめえ', '#a3b18a'], ['🐴', 'うま', 'ひひーん', '#dda15e'],
];
const VEHICLES = [
  ['🚗', 'くるま', 'ぶっぶー', '#e63946'], ['🚌', 'バス', 'ぷっぷー', '#2a9d8f'], ['🚓', 'パトカー', 'うー、うー', '#1d3557'],
  ['🚑', 'きゅうきゅうしゃ', 'ぴーぽー、ぴーぽー', '#e76f51'], ['🚒', 'しょうぼうしゃ', 'うーかんかん', '#d00000'], ['🚃', 'でんしゃ', 'がたんごとん', '#43aa8b'],
  ['🚄', 'しんかんせん', 'びゅーん', '#4361ee'], ['✈️', 'ひこうき', 'ぶーん', '#48cae4'], ['🚁', 'ヘリコプター', 'ばらばらばら', '#577590'],
  ['🚀', 'ロケット', 'どかーん', '#3a0ca3'], ['🚜', 'トラクター', 'ごとごと', '#6a994e'], ['🚲', 'じてんしゃ', 'ちりんちりん', '#f77f00'], ['⛵', 'おふね', 'ぼー', '#0077b6'],
];
const FOODS = [
  ['🍎', 'りんご', 'しゃきしゃき', '#d62828'], ['🍌', 'バナナ', 'もぐもぐ', '#f9c74f'], ['🍓', 'いちご', 'あまーい', '#ef476f'],
  ['🍇', 'ぶどう', 'つぶつぶ', '#7b2cbf'], ['🍊', 'みかん', 'すっぱい', '#f8961e'], ['🍉', 'すいか', 'しゃくしゃく', '#43aa8b'],
  ['🍑', 'もも', 'ふわふわ', '#ffafcc'], ['🍙', 'おにぎり', 'おいしいね', '#6c757d'], ['🍞', 'パン', 'ふかふか', '#dda15e'],
  ['🍰', 'ケーキ', 'おいしいね', '#f4acb7'], ['🍦', 'アイス', 'つめたーい', '#90e0ef'], ['🥕', 'にんじん', 'ぽりぽり', '#fb8500'],
];
const COLORS = [
  ['あか', '#e63946', '🍎'], ['あお', '#1d4ed8', '🐳'], ['きいろ', '#ffd60a', '🍌', 1], ['みどり', '#2a9d8f', '🐸'],
  ['ピンク', '#ff8fab', '🐷'], ['オレンジ', '#fb8500', '🍊'], ['むらさき', '#7b2cbf', '🍇'], ['みずいろ', '#4cc9f0', '💧', 1],
  ['しろ', '#ffffff', '☁️', 1], ['くろ', '#151515', '🐧'], ['ちゃいろ', '#8d5524', '🐻'],
];
const NUM_WORDS = ['ぜろ', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];
const SONGS = [
  { name: 'きらきらぼし', notes: [60, 60, 67, 67, 69, 69, 67, 65, 65, 64, 64, 62, 62, 60, 67, 67, 65, 65, 64, 64, 62, 67, 67, 65, 65, 64, 64, 62, 60, 60, 67, 67, 69, 69, 67, 65, 65, 64, 64, 62, 62, 60] },
  { name: 'かえるのうた', notes: [60, 62, 64, 65, 64, 62, 60, 64, 65, 67, 69, 67, 65, 64, 60, 60, 60, 60, 60, 60, 62, 62, 64, 64, 65, 65, 64, 62, 60] },
  { name: 'ドレミのかいだん', notes: [60, 62, 64, 65, 67, 69, 71, 72, 72, 71, 69, 67, 65, 64, 62, 60] },
];

/* ---------------- アプリ ---------------- */
const APPS = {
  animals: { name: 'どうぶつ', icon: '🐶', bg: 'linear-gradient(140deg,#ffd166,#f77f00)', mount: el => cardsApp(el, ANIMALS) },
  cars: { name: 'のりもの', icon: '🚗', bg: 'linear-gradient(140deg,#4cc9f0,#4361ee)', mount: el => cardsApp(el, VEHICLES) },
  food: { name: 'たべもの', icon: '🍎', bg: 'linear-gradient(140deg,#ff8fab,#e63946)', mount: el => cardsApp(el, FOODS) },
  piano: { name: 'ピアノ', icon: '🎹', bg: 'linear-gradient(140deg,#fff,#cfd8dc)', mount: pianoApp },
  bubbles: { name: 'あわあわ', icon: '🫧', bg: 'linear-gradient(140deg,#90e0ef,#0096c7)', mount: bubblesApp, fallback: '🔵' },
  fireworks: { name: 'はなび', icon: '🎆', bg: 'linear-gradient(140deg,#3a0ca3,#14213d)', mount: fireworksApp },
  draw: { name: 'おえかき', icon: '🖍️', bg: 'linear-gradient(140deg,#fff,#ffe5ec)', mount: drawApp, dark: true },
  peek: { name: 'ばあ！', icon: '🙈', bg: 'linear-gradient(140deg,#ffe5ec,#ff8fab)', mount: peekApp, dark: true },
  colors: { name: 'いろ', icon: '🌈', bg: 'linear-gradient(140deg,#fff3b0,#e09f3e)', mount: colorsApp },
  nums: { name: 'すうじ', icon: '🔢', bg: 'linear-gradient(140deg,#caffbf,#2a9d8f)', mount: numsApp, dark: true },
  music: { name: 'おんがく', icon: '🎵', bg: 'linear-gradient(140deg,#ff5e62,#ff9966)', mount: musicApp },
  phone: { name: 'でんわ', icon: '📞', bg: 'linear-gradient(140deg,#5cf07a,#22b14c)', mount: phoneApp, badge: 1 },
  camera: { name: 'カメラ', icon: '📷', bg: 'linear-gradient(140deg,#e9e9ee,#9a9aa3)', mount: cameraApp },
  aqua: { name: 'すいぞくかん', icon: '🐠', bg: 'linear-gradient(140deg,#48cae4,#023e8a)', mount: aquaApp },
  hide: { name: 'かくれんぼ', icon: '🌳', bg: 'linear-gradient(140deg,#b5e48c,#2d6a4f)', mount: hideApp },
};
const PAGES = [
  ['animals', 'cars', 'food', 'piano', 'bubbles', 'fireworks', 'draw', 'peek'],
  ['camera', 'aqua', 'hide', 'phone', 'colors', 'nums', 'music', 'fireworks'],
];
const DOCK = ['phone', 'bubbles', 'piano', 'draw'];

function iconEl(id) {
  const a = APPS[id];
  const e = h('div', 'app-icon');
  e.dataset.app = id;
  e.innerHTML = `<div class="ic" style="background:${a.bg}">${a.icon}${a.badge ? `<span class="badge">${a.badge}</span>` : ''}</div><label>${a.name}</label>`;
  return e;
}
function buildHome() {
  const track = $('#pagesTrack'), dots = $('#dots'), dock = $('#dock');
  PAGES.forEach(p => { const pg = h('div', 'page'); p.forEach(id => pg.appendChild(iconEl(id))); track.appendChild(pg); dots.appendChild(h('i')); });
  DOCK.forEach(id => dock.appendChild(iconEl(id)));
  const pager = makePager($('#pagesVp'), track, PAGES.length, {
    onChange: i => { [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i)); },
    onTap: e => { const ic = e.target.closest('.app-icon'); if (ic) openApp(ic.dataset.app, ic); },
    onSwipe: () => sfx.swish(),
  });
  dock.addEventListener('pointerdown', e => { const ic = e.target.closest('.app-icon'); if (ic) ic.classList.add('pressed'); });
  dock.addEventListener('pointerup', e => {
    dock.querySelectorAll('.pressed').forEach(x => x.classList.remove('pressed'));
    const ic = e.target.closest('.app-icon'); if (ic) openApp(ic.dataset.app, ic);
  });
  dock.addEventListener('pointercancel', () => dock.querySelectorAll('.pressed').forEach(x => x.classList.remove('pressed')));
  // 絵文字が出ない古い端末向け
  requestAnimationFrame(() => document.querySelectorAll('.app-icon').forEach(ic => {
    const a = APPS[ic.dataset.app]; if (a.fallback && !emojiOk(a.icon)) ic.querySelector('.ic').firstChild.textContent = a.fallback;
  }));
  return pager;
}
function emojiOk(ch) {
  try { const c = document.createElement('canvas').getContext('2d'); c.font = '20px sans-serif'; return c.measureText(ch).width > 12; } catch (e) { return true; }
}

/* 横スワイプのページャー（ホーム画面・カード共通） */
function makePager(vp, track, count, { onChange, onTap, onSwipe, start = 0 } = {}) {
  let idx = start, pid = null, x0 = 0, y0 = 0, t0 = 0, dx = 0, horiz = false, pressed = null;
  const set = (i, anim = true) => {
    const prev = idx;
    idx = Math.max(0, Math.min(count - 1, i));
    track.style.transition = anim ? 'transform .38s cubic-bezier(.2,.8,.2,1)' : 'none';
    track.style.transform = `translateX(${-idx * 100}%)`;
    if (onChange) onChange(idx, prev);
  };
  vp.addEventListener('pointerdown', e => {
    if (pid !== null) return;
    pid = e.pointerId; x0 = e.clientX; y0 = e.clientY; t0 = performance.now(); dx = 0; horiz = false;
    track.style.transition = 'none';
    pressed = e.target.closest('.app-icon'); if (pressed) pressed.classList.add('pressed');
  });
  vp.addEventListener('pointermove', e => {
    if (e.pointerId !== pid) return;
    dx = e.clientX - x0;
    if (!horiz && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - y0)) { horiz = true; if (pressed) pressed.classList.remove('pressed'); }
    if (horiz) {
      let d = dx; if ((idx === 0 && d > 0) || (idx === count - 1 && d < 0)) d *= .3;
      track.style.transform = `translateX(calc(${-idx * 100}% + ${d}px))`;
    }
  });
  const end = (e, cancel) => {
    if (e.pointerId !== pid) return;
    pid = null; if (pressed) pressed.classList.remove('pressed');
    const moved = Math.hypot(e.clientX - x0, e.clientY - y0);
    if (horiz) {
      const w = vp.clientWidth, v = dx / (performance.now() - t0);
      let n = idx; if (dx < -w * .2 || v < -.45) n++; else if (dx > w * .2 || v > .45) n--;
      if (n !== idx && n >= 0 && n < count && onSwipe) onSwipe();
      set(n);
    } else if (!cancel && moved < 14 && onTap) onTap(e);
  };
  vp.addEventListener('pointerup', e => end(e, false));
  vp.addEventListener('pointercancel', e => end(e, true));
  set(start, false);
  return { set, get index() { return idx; } };
}

/* ---------------- 画面遷移 ---------------- */
let state = 'lock', current = null, cleanup = null, homePager = null;
const lock = $('#lock'), home = $('#home'), appEl = $('#app'), status = $('#status'), display = $('#display');
function setDark(d) { status.classList.toggle('dark', !!d); }

function openApp(id, fromEl) {
  if (state !== 'home') return;
  const a = APPS[id]; if (!a) return;
  state = 'app'; current = { id, fromEl };
  appEl.innerHTML = ''; appEl.style.background = '#000'; appEl.style.transform = ''; appEl.className = 'screen show';
  const r = fromEl.querySelector('.ic').getBoundingClientRect();
  appEl.style.transformOrigin = `${r.left + r.width / 2}px ${r.top + r.height / 2}px`;
  sfx.open(); buzz(10);
  // アプリごとに新しい入れ物を作る（前のアプリのイベントが残らないように）
  const box = h('div', 'fill'); appEl.appendChild(box);
  try { cleanup = a.mount(box) || null; } catch (err) { console.error(err); cleanup = null; }
  setDark(a.dark);
  appEl.animate([{ transform: 'scale(.12)', opacity: 0, borderRadius: '60px' }, { transform: 'scale(1)', opacity: 1, borderRadius: '0px' }],
    { duration: 340, easing: 'cubic-bezier(.2,.85,.25,1)' });
}
function closeApp() {
  if (state !== 'app') return;
  state = 'closing';
  const done = () => {
    if (cleanup) try { cleanup(); } catch (e) { console.error(e); }
    cleanup = null; current = null;
    appEl.className = 'screen'; appEl.innerHTML = ''; appEl.style.transform = ''; appEl.style.borderRadius = '';
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    setDark(false); state = 'home';
  };
  sfx.close();
  const cur = getComputedStyle(appEl).transform;
  const anim = appEl.animate([{ transform: cur === 'none' ? 'scale(1)' : cur, opacity: 1, borderRadius: '40px' }, { transform: 'scale(.12)', opacity: 0, borderRadius: '60px' }],
    { duration: 300, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
  anim.onfinish = () => { anim.cancel(); done(); };
}
function unlock() {
  state = 'unlocking'; sfx.unlock(); buzz(15);
  lock.style.transition = 'transform .35s cubic-bezier(.2,.8,.2,1), opacity .35s';
  lock.style.transform = 'translateY(-100%)'; lock.style.opacity = '0';
  home.animate([{ transform: 'scale(1.15)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 400, easing: 'cubic-bezier(.2,.8,.2,1)' });
  setTimeout(() => { lock.style.display = 'none'; state = 'home'; }, 360);
  keepAwake(); armBackTrap();
}
function relock() {
  if (state === 'app') { if (cleanup) try { cleanup(); } catch (e) { } cleanup = null; appEl.className = 'screen'; appEl.innerHTML = ''; }
  setDark(false);
  lock.style.transition = 'none'; lock.style.transform = ''; lock.style.opacity = ''; lock.style.display = '';
  state = 'lock';
}

/* ロック画面の上スワイプで解除 */
const phone = $('#phone');
let gest = null, idleTimer = null;
const IDLE_MS = 3 * 60 * 1000;
function activity() { clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (!document.querySelector('.overlay.show')) relock(); }, IDLE_MS); }
phone.addEventListener('pointerdown', e => {
  activity(); ac();
  if (e.target.closest('#pz, .overlay, #bezel')) return;
  if (state === 'lock') {
    gest = { type: 'lock', id: e.pointerId, y0: e.clientY, t0: performance.now(), dy: 0 };
    lock.style.transition = 'none';
  }
}, true);
phone.addEventListener('pointermove', e => {
  if (!gest || e.pointerId !== gest.id) return;
  gest.dy = Math.min(0, e.clientY - gest.y0);
  lock.style.transform = `translateY(${gest.dy}px)`; lock.style.opacity = String(1 + gest.dy / display.clientHeight * 1.2);
}, true);
function gestEnd(e) {
  if (!gest || e.pointerId !== gest.id) return;
  const g = gest; gest = null;
  const v = g.dy / Math.max(1, performance.now() - g.t0);
  if (state !== 'lock') return;
  if (g.dy < -display.clientHeight * .18 || (v < -.5 && g.dy < -40)) unlock();
  else {
    lock.style.transition = 'transform .3s, opacity .3s'; lock.style.transform = ''; lock.style.opacity = '';
    const b = e.target.closest && e.target.closest('[data-bounce]');
    if (b && Math.abs(g.dy) < 10) { b.classList.remove('bounce'); void b.offsetWidth; b.classList.add('bounce'); sfx.boing(); }
  }
}
phone.addEventListener('pointerup', e => { gestEnd(e); goFullscreen(); }, true);
phone.addEventListener('pointercancel', gestEnd, true);

/* ホームボタン：アプリ→ホーム、ロック→解除、ホーム→1ページ目へ */
const homeBtn = $('#homeBtn');
homeBtn.addEventListener('pointerdown', e => {
  e.stopPropagation(); activity(); ac();
  homeBtn.classList.add('on'); setTimeout(() => homeBtn.classList.remove('on'), 140);
  buzz(12);
  if (document.querySelector('.overlay.show')) return;
  if (state === 'app') closeApp();
  else if (state === 'lock') unlock();
  else if (state === 'home') { if (homePager.index !== 0) { sfx.swish(); homePager.set(0); } else { sfx.tap(); home.animate([{ transform: 'scale(1)' }, { transform: 'scale(.97)' }, { transform: 'scale(1)' }], { duration: 250 }); } }
});
homeBtn.addEventListener('pointerup', () => goFullscreen());
// 「さわらない余白」の高さ（mm → CSS px。iPhoneは約 6.4px/mm）
function applyDead() {
  const mm = settings.deadMm, px = Math.round(mm * 6.4);
  document.documentElement.style.setProperty('--dead', `max(${px}px, env(safe-area-inset-bottom, 0px))`);
  const v = $('#deadVal'); if (v) v.textContent = `${(mm / 10).toFixed(1)} cm`;
}
applyDead();

/* ---------------- 各アプリ ---------------- */
function bounceEl(el) { el.classList.remove('bounce'); void el.offsetWidth; el.classList.add('bounce'); }

// どうぶつ / のりもの / たべもの
function cardsApp(el, items) {
  el.style.background = items[0][3];
  const vp = h('div', 'cards-vp'), track = h('div', 'cards-track');
  items.forEach(([e, name, , bg]) => {
    const p = h('div', 'card-page');
    p.style.background = `radial-gradient(circle at 50% 40%, rgba(255,255,255,.35), transparent 60%), ${bg}`;
    p.innerHTML = `<div class="big-emoji"><span class="wiggle" style="display:inline-block">${e}</span></div><div class="big-name">${name}</div>`;
    track.appendChild(p);
  });
  vp.appendChild(track); el.appendChild(vp);
  const al = h('div', 'arrow l', '‹'), ar = h('div', 'arrow r', '›'); el.append(al, ar);
  const say = i => { const it = items[i]; speak(`${it[1]}、${it[2]}`); };
  const pager = makePager(vp, track, items.length, {
    onChange: (i, prev) => { al.style.display = i === 0 ? 'none' : ''; ar.style.display = i === items.length - 1 ? 'none' : ''; if (i !== prev) say(i); },
    onSwipe: () => sfx.swish(),
    onTap: () => {
      const i = pager.index; const em = track.children[i].querySelector('.big-emoji');
      bounceEl(em); sfx.boing(); buzz(20); say(i);
    },
  });
  setTimeout(() => say(0), 350);
}

// あわあわ
function bubblesApp(el) {
  el.style.background = 'linear-gradient(#7ae7ff, #3a86ff)';
  let alive = true;
  const spawn = (x, y, size) => {
    if (el.querySelectorAll('.bubble').length > 28) return;
    const b = h('div', 'bubble');
    b.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;--h:${Math.floor(rand(0, 360))}`;
    el.appendChild(b);
    const drift = rand(-70, 70), dur = rand(5000, 9000);
    const an = b.animate([
      { transform: 'translate(0,0) scale(.2)' },
      { transform: 'translate(0,0) scale(1)', offset: .07 },
      { transform: `translate(${drift}px,${-(y + size + 60)}px) scale(1)` },
    ], { duration: dur, easing: 'ease-in' });
    an.onfinish = () => b.remove();
    b.addEventListener('pointerdown', ev => { ev.stopPropagation(); popB(b); });
  };
  const popB = b => {
    const r = b.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    b.remove(); sfx.pop(); buzz(15);
    const hue = b.style.getPropertyValue('--h');
    for (let i = 0; i < 10; i++) {
      const s = h('div', 'spark'); s.style.left = cx + 'px'; s.style.top = cy + 'px';
      s.style.background = `hsl(${+hue + i * 20},95%,75%)`; el.appendChild(s);
      const a = i / 10 * Math.PI * 2, d = r.width * .7;
      s.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) scale(.2)`, opacity: 0 }],
        { duration: 450, easing: 'ease-out' }).onfinish = () => s.remove();
    }
  };
  el.addEventListener('pointerdown', e => { if (e.target.classList.contains('bubble')) return; spawn(e.clientX, e.clientY, rand(70, 140)); sfx.blip(); });
  el.addEventListener('pointermove', e => {
    // 指でなぞった所のあわも割れる
    const t = document.elementFromPoint(e.clientX, e.clientY);
    if (t && t.classList.contains('bubble') && e.buttons !== 0) popB(t);
  });
  const iv = setInterval(() => { if (alive) spawn(rand(40, el.clientWidth - 40), el.clientHeight + 40, rand(60, 130)); }, 900);
  for (let i = 0; i < 6; i++) spawn(rand(40, el.clientWidth - 40), rand(el.clientHeight * .4, el.clientHeight), rand(60, 130));
  return () => { alive = false; clearInterval(iv); };
}

// ピアノ
function pianoApp(el) {
  const notes = [60, 62, 64, 65, 67, 69, 71, 72];
  const cols = ['#ff595e', '#ff924c', '#ffca3a', '#8ac926', '#52a675', '#1982c4', '#4267ac', '#6a4c93'];
  const pals = ['🐶', '🐱', '🐤', '🐸', '🐢', '🐳', '🐧', '🦄'];
  const names = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ', 'ド'];
  const wrap = h('div', 'piano');
  notes.forEach((n, i) => { const k = h('div', 'key', `${pals[i]}<b>${names[i]}</b>`); k.style.background = cols[i]; k.dataset.i = i; wrap.appendChild(k); });
  el.appendChild(wrap);
  const last = new Map();
  const play = (k, x, y) => {
    const i = +k.dataset.i, f = midi(notes[i]);
    tone(f, .9, 'triangle', .28); tone(f * 2, .5, 'sine', .06);
    buzz(8);
    k.classList.add('on'); setTimeout(() => k.classList.remove('on'), 160);
    const nt = h('div', 'note', pick(['♪', '♫', '🎵', '🎶']));
    nt.style.left = (x - 20) + 'px'; nt.style.top = (y - 30) + 'px'; nt.style.color = '#fff'; el.appendChild(nt);
    nt.animate([{ transform: 'translateY(0) scale(.6)', opacity: 1 }, { transform: `translate(${rand(-40, 40)}px,-120px) scale(1.3)`, opacity: 0 }], { duration: 900, easing: 'ease-out' }).onfinish = () => nt.remove();
  };
  const keyAt = (x, y) => { const t = document.elementFromPoint(x, y); return t && t.closest('.key'); };
  wrap.addEventListener('pointerdown', e => { const k = keyAt(e.clientX, e.clientY); if (k) { last.set(e.pointerId, k); play(k, e.clientX, e.clientY); } });
  wrap.addEventListener('pointermove', e => {
    if (!last.has(e.pointerId)) return;
    const k = keyAt(e.clientX, e.clientY);
    if (k && k !== last.get(e.pointerId)) { last.set(e.pointerId, k); play(k, e.clientX, e.clientY); }
  });
  const up = e => last.delete(e.pointerId);
  wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
}

// 共通キャンバス
function makeCanvas(el) {
  const cv = h('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
  el.appendChild(cv);
  const g = cv.getContext('2d');
  const o = { cv, g, W: 0, H: 0 };
  const rs = () => {
    const dpr = Math.min(2, devicePixelRatio || 1);
    o.W = el.clientWidth || innerWidth; o.H = el.clientHeight || innerHeight; cv.width = o.W * dpr; cv.height = o.H * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); if (o.onResize) o.onResize();
  };
  rs(); window.addEventListener('resize', rs);
  o.dispose = () => window.removeEventListener('resize', rs);
  return o;
}

// はなび
function fireworksApp(el) {
  el.style.background = '#0b1026';
  const c = makeCanvas(el), g = c.g;
  const parts = [], rockets = [];
  let raf, alive = true;
  const explode = (x, y) => {
    const hue = rand(0, 360), n = 80, big = rand(2.5, 5.5);
    for (let i = 0; i < n; i++) {
      const a = Math.PI * 2 * i / n, sp = big * rand(.5, 1.1);
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, hue: hue + rand(-25, 25), s: rand(1.6, 3.2) });
    }
    if (parts.length > 2000) parts.splice(0, parts.length - 2000);
    sfx.boom(); buzz(30);
  };
  const launch = () => { rockets.push({ x: rand(c.W * .15, c.W * .85), y: c.H, vy: -rand(9, 13), ty: c.H * rand(.15, .45) }); sfx.whistle(); };
  const loop = () => {
    if (!alive) return;
    g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(11,16,38,.22)'; g.fillRect(0, 0, c.W, c.H);
    g.globalCompositeOperation = 'lighter';
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i]; r.y += r.vy; r.vy += .14;
      g.fillStyle = '#ffd'; g.beginPath(); g.arc(r.x, r.y, 3, 0, 7); g.fill();
      if (r.y <= r.ty || r.vy > -1.5) { explode(r.x, r.y); rockets.splice(i, 1); }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.x += p.vx; p.y += p.vy; p.vy += .05; p.vx *= .985; p.vy *= .985; p.life -= .011;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      g.fillStyle = `hsla(${p.hue},100%,62%,${p.life})`; g.beginPath(); g.arc(p.x, p.y, p.s, 0, 7); g.fill();
    }
    raf = requestAnimationFrame(loop);
  };
  c.cv.addEventListener('pointerdown', e => explode(e.clientX, e.clientY));
  const iv = setInterval(launch, 1700);
  launch(); loop();
  return () => { alive = false; cancelAnimationFrame(raf); clearInterval(iv); c.dispose(); };
}

// おえかき
function drawApp(el) {
  el.style.background = '#fff';
  const c = makeCanvas(el), g = c.g;
  let hue = rand(0, 360), lastSnd = 0;
  const last = new Map();
  const dot = (x, y) => { g.fillStyle = `hsl(${hue},90%,55%)`; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); };
  c.cv.addEventListener('pointerdown', e => { last.set(e.pointerId, { x: e.clientX, y: e.clientY }); dot(e.clientX, e.clientY); tone(midi(pick([72, 74, 76, 79, 81])), .25, 'sine', .12); });
  c.cv.addEventListener('pointermove', e => {
    const p = last.get(e.pointerId); if (!p) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 24;
    let px = p.x, py = p.y;
    for (const ev of (evs.length ? evs : [e])) {
      hue = (hue + 1.2) % 360; g.strokeStyle = `hsl(${hue},90%,55%)`;
      g.beginPath(); g.moveTo(px, py); g.lineTo(ev.clientX, ev.clientY); g.stroke();
      px = ev.clientX; py = ev.clientY;
    }
    last.set(e.pointerId, { x: px, y: py });
    const now = performance.now();
    if (now - lastSnd > 120) { lastSnd = now; tone(300 + (1 - py / c.H) * 900, .12, 'sine', .05); }
  });
  const up = e => last.delete(e.pointerId);
  c.cv.addEventListener('pointerup', up); c.cv.addEventListener('pointercancel', up);
  const fab = h('div', 'fab', '🧽'); el.appendChild(fab);
  fab.addEventListener('pointerdown', e => {
    e.stopPropagation(); bounceEl(fab); sfx.swish(); speak('きれいきれい');
    c.cv.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300 }).onfinish = () => g.clearRect(0, 0, c.W, c.H);
  });
  return () => c.dispose();
}

// いないいないばあ
function peekApp(el) {
  const FACES = ['👶', '😆', '🐻', '🐶', '🐼', '😜', '🐱', '🐵', '🤡', '🐰'];
  const w = h('div', 'peek');
  w.innerHTML = `<div class="peek-stage"><div class="peek-face">👶</div><div class="hand l">✋</div><div class="hand r">✋</div></div><div class="peek-text">いないいない…</div>`;
  el.appendChild(w);
  const face = $('.peek-face', w), text = $('.peek-text', w);
  let open = false, timer, spk = null;
  // 録音があればパパ・ママの声。毎回どちらかをランダムに
  const sayInai = () => { const sp = speakersWith(['inai', 'baa']); spk = sp.length ? pick(sp) : null; if (!(spk && playClip(spk, 'inai'))) speak('いないいない', { pitch: 1.1, rate: .85 }); };
  const sayBaa = () => { if (!(spk && playClip(spk, 'baa'))) speak('ばあ！', { pitch: 1.15, rate: 1 }); };
  const cover = () => { open = false; w.classList.remove('open'); text.textContent = 'いないいない…'; sayInai(); tone(392, .3, 'triangle', .15); tone(330, .4, 'triangle', .15, .25); };
  const reveal = () => {
    clearTimeout(timer);
    if (!open) { face.textContent = pick(FACES); open = true; w.classList.add('open'); text.textContent = 'ばあ！'; sayBaa(); sfx.giggle(); buzz([20, 40, 20]); }
    else { sfx.boing(); }
    bounceEl(face);
    timer = setTimeout(cover, 2200);
  };
  w.addEventListener('pointerdown', reveal);
  setTimeout(sayInai, 350);
  return () => { clearTimeout(timer); stopClip(); };
}

// いろ
function colorsApp(el) {
  const w = h('div', 'colors'); el.appendChild(w);
  let i = 0;
  const show = () => {
    const [name, col, em, dark] = COLORS[i];
    w.style.color = dark ? '#333' : '#fff';
    w.innerHTML = `<div class="big-emoji">${em}</div><div class="big-name" style="color:inherit">${name}</div>`;
  };
  w.style.background = COLORS[0][1]; show();
  w.addEventListener('pointerdown', e => {
    i = (i + 1) % COLORS.length;
    const col = COLORS[i][1];
    const R = Math.hypot(Math.max(e.clientX, w.clientWidth - e.clientX), Math.max(e.clientY, w.clientHeight - e.clientY));
    const rp = h('div', 'ripple'); rp.style.cssText = `left:${e.clientX - R}px;top:${e.clientY - R}px;width:${R * 2}px;height:${R * 2}px;background:${col}`;
    w.insertBefore(rp, w.firstChild);
    rp.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 450, easing: 'ease-out' }).onfinish = () => { w.style.background = col; rp.remove(); };
    show(); bounceEl($('.big-emoji', w)); speak(COLORS[i][0]); tone(midi(pick([67, 69, 72, 74, 76])), .3, 'sine', .2); buzz(10);
  });
  setTimeout(() => speak(COLORS[0][0]), 350);
}

// すうじ
function numsApp(el) {
  const w = h('div', 'nums'); el.appendChild(w);
  w.innerHTML = `<div class="num-disp"><div class="num-big">0</div><div class="num-items"></div></div><div class="num-pad"></div>`;
  const big = $('.num-big', w), items = $('.num-items', w), pad = $('.num-pad', w);
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⭐', '0', '❤️'];
  const cols = ['#ff595e', '#ff924c', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#f15bb5', '#00bbf9', '#00c49a', '#9b5de5', '#fb5607', '#ef476f'];
  const ITEMS = ['🍎', '🍓', '🐟', '🚗', '⭐', '🎈', '🐤', '🍪'];
  keys.forEach((k, i) => { const b = h('div', 'nk', k); b.style.background = cols[i]; b.dataset.k = k; pad.appendChild(b); });
  pad.addEventListener('pointerdown', e => {
    const b = e.target.closest('.nk'); if (!b) return;
    b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 120); buzz(10);
    const k = b.dataset.k;
    if (k === '⭐' || k === '❤️') { dtmf(k === '⭐' ? '*' : '#'); big.textContent = k; items.textContent = k.repeat(5); sfx.chime(); speak(k === '⭐' ? 'きらきら' : 'だいすき'); }
    else { dtmf(k); const n = +k; big.textContent = k; items.textContent = pick(ITEMS).repeat(n); speak(NUM_WORDS[n]); }
    bounceEl(big);
  });
}

// おんがく（タップするたびに曲が1音ずつ進む）
function musicApp(el) {
  const w = h('div', 'music'); el.appendChild(w);
  let si = 0, ni = 0;
  w.innerHTML = `<div class="music-title"></div><div class="music-prog"></div><div class="big-emoji">🌟</div><div class="music-hint">どこでも タップ！</div>`;
  const title = $('.music-title', w), prog = $('.music-prog', w), star = $('.big-emoji', w);
  const setSong = () => {
    const s = SONGS[si]; title.textContent = '🎵 ' + s.name; prog.innerHTML = ''; s.notes.forEach(() => prog.appendChild(h('i'))); ni = 0;
  };
  setSong();
  const EM = ['🌟', '🌙', '🎈', '🐤', '🦋', '🌈', '🍭', '🐟'];
  w.addEventListener('pointerdown', e => {
    const s = SONGS[si]; if (ni >= s.notes.length) return;
    const n = s.notes[ni];
    tone(midi(n), .6, 'triangle', .3); tone(midi(n + 12), .4, 'sine', .07);
    prog.children[ni].classList.add('on'); ni++;
    star.textContent = EM[(n - 60 + 12) % EM.length]; bounceEl(star); buzz(8);
    const nt = h('div', 'note', pick(['♪', '♫', '🎵', '🎶']));
    nt.style.cssText += `left:${e.clientX - 20}px;top:${e.clientY - 30}px;color:hsl(${rand(0, 360)},90%,70%)`; w.appendChild(nt);
    nt.animate([{ transform: 'scale(.5)', opacity: 1 }, { transform: `translate(${rand(-60, 60)}px,-160px) scale(1.4)`, opacity: 0 }], { duration: 1000, easing: 'ease-out' }).onfinish = () => nt.remove();
    if (ni >= s.notes.length) {
      setTimeout(() => { sfx.chime(); speak('じょうずだね！'); star.textContent = '👏'; bounceEl(star); }, 500);
      setTimeout(() => { si = (si + 1) % SONGS.length; setSong(); star.textContent = '🌟'; }, 2600);
    }
  });
}

// カメラ（写真は保存も送信もしない。アプリを閉じると消える）
function cameraApp(el) {
  const w = h('div', 'cam'); el.appendChild(w);
  w.innerHTML = `<div class="cam-view"><video playsinline muted autoplay></video><div class="cam-fake"></div><div class="cam-fx"></div><div class="cam-label"></div></div>
    <div class="cam-top"><span>⚡</span><span class="cam-live">LIVE</span><span>◎</span></div>
    <div class="cam-bottom"><div class="cam-modes"><span>ビデオ</span><b>しゃしん</b><span>ポートレート</span></div>
      <div class="cam-ctrl"><div class="cam-thumb"></div><div class="cam-shutter"><i></i></div><div class="cam-flip">🔄</div></div></div>
    <div class="cam-flash"></div><div class="cam-gallery"></div>`;
  const view = $('.cam-view', w), video = $('video', w), fake = $('.cam-fake', w), fx = $('.cam-fx', w), label = $('.cam-label', w);
  const thumb = $('.cam-thumb', w), flash = $('.cam-flash', w), gallery = $('.cam-gallery', w);
  const FILTERS = [['ふつう', 'none'], ['あざやか', 'saturate(1.9) contrast(1.1)'], ['セピア', 'sepia(.85)'], ['モノクロ', 'grayscale(1) contrast(1.2)'], ['ふしぎ', 'hue-rotate(150deg) saturate(1.6)'], ['ピンク', 'sepia(.3) hue-rotate(-40deg) saturate(2)']];
  let fi = 0, stream = null, facing = 'user', alive = true, labelT;
  const photos = [];
  const STICK = ['💖', '⭐', '🌸', '🎀', '✨', '🫧', '🌈', '🐥'];
  // カメラが使えない時は、動物がのぞきこむ「ニセのカメラ映像」
  const showFake = () => {
    fake.style.display = 'block'; video.style.display = 'none';
    fake.innerHTML = ['🐶', '🐱', '🐰', '🐻', '🐼', '🐸'].map((e, i) => `<span style="left:${8 + (i % 3) * 30}%;top:${18 + Math.floor(i / 3) * 34}%;animation-delay:${i * .4}s">${e}</span>`).join('');
  };
  const start = async () => {
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { showFake(); return; }
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
      if (!alive) { st.getTracks().forEach(t => t.stop()); return; }
      stream = st; video.srcObject = st; video.style.display = 'block'; fake.style.display = 'none';
      video.classList.toggle('mirror', facing === 'user');
      video.play().catch(() => { });
    } catch (e) { showFake(); }
  };
  const applyFilter = () => { const f = FILTERS[fi][1]; video.style.filter = f; fake.style.filter = f; };
  const sticker = (x, y) => {
    const r = view.getBoundingClientRect();
    const s2 = h('div', 'cam-stick', pick(STICK)); s2.style.left = (x - r.left - 24) + 'px'; s2.style.top = (y - r.top - 24) + 'px'; fx.appendChild(s2);
    s2.animate([{ transform: 'scale(.3)', opacity: 1 }, { transform: `translate(${rand(-50, 50)}px,-110px) scale(1.5) rotate(${rand(-40, 40)}deg)`, opacity: 0 }], { duration: 1100, easing: 'ease-out' }).onfinish = () => s2.remove();
  };
  view.addEventListener('pointerdown', e => {
    fi = (fi + 1) % FILTERS.length; applyFilter(); sticker(e.clientX, e.clientY);
    tone(midi(pick([72, 76, 79, 84])), .25, 'sine', .15); buzz(8);
    label.textContent = FILTERS[fi][0]; label.style.opacity = '1'; clearTimeout(labelT); labelT = setTimeout(() => { label.style.opacity = '0'; }, 900);
  });
  const shoot = () => {
    noise(.08, .5, 6000); noise(.06, .4, 4000, .09); buzz(25);
    flash.animate([{ opacity: .95 }, { opacity: 0 }], { duration: 350 });
    const r = view.getBoundingClientRect(), cv = document.createElement('canvas');
    const W = 240, H = Math.round(240 * r.height / r.width); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    try {
      if (stream && video.videoWidth) {
        const vw = video.videoWidth, vh = video.videoHeight, sc = Math.max(W / vw, H / vh);
        g.filter = FILTERS[fi][1];
        if (facing === 'user') { g.translate(W, 0); g.scale(-1, 1); }
        g.drawImage(video, (W - vw * sc) / 2, (H - vh * sc) / 2, vw * sc, vh * sc);
      } else {
        g.fillStyle = `hsl(${rand(0, 360)},70%,75%)`; g.fillRect(0, 0, W, H);
        g.font = `${W * .5}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(pick(['🐶', '🐱', '🐰', '🐻', '🐼']), W / 2, H / 2);
      }
      const url = cv.toDataURL('image/jpeg', .75);
      photos.unshift(url); if (photos.length > 24) photos.pop();
      thumb.style.backgroundImage = `url(${url})`; bounceEl(thumb);
    } catch (e) { /* 撮影できなくても音とフラッシュだけ */ }
  };
  $('.cam-shutter', w).addEventListener('pointerdown', e => { e.stopPropagation(); const b = e.currentTarget; b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 150); shoot(); });
  $('.cam-flip', w).addEventListener('pointerdown', e => { e.stopPropagation(); bounceEl(e.currentTarget); sfx.swish(); facing = facing === 'user' ? 'environment' : 'user'; start(); });
  thumb.addEventListener('pointerdown', e => {
    e.stopPropagation(); if (!photos.length) { sfx.boing(); return; }
    gallery.innerHTML = photos.map(u => `<div style="background-image:url(${u})"></div>`).join(''); gallery.classList.add('show'); sfx.open();
  });
  gallery.addEventListener('pointerdown', e => {
    e.stopPropagation(); const t = e.target.closest('div[style]');
    if (t) { bounceEl(t); tone(midi(pick([74, 77, 81])), .2, 'sine', .15); } else { gallery.classList.remove('show'); sfx.close(); }
  });
  start();
  return () => { alive = false; clearTimeout(labelT); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
}

// すいぞくかん
function aquaApp(el) {
  const w = h('div', 'aqua'); el.appendChild(w);
  w.innerHTML = '<div class="aqua-rays"></div><div class="aqua-sand"></div>';
  const W = () => w.clientWidth, H = () => w.clientHeight;
  // 海そう・貝
  const decor = ['🌿', '🌿', '🐚', '🌿', '🪸', '🌿'];
  decor.forEach((e, i) => { const d = h('div', 'weed', emojiOk(e) ? e : '🌿'); d.style.left = (4 + i * 16.5) + '%'; d.style.animationDelay = (i * .7) + 's'; d.style.fontSize = (e === '🐚' ? 34 : rand(48, 70)) + 'px'; w.appendChild(d); });
  const KINDS = [['🐠', 1], ['🐟', 1], ['🐡', 1], ['🐠', 1], ['🐟', 1], ['🐳', 1], ['🐙', 0], ['🐢', 1], ['🦑', 0]];
  const fish = KINDS.map(([e, flip]) => {
    const el2 = h('div', 'fish', e); w.appendChild(el2);
    const size = e === '🐳' ? 84 : rand(44, 68); el2.style.fontSize = size + 'px';
    return { el: el2, e, flip, size, x: rand(20, W() - 80), y: rand(60, H() - 160), vx: rand(.6, 1.4) * (Math.random() < .5 ? -1 : 1), vy: 0, ph: rand(0, 6), spin: 0 };
  });
  const crab = { el: h('div', 'fish', '🦀'), x: W() / 2, dir: 1 }; crab.el.style.fontSize = '46px'; w.appendChild(crab.el);
  const foods = []; let finger = null, raf, alive = true, lastBub = 0;
  const bubble = (x, y, s = rand(8, 18)) => {
    const b = h('div', 'abub'); b.style.cssText = `left:${x}px;top:${y}px;width:${s}px;height:${s}px`; w.appendChild(b);
    b.animate([{ transform: 'translate(0,0)', opacity: .9 }, { transform: `translate(${rand(-20, 20)}px,${-y - 30}px)`, opacity: .6 }], { duration: rand(2500, 4500), easing: 'ease-in' }).onfinish = () => b.remove();
  };
  w.addEventListener('pointerdown', e => {
    const r = w.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const hit = fish.find(f => Math.hypot(f.x + f.size / 2 - x, f.y + f.size / 2 - y) < f.size * .7);
    if (hit) { hit.spin = 1; tone(midi(pick([76, 79, 83, 86])), .3, 'sine', .2, 0, 1600); buzz(15); for (let i = 0; i < 4; i++) bubble(x + rand(-15, 15), y, rand(8, 14)); return; }
    finger = { id: e.pointerId, x, y };
    for (let i = 0; i < 4; i++) { const fd = h('div', 'food'); w.appendChild(fd); foods.push({ el: fd, x: x + rand(-25, 25), y: y + rand(-10, 10), t: 0 }); }
    tone(rand(500, 700), .1, 'triangle', .12); buzz(8);
  });
  w.addEventListener('pointermove', e => { if (finger && e.pointerId === finger.id) { const r = w.getBoundingClientRect(); finger.x = e.clientX - r.left; finger.y = e.clientY - r.top; } });
  const up = e => { if (finger && e.pointerId === finger.id) finger = null; };
  w.addEventListener('pointerup', up); w.addEventListener('pointercancel', up);
  const loop = t => {
    if (!alive) return;
    const ww = W(), hh = H(), floor = hh - 70;
    for (let i = foods.length - 1; i >= 0; i--) {
      const f = foods[i]; f.t++; if (f.y < floor) f.y += .7; f.x += Math.sin(f.t / 20) * .3;
      f.el.style.transform = `translate(${f.x}px,${f.y}px)`;
      if (f.t > 900) { f.el.remove(); foods.splice(i, 1); }
    }
    fish.forEach((f, k) => {
      const cx = f.x + f.size / 2, cy = f.y + f.size / 2;
      let tx = null, ty = null;
      if (foods.length) { let best = null, bd = 1e9; foods.forEach(fd => { const d = Math.hypot(fd.x - cx, fd.y - cy); if (d < bd) { bd = d; best = fd; } }); if (bd < 320) { tx = best.x; ty = best.y; if (bd < f.size * .4) { best.el.remove(); foods.splice(foods.indexOf(best), 1); f.spin = .5; tone(midi(pick([84, 88])), .08, 'sine', .15); } } }
      if (tx === null && finger) { tx = finger.x + Math.cos(k) * 40; ty = finger.y + Math.sin(k) * 30; }
      if (tx !== null) { f.vx += Math.sign(tx - cx) * .08; f.vy += Math.sign(ty - cy) * .06; }
      else { f.vx += rand(-.03, .03); f.vy += (Math.sin(t / 900 + f.ph) * .02); if (Math.abs(f.vx) < .4) f.vx += Math.sign(f.vx || 1) * .05; }
      const max = tx !== null ? 3.2 : 1.6;
      f.vx = Math.max(-max, Math.min(max, f.vx)); f.vy = Math.max(-max * .6, Math.min(max * .6, f.vy)) * .97;
      f.x += f.vx; f.y += f.vy;
      if (f.x < -10) { f.x = -10; f.vx = Math.abs(f.vx); } if (f.x > ww - f.size + 10) { f.x = ww - f.size + 10; f.vx = -Math.abs(f.vx); }
      if (f.y < 50) { f.y = 50; f.vy = Math.abs(f.vy); } if (f.y > floor - f.size) { f.y = floor - f.size; f.vy = -Math.abs(f.vy); }
      const bob = Math.sin(t / 300 + f.ph) * 4;
      if (f.spin > 0) f.spin -= .02;
      const sx = f.flip && f.vx > 0 ? -1 : 1, rot = f.spin > 0 ? (1 - f.spin) * 720 : 0, sc = f.spin > 0 ? 1.25 : 1;
      f.el.style.transform = `translate(${f.x}px,${f.y + bob}px) rotate(${rot}deg) scale(${sx * sc},${sc})`;
    });
    crab.x += crab.dir * .5; if (crab.x < 0 || crab.x > ww - 50) crab.dir *= -1;
    crab.el.style.transform = `translate(${crab.x}px,${hh - 62 + Math.abs(Math.sin(t / 150)) * -4}px)`;
    if (t - lastBub > 700) { lastBub = t; bubble(rand(10, ww - 20), hh - 40); }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => { alive = false; cancelAnimationFrame(raf); };
}

// かくれんぼ
function hideApp(el) {
  const w = h('div', 'hide'); el.appendChild(w);
  const SPOTS = ['🌳', '🌲', '📦', '🌷', '🌻', '🎁', '🏠', '🌵', '🍄'];
  let alive = true, timers = [];
  const T = (f, ms) => timers.push(setTimeout(() => { if (alive) f(); }, ms));
  const round = () => {
    const spots = [...SPOTS].sort(() => Math.random() - .5).slice(0, 6);
    const who = [...ANIMALS].sort(() => Math.random() - .5).slice(0, 3);
    const idx = [0, 1, 2, 3, 4, 5].sort(() => Math.random() - .5).slice(0, 3);
    let found = 0;
    w.innerHTML = `<div class="hide-title">だれが かくれてるかな？</div><div class="hide-found">${who.map(() => '<i>❔</i>').join('')}</div><div class="hide-grid"></div>`;
    const grid = $('.hide-grid', w), title = $('.hide-title', w), marks = w.querySelectorAll('.hide-found i');
    spots.forEach((s2, i) => {
      const k = idx.indexOf(i), a = k >= 0 ? who[k] : null;
      const sp = h('div', 'spot'); sp.innerHTML = `<div class="who">${a ? a[0] : ''}</div><div class="cover">${s2}</div>`;
      sp.addEventListener('pointerdown', () => {
        if (sp.classList.contains('open')) { if (a) { bounceEl($('.who', sp)); sfx.boing(); speak(a[2]); } return; }
        if (a) {
          sp.classList.add('open'); bounceEl($('.who', sp)); sfx.giggle(); buzz([20, 40, 20]);
          speak(`${a[2]}！ ${a[1]}、みーつけた！`);
          marks[found].textContent = a[0]; bounceEl(marks[found]); found++;
          if (found === who.length) {
            T(() => { title.textContent = 'ぜんぶ みつけた！🎉'; sfx.chime(); speak('ぜんぶ みつけた！ すごいね！'); confetti(); }, 1200);
            T(round, 4200);
          }
        } else {
          const c = $('.cover', sp); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
          tone(220, .25, 'triangle', .2, 0, 160); buzz(10);
          title.textContent = 'いないね…'; T(() => { if (title.textContent === 'いないね…') title.textContent = 'だれが かくれてるかな？'; }, 1000);
        }
      });
      grid.appendChild(sp);
    });
    T(() => speak('だれが かくれてるかな？'), 400);
  };
  const confetti = () => {
    for (let i = 0; i < 30; i++) {
      const c = h('div', 'conf', pick(['🎉', '⭐', '💖', '🎈', '✨'])); c.style.left = rand(0, 95) + '%'; w.appendChild(c);
      c.animate([{ transform: 'translateY(-60px) rotate(0)' }, { transform: `translateY(${w.clientHeight + 60}px) rotate(${rand(-360, 360)}deg)` }], { duration: rand(1800, 3000), delay: rand(0, 600), easing: 'ease-in' }).onfinish = () => c.remove();
    }
  };
  round();
  return () => { alive = false; timers.forEach(clearTimeout); };
}

// でんわ
function phoneApp(el) {
  // [絵文字, 名前, 性別, 声の高さ, 話す速さ]
  const CALLERS = [
    ['🐻', 'くまさん', 'm', .95, .95], ['🐰', 'うさぎさん', 'f', 1.15, 1], ['👵', 'ばあば', 'f', 1, .85, 'baaba'], ['👴', 'じいじ', 'm', .95, .85, 'jiiji'],
    ['👩', 'ママ', 'f', 1.05, .95, 'mama'], ['👨', 'パパ', 'm', 1, .95, 'papa'], ['🐼', 'パンダさん', 'f', 1.1, .95], ['🐶', 'わんちゃん', 'm', 1.05, 1],
  ];
  const TALK = ['もしもし', 'げんきかな？', 'なにしてるの？', 'いっしょに あそぼうね', 'だいすきだよ', 'おーい！', 'いいこだね', 'あはは、たのしいね', 'ごはん たべた？', 'ばいばーい'];
  const say = t => speak(t, { gender: caller[2], pitch: caller[3], rate: caller[4] });
  const w = h('div', 'call'); el.appendChild(w);
  let timers = [], ring = null, talkIv = null, sec = 0, secIv = null, caller;
  const T = (f, ms) => timers.push(setTimeout(f, ms));
  const stopAll = () => { timers.forEach(clearTimeout); timers = []; clearInterval(ring); clearInterval(talkIv); clearInterval(secIv); ring = talkIv = secIv = null; stopClip(); if (navigator.vibrate) try { navigator.vibrate(0); } catch (e) { } };
  const btn = (cls, ic, label) => `<div class="cbtn" data-b="${label}"><div class="c ${cls}"><span>${ic}</span></div>${label}</div>`;
  const ringing = () => {
    stopAll(); w.classList.remove('dialing');
    // 録音がある家族（ママ・パパ・ばあば・じいじ）は、2回に1回くらいかけてくる
    const rec = CALLERS.filter(c => c[5] && (photos.has(c[5]) || speakersWith(['greet', 'bye', ...TALK_IDS]).includes(c[5])));
    caller = rec.length && Math.random() < .55 ? pick(rec) : pick(CALLERS);
    w.innerHTML = `${avatarHtml(caller, '')}<div class="call-name">${caller[1]}</div><div class="call-sub">携帯電話</div>
      <div class="call-btns">${btn('red', '📞', '拒否')}${btn('green pulse', '📞', '応答')}</div>`;
    const ringOnce = () => { [0, .15, .3, .45].forEach((t, i) => tone(i % 2 ? 1318 : 1046, .14, 'sine', .14, t)); buzz([400, 200, 400]); };
    ringOnce(); ring = setInterval(ringOnce, 1800);
  };
  const talking = () => {
    stopAll(); sec = 0; w.classList.remove('dialing');
    w.innerHTML = `${avatarHtml(caller, 'talk')}<div class="call-name">${caller[1]}</div><div class="call-sub" id="ctime">00:00</div>
      <div class="grid6">${btn('gray', '🔇', '消音')}${btn('gray', '⌨️', 'キーパッド')}${btn('gray', '🔊', 'スピーカー')}${btn('gray', '➕', '追加')}${btn('gray', '📹', 'ビデオ')}${btn('gray', '👤', '連絡先')}</div>
      <div class="call-btns" style="margin-top:0;justify-content:center">${btn('red', '📞', '終了')}</div>`;
    secIv = setInterval(() => { sec++; const t = w.querySelector('#ctime'); if (t) t.textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; }, 1000);
    const spk = caller[5];
    const talkClips = spk ? recordedTalk(spk) : [];
    let lastId = null;
    // 録音があれば録音を、なければ読み上げを順番に
    const next = () => {
      let dur = 0;
      if (talkClips.length) { let id = pick(talkClips); if (talkClips.length > 1) while (id === lastId) id = pick(talkClips); lastId = id; dur = playClip(spk, id); }
      if (!dur) { say(pick(TALK)); dur = 2.2; }
      T(next, dur * 1000 + rand(1500, 2800));
    };
    T(() => { const d = spk ? playClip(spk, 'greet') : 0; if (!d) say('もしもし！' + caller[1] + 'だよ'); T(next, (d || 2.2) * 1000 + 1500); }, 400);
  };
  const keypad = () => {
    const grid = w.querySelector('.grid6'); if (!grid) return;
    grid.className = 'dial'; w.classList.add('dialing');
    grid.innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map(k => `<div class="cbtn" data-k="${k}"><div class="c gray">${k}</div></div>`).join('');
  };
  const ended = () => {
    stopAll();
    const sub = w.querySelector('.call-sub'); if (sub) sub.textContent = '通話終了';
    const av = w.querySelector('.avatar'); if (av) av.classList.remove('talk');
    tone(480, .25, 'sine', .15); tone(480, .25, 'sine', .15, .35); if (!(caller[5] && playClip(caller[5], 'bye'))) say('ばいばーい');
    T(ringing, 3000);
  };
  w.addEventListener('pointerdown', e => {
    const k = e.target.closest('[data-k]');
    if (k) { const c = k.querySelector('.c'); c.classList.add('on'); setTimeout(() => c.classList.remove('on'), 150); dtmf(k.dataset.k); buzz(10); return; }
    const b = e.target.closest('[data-b]'); if (!b) { if (e.target.closest('.avatar')) { bounceEl(e.target.closest('.avatar')); sfx.boing(); } return; }
    const l = b.dataset.b; buzz(15);
    if (l === '応答') talking();
    else if (l === '拒否' || l === '終了') ended();
    else if (l === 'キーパッド') { sfx.tap(); keypad(); }
    else { const c = b.querySelector('.c'); c.classList.toggle('on'); sfx.tap(); }
  });
  ringing();
  return stopAll;
}

/* ---------------- 保護者ゲート ---------------- */
const pz = $('#pz'), pzRing = $('#pzRing'), gate = $('#gate'), menu = $('#menu'), bye = $('#bye');
let pzStart = 0, pzRaf = 0, pzId = null;
const HOLD = 3000;
pz.addEventListener('pointerdown', e => {
  e.stopPropagation(); pzId = e.pointerId; pzStart = performance.now();
  const step = () => {
    const t = performance.now() - pzStart;
    pzRing.style.setProperty('--p', Math.min(100, t / HOLD * 100));
    pzRing.style.opacity = t > 700 ? '1' : '0';
    if (t >= HOLD) { pzReset(); openGate(); return; }
    pzRaf = requestAnimationFrame(step);
  };
  pzRaf = requestAnimationFrame(step);
});
const pzReset = () => { cancelAnimationFrame(pzRaf); pzId = null; pzRing.style.opacity = '0'; };
pz.addEventListener('pointerup', e => { if (e.pointerId === pzId) pzReset(); });
pz.addEventListener('pointercancel', pzReset);

let gateAns = 0, gateIn = '', gateTimer;
function newQ() {
  const a = 2 + Math.floor(Math.random() * 8); const bMin = Math.max(2, 11 - a);
  const b = bMin + Math.floor(Math.random() * (10 - bMin));
  gateAns = a + b; gateIn = '';
  $('#gateQ').textContent = `${a} ＋ ${b} ＝ ？`; $('#gateA').textContent = '';
}
function openGate() { newQ(); gate.classList.add('show'); armGateTimer(); }
function closeGate() { gate.classList.remove('show'); clearTimeout(gateTimer); }
function armGateTimer() { clearTimeout(gateTimer); gateTimer = setTimeout(closeGate, 20000); }
const gp = $('#gatePad');
['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', 'OK'].forEach(k => { const b = h('button', k === 'OK' ? 'ok' : '', k); b.dataset.k = k; gp.appendChild(b); });
gp.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; armGateTimer();
  const k = b.dataset.k, A = $('#gateA');
  if (k === '⌫') gateIn = gateIn.slice(0, -1);
  else if (k === 'OK') {
    if (+gateIn === gateAns && gateIn !== '') { closeGate(); openMenu(); return; }
    A.classList.remove('shake'); void A.offsetWidth; A.classList.add('shake'); setTimeout(newQ, 400); return;
  } else if (gateIn.length < 3) gateIn += k;
  A.textContent = gateIn;
});
$('#gateCancel').addEventListener('click', closeGate);

function openMenu() {
  menu.querySelectorAll('[data-set]').forEach(i => { i.checked = !!settings[i.dataset.set]; });
  deadRange.value = settings.deadMm; applyDead(); loadVoices();
  menu.classList.add('show');
}
menu.querySelectorAll('[data-set]').forEach(i => i.addEventListener('change', () => { settings[i.dataset.set] = i.checked; saveSettings(); }));
// 声の選択（保護者メニュー）
function fillVoiceSelects() {
  ['F', 'M'].forEach(g => {
    const sel = document.getElementById('voice' + g); if (!sel) return;
    const cur = settings['voice' + g] || '';
    sel.innerHTML = '<option value="">おまかせ</option>' + jaVoices.map(v => {
      const q = voiceQuality(v) >= 3 ? '★★★' : voiceQuality(v) >= 2 ? '★★' : '★';
      const o = document.createElement('option'); o.value = v.voiceURI; o.textContent = `${v.name} ${q}`; return o.outerHTML;
    }).join('');
    sel.value = jaVoices.some(v => v.voiceURI === cur) ? cur : '';
  });
  const info = document.getElementById('voiceInfo');
  if (info) info.textContent = jaVoices.length ? `この端末の日本語の声：${jaVoices.length}種類` : '日本語の声が見つかりません';
}
['F', 'M'].forEach(g => {
  document.getElementById('voice' + g).addEventListener('change', e => { settings['voice' + g] = e.target.value; saveSettings(); });
  document.getElementById('test' + g).addEventListener('click', () => {
    const was = settings.voice; settings.voice = true;
    speak(g === 'F' ? 'もしもし、ママだよ。だいすきだよ' : 'もしもし、パパだよ。げんきかな？', { gender: g.toLowerCase() });
    settings.voice = was;
  });
});
// 録音画面
const recOv = $('#rec'), recList = $('#recList');
let recSpk = 'mama', micStream = null, mr = null, recKey = null, recTimer = null;
const MAX_REC = 8000;
function renderRec() {
  recOv.querySelectorAll('[data-spk]').forEach(b => b.classList.toggle('on', b.dataset.spk === recSpk));
  const ph = photos.get(recSpk), pv = $('#photoPrev');
  pv.style.backgroundImage = ph ? `url(${ph})` : ''; pv.textContent = ph ? '' : { mama: '👩', papa: '👨', baaba: '👵', jiiji: '👴' }[recSpk];
  $('#photoDel').style.display = ph ? '' : 'none';
  $('#photoName').textContent = `${SPEAKERS[recSpk]}の写真`;
  const n = PHRASES.filter(p => hasClip(recSpk, p.id)).length;
  $('#recCount').textContent = `${SPEAKERS[recSpk]}：${n} / ${PHRASES.length} 録音ずみ`;
  recList.innerHTML = '';
  PHRASES.forEach(p => {
    const key = `${recSpk}:${p.id}`, has = clips.has(key), now = recKey === key;
    const row = h('div', 'rrow' + (has ? ' done' : '') + (now ? ' recording' : ''));
    const t = h('div', 'rtxt'); t.textContent = p.text(recSpk); const sm = h('small'); sm.textContent = (has ? '✅ ' : '') + p.use; t.appendChild(sm);
    const bRec = h('button', 'rb rec', now ? '■' : '●'); bRec.onclick = () => now ? stopRec() : startRec(key);
    const bPlay = h('button', 'rb', '▶'); bPlay.disabled = !has; bPlay.onclick = () => { const [sp, id] = key.split(':'); playClip(sp, id, true); };
    const bDel = h('button', 'rb', '🗑'); bDel.disabled = !has; bDel.onclick = async () => { if (!confirmDel(bDel)) return; clips.delete(key); try { await VDB.del(key); } catch (e) { } renderRec(); };
    row.append(t, bRec, bPlay, bDel); recList.appendChild(row);
  });
}
// 削除は2回タップで確定（誤操作防止）
function confirmDel(b) { if (b.dataset.armed) return true; b.dataset.armed = '1'; b.textContent = '消す?'; setTimeout(() => { delete b.dataset.armed; b.textContent = '🗑'; }, 2500); return false; }
function recMsg(t) { const m = $('#recMsg'); m.textContent = t || ''; m.style.color = /^✅/.test(t || '') ? '#1a8f3a' : '#d00'; }
async function startRec(key) {
  if (mr) stopRec();
  if (!navigator.mediaDevices || !window.MediaRecorder) { recMsg('この端末・ブラウザでは録音できません。iPhoneのホーム画面に追加したアプリから開いてください。'); return; }
  try {
    if (!micStream) { setAudioSession('play-and-record'); micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  } catch (e) { setAudioSession('playback'); recMsg('マイクが使えません。iPhoneの「設定 → プライバシー → マイク」や、表示された確認で「許可」を選んでください。'); return; }
  const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/aac'].find(m => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m));
  const chunks = [];
  let rec;
  try { rec = new MediaRecorder(micStream, mime ? { mimeType: mime } : undefined); } catch (e) { rec = new MediaRecorder(micStream); }
  mr = rec;
  stopClip(); if ('speechSynthesis' in window) speechSynthesis.cancel();
  recKey = key; recMsg('🔴 録音中… 話しおわったら ■ をタップ（最大8秒）');
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.onstop = async () => {
    const k = key;   // この録音のキー（途中で別の録音が始まっても混ざらない）
    if (mr === rec) { mr = null; recKey = null; clearTimeout(recTimer); }
    const blob = new Blob(chunks, { type: (chunks[0] && chunks[0].type) || mime || 'audio/mp4' });
    if (!blob.size) { recMsg('うまく録音できませんでした。もう一度どうぞ。'); renderRec(); return; }
    try {
      const data = await blob.arrayBuffer();
      await decodeClip(k, data.slice(0));
      if (!clips.has(k)) throw new Error('decode');
      await VDB.put(k, { type: blob.type, data, at: Date.now() });
      recMsg('✅ 保存しました（▶で確認できます）');
      const [sp, id] = k.split(':'); playClip(sp, id, true);
    } catch (e) { clips.delete(k); recMsg('保存できませんでした。もう一度どうぞ。'); }
    renderRec();
  };
  rec.start(); recTimer = setTimeout(stopRec, MAX_REC); renderRec();
}
function stopRec() { clearTimeout(recTimer); if (mr && mr.state !== 'inactive') mr.stop(); }
function closeMic() { stopRec(); if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; } setTimeout(resetAudio, 300); }
recOv.querySelectorAll('[data-spk]').forEach(b => b.addEventListener('click', () => { stopRec(); recSpk = b.dataset.spk; recMsg(''); renderRec(); }));
$('#menuRec').addEventListener('click', () => { ac(); menu.classList.remove('show'); recOv.classList.add('show'); recMsg(''); renderRec(); });
$('#recClose').addEventListener('click', () => { closeMic(); recOv.classList.remove('show'); openMenu(); });

$('#photoFile').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const url = await squarePhoto(f);
    await VDB.put('photo:' + recSpk, { url, at: Date.now() });
    photos.set(recSpk, url); recMsg('✅ 写真を登録しました'); renderRec();
  } catch (err) { recMsg('写真を読み込めませんでした。別の写真をえらんでください。'); }
});
$('#photoDel').addEventListener('click', async e => {
  if (!confirmDel(e.currentTarget)) return;
  photos.delete(recSpk); try { await VDB.del('photo:' + recSpk); } catch (err) { }
  recMsg(''); renderRec();
});
const deadRange = $('#deadRange');
deadRange.addEventListener('input', () => { settings.deadMm = +deadRange.value; applyDead(); saveSettings(); });
$('#menuBack').addEventListener('click', () => { menu.classList.remove('show'); goFullscreen(); });
$('#menuFs').addEventListener('click', () => goFullscreen(true));
$('#menuExit').addEventListener('click', () => {
  exiting = true; menu.classList.remove('show'); bye.classList.add('show');
  leaveFullscreen(); if (wakeLock) wakeLock.release().catch(() => { }); clearTimeout(idleTimer);
  if ('speechSynthesis' in window) speechSynthesis.cancel();
});
$('#byeAgain').addEventListener('click', () => { exiting = false; bye.classList.remove('show'); goFullscreen(); keepAwake(); armBackTrap(); activity(); });

/* ---------------- 起動 ---------------- */
homePager = buildHome();
loadClips();
armBackTrap(); activity();
if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => { });
