/**
 * 卡片分類實驗 — 線上表單後端（Google Apps Script + Google 試算表）
 *
 * 功能
 *   1. 受試者輸入編號時登記（register）：編號重複 → 回傳 duplicate，網頁顯示錯誤訊息
 *   2. QUOTA 為 0 的組 → 回傳 closed（停止收案）；QUOTA 為數字的組完成人數達上限 → 回傳 full；
 *      QUOTA 為 null 的組不設上限（達到 TARGET 後仍可繼續收）
 *   3. 完成實驗時寫入完整資料（submit）；同一編號不會被寫入兩次
 *
 * 設定步驟
 *   1. 兩種建立方式都可以：
 *      (a) 建立新的 Google 試算表 → 擴充功能 → Apps Script → 刪掉預設內容，貼上本檔 → 儲存；資料寫進這份試算表。
 *      (b) 直接在 script.google.com 建立專案並貼上本檔 → 儲存；第一次執行時會自動在雲端硬碟
 *          建立「卡片分類實驗資料」試算表（網址可在第 4 步看到）。
 *   2. 編輯器上方函式選單選「setup」→ 按「執行」→ 依指示授權（出現「Google 尚未驗證這個應用程式」時，
 *      按「進階」→「前往（不安全）」→ 允許；這是你自己的程式，屬正常流程）。
 *   3. 右上「部署」→「新增部署作業」→ 齒輪選「網頁應用程式」
 *        執行身分：我
 *        誰可以存取：所有人
 *   4. 複製「網頁應用程式網址」（https://script.google.com/macros/s/……/exec），
 *      貼到 config.js 的 endpoint（兩個引號中間），存檔。
 *   5. 用瀏覽器直接開啟該網址，會看到 {"ok":true, …, "sheet_url": …}，代表部署成功；
 *      sheet_url 就是資料試算表的位置。
 *   6. 預試完請把 registrations 與 responses 兩個工作表中的測試資料整列刪除。
 *
 * ※ 修改本程式後要「部署 → 管理部署作業 → 編輯 → 版本：新版本」才會生效。
 */
// 每組完成人數上限（只計注意力檢核通過者）：0 = 停止收案；null = 不設上限；數字 = 收滿即停止。
// 方案 B：只做網路購物，全集、子集各以 20 人為目標，但超過 20 人仍可繼續收；網路銀行兩組停止收案。
const QUOTA = {FE: null, SE: null, FB: 0, SB: 0};
const TARGET = {FE: 20, SE: 20};   // 目標人數，只用於 doGet 顯示進度，不會擋人
const PID_PREFIX = 'P';          // 編號提示只計算「P + 數字」格式的編號（P01、P02…）；其他格式的編號不會顯示出來
const PID_DIGITS = 2;            // 下一個編號補零到幾位數：2 → P08、P10；超過 99 會自動變成 P100
const SH_REG = 'registrations';   // 受試者編號登記
const SH_RES = 'responses';       // 完成資料（每人一列，json 欄為完整紀錄）
const REG_HEADER = ['registered_at', 'pid', 'condition', 'sid'];
// 前 10 欄維持原順序（分析程式讀 json 欄；程式以欄位位置判斷 attention_pass 與 sid）
// 之後的欄位把 json 展開，方便直接在試算表閱讀
const EXTRA_HEADER = ['E_外向性', 'A_親和性', 'C_盡責性', 'N_負向情緒', 'O_開放性',
                      'crt1_答案', 'crt1_答對', 'crt2_答案', 'crt2_答對', 'crt3_答案', 'crt3_答對',
                      '性別', '年齡', '學歷', '月收入', '網站使用頻率',
                      '回饋_標籤清晰度', '回饋_難易度', '回饋_專注', '回饋_花費時間', '回饋_卡片數量', '回饋_開放意見',
                      '分類結果（類別：卡片）'].concat(Array.from({length: 15}, (_, i) => 'BFI_' + (i + 1)));
const RES_HEADER = ['received_at', 'pid', 'condition', 'n_cards_shown', 'n_categories',
                    'time_spent_s', 'crt_score', 'attention_pass', 'json', 'sid'].concat(EXTRA_HEADER);
const TEXT_COLS = ['性別', '年齡', '學歷', '月收入', '網站使用頻率'].map(h => RES_HEADER.indexOf(h) + 1);   // 人口資料欄存成文字，避免 25-34 被當成日期

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);           // 同時有多人送出時排隊，避免重複編號同時通過檢查
  try {
    const p = JSON.parse(e.postData.contents);
    if (p.action === 'register') return out_(register_(p));
    if (p.action === 'submit') return out_(submit_(p.record));
    return out_({ok: false, error: 'unknown action'});
  } catch (err) {
    return out_({ok: false, error: String(err)});
  } finally {
    lock.releaseLock();
  }
}

/** 直接開啟網址：顯示各組已完成（注意力檢核通過）人數、登記人數，以及目前編號進度（pid_last / pid_next）。 */
function doGet() {
  try {
    const o = {ok: true, target: TARGET, quota: QUOTA, completed: count_(true), registered: countReg_(), sheet_url: book_().getUrl()};
    return out_(Object.assign(o, pidInfo_()));
  } catch (err) {
    return out_({ok: false, error: String(err)});
  }
}

/**
 * 取得資料試算表（依序）：
 *   1. 指令碼屬性 SHEET_ID 有值 → 一律用那份試算表（要讓新的專案沿用既有資料時，把舊試算表的 ID 填在這裡）
 *   2. 從試算表「擴充功能 → Apps Script」建立的（容器繫結）→ 用那份試算表
 *   3. 獨立專案第一次執行 → 自動新建「卡片分類實驗資料」，並把 ID 記進 SHEET_ID
 * 試算表 ID = 網址 /d/ 與 /edit 之間那一串。
 */
function book_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SHEET_ID');
  if (id) return SpreadsheetApp.openById(id.trim());
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  const ss = SpreadsheetApp.create('卡片分類實驗資料');
  props.setProperty('SHEET_ID', ss.getId());
  return ss;
}

/** 在編輯器上方選 setup 再按「執行」：完成授權並建立兩個工作表，執行記錄會顯示試算表網址。 */
function setup() {
  sheet_(SH_REG, REG_HEADER);
  sheet_(SH_RES, RES_HEADER);
  Logger.log('資料試算表：' + book_().getUrl());
}

function register_(p) {
  const pid = norm_(p.pid);
  if (!pid) return {ok: false, error: 'empty'};
  const reg = sheet_(SH_REG, REG_HEADER);
  const hit = rows_(reg).find(r => norm_(r[1]) === pid);
  if (hit) {
    // 同一個瀏覽器工作階段重試（例如網路中斷後再按一次）視為成功；其他人用同一編號 → 重複
    return String(hit[3]) === String(p.sid) ? {ok: true, again: true} : Object.assign({ok: false, error: 'duplicate'}, pidInfo_());
  }
  const q = QUOTA[p.condition];
  if (q === 0 || q === undefined) return {ok: false, error: 'closed'};
  if (typeof q === 'number' && (count_(true)[p.condition] || 0) >= q) return {ok: false, error: 'full'};
  reg.appendRow([new Date(), pid, p.condition, p.sid]);
  return {ok: true};
}

function submit_(rec) {
  const pid = norm_(rec.pid);
  if (!pid) return {ok: false, error: 'empty'};
  const res = sheet_(SH_RES, RES_HEADER);
  const hit = rows_(res).find(r => norm_(r[1]) === pid);
  if (hit) return String(hit[9]) === String(rec.sid) ? {ok: true, again: true} : {ok: false, error: 'duplicate'};
  res.appendRow([new Date(), pid, rec.condition, rec.n_cards_shown, rec.n_categories, rec.time_spent_s,
                 rec.crt_score, rec.attention_pass === true, JSON.stringify(rec), rec.sid].concat(extras_(rec)));
  return {ok: true};
}

/** 把一筆紀錄展開成 EXTRA_HEADER 對應的欄位值。 */
function extras_(rec) {
  const v = x => (x === undefined || x === null) ? '' : x;
  const r2 = x => (typeof x === 'number') ? Math.round(x * 100) / 100 : '';
  const b = rec.bfi2xs || {}, sc = b.scores || {}, d = rec.demographics || {}, f = rec.feedback || {};
  const crt = {}; (rec.crt || []).forEach(c => { crt[c.item] = c; });
  const crtCols = [];
  ['crt1', 'crt2', 'crt3'].forEach(k => { crtCols.push(crt[k] ? v(crt[k].answer) : '', crt[k] ? crt[k].correct === true : ''); });
  const items = {}; (b.items || []).forEach(i => { items[i.n] = i.response; });
  const cats = (rec.categories || []).map(c => c.label + '：' + (c.card_labels || []).join('、')).join(' ｜ ');
  return [r2(sc.E), r2(sc.A), r2(sc.C), r2(sc.N), r2(sc.O)]
    .concat(crtCols)
    .concat([v(d.gender), v(d.age), v(d.education), v(d.income), v(d.domain_visit_freq)])
    .concat([v(f.label_clarity), v(f.difficulty), v(f.focus), v(f.time_spent), v(f.number_of_cards), v(f.open)])
    .concat([cats])
    .concat(Array.from({length: 15}, (_, i) => v(items[i + 1])));
}

/* ---------- 工具 ---------- */
function sheet_(name, header) {
  const ss = book_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(header);
    sh.getRange('B:B').setNumberFormat('@');   // 編號一律存成文字，避免 001 被轉成 1
    sh.setFrozenRows(1);
    if (name === SH_RES) TEXT_COLS.forEach(c => sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@'));
  }
  const head = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].filter(x => x !== '');
  if (head.length < header.length) {             // 舊版建立的工作表：補上新增的欄位標題
    sh.getRange(1, 1, 1, header.length).setValues([header]);
    if (name === SH_RES) TEXT_COLS.forEach(c => sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@'));
  }
  return sh;
}
function rows_(sh) { return sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues(); }
function norm_(x) { return String(x == null ? '' : x).trim().toUpperCase(); }
function count_(passOnly) {
  const n = {};
  rows_(sheet_(SH_RES, RES_HEADER)).forEach(r => { if (!passOnly || r[7] === true) n[r[2]] = (n[r[2]] || 0) + 1; });
  return n;
}
function countReg_() {
  const n = {};
  rows_(sheet_(SH_REG, REG_HEADER)).forEach(r => { n[r[2]] = (n[r[2]] || 0) + 1; });
  return n;
}
/** 編號進度：只看 registrations 中「P + 數字」的編號，回傳最大者與下一個可用編號（不會回傳其他人的其他編號）。 */
function pidInfo_() {
  const re = new RegExp('^' + PID_PREFIX + '(\\d+)$');
  let max = 0;
  rows_(sheet_(SH_REG, REG_HEADER)).forEach(r => {
    const m = norm_(r[1]).match(re);
    if (m) max = Math.max(max, Number(m[1]));
  });
  const fmt = n => PID_PREFIX + String(n).padStart(PID_DIGITS, '0');
  return {pid_last: max ? fmt(max) : null, pid_next: fmt(max + 1)};
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
