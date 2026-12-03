/**
 * 卡片分類實驗 — 線上表單後端（Google Apps Script + Google 試算表）
 *
 * 功能
 *   1. 受試者輸入編號時登記（register）：編號重複 → 回傳 duplicate，網頁顯示錯誤訊息
 *   2. 某組完成人數達 QUOTA → 回傳 full，網頁顯示「本組額滿」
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
const QUOTA = 10;                 // 每組完成人數上限（本研究每組 10 人；設 0 = 不限）
const SH_REG = 'registrations';   // 受試者編號登記
const SH_RES = 'responses';       // 完成資料（每人一列，json 欄為完整紀錄）
const REG_HEADER = ['registered_at', 'pid', 'condition', 'sid'];
const RES_HEADER = ['received_at', 'pid', 'condition', 'n_cards_shown', 'n_categories',
                    'time_spent_s', 'crt_score', 'attention_pass', 'json', 'sid'];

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

/** 直接開啟網址：顯示各組已完成（注意力檢核通過）人數與登記人數。 */
function doGet() {
  try {
    return out_({ok: true, quota: QUOTA, completed: count_(true), registered: countReg_(), sheet_url: book_().getUrl()});
  } catch (err) {
    return out_({ok: false, error: String(err)});
  }
}

/**
 * 取得資料試算表：
 *   - 從試算表「擴充功能 → Apps Script」建立的（容器繫結）→ 用那份試算表
 *   - 從 script.google.com 獨立建立的 → 第一次自動新建一份，並把 ID 記在指令碼屬性，之後都用同一份
 */
function book_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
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
    return String(hit[3]) === String(p.sid) ? {ok: true, again: true} : {ok: false, error: 'duplicate'};
  }
  if (QUOTA > 0 && (count_(true)[p.condition] || 0) >= QUOTA) return {ok: false, error: 'full'};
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
                 rec.crt_score, rec.attention_pass === true, JSON.stringify(rec), rec.sid]);
  return {ok: true};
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
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
