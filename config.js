/* =====================================================================
   研究設定檔 config.js —— 研究者只需要改這個檔案
   改完存檔後，重新整理網頁即可生效（不需要執行任何程式）。
   注意：文字前後的英文雙引號 " 與每行結尾的逗號 , 不能刪掉。
   ===================================================================== */
window.CONFIG = {
  studyId: "kuric2026-rep",
  // ① 線上表單網址：Google Apps Script 部署後的「網頁應用程式網址」（…/exec），貼在兩個引號中間。
  //    正式施測必填。留空＝測試模式：編號只在這台電腦上檢查重複，資料只存本機與 JSON 下載。
  endpoint: "https://script.google.com/macros/s/AKfycbws-6LkOqueSpTvypB1gunzy1rh-FFrZpJjI2ySr0G_SVY3UtKpF0iuFfNVNe9QPFjV/exec",
  pidPattern: "^[A-Z0-9_-]{2,20}$",            // 受試者編號格式（輸入會自動轉大寫）
  pidHint: "例如 P01（英文字母或數字，2–20 字）",
  pidProgress: true,         // 在編號頁顯示「目前已登記到 P07，下一個可用編號 P08」的提示（資料來自線上表單）
  pidPrefix: "P", pidDigits: 2,   // 測試模式（沒有 endpoint）時，本機計算編號提示用的格式；正式施測以 Code.gs 的設定為準
  subsetSize: 30,            // 原文 §3.3.2：50 張中隨機抽 30 張（60%）
  allowRandomAssign: true,   // 網址沒有 ?cond= 時是否隨機分派組別（只會分到 activeConds 裡的組）
  // 目前收案的組別。方案 B：只做網路購物（FE 全集、SE 子集），網路銀行兩組停止收案。
  // 其他組的網頁會顯示「本組已停止收案」。每組人數上限在 apps_script/Code.gs 的 QUOTA 設定。
  activeConds: ["FE", "SE"],
  // ---- 以下為研究材料，除非要更改實驗設計，請勿修改 ----
  // BFI-2-XS（Soto & John, 2017b）15 題，中文題目取自 Zhang et al. (2022) 中文版 BFI-2 附錄（轉為繁體）。
  // bfi2 = 該題在 60 題 BFI-2 中的題號；反向計分與 BFI-2-XS 官方計分鍵一致。
  bfiStem: "我是一個……的人",
  bfiItems: [
    {n:1,  trait:"E", rev:true,  bfi2:16, text:"比較安靜"},
    {n:2,  trait:"A", rev:false, bfi2:2, text:"心腸柔軟，有同情心"},
    {n:3,  trait:"C", rev:true,  bfi2:3, text:"缺乏條理"},
    {n:4,  trait:"N", rev:false, bfi2:34, text:"時常憂心忡忡，擔心很多事情"},
    {n:5,  trait:"O", rev:false, bfi2:20, text:"著迷於藝術、音樂或文學"},
    {n:6,  trait:"E", rev:false, bfi2:21, text:"常常處於主導地位，像個領導一樣"},
    {n:7,  trait:"A", rev:true,  bfi2:37, text:"有時對人比較粗魯"},
    {n:8,  trait:"C", rev:true,  bfi2:23, text:"很難開始行動起來去完成一項任務"},
    {n:9,  trait:"N", rev:false, bfi2:54, text:"時常覺得鬱鬱寡歡"},
    {n:10, trait:"O", rev:true,  bfi2:55, text:"對抽象的概念和想法沒什麼興趣"},
    {n:11, trait:"E", rev:false, bfi2:41, text:"精力充沛"},
    {n:12, trait:"A", rev:false, bfi2:57, text:"把人往最好的方面想"},
    {n:13, trait:"C", rev:false, bfi2:43, text:"可靠的，總是值得他人信賴"},
    {n:14, trait:"N", rev:true,  bfi2:29, text:"情緒穩定，不易生氣"},
    {n:15, trait:"O", rev:false, bfi2:60, text:"有創意，能想出新點子"}
  ]
};
