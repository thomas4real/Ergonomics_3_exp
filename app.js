/* 卡片分類實驗主程式（Kuric et al., 2026 複製實驗）。設定請改 config.js，不需要修改本檔。 */
if (!window.CONFIG || !window.CARDSETS) {
  document.getElementById("app").innerHTML =
    '<div class="box"><h1>設定檔讀取失敗</h1><p>請確認 config.js、cards.js 與本頁放在同一個資料夾，' +
    '且 config.js 沒有語法錯誤（例如少了引號 " 或逗號 ,）。</p></div>';
  throw new Error("config.js 或 cards.js 未載入");
}
const CONFIG = Object.assign({}, window.CONFIG, {fixedCond: window.FIXED_COND || ""});
const CARDSETS = window.CARDSETS;

const CONDS = {
  FE:{domain:"E", set:"full",   name:"Full-E"},
  SE:{domain:"E", set:"subset", name:"Subset-E"},
  FB:{domain:"B", set:"full",   name:"Full-B"},
  SB:{domain:"B", set:"subset", name:"Subset-B"}
};
const PAGE = {FE:"1_Full-E.html", SE:"2_Subset-E.html", FB:"3_Full-B.html", SB:"4_Subset-B.html"};
const DOMAIN_ZH = {E:"網路購物網站（電器與 3C 產品）", B:"網路銀行網站"};

/* ---------- helpers ---------- */
const Q = new URLSearchParams(location.search);
const DEBUG = Q.has("debug");
const app = document.getElementById("app");
function h(tag, attrs, ...kids){
  const e = document.createElement(tag);
  for (const [k,v] of Object.entries(attrs||{})){
    if (v===false || v==null) continue;
    if (k==="class") e.className = v;
    else if (k==="html") e.innerHTML = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v===true ? "" : v);
  }
  for (const kid of kids.flat()){
    if (kid==null || kid===false) continue;
    e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return e;
}
function rnd(n){ return crypto.getRandomValues(new Uint32Array(1))[0] % n; }
function shuffle(a){ a=a.slice(); for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]];} return a; }
function nowISO(){ return new Date().toISOString(); }
const store = {
  get(k){ try{ return JSON.parse(localStorage.getItem(k)); }catch(e){ return null; } },
  set(k,v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} },
  del(k){ try{ localStorage.removeItem(k); }catch(e){} }
};
const K = {
  sess: sid => `cs:${CONFIG.studyId}:sess:${sid}`,
  last: `cs:${CONFIG.studyId}:last:${CONFIG.fixedCond || "any"}`,
  recs: `cs:${CONFIG.studyId}:records`,
  used: `cs:${CONFIG.studyId}:usedpids`        // 測試模式（無線上表單）時用來檢查重複編號
};
function cardLabel(id){ return CARDSETS[S.domain].cards.find(c=>c.id===id).label; }

/* ---------- questionnaire content ---------- */
// 原文 §3.1 的卡方自由度可反推類別數：性別 2、年齡 4、教育 3、收入 5、造訪頻率 3
const PRE_ITEMS = () => [
  {type:"radio", name:"gender", q:"1. 您的性別", options:[["male","男"],["female","女"],["other","其他／不願透露"]]},
  {type:"radio", name:"age", q:"2. 您的年齡", options:[["18-24","18–24 歲"],["25-34","25–34 歲"],["35-44","35–44 歲"],["45+","45 歲以上"]]},
  {type:"radio", name:"education", q:"3. 您的最高學歷", options:[["secondary","高中職（含）以下"],["bachelor","大學／專科"],["graduate","研究所（含）以上"]]},
  {type:"radio", name:"income", q:"4. 您的個人每月收入（新臺幣）", options:[["none","無固定收入"],["<30k","3 萬元以下"],["30-50k","3–5 萬元"],["50-80k","5–8 萬元"],[">80k","8 萬元以上"]]},
  {type:"radio", name:"att_pre", q:"5. 為確認您有仔細閱讀題目，本題請選擇「綠色」。", options:[["red","紅色"],["blue","藍色"],["green","綠色"],["yellow","黃色"]]},
  {type:"radio", name:"freq", q:`6. 您多常瀏覽或使用${DOMAIN_ZH[S.domain]}？`, options:[["rarely","很少或從不"],["monthly","每月數次"],["weekly","每週數次以上"]]}
];
// CRT（Frederick, 2005），選擇題形式（Sirota & Juanchich, 2018）；選項順序每人隨機（原文 §3.3.4）
const CRT = {
  crt1:{q:"1. 一支球棒和一顆球合計 110 元，球棒比球貴 100 元。請問球多少錢？",
        options:[["5c","5 元"],["10c","10 元"],["9c","9 元"],["1c","1 元"]], key:"5c", intuitive:"10c"},
  crt2:{q:"2. 5 台機器花 5 分鐘可以做出 5 個零件。請問 100 台機器做出 100 個零件需要幾分鐘？",
        options:[["5","5 分鐘"],["100","100 分鐘"],["20","20 分鐘"],["500","500 分鐘"]], key:"5", intuitive:"100"},
  crt3:{q:"3. 湖中有一片睡蓮，面積每天增加一倍。若睡蓮 48 天會覆蓋整座湖，請問覆蓋半座湖需要幾天？",
        options:[["47","47 天"],["24","24 天"],["12","12 天"],["36","36 天"]], key:"47", intuitive:"24"}
};
const CRT_ITEMS = () => Object.entries(CRT).map(([k,c]) => ({
  type:"radio", name:k, q:c.q, options:S.crtOrder[k].map(v => c.options.find(o=>o[0]===v))
}));
// 回饋問卷（原文 Table 2）
const FEEDBACK_ITEMS = () => [
  {type:"likert", name:"fb_clarity",    q:"1. 卡片上的文字標籤，您覺得清不清楚、好不好理解？", l:"非常不清楚", r:"非常清楚"},
  {type:"likert", name:"fb_difficulty", q:"2. 將卡片分類，您覺得容易還是困難？", l:"非常困難", r:"非常容易"},
  {type:"likert", name:"fb_focus",      q:"3. 分類卡片的過程中，維持專注對您來說如何？", l:"非常吃力", r:"非常容易"},
  {type:"likert", name:"fb_time",       q:"4. 您如何評價完成卡片分類所花的時間？", l:"太長了", r:"太短了"},
  {type:"likert", name:"fb_count",      q:"5. 您對這次需要分類的卡片數量有什麼看法？", l:"卡片太多", r:"卡片太少"},
  {type:"text",   name:"fb_open",       q:"6. 對這次卡片分類活動有任何其他意見嗎？（選填）", required:false}
];
const BFI_SCALE = [[1,"非常不同意"],[2,"不太同意"],[3,"態度中立"],[4,"比較同意"],[5,"非常同意"]];   // Zhang et al. (2022) 附錄
const BFI_ATT = {name:"att_post", text:"（注意力檢核）本題請選擇「比較同意」", key:4};

/* ---------- session ---------- */
let S = null;
function save(){ if (S) store.set(K.sess(S.sid), S); }
function newSession(){
  let cond = CONFIG.fixedCond || (Q.get("cond")||"").toUpperCase();
  const active = (CONFIG.activeConds && CONFIG.activeConds.length) ? CONFIG.activeConds : Object.keys(CONDS);
  if (!CONDS[cond]) cond = CONFIG.allowRandomAssign ? active[rnd(active.length)] : null;
  if (!cond) return null;
  const c = CONDS[cond];
  const all = CARDSETS[c.domain].cards.map(x=>x.id);
  const shown = c.set==="full" ? all.slice() : shuffle(all).slice(0, CONFIG.subsetSize);
  const order = shuffle(shown);                 // 卡片呈現順序一律隨機
  const sid = "S" + Date.now().toString(36) + rnd(1679616).toString(36);   // 瀏覽器端工作階段代碼（非受試者編號）
  const crtOrder = {}; for (const [k,v] of Object.entries(CRT)) crtOrder[k] = shuffle(v.options.map(o=>o[0]));
  return {v:2, studyId:CONFIG.studyId, sid, pid:null, pidPrefill:(Q.get("pid")||"").trim().toUpperCase(), cond, domain:c.domain, set:c.set, step:0,
          shown, order, unsorted:order.slice(), cats:[], nextCat:1, crtOrder, answers:{},
          t:{created:nowISO()}, submitted:false, sendStatus:null};
}
function boot(){
  if (Q.has("admin")) return renderAdmin();
  let s = null;
  if (!Q.has("new")){
    const last = store.get(K.last); if (last) s = store.get(K.sess(last));
    if (s && (s.v!==2 || (s.submitted && s.sendStatus!=="failed"))) s = null;   // 已完成且送出成功 → 開新的一份
    if (s && CONFIG.fixedCond && s.cond !== CONFIG.fixedCond) s = null;   // 同一台電腦開不同組頁面時不互相接續
  }
  S = s || newSession();
  if (S && CONFIG.activeConds && CONFIG.activeConds.length && !CONFIG.activeConds.includes(S.cond) && !S.submitted){
    app.append(h("h1",{},"本組已停止收案"),
      h("div",{class:"box"}, h("p",{},"這個實驗連結目前不再收集資料，感謝您願意協助。若您是收到研究者邀請，請向研究者索取新的連結。")));
    return;
  }
  if (!S){ app.append(h("div",{class:"box"},h("h1",{},"連結無效"),h("p",{},"這個連結缺少組別參數，請向研究者索取正確連結。"))); return; }
  store.set(K.last, S.sid); save();
  render();
}

/* ---------- step engine ---------- */
const STEPS = [
  {id:"welcome",  label:"歡迎"},
  {id:"pid",      label:"受試者編號"},
  {id:"consent",  label:"參與同意"},
  {id:"pre",      label:"基本資料"},
  {id:"crt",      label:"問答題"},
  {id:"instr",    label:"分類說明"},
  {id:"sort",     label:"卡片分類"},
  {id:"feedback", label:"活動回饋"},
  {id:"bfi",      label:"個人特質"},
  {id:"done",     label:"完成"}
];
// 進入卡片分類後不能回上一頁（避免回頭修改分類或計時）
const NO_BACK = ["consent","sort","feedback","bfi","done"];   // 編號登記後也不能回去改
function go(delta){ S.step = Math.max(0, Math.min(STEPS.length-1, S.step+delta)); save(); render(); window.scrollTo(0,0); }
function render(){
  const st = STEPS[S.step];
  document.getElementById("progbar").style.width = (100*S.step/(STEPS.length-1)) + "%";
  document.getElementById("steplabel").textContent = `${S.step+1} / ${STEPS.length}　${st.label}`;
  app.className = st.id==="sort" ? "wide" : "";
  app.innerHTML = "";
  ({welcome:renderWelcome, pid:renderPid, consent:renderConsent, pre:()=>renderForm("基本資料", "請回答以下問題。", PRE_ITEMS()),
    crt:()=>renderForm("問答題", "請選出您認為正確的答案。", CRT_ITEMS()),
    instr:renderInstr, sort:renderSort,
    feedback:()=>renderForm("活動回饋", "請根據剛才的卡片分類活動回答。", FEEDBACK_ITEMS()),
    bfi:renderBFI, done:renderDone})[st.id]();
  if (DEBUG) app.append(h("div",{class:"debug"}, `DEBUG｜pid=${S.pid}｜組別=${S.cond}（${CONDS[S.cond].name}）｜卡片數=${S.shown.length}｜步驟=${st.id}`));
}
function navRow(onNext, nextText="下一步", showBack=true){
  return h("div",{class:"btnrow"},
    showBack && S.step>0 && !NO_BACK.includes(STEPS[S.step].id) ? h("button",{class:"secondary", onclick:()=>go(-1)},"上一步") : null,
    h("button",{onclick:onNext}, nextText));
}
function errBox(){ return h("div",{class:"err", id:"err"}); }
function showErr(msg){ const e=document.getElementById("err"); e.textContent=msg; e.classList.add("show"); }

/* ---------- pages ---------- */
function renderWelcome(){
  app.append(
    h("h1",{},"歡迎參與卡片分類研究"),
    h("div",{class:"box"},
      h("p",{},"這項研究想了解人們如何把不同的資訊分組。您將依照自己覺得合理的方式，把一組卡片分成若干類別，並替每個類別取名字。分類沒有對錯之分。"),
      h("p",{},"整個流程包含：輸入受試者編號 → 簡短的基本資料與問答題 → 卡片分類 → 活動回饋與個人特質問卷，約需 15–25 分鐘。"),
      h("p",{class:"muted"},"建議使用電腦（滑鼠）作答，並在作答期間不要關閉此頁面。若不小心重新整理，系統會自動回到您原本的進度。")),
    navRow(()=>go(1), "開始", false));
}
function renderPid(){
  const inp = h("input",{type:"text", id:"pidin", class:"pidin", maxlength:"20", autocomplete:"off", spellcheck:"false",
                         placeholder:"請輸入受試者編號"});
  inp.value = S.pid || S.pidPrefill || "";
  const btn = h("button",{id:"pidbtn"}, "確認編號");
  const hint = h("div",{class:"pidprog", id:"pidprog"});
  app.append(h("h1",{},"受試者編號"),
    h("div",{class:"box"},
      h("p",{},"請輸入研究者提供給您的受試者編號。每個編號只能使用一次，確認後就不能更改。"),
      h("label",{for:"pidin", class:"muted"}, CONFIG.pidHint), inp, hint,
      !CONFIG.endpoint ? h("p",{class:"muted", style:"margin-top:12px"},"（測試模式：尚未設定線上表單，編號只會在這台電腦上檢查是否重複。）") : null),
    errBox(),
    h("div",{class:"btnrow"}, h("button",{class:"secondary", onclick:()=>go(-1)},"上一步"), btn));
  const submit = async ()=>{
    const pid = inp.value.trim().toUpperCase();
    inp.value = pid;
    if (!new RegExp(CONFIG.pidPattern).test(pid)) return showErr(`編號格式不正確，${CONFIG.pidHint}。`);
    btn.disabled = true; btn.textContent = "確認中…（可能需要 5–10 秒）";
    const res = await registerPid(pid);
    btn.disabled = false; btn.textContent = "確認編號";
    if (!res.ok){ if (res.info) showPidProgress(hint, inp, res.info); else if (res.dup) loadPidProgress(hint, inp); return showErr(res.msg); }
    S.pid = pid; S.t.registered = nowISO(); go(1);
  };
  loadPidProgress(hint, inp);
  btn.addEventListener("click", submit);
  inp.addEventListener("keydown", e=>{ if (e.key==="Enter") submit(); });
  inp.addEventListener("input", ()=>document.getElementById("err").classList.remove("show"));
  setTimeout(()=>inp.focus(), 0);
}
const MSG = {
  duplicate: id => `受試者編號「${id}」已經被使用過了，請確認編號是否輸入正確；若沒有輸入錯誤，請洽詢研究者。`,
  full: "本組的受試者人數已經額滿，感謝您的協助，請洽詢研究者。",
  closed: "本組已停止收案，感謝您的協助，請洽詢研究者。",
  network: "無法連線到線上表單，請確認網路連線後再按一次「確認編號」。"
};
async function api(payload){
  // text/plain 的 POST 不會觸發 CORS 預檢；Apps Script 回應會轉址到 googleusercontent 並允許跨網域讀取
  const ctl = new AbortController(), timer = setTimeout(()=>ctl.abort(), 25000);   // 25 秒沒回應就放棄，不會一直卡住
  try{
    const r = await fetch(CONFIG.endpoint, {method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"},
                                            body:JSON.stringify(payload), redirect:"follow", signal:ctl.signal});
    if (!r.ok) throw new Error("HTTP " + r.status);
    const txt = await r.text();
    try { return JSON.parse(txt); }
    catch(e){ console.warn("線上表單回應不是 JSON：", txt.slice(0, 300)); throw new Error("NOTJSON"); }
  } finally { clearTimeout(timer); }
}
function apiErrMsg(e){
  console.warn("線上表單錯誤：", e);
  if (e && e.name==="AbortError") return "線上表單超過 25 秒沒有回應，請再按一次「確認編號」；若一直如此，請洽詢研究者。";
  if (e && e.message==="NOTJSON") return "線上表單設定有誤（沒有回傳資料，可能是部署權限不是「所有人」），請洽詢研究者。";
  return MSG.network;
}
/* 編號進度提示：向線上表單（doGet）取得 pid_last / pid_next；只顯示 P 編號，不顯示其他人輸入的其他格式編號 */
async function fetchPidProgress(){
  if (CONFIG.pidProgress === false) return null;
  if (!CONFIG.endpoint){                        // 測試模式：用這台電腦上用過的編號計算
    const pre = (CONFIG.pidPrefix || "P").toUpperCase(), dig = CONFIG.pidDigits || 2, re = new RegExp("^" + pre + "(\\d+)$");
    let max = 0; (store.get(K.used) || []).forEach(p => { const m = String(p).match(re); if (m) max = Math.max(max, +m[1]); });
    const fmt = n => pre + String(n).padStart(dig, "0");
    return {pid_last: max ? fmt(max) : null, pid_next: fmt(max + 1)};
  }
  const ctl = new AbortController(), timer = setTimeout(()=>ctl.abort(), 15000);
  try{
    const r = await fetch(CONFIG.endpoint + (CONFIG.endpoint.includes("?") ? "&" : "?") + "t=" + Date.now(), {signal:ctl.signal, redirect:"follow"});
    const o = JSON.parse(await r.text());
    if (o && o.pid_next) return {pid_last:o.pid_last || null, pid_next:o.pid_next};
    console.warn("線上表單沒有回傳 pid_next：config.js 的 endpoint 很可能仍是舊版 Code.gs 的部署。伺服器回應：", o);   // 舊版 Code.gs 沒有這兩個欄位 → 不顯示
    return null;
  }catch(e){ console.warn("無法取得編號進度：", e); return null; }
  finally{ clearTimeout(timer); }
}
async function loadPidProgress(box, inp){
  if (CONFIG.pidProgress === false || S.pid) return;
  box.textContent = "正在讀取目前的編號進度…"; box.className = "pidprog muted";
  showPidProgress(box, inp, await fetchPidProgress());
}
function showPidProgress(box, inp, info){
  box.textContent = "";
  if (!info){                                   // 讀不到（舊版 Code.gs 或連線失敗）：顯示一行灰字，方便研究者判斷原因
    box.className = "pidprog muted"; box.textContent = "（暫時無法顯示目前的編號進度，請直接輸入研究者提供的編號）"; return; }
  box.className = "pidprog show";
  box.append(
    h("span",{}, info.pid_last ? `目前已登記到 ` : "目前還沒有人登記，", info.pid_last ? h("b",{}, info.pid_last) : "",
                 info.pid_last ? "，下一個可用編號：" : "第一個編號：", h("b",{}, info.pid_next)),
    h("button",{class:"secondary small", type:"button", onclick:()=>{ inp.value = info.pid_next; inp.focus();
                 document.getElementById("err").classList.remove("show"); }}, `使用 ${info.pid_next}`),
    h("span",{class:"muted note"}, "若研究者已給您編號，請以研究者提供的為準。"));
}
async function registerPid(pid){
  if (!CONFIG.endpoint){
    const used = store.get(K.used) || [];
    if (used.includes(pid)) return {ok:false, dup:true, msg:MSG.duplicate(pid)};
    used.push(pid); store.set(K.used, used);
    return {ok:true};
  }
  try{
    const r = await api({action:"register", pid, sid:S.sid, condition:S.cond, study_id:CONFIG.studyId});
    if (r.ok) return {ok:true};
    if (r.error==="duplicate") return {ok:false, dup:true, msg:MSG.duplicate(pid), info:r.pid_next ? {pid_last:r.pid_last||null, pid_next:r.pid_next} : null};
    if (r.error==="full") return {ok:false, msg:MSG.full};
    if (r.error==="closed") return {ok:false, msg:MSG.closed};
    return {ok:false, msg:"線上表單回報錯誤：" + (r.error || "未知錯誤") + "，請洽詢研究者。"};
  }catch(e){ return {ok:false, msg:apiErrMsg(e)}; }
}
function renderConsent(){
  const a = S.answers;
  const c1 = h("input",{type:"checkbox", id:"c1"}); c1.checked = !!a.consent;
  const c2 = h("input",{type:"checkbox", id:"c2"}); c2.checked = !!a.adult;
  app.append(
    h("h1",{},"參與同意"),
    h("div",{class:"box"},
      h("p",{},"本研究為課程研究之複製實驗，僅蒐集您的作答內容（不含姓名、聯絡方式等可辨識個人身分的資料），資料以代碼儲存，僅用於學術分析與報告。"),
      h("p",{},"參與完全自願，您可以隨時關閉頁面退出，不會有任何不利影響；未完成的資料不會被使用。"),
      h("label",{class:"check", for:"c1"}, c1, h("span",{},"我已閱讀上述說明，並同意參與本研究。")),
      h("label",{class:"check", for:"c2"}, c2, h("span",{},"我已年滿 18 歲。"))),
    errBox(),
    navRow(()=>{
      a.consent = c1.checked; a.adult = c2.checked; save();
      if (!c1.checked || !c2.checked) return showErr("需勾選兩項才能繼續。");
      if (!S.t.consentAt) S.t.consentAt = nowISO();
      go(1);
    }));
}
function renderForm(title, intro, items){
  const a = S.answers;
  app.append(h("h1",{},title), h("p",{class:"muted"},intro));
  for (const it of items){
    const box = h("div",{class:"q", "data-name":it.name});
    box.append(h("div",{class:"qt"}, it.q));
    if (it.type==="radio"){
      for (const [v,t] of it.options){
        const inp = h("input",{type:"radio", name:it.name, value:v});
        inp.checked = a[it.name]===v;
        inp.addEventListener("change",()=>{ a[it.name]=v; box.classList.remove("missing"); save(); });
        box.append(h("label",{class:"opt"}, inp, h("span",{},t)));
      }
    } else if (it.type==="likert"){
      const row = h("div",{class:"likert"}, h("span",{class:"end l"}, it.l));
      for (let v=1; v<=5; v++){
        const inp = h("input",{type:"radio", name:it.name, value:v});
        inp.checked = a[it.name]===v;
        inp.addEventListener("change",()=>{ a[it.name]=v; box.classList.remove("missing"); save(); });
        row.append(h("label",{}, inp, v));
      }
      row.append(h("span",{class:"end r"}, it.r));
      box.append(row);
    } else if (it.type==="text"){
      const ta = h("textarea",{name:it.name, maxlength:"2000"}); ta.value = a[it.name]||"";
      ta.addEventListener("input",()=>{ a[it.name]=ta.value; save(); });
      box.append(ta);
    }
    app.append(box);
  }
  app.append(errBox(), navRow(()=>{
    const miss = items.filter(it => it.required!==false && it.type!=="text" && (a[it.name]==null || a[it.name]===""));
    document.querySelectorAll(".q").forEach(b=>b.classList.toggle("missing", miss.some(m=>m.name===b.dataset.name)));
    if (miss.length){ showErr(`還有 ${miss.length} 題未作答。`); document.querySelector(".q.missing").scrollIntoView({behavior:"smooth",block:"center"}); return; }
    go(1);
  }));
}
function renderInstr(){
  app.append(
    h("h1",{},"卡片分類說明"),
    h("div",{class:"box"},
      h("p",{},`接下來您會看到 ${S.shown.length} 張卡片，內容與${DOMAIN_ZH[S.domain]}有關。請把您覺得屬於同一類的卡片放在一起，並替每一類取一個名字。`),
      h("ul",{},
        h("li",{},"把左側的卡片拖曳到右側的空白處，就會建立一個新類別。"),
        h("li",{},"把卡片拖曳到既有類別上，即可加入該類別。"),
        h("li",{},"點一下類別上方的標題，即可輸入或修改類別名稱。"),
        h("li",{},"卡片可以隨時在類別之間移動，也可以拖回左側；空的類別會自動消失。"),
        h("li",{},"類別數量不限。請分類「所有」卡片，並替「每個」類別命名後再按「完成分類」。")),
      h("p",{class:"muted"},"分類沒有標準答案，請依照您自己覺得最自然的方式分類。")),
    navRow(()=>{ go(1); }, "開始分類"));
}

/* ---------- card sort ---------- */
function renderSort(){
  if (!S.t.sortStart){ S.t.sortStart = Date.now(); save(); }
  const head = h("div",{class:"sorthead"},
    h("div",{class:"hint"},"拖曳卡片到右側建立或加入類別；點類別標題命名。全部分類並命名後，按「完成分類」。"),
    errBox(),
    h("button",{id:"finish", onclick:finishSort},"完成分類"));
  const unsorted = h("div",{class:"unsorted", "data-drop":"unsorted", id:"unsorted"});
  const board = h("div",{class:"board", "data-drop":"board", id:"board"});
  const left = h("div",{class:"pane"},
    h("div",{class:"panetitle"}, h("span",{},"待分類卡片"), h("span",{class:"muted", id:"remain"})), unsorted);
  const right = h("div",{class:"pane"},
    h("div",{class:"panetitle"}, h("span",{},"您的類別"), h("span",{class:"muted", id:"catcount"})), board);
  app.append(head, h("div",{class:"sortwrap"}, left, right));
  drawSort();
}
function cardEl(id){
  const el = h("div",{class:"card", "data-card":id}, cardLabel(id));
  enableDrag(el, id);
  return el;
}
function drawSort(focusCat){
  const unsorted = document.getElementById("unsorted"), board = document.getElementById("board");
  const keepU = unsorted.scrollTop, keepB = board.scrollTop;
  unsorted.innerHTML = ""; board.innerHTML = "";
  if (!S.unsorted.length) unsorted.append(h("div",{class:"empty"},"所有卡片都已分類 ✓"));
  for (const id of S.unsorted) unsorted.append(cardEl(id));
  for (const cat of S.cats){
    const inp = h("input",{type:"text", placeholder:"點此命名類別", maxlength:"80", "aria-label":"類別名稱"});
    inp.value = cat.label;
    const box = h("div",{class:"cat"+(cat.flag && !cat.label.trim() ? " unnamed":""), "data-drop":"cat:"+cat.id});
    inp.addEventListener("input",()=>{ cat.label = inp.value; if (inp.value.trim()) box.classList.remove("unnamed"); save(); });
    inp.addEventListener("keydown",e=>{ if (e.key==="Enter") inp.blur(); });
    const list = h("div",{class:"cards"}); for (const id of cat.cards) list.append(cardEl(id));
    box.append(h("div",{class:"cathead"}, inp, h("span",{class:"cnt"}, cat.cards.length+" 張")), list);
    board.append(box);
    if (focusCat===cat.id) setTimeout(()=>inp.focus(), 0);
  }
  board.append(h("div",{class:"newzone", "data-drop":"new"}, "把卡片拖到這裡（或任何空白處）建立新類別"));
  unsorted.scrollTop = keepU; board.scrollTop = keepB;
  document.getElementById("remain").textContent = `剩 ${S.unsorted.length} / ${S.shown.length} 張`;
  document.getElementById("catcount").textContent = `${S.cats.length} 個類別`;
}
function dropCard(id, target){
  if (!target) return;
  S.unsorted = S.unsorted.filter(x=>x!==id);
  for (const c of S.cats) c.cards = c.cards.filter(x=>x!==id);
  let focus = null;
  if (target==="unsorted"){
    S.unsorted.push(id);
    S.unsorted.sort((a,b)=>S.order.indexOf(a)-S.order.indexOf(b));   // 回到原本的呈現順序
  } else if (target.startsWith("cat:")){
    const cat = S.cats.find(c=>"cat:"+c.id===target);
    if (cat) cat.cards.push(id); else S.unsorted.push(id);
  } else {                                     // "new" 或 "board"：建立新類別
    const cat = {id:S.nextCat++, label:"", cards:[id]};
    S.cats.push(cat); focus = cat.id;
  }
  S.cats = S.cats.filter(c=>c.cards.length>0);
  const err = document.getElementById("err"); if (err) err.classList.remove("show");
  save(); drawSort(focus);
}
function dropTargetAt(x, y){
  const el = document.elementFromPoint(x, y);
  const t = el && el.closest("[data-drop]");
  return t ? t : null;
}
function enableDrag(el, id){
  el.addEventListener("pointerdown", e=>{
    if (e.button!==0) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const offX = e.clientX - r.left, offY = e.clientY - r.top;
    const sx = e.clientX, sy = e.clientY;
    let ghost = null, hover = null;
    try{ el.setPointerCapture(e.pointerId); }catch(_){}
    const move = ev=>{
      if (!ghost){
        if (Math.hypot(ev.clientX-sx, ev.clientY-sy) < 5) return;
        ghost = el.cloneNode(true); ghost.classList.add("ghost"); ghost.style.width = r.width+"px";
        document.body.append(ghost); el.classList.add("dragging");
      }
      ghost.style.transform = `translate(${ev.clientX-offX}px, ${ev.clientY-offY}px)`;
      const t = dropTargetAt(ev.clientX, ev.clientY);
      if (t!==hover){ hover && hover.classList.remove("drop-hover"); hover = t; hover && hover.classList.add("drop-hover"); }
      autoScroll(ev.clientX, ev.clientY);
    };
    const up = ev=>{
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      hover && hover.classList.remove("drop-hover");
      if (ghost){
        ghost.remove(); el.classList.remove("dragging");
        if (ev.type==="pointerup"){ const t = dropTargetAt(ev.clientX, ev.clientY); dropCard(id, t ? t.dataset.drop : null); }
      }
    };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  });
}
function autoScroll(x, y){
  const edge = 48, step = 14;
  for (const id of ["unsorted","board"]){
    const c = document.getElementById(id); if (!c) continue;
    const r = c.getBoundingClientRect();
    if (x<r.left || x>r.right) continue;
    if (y>r.top && y<r.top+edge) c.scrollTop -= step;
    else if (y<r.bottom && y>r.bottom-edge) c.scrollTop += step;
  }
  if (y < 30) window.scrollBy(0,-step); else if (y > innerHeight-30) window.scrollBy(0,step);
}
function finishSort(){
  if (S.unsorted.length) return showErr(`還有 ${S.unsorted.length} 張卡片未分類。`);
  const unnamed = S.cats.filter(c=>!c.label.trim());
  if (unnamed.length){
    S.cats.forEach(c=>c.flag = true); save(); drawSort();
    return showErr(`還有 ${unnamed.length} 個類別沒有名稱（已用紅框標示）。`);
  }
  S.t.sortEnd = Date.now();
  S.cats.forEach(c=>{ delete c.flag; c.label = c.label.trim(); });
  go(1);
}

/* ---------- BFI-2-XS ---------- */
function renderBFI(){
  const a = S.answers;
  const rows = CONFIG.bfiItems.map(it => ({name:"bfi"+it.n, text: it.text}));
  rows.splice(8, 0, {name:BFI_ATT.name, text:BFI_ATT.text});   // 注意力檢核放在第 8 題之後
  app.append(h("h1",{},"個人特質"),
    h("p",{class:"muted"},"下面是一些關於個人特徵的描述，有些可能適用於您，有些可能不適用於您。請依照您同意或不同意每個描述的程度作答。"),
    h("p",{}, h("b",{}, CONFIG.bfiStem)));
  const tb = h("table",{class:"bfi"});
  tb.append(h("tr",{}, h("th",{style:"text-align:left;padding-left:14px"},"敘述"), ...BFI_SCALE.map(([v,t])=>h("th",{}, t))));
  for (const r of rows){
    const tr = h("tr",{"data-name":r.name}, h("td",{class:"it"}, r.text));
    for (const [v,t] of BFI_SCALE){
      const inp = h("input",{type:"radio", name:r.name, value:v, "aria-label":t});
      inp.checked = a[r.name]===v;
      inp.addEventListener("change",()=>{ a[r.name]=v; tr.classList.remove("missing"); save(); });
      tr.append(h("td",{}, inp));
    }
    tb.append(tr);
  }
  app.append(tb, errBox(), navRow(()=>{
    const miss = rows.filter(r => a[r.name]==null);
    tb.querySelectorAll("tr[data-name]").forEach(tr=>tr.classList.toggle("missing", miss.some(m=>m.name===tr.dataset.name)));
    if (miss.length){ showErr(`還有 ${miss.length} 題未作答。`); return; }
    go(1);
  }, "送出"));
}

/* ---------- record & submit ---------- */
function buildRecord(){
  const a = S.answers;
  const crt = Object.entries(CRT).map(([k,c]) => ({item:k, answer:a[k], correct:a[k]===c.key, intuitive:a[k]===c.intuitive, option_order:S.crtOrder[k]}));
  const bfi_items = CONFIG.bfiItems.map(it => ({n:it.n, trait:it.trait, reverse:it.rev, response:a["bfi"+it.n]}));
  const traits = {};
  for (const t of ["E","A","C","N","O"]){
    const xs = bfi_items.filter(i=>i.trait===t).map(i => i.reverse ? 6-i.response : i.response);
    traits[t] = xs.reduce((s,x)=>s+x,0)/xs.length;
  }
  const att = {pre: a.att_pre==="green", post: a[BFI_ATT.name]===BFI_ATT.key};
  return {
    schema:"kuric2026-rep/v2", study_id:CONFIG.studyId, pid:S.pid, sid:S.sid, language:"zh-Hant",
    condition:S.cond, condition_name:CONDS[S.cond].name, domain:S.domain, set:S.set,
    n_cards_shown:S.shown.length, shown_cards:S.shown, presentation_order:S.order,
    categories:S.cats.map((c,i)=>({index:i+1, label:c.label, cards:c.cards, card_labels:c.cards.map(cardLabel)})),
    n_categories:S.cats.length,
    time_spent_s: Math.round((S.t.sortEnd - S.t.sortStart)/100)/10,
    timestamps:{created:S.t.created, registered:S.t.registered||null, consent:S.t.consentAt||null, sort_start:new Date(S.t.sortStart).toISOString(),
                sort_end:new Date(S.t.sortEnd).toISOString(), submitted:nowISO()},
    demographics:{gender:a.gender, age:a.age, education:a.education, income:a.income, domain_visit_freq:a.freq},
    crt, crt_score: crt.filter(x=>x.correct).length,
    feedback:{label_clarity:a.fb_clarity, difficulty:a.fb_difficulty, focus:a.fb_focus, time_spent:a.fb_time,
              number_of_cards:a.fb_count, open:a.fb_open||""},
    bfi2xs:{items:bfi_items, scores:traits, item_text_filled: CONFIG.bfiItems.every(i=>i.text)},
    attention:att, attention_pass: att.pre && att.post,
    client:{ua:navigator.userAgent, screen:`${screen.width}x${screen.height}`, viewport:`${innerWidth}x${innerHeight}`, lang:navigator.language}
  };
}
function downloadJSON(obj, name){
  const blob = new Blob([JSON.stringify(obj, null, 1)], {type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a = h("a",{href:url, download:name}); document.body.append(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 2000);
}
async function sendRecord(rec){
  if (!CONFIG.endpoint) return "local";
  try{
    const r = await api({action:"submit", record:rec});
    return r.ok ? "sent" : (r.error==="duplicate" ? "duplicate" : "failed");
  }catch(e){ return "failed"; }
}
async function trySend(){
  const btn = document.getElementById("retry"); if (btn) btn.disabled = true;
  showStatus("sending");
  const st = await sendRecord(S.record);
  S.sendStatus = st; save();
  if (st!=="failed") store.del(K.last);
  showStatus(st);
}
function renderDone(){
  if (!S.record){ S.record = buildRecord(); save(); }
  const rec = S.record;
  const code = `KR-${S.cond}-${S.pid.slice(-4).toUpperCase()}`;
  const status = h("p",{id:"sendstatus", class:"muted"}, "資料儲存中…");
  app.append(
    h("h1",{},"感謝您的參與！"),
    h("div",{class:"box"},
      h("p",{},"您已完成所有步驟。完成代碼："),
      h("p",{}, h("span",{class:"code"}, code)),
      status,
      h("p",{class:"muted"},"若研究者請您繳交資料檔，請按下方按鈕下載後交給研究者。"),
      h("div",{class:"btnrow", style:"justify-content:flex-start"},
        h("button",{id:"retry", style:"display:none", onclick:trySend},"重新送出"),
        h("button",{class:"secondary", onclick:()=>downloadJSON(rec, `${S.pid}_${S.cond}.json`)},"下載資料檔（JSON）"))));
  if (!S.submitted){
    const recs = store.get(K.recs) || [];
    if (!recs.some(r=>r.pid===rec.pid)){ recs.push(rec); store.set(K.recs, recs); }
    S.submitted = true; save();
    trySend();
  } else if (S.sendStatus==="failed") trySend();
  else showStatus(S.sendStatus);
}
function showStatus(st){
  const el = document.getElementById("sendstatus"); if (!el) return;
  const bad = st==="failed" || st==="duplicate";
  el.className = st==="sending" ? "muted" : (bad ? "" : "ok");
  el.style.color = bad ? "var(--warn)" : "";
  el.textContent = {sending:"資料送出中，請稍候，不要關閉此頁面…",
                    sent:"✓ 資料已送出到線上表單，您可以關閉此頁面了。",
                    local:"✓ 資料已儲存在這台電腦（測試模式，未設定線上表單）。",
                    duplicate:"⚠ 線上表單中這個受試者編號已經有一筆完成資料，系統沒有重複寫入。請洽詢研究者並下載資料檔交給研究者。",
                    failed:"⚠ 資料上傳失敗。請確認網路後按「重新送出」；若仍然失敗，請下載資料檔交給研究者。"}[st] || "資料已儲存。";
  const btn = document.getElementById("retry");
  if (btn){ btn.style.display = st==="failed" ? "" : "none"; btn.disabled = false; }
}

/* ---------- researcher page (?admin) ---------- */
function renderAdmin(){
  document.getElementById("steplabel").textContent = "研究者頁面";
  const recs = store.get(K.recs) || [];
  const tb = h("table",{class:"adm"}, h("tr",{}, ...["#","pid","組別","卡片數","類別數","分類秒數","注意力","送出時間"].map(t=>h("th",{},t))));
  recs.forEach((r,i)=>tb.append(h("tr",{}, ...[i+1, r.pid, r.condition_name, r.n_cards_shown, r.n_categories, r.time_spent_s,
      r.attention_pass?"通過":"未通過", r.timestamps.submitted].map(t=>h("td",{},t)))));
  let armed = false;
  const clr = h("button",{class:"secondary", onclick:()=>{
    if (!armed){ armed = true; clr.textContent = "再按一次以確認清除"; return; }
    store.del(K.recs); location.reload();
  }},"清除本機紀錄");
  const base = location.href.split("?")[0];
  app.append(h("h1",{},"研究者頁面"),
    h("div",{class:"box"}, h("h2",{style:"margin-top:0"},"四組施測連結"),
      ...Object.entries(CONDS).map(([k,c])=>h("p",{}, h("b",{}, c.name+"："), h("code",{}, `${base.replace(/[^/]*$/,"")}${PAGE[k]}`), "　或　", h("code",{}, `${base}?cond=${k}`))),
      h("p",{class:"muted"},"加上 &pid=代碼 可指定受試者代碼；加上 &debug 可在頁尾看到組別資訊（正式施測請勿使用）。")),
    h("div",{class:"box"}, h("h2",{style:"margin-top:0"},`本機已儲存 ${recs.length} 筆完成紀錄`),
      h("p",{class:"muted"},"在實驗室同一台電腦施測時，可在這裡一次匯出所有紀錄。"),
      tb,
      h("div",{class:"btnrow", style:"justify-content:flex-start"},
        h("button",{onclick:()=>downloadJSON(recs, `${CONFIG.studyId}_all_${recs.length}.json`), disabled: !recs.length},"下載全部（JSON）"), clr)));
}

boot();
