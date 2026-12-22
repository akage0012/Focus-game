// ===== 写真データ =====
const PHOTOS = [
  "IMG_4671.JPG","baniku.jpg","bihu.jpg","book.jpg","cake.jpg","carry.jpg","cya.jpg",
  "dasi.jpg","enosima.jpg","gyu.jpg","hot.jpg","hoteru.JPG","hune.jpg","ichigo.jpg",
  "iru.jpg","iruka.jpg","isu.jpg","kaisen.jpg","komati.jpg","kusi.jpg","marin.jpg",
  "matsu.jpg","mentai.jpg","niku.jpg","ogata.jpg","okage.jpg","otousi.jpg","pan.jpg",
  "pan2.jpg","pengin.jpg","penginn2.jpg","potato.jpg","ramen.jpg","same.jpg","sendai.jpg",
  "shin.jpg","sohuto.jpg","sora.jpg","tikuwa.jpg","tomoya-1.jpeg","umi.jpg","uoden.jpg",
  "yatai.jpg","yuki.jpg","zunnda.jpg",
].map(file => ({ file }));

// ===== 設定 =====
const PER_ROUND   = 5;      // 1ラウンドの枚数
const TOTAL_PHOTOS = 40;    // 1ゲームで使う写真の合計枚数
const TIME_LIMIT  = 6;      // 通常時の1枚の制限時間(秒)
const PRO_TIME_LIMIT = 4.5; // 「極める」の制限時間(秒)
const BONUS_TIME_LIMIT = 13;// ボーナスタイムの制限時間(13秒に変更)
const BONUS_CHANCE = 0.25;  // ボーナスタイム発生確率
const BONUS_POINTS = 10;    // ボーナス全工程クリア時の加点

const PRO_AVG     = 85;     // 平均85点以上でカメラマン向き
const GENERAL_AVG = 50;     // 平均50点以上で一般人、未満はブレブレ職人
const PRO_BORDER  = PRO_AVG * PER_ROUND;

// --- 難易度の調整 ---
const BLUR_MAX          = 25;   // 最大ぼかし(px)
const BLUR_CURVE        = 1.3;  // 通常時のぼけカーブ
const PRO_BLUR_CURVE    = 1.75; // 「極める」のぼけカーブ
const SCORE_PENALTY     = 3.5;  // 通常時の減点率
const PRO_SCORE_PENALTY = 4.8;  // 「極める」の減点率

// --- タイムボーナス ---
const TIME_BASE        = 3;   
const TIME_NEUTRAL     = 0.5; 
const TIME_BONUS_MAX   = 5;   // 最大加点+5
const TIME_PENALTY_MAX = 15;  
const F_MIN = 1.4, F_MAX = 22;
const STORAGE_KEY = "focusGameHistory";
const SESSION_STORAGE_KEY = "focusGameHistorySession";
const IDB_NAME = "focusGame";
const IDB_STORE = "records";
const IDB_KEY = "history";
const APP_VERSION = "2026.12.22-b";   // 更新したら index.html の ?v= も同じ値に変える
const MAX_ROUNDS = Math.floor(TOTAL_PHOTOS / PER_ROUND);

const $ = id => document.getElementById(id);
const photoEl = $("photo"), stageEl = $("photoStage"), focusEl = $("focus"), shootBtn = $("shoot");

// ===== 状態 =====
let order = [];
let round = 0;
let idx = 0;
let roundScores = [];
let allRounds = [];
let isPro = false;
let target = 50;
let shot = false;
let isBonusIntroActive = false;
let timerId = null, nextId = null, startTime = 0;
let currentTimeLimit = TIME_LIMIT;
let fxId = null, fbId = null;

// ボーナスやり案内の表示フラグ
let hasShownBonusGuideInGame = false;

// チュートリアル状態（nullなら本番）
let tut = null;
const TUTORIAL_KEY = "focusGameTutorialDone";

// ボーナス状態
let isBonusEvent = false;
let bonusStep = 1; // 1, 2, 3, 4
let scaleVal = 100;
let flipH = false;
let flipV = false;
let brightVal = 100;

// ===== ユーティリティ =====
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function show(id) {
  ["startScreen", "gameScreen", "resultScreen"].forEach(s => $(s).hidden = s !== id);
}
function sliderToF(v) {
  return F_MIN * Math.pow(F_MAX / F_MIN, v / 100);
}
function formatF(f) { return f < 10 ? f.toFixed(1) : String(Math.round(f)); }

function getVerdict(avgScore) {
  if (avgScore >= PRO_AVG) return { label: "📸 カメラマン向き！", short: "📸", cls: "verdict pro", isPro: true };
  if (avgScore >= GENERAL_AVG) return { label: "👤 一般人", short: "👤", cls: "verdict general", isPro: false };
  return { label: "💫 ブレブレ職人", short: "💫", cls: "verdict shaky", isPro: false };
}

function getActiveParams() {
  return {
    timeLimit: isBonusEvent ? BONUS_TIME_LIMIT : (isPro ? PRO_TIME_LIMIT : TIME_LIMIT),
    blurCurve: isPro ? PRO_BLUR_CURVE : BLUR_CURVE,
    scorePenalty: isPro ? PRO_SCORE_PENALTY : SCORE_PENALTY,
  };
}

let memoryHistory = [];   // 保存先が使えなくても、開いている間はホームに記録を出せるようにする

function loadHistory() {
  const sources = [memoryHistory];
  [STORAGE_KEY, SESSION_STORAGE_KEY].forEach(key => {
    try {
      const value = JSON.parse(localStorage.getItem(key) || sessionStorage.getItem(key) || "[]");
      if (Array.isArray(value)) sources.push(value);
    } catch {}
  });

  const merged = new Map();
  sources.flat().forEach(entry => {
    if (entry && typeof entry === "object") {
      const key = `${entry.date || ""}|${entry.total ?? ""}|${entry.verdict || ""}`;
      merged.set(key, entry);
    }
  });
  return [...merged.values()].slice(-30);
}

function openHistoryDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error("IndexedDB unavailable"));
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function loadIndexedHistory() {
  try {
    const db = await openHistoryDatabase();
    const tx = db.transaction(IDB_STORE, "readonly");
    const request = tx.objectStore(IDB_STORE).get(IDB_KEY);
    tx.oncomplete = () => db.close();
    request.onsuccess = () => {
      const idbHistory = Array.isArray(request.result) ? request.result : [];
      if (!idbHistory.length) return;
      const merged = mergeHistory(loadHistory(), idbHistory);
      saveHistory(merged, false);
      renderStart();
    };
  } catch {}
}

function mergeHistory(...lists) {
  const merged = new Map();
  lists.flat().forEach(entry => {
    if (entry && typeof entry === "object") {
      const key = `${entry.date || ""}|${entry.total ?? ""}|${entry.verdict || ""}`;
      merged.set(key, entry);
    }
  });
  return [...merged.values()].slice(-30);
}

async function saveHistory(list, updateStatus = true) {
  memoryHistory = list.slice(-30);
  let persistent = false;
  let sessionOnly = false;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    persistent = true;
  } catch {}

  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(list));
    sessionOnly = true;
  } catch {}

  try {
    const db = await openHistoryDatabase();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(list, IDB_KEY);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    });
    persistent = true;
  } catch {}

  if (updateStatus) {
    const message = persistent
      ? "ブラウザに記録を保存しました"
      : sessionOnly
        ? "このブラウザタブ内に記録を保存しました（別タブでの永久保存はできません）"
        : "記録を保存できませんでした";
    if ($("storageStatus")) $("storageStatus").textContent = message;
    if ($("roundSaveStatus")) $("roundSaveStatus").textContent = message;
  }
}

// ===== 保存状態の診断（ホームに表示） =====
async function checkStorage() {
  const ok = { local: false, idb: false };
  try {
    localStorage.setItem("focusGameProbe", "1");
    ok.local = localStorage.getItem("focusGameProbe") === "1";
    localStorage.removeItem("focusGameProbe");
  } catch {}
  try { const db = await openHistoryDatabase(); db.close(); ok.idb = true; } catch {}
  const el = $("storageDiag");
  if (el) el.textContent = `v${APP_VERSION} ／ 保存: ${ok.local ? "✅" : "❌"}localStorage ${ok.idb ? "✅" : "❌"}IndexedDB ／ 記録 ${loadHistory().length}件`;
}

// ===== スタート画面 =====
function renderStart() {
  const h = loadHistory();
  const last = h[h.length - 1];
  $("lastResult").innerHTML = last
    ? `${last.date}<br><strong>合計 ${last.total} 点</strong>（${last.roundNumber ? `第${last.roundNumber}回` : `${last.rounds.length}ラウンド`}）<br>` +
      last.rounds.map((r, i) => `第${last.roundNumber || i + 1}回 ${r.total}点 ${r.icon || (r.pro ? "📸" : "👤")}`).join(" ／ ")
    : "まだ記録がありません";

  $("historyList").innerHTML = h.slice(-5).reverse().map(g =>
    `<li>${g.date} ${g.roundNumber ? `第${g.roundNumber}回 ` : ""}合計 ${g.total} 点 ${g.verdict}</li>`).join("") || "<li>記録なし</li>";
  if ($("storageStatus") && h.length) $("storageStatus").textContent = "ブラウザから記録を読み込みました";
  $("clearBtn").hidden = h.length === 0;
  $("startBtn").textContent = tutorialDone() ? "📷 撮影スタート" : "📷 はじめる（遊び方つき）";
  show("startScreen");
  checkStorage();
}

// ===== ゲーム進行 =====
function startGame() {
  order = shuffle(PHOTOS).slice(0, MAX_ROUNDS * PER_ROUND);
  round = 0; allRounds = []; isPro = false;
  hasShownBonusGuideInGame = false;
  $("thumb").style.backgroundImage = "";
  startRound();
}
function startRound() {
  idx = 0; roundScores = [];
  show("gameScreen");
  loadPhoto();
}

function setupBonusEvent(forced) {
  isBonusEvent = forced === undefined ? Math.random() < BONUS_CHANCE : forced;
  $("gameScreen").classList.toggle("bonus-on", isBonusEvent);
  $("bonusConsole").classList.remove("spotlit");
  isBonusIntroActive = false;
  bonusStep = 1;
  $("bonusBadge").hidden = !isBonusEvent;
  $("bonusConsole").hidden = !isBonusEvent;
  $("bonusIntro").hidden = true;

  if (!isBonusEvent) {
    scaleVal = 100;
    flipH = false;
    flipV = false;
    updateFlipButtonUI();
    brightVal = 100;
    applyStageTransform();
    return;
  }

  // 1: ズームを100%以外から開始
  scaleVal = Math.random() < 0.5 ? 60 : 135;
  $("sizeRange").value = scaleVal;
  $("sizeVal").textContent = `${scaleVal}`;

  // 2: ランダム反転
  flipH = Math.random() < 0.7;
  flipV = !flipH || Math.random() < 0.5;
  updateFlipButtonUI();

  // 3: 明るさをずらして開始
  brightVal = Math.random() < 0.5 ? 55 : 145;
  $("brightRange").value = brightVal;
  $("brightVal").textContent = `${brightVal}`;

  applyStageTransform();
  updateBonusStepUI();
}

function updateBonusStepUI() {
  if (!isBonusEvent) return;
  $("ctrlSize").hidden = bonusStep !== 1;
  $("ctrlFlip").hidden = bonusStep !== 2;
  $("ctrlBright").hidden = bonusStep !== 3;

  if (bonusStep === 1) {
    $("bonusStepBadge").textContent = "1 / 4";
    $("bonusStepCaption").textContent = "ズームを 100% に戻す";
    focusEl.disabled = true;
  } else if (bonusStep === 2) {
    $("bonusStepBadge").textContent = "2 / 4";
    $("bonusStepCaption").textContent = "反転を元に戻す";
    focusEl.disabled = true;
  } else if (bonusStep === 3) {
    $("bonusStepBadge").textContent = "3 / 4";
    $("bonusStepCaption").textContent = "明るさを 100% に合わせる";
    focusEl.disabled = true;
  } else {
    $("bonusStepBadge").textContent = "4 / 4";
    $("bonusStepCaption").textContent = "F値ダイヤルを回して撮影！";
    if (!isBonusIntroActive && !shot) focusEl.disabled = false;
  }
  popBonusStep();
  tutNotify("bonusStep");
}

function updateFlipButtonUI() {
  $("flipHBtn").setAttribute("aria-pressed", String(flipH));
  $("flipVBtn").setAttribute("aria-pressed", String(flipV));
}

function checkBonusStepProgress() {
  if (!isBonusEvent || shot) return;
  if (bonusStep === 1 && Math.abs(scaleVal - 100) <= 3) {
    scaleVal = 100;
    $("sizeRange").value = 100;
    $("sizeVal").textContent = "100";
    applyStageTransform();
    bonusStep = 2;
    updateBonusStepUI();
  } else if (bonusStep === 2 && !flipH && !flipV) {
    bonusStep = 3;
    updateBonusStepUI();
  } else if (bonusStep === 3 && Math.abs(brightVal - 100) <= 5) {
    brightVal = 100;
    $("brightRange").value = 100;
    $("brightVal").textContent = "100";
    applyBlur();
    bonusStep = 4;
    updateBonusStepUI();
  }
}

function getBlurPx(val) {
  const { blurCurve } = getActiveParams();
  const diff = Math.abs(val - target) / 100;
  return Math.pow(diff, blurCurve) * BLUR_MAX;
}

function applyStageTransform() {
  const sx = (scaleVal / 100) * (flipH ? -1 : 1);
  const sy = (scaleVal / 100) * (flipV ? -1 : 1);
  stageEl.style.transform = `scale(${sx}, ${sy})`;
}

function openBonusIntro() {
  isBonusIntroActive = true;
  focusEl.disabled = true;
  shootBtn.disabled = true;

  const showGuide = !hasShownBonusGuideInGame;
  $("bonusGuideText").hidden = !showGuide;
  $("bonusIntro").hidden = false;
  const sideways = window.matchMedia("(min-width: 900px) and (min-height: 600px)").matches;
  $("bonusArrow").textContent = sideways ? "👉" : "👇";
  $("bonusLocateText").textContent = sideways ? "操作パネルは写真の右側（黄色い枠）に出ます" : "操作パネルは写真の下（黄色い枠）に出ます";
  $("bonusConsole").classList.add("spotlit");
  const banner = $("bonusIntro").querySelector(".bonus-banner");
  banner.classList.remove("pop");
  void banner.offsetWidth;
  banner.classList.add("pop");
}

function closeBonusIntroAndStartTimer() {
  if (!isBonusIntroActive) return;
  hasShownBonusGuideInGame = true;
  isBonusIntroActive = false;
  $("bonusIntro").hidden = true;
  $("bonusConsole").classList.remove("spotlit");
  shootBtn.disabled = false;
  if (bonusStep === 4) focusEl.disabled = false;
  startTimer();
}

function loadPhoto() {
  clearTimeout(nextId); clearInterval(timerId);
  shot = false;
  const p = tut ? { file: tut.file } : order[round * PER_ROUND + idx];

  $("roundLabel").textContent = tut ? "📖 チュートリアル" : `${isPro ? "🔥 極める" : "🎓 練習"} 第${round + 1}回`;
  $("photoLabel").textContent = tut ? "練習" : `${idx + 1} / ${PER_ROUND} 枚目`;

  target = 8 + Math.floor(Math.random() * 85);
  focusEl.value = target < 50 ? 70 + Math.random() * 30 : Math.random() * 30;
  focusEl.disabled = true;
  shootBtn.disabled = true;
  $("feedback").hidden = true;
  resetCameraUI();
  setupBonusEvent(tut ? tut.phase === "bonus" : undefined);
  currentTimeLimit = getActiveParams().timeLimit;
  applyBlur();
  resetTimerView();

  photoEl.onload = photoEl.onerror = () => {
    photoEl.onload = photoEl.onerror = null;
    if (tut) { tut.loaded = true; tutApplyControls(); tutPositionSpot(); return; }   // チュートリアルは自動でタイマーを始めない
    if (isBonusEvent) {
      openBonusIntro();
    } else {
      shootBtn.disabled = false;
      focusEl.disabled = false;
      startTimer();
    }
  };
  photoEl.src = `images/${p.file}`;
}

// リアルタイムでぼけを更新
function applyBlur() {
  const v = Number(focusEl.value);
  $("fValue").textContent = formatF(sliderToF(v));
  const blurPx = getBlurPx(v);
  const brightFilter = isBonusEvent ? ` brightness(${brightVal / 100})` : "";
  photoEl.style.filter = `blur(${blurPx}px)${brightFilter}`;
}

// ===== タイマー =====
function resetTimerView() {
  $("timerBar").style.width = "100%";
  $("timerBar").classList.remove("danger");
  $("timerText").textContent = tut ? "練習中" : `${currentTimeLimit.toFixed(1)} 秒`;
  // 白い線 = 基準の3秒（極める・ボーナスでも3秒の位置に来るように調整）
  document.querySelector(".timer-mark").style.left = `${Math.max(0, Math.min(100, (currentTimeLimit - TIME_BASE) / currentTimeLimit * 100))}%`;
}
function startTimer() {
  startTime = performance.now();
  timerId = setInterval(() => {
    const left = Math.max(0, currentTimeLimit - (performance.now() - startTime) / 1000);
    $("timerBar").style.width = `${(left / currentTimeLimit) * 100}%`;
    $("timerBar").classList.toggle("danger", currentTimeLimit - left > TIME_BASE + TIME_NEUTRAL);
    $("timerText").textContent = `${left.toFixed(1)} 秒`;
    if (left <= 0) shoot(true);
  }, 50);
}

// ===== カメラUI =====
const ISO_LIST = [100, 200, 400, 800, 1600];
const SS_LIST  = ["1/60", "1/125", "1/250", "1/500", "1/1000"];
const EV_LIST  = ["-0.3", "±0", "+0.3", "+0.7"];
const pick = a => a[Math.floor(Math.random() * a.length)];

function resetCameraUI() {
  clearTimeout(fxId); clearTimeout(fbId);
  $("shutterFx").classList.remove("go");
  $("focusBox").className = "focus-box searching";
  $("isoVal").textContent = pick(ISO_LIST);
  $("ssVal").textContent  = pick(SS_LIST);
  $("evVal").textContent  = pick(EV_LIST);
  $("modePhoto").classList.toggle("active", !isPro);
  $("modePro").classList.toggle("active", isPro);
}

// ===== シャッター音 =====
let audioCtx = null;
let muted = false;
try { muted = localStorage.getItem("focusGameMuted") === "1"; } catch {}
function renderSound() {
  document.querySelectorAll(".sound-toggle").forEach(b => {
    b.textContent = muted ? "🔇 音OFF" : "🔊 音ON";
    b.setAttribute("aria-pressed", String(!muted));
  });
}
function toggleSound() {
  muted = !muted;
  try { localStorage.setItem("focusGameMuted", muted ? "1" : "0"); } catch {}
  renderSound();
  if (!muted) initAudio();
}
function initAudio() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch {}
}
function clickSound(t, freq, dur, vol) {
  const len = Math.floor(audioCtx.sampleRate * dur);
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
  const src = audioCtx.createBufferSource(); src.buffer = buf;
  const bp = audioCtx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = freq; bp.Q.value = 0.8;
  const g = audioCtx.createGain(); g.gain.value = vol;
  src.connect(bp); bp.connect(g); g.connect(audioCtx.destination);
  src.start(t);
}
function playShutterFx() {
  if (audioCtx && !muted) {
    const t = audioCtx.currentTime;
    clickSound(t, 3200, 0.04, 1.6);
    clickSound(t + 0.09, 1600, 0.07, 1.3);
  }
  if (!muted && navigator.vibrate) navigator.vibrate(25);
  const fx = $("shutterFx");
  fx.classList.remove("go"); void fx.offsetWidth; fx.classList.add("go");
}

// ===== タイム加減点 =====
function timeAdjust(t) {
  const lo = TIME_BASE - TIME_NEUTRAL, hi = TIME_BASE + TIME_NEUTRAL;
  if (t < lo) return Math.round(TIME_BONUS_MAX * (lo - t) / lo);
  if (t > hi) return -Math.round(TIME_PENALTY_MAX * (t - hi) / Math.max(0.5, currentTimeLimit - hi));
  return 0;
}

// ===== アドバイス =====
function makeAdvice(signed, adj, timeUp, bonusCleared) {
  const d = Math.abs(signed);
  let main;
  if (d <= 3) main = "ピントばっちり！🎯";
  else if (signed < 0) main = d <= 10 ? "惜しい！F値をもう少し上げよう" : "F値が小さすぎ！もっと上げよう";
  else main = d <= 10 ? "惜しい！F値をもう少し下げよう" : "F値が大きすぎ！もっと下げよう";
  let sub = "";
  if (timeUp) sub = "⏰ 時間切れ！ 素早く撮ろう";
  else if (bonusCleared) sub = `⚡ ボーナス工程クリア（+${BONUS_POINTS}点）！`;
  else if (adj > 0) sub = `⚡ ナイススピード（+${adj}点）`;
  else if (adj < 0) sub = `🐢 もう少し早く撮ろう（${adj}点）`;
  return { main, sub };
}

// ===== 撮影 =====
function shoot(timeUp = false) {
  if (shot || isBonusIntroActive) return;
  if (tut && TUT_STEPS[tut.i].wait !== "shoot") return;
  shot = true;
  clearInterval(timerId);

  const { scorePenalty } = getActiveParams();
  const diff = Math.abs(Number(focusEl.value) - target);
  const accuracy = Math.max(0, Math.round(100 - diff * scorePenalty));
  const elapsed = timeUp ? currentTimeLimit
                         : Math.min(currentTimeLimit, (performance.now() - startTime) / 1000);
  const adj = tut ? 0 : timeAdjust(elapsed);
  const bonusCleared = isBonusEvent && bonusStep >= 4;
  const extra = bonusCleared ? BONUS_POINTS : 0;
  const score = Math.max(0, Math.min(100, accuracy + adj + extra));
  if (!tut) roundScores.push(score);

  const advice = makeAdvice(Number(focusEl.value) - target, adj, timeUp, bonusCleared);

  focusEl.disabled = true;
  shootBtn.disabled = true;
  $("bonusConsole").hidden = true;
  $("gameScreen").classList.remove("bonus-on");
  playShutterFx();
  fxId = setTimeout(() => {
    scaleVal = 100; flipH = false; flipV = false; brightVal = 100;
    applyStageTransform();
    photoEl.style.filter = "blur(0)";
  }, 150);
  $("focusBox").className = "focus-box";
  $("thumb").style.backgroundImage = `url("${photoEl.src}")`;
  $("advice").textContent = advice.main;
  $("adviceSub").textContent = advice.sub;
  fbId = setTimeout(() => { $("feedback").hidden = false; }, 380);
  if (tut) tutNotify("shoot"); else nextId = setTimeout(next, 2000);
}

function next() {
  clearTimeout(nextId);
  if (idx + 1 < PER_ROUND) { idx++; loadPhoto(); }
  else endRound();
}

// ===== ラウンド終了 =====
function endRound() {
  const total = roundScores.reduce((a, b) => a + b, 0);
  const avg = total / PER_ROUND;
  const verdictInfo = getVerdict(avg);
  allRounds.push({ total, pro: verdictInfo.isPro, icon: verdictInfo.short, scores: roundScores });
  saveRoundRecord(round + 1, total, verdictInfo, roundScores);
  isPro = verdictInfo.isPro;

  const last = round + 1 >= MAX_ROUNDS;
  $("resultTitle").textContent = `第${round + 1}回 の結果（${PER_ROUND}枚・平均${avg.toFixed(1)}点）`;
  $("resultTotal").textContent = `${total} / ${PER_ROUND * 100} 点`;
  $("resultVerdict").textContent = verdictInfo.label;
  $("resultVerdict").className = verdictInfo.cls;
  $("resultTable").innerHTML = "<tr>" + roundScores.map((s, i) => `<th>${i + 1}</th>`).join("") +
    "</tr><tr>" + roundScores.map(s => `<td>${s}</td>`).join("") + "</tr>";
  $("roundSaveStatus").textContent = "記録を保存しています...";

  if (last) {
    $("resultBtn").textContent = "最終結果を見る";
    $("resultBtn").onclick = finishGame;
  } else {
    $("resultBtn").textContent = isPro ? `🔥 極める（次の${PER_ROUND}枚）` : `💪 次の${PER_ROUND}枚へ`;
    $("resultBtn").onclick = () => { round++; startRound(); };
  }
  $("homeBtn").hidden = false;
  show("resultScreen");
}

// ===== 最終結果 =====
function saveRoundRecord(roundNumber, total, verdictInfo, scores) {
  const record = {
    date: new Date().toLocaleString("ja-JP"),
    roundNumber,
    total, verdict: verdictInfo.label,
    rounds: [{
      total,
      pro: verdictInfo.isPro,
      icon: verdictInfo.short,
      scores: [...scores],
    }],
  };
  saveHistory(mergeHistory(loadHistory(), [record]));
}

function finishGame() {
  const total = allRounds.reduce((a, r) => a + r.total, 0);
  const max = MAX_ROUNDS * PER_ROUND * 100;
  const avg = total / (MAX_ROUNDS * PER_ROUND);
  const verdictInfo = getVerdict(avg);

  $("resultTitle").textContent = `全${MAX_ROUNDS * PER_ROUND}枚 最終結果（平均${avg.toFixed(1)}点）`;
  $("resultTotal").textContent = `${total} / ${max} 点`;
  $("resultVerdict").textContent = verdictInfo.label;
  $("resultVerdict").className = verdictInfo.cls;
  $("resultTable").innerHTML = "<tr><th>回</th><th>得点</th><th>判定</th></tr>" +
    allRounds.map((r, i) => `<tr><td>${i + 1}</td><td>${r.total}</td><td>${r.icon}</td></tr>`).join("");
  $("resultBtn").textContent = "🔁 もう一度チャレンジ";
  $("resultBtn").onclick = startGame;
  $("homeBtn").hidden = false;
}

// ===== チュートリアル =====
const TUT_STEPS = [
  { target: ".viewfinder", prefer: "bottom", title: "📷 ようこそ！",
    text: "ぼやけた写真が出てきます。<b>F値ダイヤル</b>でピントを合わせて<b>撮影</b>するゲームです。<br><small>実際に触りながら覚えましょう（約1分）</small>" },
  { target: ".timer", prefer: "bottom", title: "⏱ 制限時間",
    text: `このバーが<b>残り時間</b>です（通常${TIME_LIMIT}秒／極める${PRO_TIME_LIMIT}秒）。<br><b>白い線</b>（${TIME_BASE}秒）より<b>早く撮ると加点</b>、遅いと減点！` },
  { target: ".dial", wait: "focus", title: "🎯 F値ダイヤル",
    text: "つまみを<b>左右に動かして</b>、写真が<b>いちばんくっきり</b>する所で指を離そう。<br><small>※本番は指を離した位置で決定（1回だけ）</small>",
    waitText: "👆 ダイヤルを動かして、指を離してみよう" },
  { target: "#shoot", wait: "shoot", title: "📸 シャッター",
    text: "ピントが合ったら<b>撮影ボタン</b>！ 撮るとアドバイスが出ます。",
    waitText: "👆 撮影ボタンを押してみよう" },
  { target: "#bonusConsole", phase: "bonus", prefer: "bottom", title: "⚡ BONUS TIME",
    text: `ときどき<b>ボーナスタイム</b>が発生！ 写真の<b>下</b>（横画面は<b>右</b>）の<b>黄色い枠＝操作パネル</b>で<b>4つの作業</b>をこなします（${BONUS_TIME_LIMIT}秒）。<br>全部できたら<b>+${BONUS_POINTS}点</b>！` },
  { target: "#bonusConsole", wait: "bonusStep", need: 2, prefer: "bottom", title: "🔍 ① ズーム",
    text: "写真が拡大・縮小されています。スライダーか<b>「1.0x」</b>ボタンで<b>100%</b>に戻そう。",
    waitText: "👆 ズームを100%にしてみよう" },
  { target: "#bonusConsole", wait: "bonusStep", need: 3, prefer: "bottom", title: "🔄 ② 向き",
    text: "写真が反転しています。<b>⇄ 左右</b>／<b>⇅ 上下</b>ボタンで直そう。<small>（黄色＝反転中）</small>",
    waitText: "👆 ボタンで向きを直してみよう" },
  { target: "#bonusConsole", wait: "bonusStep", need: 4, prefer: "bottom", title: "☀️ ③ 明るさ",
    text: "スライダーか<b>「±0」</b>ボタンで明るさを<b>100%</b>に合わせよう。",
    waitText: "👆 明るさを100%にしてみよう" },
  { target: ".dial", wait: "shoot", prefer: "bottom", title: "🎯 ④ 仕上げ",
    text: `最後は<b>F値ダイヤル</b>でピントを合わせて<b>撮影</b>！ 全部できたら<b>+${BONUS_POINTS}点</b>。`,
    waitText: "👆 ピントを合わせて撮影しよう" },
  { target: null, last: true, title: "🏆 判定について",
    text: `5枚ごとに平均点で判定します。<br>📸 <b>カメラマン向き</b>（${PRO_AVG}点〜）→「極める」（${PRO_TIME_LIMIT}秒）へ<br>👤 <b>一般人</b>（${GENERAL_AVG}点〜）<br>💫 <b>ブレブレ職人</b>（${GENERAL_AVG}点未満）<br>全${TOTAL_PHOTOS}枚（${MAX_ROUNDS}ラウンド）に挑戦！` },
];

function tutorialDone() {
  try { return localStorage.getItem(TUTORIAL_KEY) === "1"; } catch { return false; }
}

function startTutorial(thenStart) {
  isPro = false; isBonusIntroActive = false;
  tut = { i: 0, thenStart, phase: "normal", file: pick(PHOTOS).file, loaded: false, done: false, timer: null };
  $("tutorial").hidden = false;
  show("gameScreen");
  loadPhoto();
  tutEnter(0);
  tut.timer = setInterval(tutPositionSpot, 250);
}

function endTutorial(startAfter) {
  clearInterval(tut.timer);
  tut = null;
  $("tutorial").hidden = true;
  try { localStorage.setItem(TUTORIAL_KEY, "1"); } catch {}
  clearTimeout(nextId); clearTimeout(fxId); clearTimeout(fbId); clearInterval(timerId);
  photoEl.onload = photoEl.onerror = null;
  $("gameScreen").classList.remove("bonus-on");
  $("feedback").hidden = true; $("bonusConsole").hidden = true; $("bonusBadge").hidden = true;
  isBonusEvent = false; shot = false;
  if (startAfter) startGame(); else renderStart();
}

function tutEnter(i) {
  const s = TUT_STEPS[i];
  tut.i = i; tut.done = false;
  if (s.phase && s.phase !== tut.phase) {        // 通常 → ボーナス用のデモ写真へ切り替え
    tut.phase = s.phase; tut.loaded = false;
    tut.file = pick(PHOTOS.filter(p => p.file !== tut.file)).file;
    loadPhoto();
  }
  $("tutStepNo").textContent = `${i + 1} / ${TUT_STEPS.length}`;
  $("tutTitle").textContent = s.title;
  $("tutText").innerHTML = s.text;
  $("tutBlock").classList.toggle("off", !!s.wait);       // 操作を試すステップでは触れる
  $("tutBlock").classList.toggle("dim", !s.target);
  if (s.wait === "bonusStep" && bonusStep >= s.need) tut.done = true;
  if (s.wait === "shoot" && shot) tut.done = true;
  renderTutWait();
  tutApplyControls();
  tutPositionSpot();
}

function renderTutWait() {
  const s = TUT_STEPS[tut.i], w = $("tutWait"), btn = $("tutNext");
  if (s.wait) {
    w.hidden = false;
    w.textContent = tut.done ? "✅ できました！次へ進もう" : s.waitText;
    w.classList.toggle("ok", tut.done);
    btn.disabled = !tut.done;
  } else {
    w.hidden = true; btn.disabled = false;
  }
  btn.textContent = s.last ? "🎬 本番スタート！" : "次へ ▶";
}

// 今のステップで触っていい部品だけを有効にする
function tutApplyControls() {
  if (!tut) return;
  const s = TUT_STEPS[tut.i];
  const live = tut.loaded && !shot;
  shootBtn.disabled = !(live && s.wait === "shoot");
  if (!isBonusEvent) focusEl.disabled = !(live && (s.wait === "focus" || s.wait === "shoot"));
}

function tutNotify(kind) {
  if (!tut || tut.done) return;
  const s = TUT_STEPS[tut.i];
  if (!s.wait) return;
  const ok = (s.wait === "focus" && kind === "focus") ||
             (s.wait === "shoot" && kind === "shoot") ||
             (s.wait === "bonusStep" && kind === "bonusStep" && bonusStep >= s.need);
  if (ok) { tut.done = true; renderTutWait(); }
}

// 光る枠（スポットライト）と説明カードの位置を合わせる
function tutPositionSpot() {
  if (!tut) return;
  const s = TUT_STEPS[tut.i];
  const app = document.querySelector(".app").getBoundingClientRect();
  const el = s.target ? document.querySelector(s.target) : null;
  const r = el && !el.hidden ? el.getBoundingClientRect() : null;
  const spot = $("tutSpot"), card = $("tutCard");
  const hasRect = r && r.width > 0 && r.height > 0;

  spot.hidden = !hasRect;
  if (hasRect) {
    const pad = 6;
    spot.style.left = `${r.left - app.left - pad}px`;
    spot.style.top = `${r.top - app.top - pad}px`;
    spot.style.width = `${r.width + pad * 2}px`;
    spot.style.height = `${r.height + pad * 2}px`;
  }

  // カードは「光る枠にかぶらない側」に置く
  let pos = "center";
  if (hasRect) {
    const ch = card.offsetHeight, H = app.height;
    const t0 = r.top - app.top, t1 = r.bottom - app.top;
    const overlap = (a0, a1) => Math.max(0, Math.min(a1, t1) - Math.max(a0, t0));
    const topArea = [56, 56 + ch + 8], botArea = [H - 16 - ch - 8, H - 16];
    const oTop = overlap(...topArea), oBot = overlap(...botArea);
    const prefer = s.prefer || (t0 + (t1 - t0) / 2 < H * 0.5 ? "bottom" : "top");
    pos = oTop === oBot ? prefer : (oTop < oBot ? "top" : "bottom");
  }
  card.classList.toggle("at-top", pos === "top");
  card.classList.toggle("at-bottom", pos === "bottom");
  card.classList.toggle("at-center", pos === "center");
}

function popBonusStep() {
  const el = document.querySelector(".bonus-step-pill");
  el.classList.remove("step-pop"); void el.offsetWidth; el.classList.add("step-pop");
}

// ===== イベント =====
// ドラッグ中もリアルタイムに更新
focusEl.addEventListener("input", applyBlur);
focusEl.addEventListener("change", () => {
  applyBlur();
  if (tut) { tutNotify("focus"); return; }   // 練習中は何度でも動かせる
  focusEl.disabled = true;
});

$("bonusStartBtn").addEventListener("click", closeBonusIntroAndStartTimer);

// ボーナスタイム操作
$("sizeRange").addEventListener("input", e => {
  scaleVal = Number(e.target.value);
  $("sizeVal").textContent = `${scaleVal}`;
  applyStageTransform();
  checkBonusStepProgress();
});
$("fitSizeBtn").addEventListener("click", () => {
  scaleVal = 100;
  $("sizeRange").value = 100;
  $("sizeVal").textContent = "100";
  applyStageTransform();
  checkBonusStepProgress();
});
$("flipHBtn").addEventListener("click", () => {
  flipH = !flipH;
  updateFlipButtonUI();
  applyStageTransform();
  checkBonusStepProgress();
});
$("flipVBtn").addEventListener("click", () => {
  flipV = !flipV;
  updateFlipButtonUI();
  applyStageTransform();
  checkBonusStepProgress();
});
$("brightRange").addEventListener("input", e => {
  brightVal = Number(e.target.value);
  $("brightVal").textContent = `${brightVal}`;
  applyBlur();
  checkBonusStepProgress();
});
$("fitBrightBtn").addEventListener("click", () => {
  brightVal = 100;
  $("brightRange").value = 100;
  $("brightVal").textContent = "100";
  applyBlur();
  checkBonusStepProgress();
});

document.addEventListener("pointerdown", initAudio);
shootBtn.addEventListener("click", () => shoot(false));
document.querySelectorAll(".sound-toggle").forEach(b => b.addEventListener("click", toggleSound));
$("startBtn").addEventListener("click", () => { if (tutorialDone()) startGame(); else startTutorial(true); });
$("tutorialBtn").addEventListener("click", () => startTutorial(false));
$("tutNext").addEventListener("click", () => {
  if (!tut) return;
  if (tut.i >= TUT_STEPS.length - 1) endTutorial(true); else tutEnter(tut.i + 1);
});
$("tutSkip").addEventListener("click", () => { if (tut) endTutorial(tut.thenStart); });
window.addEventListener("resize", tutPositionSpot);
$("homeBtn").addEventListener("click", renderStart);
$("clearBtn").addEventListener("click", () => {
  if (confirm("記録をすべて消しますか？")) { saveHistory([]); renderStart(); }
});

$("bonusStartBtn").textContent = `${BONUS_TIME_LIMIT}秒スタート！`;
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}
renderSound();
renderStart();
loadIndexedHistory();
