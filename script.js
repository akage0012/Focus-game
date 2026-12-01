// ===== 写真データ（imagesフォルダ内のファイル） =====
// ===== 写真データ（imagesフォルダ内のファイル） =====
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
const PER_ROUND   = 10;     // 1ラウンドの枚数
const TIME_LIMIT  = 8;      // 1枚の制限時間(秒)
const PRO_BORDER  = 750;    // 10枚合計(1000点満点)でカメラマン向きになるライン
const MAX_BLUR    = 20;     // 最大のぼかし(px)
const F_MIN = 1.4, F_MAX = 22;
const STORAGE_KEY = "focusGameHistory";
const MAX_ROUNDS = Math.floor(PHOTOS.length / PER_ROUND); // 40枚 → 4ラウンド

const $ = id => document.getElementById(id);
const photoEl = $("photo"), focusEl = $("focus"), shootBtn = $("shoot");

// ===== 状態 =====
let order = [];          // シャッフルした写真
let round = 0;           // 0始まり
let idx = 0;             // ラウンド内の何枚目か
let roundScores = [];    // 今ラウンドの各スコア
let allRounds = [];      // 完了したラウンド {total, pro}
let isPro = false;       // 直前ラウンドの判定
let target = 50;
let shot = false;
let timerId = null, nextId = null, startTime = 0;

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
function sliderToF(v) {                       // 0〜100 → F1.4〜F22（対数）
  return F_MIN * Math.pow(F_MAX / F_MIN, v / 100);
}
function formatF(f) { return f < 10 ? f.toFixed(1) : String(Math.round(f)); }

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}
function saveHistory(list) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch {}
}

// ===== スタート画面（前回の結果・履歴） =====
function renderStart() {
  const h = loadHistory();
  const last = h[h.length - 1];
  $("lastResult").innerHTML = last
    ? `${last.date}<br><strong>合計 ${last.total} 点</strong>（${last.rounds.length}ラウンド）<br>` +
      last.rounds.map((r, i) => `第${i + 1}回 ${r.total}点 ${r.pro ? "📸" : "👤"}`).join(" ／ ")
    : "まだ記録がありません";

  $("historyList").innerHTML = h.slice(-5).reverse().map(g =>
    `<li>${g.date}　合計 ${g.total} 点　${g.verdict}</li>`).join("") || "<li>記録なし</li>";
  $("clearBtn").hidden = h.length === 0;
  show("startScreen");
}

// ===== ゲーム進行 =====
function startGame() {
  order = shuffle(PHOTOS).slice(0, MAX_ROUNDS * PER_ROUND);
  round = 0; allRounds = []; isPro = false;
  startRound();
}
function startRound() {
  idx = 0; roundScores = [];
  show("gameScreen");
  loadPhoto();
}
function loadPhoto() {
  clearTimeout(nextId); clearInterval(timerId);
  shot = false;
  const p = order[round * PER_ROUND + idx];

  $("roundLabel").textContent = `${isPro ? "🔥 極める" : "🎓 練習"} 第${round + 1}回`;
  $("photoLabel").textContent = `${idx + 1} / ${PER_ROUND} 枚目`;
  $("totalLabel").textContent = `合計 ${roundScores.reduce((a, b) => a + b, 0)} 点`;

  target = 15 + Math.floor(Math.random() * 71);
  focusEl.value = 0;
  focusEl.disabled = true;      // 画像が読み込まれるまで操作不可
  shootBtn.disabled = true;
  $("feedback").hidden = true;
  applyBlur();
  resetTimerView();

  photoEl.onload = photoEl.onerror = () => {
    photoEl.onload = photoEl.onerror = null;
    focusEl.disabled = false;
    shootBtn.disabled = false;
    startTimer();
  };
  photoEl.src = `images/${p.file}`;
}

function applyBlur() {
  const v = Number(focusEl.value);
  $("fValue").textContent = formatF(sliderToF(v));
  photoEl.style.filter = `blur(${(Math.abs(v - target) / 100) * MAX_BLUR * 2}px)`;
}

// ===== タイマー =====
function resetTimerView() {
  $("timerBar").style.width = "100%";
  $("timerBar").classList.remove("danger");
  $("timerText").textContent = `${TIME_LIMIT.toFixed(1)} 秒`;
}
function startTimer() {
  startTime = performance.now();
  timerId = setInterval(() => {
    const left = Math.max(0, TIME_LIMIT - (performance.now() - startTime) / 1000);
    $("timerBar").style.width = `${(left / TIME_LIMIT) * 100}%`;
    $("timerBar").classList.toggle("danger", left <= 3);
    $("timerText").textContent = `${left.toFixed(1)} 秒`;
    if (left <= 0) shoot(true);
  }, 50);
}

// ===== 撮影 =====
function shoot(timeUp = false) {
  if (shot) return;
  shot = true;
  clearInterval(timerId);

  const diff = Math.abs(Number(focusEl.value) - target);
  const score = Math.max(0, Math.round(100 - diff * 2));
  roundScores.push(score);

  let comment = "もう少し！";
  if (score >= 95) comment = "完璧なピント！🎯";
  else if (score >= 80) comment = "いい感じ！✨";
  else if (score < 50) comment = "かなりぼけてます…";

  photoEl.style.filter = "blur(0)";
  focusEl.disabled = true;
  shootBtn.disabled = true;
  $("totalLabel").textContent = `合計 ${roundScores.reduce((a, b) => a + b, 0)} 点`;
  $("score").textContent = `${timeUp ? "⏰ 時間切れ！ " : ""}${score}点　${comment}`;
  $("feedback").hidden = false;
  $("next").textContent = idx + 1 === PER_ROUND ? "結果を見る" : "次の写真へ";
  nextId = setTimeout(next, 2500);
}

function next() {
  clearTimeout(nextId);
  if (idx + 1 < PER_ROUND) { idx++; loadPhoto(); }
  else endRound();
}

// ===== ラウンド終了 =====
function endRound() {
  const total = roundScores.reduce((a, b) => a + b, 0);
  const pro = total >= PRO_BORDER;
  allRounds.push({ total, pro, scores: roundScores });
  isPro = pro;

  const last = round + 1 >= MAX_ROUNDS;
  $("resultTitle").textContent = `第${round + 1}回 の結果（${PER_ROUND}枚）`;
  $("resultTotal").textContent = `${total} / ${PER_ROUND * 100} 点`;
  $("resultVerdict").textContent = pro ? "📸 カメラマン向き！" : "👤 一般人";
  $("resultVerdict").className = "verdict" + (pro ? " pro" : "");
  $("resultTable").innerHTML = "<tr>" + roundScores.map((s, i) => `<th>${i + 1}</th>`).join("") +
    "</tr><tr>" + roundScores.map(s => `<td>${s}</td>`).join("") + "</tr>";

  if (last) {
    $("resultBtn").textContent = "最終結果を見る";
    $("resultBtn").onclick = finishGame;
  } else {
    $("resultBtn").textContent = pro ? "🔥 極める（次の10枚）" : "💪 また練習する（次の10枚）";
    $("resultBtn").onclick = () => { round++; startRound(); };
  }
  $("homeBtn").hidden = false;
  show("resultScreen");
}

// ===== 最終結果 =====
function finishGame() {
  const total = allRounds.reduce((a, r) => a + r.total, 0);
  const max = MAX_ROUNDS * PER_ROUND * 100;
  const pro = total / MAX_ROUNDS >= PRO_BORDER;
  const verdict = pro ? "📸 カメラマン向き" : "👤 一般人";

  const history = loadHistory();
  history.push({
    date: new Date().toLocaleString("ja-JP"),
    total, verdict,
    rounds: allRounds.map(r => ({ total: r.total, pro: r.pro })),
  });
  saveHistory(history.slice(-30));

  $("resultTitle").textContent = `全${MAX_ROUNDS * PER_ROUND}枚 最終結果`;
  $("resultTotal").textContent = `${total} / ${max} 点`;
  $("resultVerdict").textContent = verdict;
  $("resultVerdict").className = "verdict" + (pro ? " pro" : "");
  $("resultTable").innerHTML = "<tr><th>回</th><th>得点</th><th>判定</th></tr>" +
    allRounds.map((r, i) => `<tr><td>${i + 1}</td><td>${r.total}</td><td>${r.pro ? "📸" : "👤"}</td></tr>`).join("");
  $("resultBtn").textContent = "🔁 もう一度チャレンジ";
  $("resultBtn").onclick = startGame;
  $("homeBtn").hidden = false;
}

// ===== イベント =====
focusEl.addEventListener("input", applyBlur);
focusEl.addEventListener("change", () => { focusEl.disabled = true; }); // ダイヤルは1回だけ
shootBtn.addEventListener("click", () => shoot(false));
$("next").addEventListener("click", next);
$("startBtn").addEventListener("click", startGame);
$("homeBtn").addEventListener("click", renderStart);
$("clearBtn").addEventListener("click", () => {
  if (confirm("記録をすべて消しますか？")) { saveHistory([]); renderStart(); }
});

renderStart();