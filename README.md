# Kuric et al. (2026) 卡片分類複製實驗套件（繁體中文版）

複製對象：Kuric, E., Demcak, P., & Krajcovic, M. (2026). *Card Sorting with Fewer Cards and the Same Mental Models? A Reexamination of an Established Practice.* International Journal of Human–Computer Interaction, 42(16), 13422–13446. https://doi.org/10.1080/10447318.2025.2603633

## 本版本與原文的差異

| 項目 | 原文 | 本研究 |
|---|---|---|
| 卡片組 | 網路購物、網路銀行兩組（Table 1） | **方案 B：只做網路購物**（Full-E、Subset-E）；網路銀行兩組停止收案 |
| 人數 | 每組 40 人，共 160 人（§3.1） | **每組目標 20 人，共 40 人**；不設上限，超過 20 人仍可繼續收 |
| 語言 | 英文（英國受試者，§3.1） | **全程繁體中文**：介面、卡片、問卷 |
| 卡片 | Appendix A 英文卡片 | 逐張翻成臺灣用語（對照表見文末）；英國特有項目改用最接近的說法，例如 ISA →「個人免稅儲蓄帳戶」；臺灣銀行既有的產品名稱直接沿用（活期存款／活期儲蓄存款／定期存款／定期儲蓄存款） |
| BFI-2-XS | 英文原版（Soto & John, 2017b） | Zhang et al. (2022) 中文版 BFI-2 附錄中對應的 15 題，轉為繁體 |
| CRT | 美元 | 改為新臺幣（110 元／100 元／5 元），題目結構與正確答案不變 |
| 資料收集 | UXtweak 平台（§3.3.1） | 自製網頁 + 線上表單（Google 試算表）；受試者先輸入編號，編號重複會顯示錯誤訊息 |
| 樣本數相關分析 | Table 6、Fig 6–7 算到 n = 40 | 算到 n = 30；迴歸和原文一樣用 n > 10 的點 |

> 人數依據：每組 20 人達到原文式 (5)（§5.1）對全集的建議（15 人），但低於子集建議（35 人）。可驗證原文 Table 6 的 Full-E 全部門檻、Subset-E 的 r ≥ .90（15 人）與 AMI ≥ .70（14 人），以及 Fig 7 中子集 r ≥ .80（11 人）；Subset-E 的 r ≥ .95（22 人）、AMI ≥ .80（23 人）與 Fig 7 的 r ≥ .90（24 人）需超過 20 人才能驗證——因此不設上限，收得到更多人就繼續收。RQ3–RQ4 的高低三分位各 6 人（原文 13 人）。完整差異與後果見專案文件「卡片分類複製實驗：實驗步驟與原文差異」。

---

## 檔案

| 檔案 | 用途 |
|---|---|
| `1_Full-E.html` | 第 1 組：網路購物 全集（50 張）— 原文 Table 1 |
| `2_Subset-E.html` | 第 2 組：網路購物 子集（每人隨機 30 張） |
| `3_Full-B.html` | 第 3 組：網路銀行 全集（50 張）— **方案 B 停止收案** |
| `4_Subset-B.html` | 第 4 組：網路銀行 子集（每人隨機 30 張）— **方案 B 停止收案** |
| `index.html` | 同一份程式，用 `?cond=FE/SE/FB/SB` 指定組別；`?admin` 是研究者頁面 |
| **`config.js`** | **研究設定檔：線上表單網址、聯絡方式都在這裡改，存檔後重新整理網頁即生效** |
| `app.js`、`app.css`、`cards.js` | 實驗程式、樣式、卡片內容（一般不需修改） |
| `apps_script/Code.gs` | 線上表單後端（Google 試算表）：編號登記、重複檢查、編號進度（pid_last / pid_next）、每組人數上限、資料寫入 |
| `analysis/kuric_analysis.py` | 分析程式：重現原文 Table 3–8、Fig 3、Fig 6–7 |
| `analysis/simulate_data.py` | 產生模擬資料，測試分析流程（**不可當作結果**） |
| `analysis/cards.json` | 卡片：`label` 為中文、`en` 為原文 |
| `build.py` | （選用）修改 `analysis/cards.json` 的卡片後執行，重新產生 `cards.js` |

> 五個 html、`config.js`、`cards.js`、`app.js`、`app.css` 必須放在**同一個資料夾**；上傳到 GitHub Pages 時這 9 個檔案都要上傳。

## 實驗流程（對應原文 §3.2、§3.3.1）

1. 歡迎頁
2. **受試者編號**：輸入研究者給的編號（例如 P01，會自動轉大寫）。
   - 輸入框下方會顯示「目前已登記到 P07，下一個可用編號：P08」，按「使用 P08」即可填入（只計算 P + 數字的編號，不會顯示其他人輸入的其他格式編號）。
   - 編號已被使用 → 顯示「受試者編號「P01」已經被使用過了……」，不能繼續；提示會同時更新成最新的下一個編號。
   - 停止收案的組（網路銀行）→ 顯示「本組已停止收案」。網路購物兩組不設上限。
   - 連不上線上表單 → 顯示「無法連線到線上表單」，可再試一次。
   - 確認後不能回頭修改。
3. 參與同意（含年滿 18 歲）
4. 基本資料 + 注意力檢核題
5. CRT 3 題（選項順序每人隨機，§3.3.4）
6. 卡片分類說明
7. 開放式卡片分類：拖曳建立類別、點標題命名、必須全部分類且每類都命名（§3.3.1、Fig 1）
8. 活動回饋 5 題 + 開放意見（Table 2）
9. BFI-2-XS 15 題 + 注意力檢核題（§3.3.3）
10. 完成：自動送到線上表單。
    - 送出失敗會出現「重新送出」按鈕；也可以下載 JSON 備份。
    - 重新整理頁面會回到原進度；已送出的資料不會重複寫入。

---

## 施測前設定

1. **建立線上表單**：照 `apps_script/Code.gs` 開頭的步驟部署，取得網址。
   - 從試算表「擴充功能 → Apps Script」建立，或直接在 script.google.com 建立都可以；後者會自動建立「卡片分類實驗資料」試算表。
   - 部署前先選 `setup` 執行一次並完成授權。
   - 用瀏覽器開啟網址，看到 `"ok":true` 和 `sheet_url` 就代表成功。
2. **填入設定**：用記事本或 VS Code 開啟 `config.js`：
   - `endpoint`：貼上第 1 步取得的網址
   - 存檔即可，不需要執行任何程式。如果網頁出現「設定檔讀取失敗」，通常是引號或逗號被刪掉了。
   - 同意書文字在 `app.js` 的 `renderConsent`；有 IRB 規定時再修改。
3. **上線**：把 9 個網頁檔案放到 GitHub Pages（建立 repo → 上傳 → Settings → Pages），每組受試者拿到對應的頁面網址。
4. **預試**：用測試編號（例如 TEST1）在四個頁面各跑一次，確認試算表 `responses` 工作表有資料。再用同一個編號登記一次，確認會出現重複錯誤。測完把試算表中的測試列刪掉。
5. **準備編號名單**：事先列好 40 個編號（例如 P01–P40），依原文的分層方式（§3.1）分配到四組。若改用網頁上的「下一個可用編號」提示，編號會依登記順序遞增，組別仍由網址或隨機分派決定。

**更新設定後**：GitHub Pages 會快取檔案，改了 `config.js` 後如果網頁沒有變化，請等幾分鐘或按 Ctrl+F5 強制重新整理。

**測試模式**：`endpoint` 留空時頁面仍可使用，但只在同一台電腦上檢查重複編號，資料只存在本機和 JSON 下載中。正式施測一定要設定 `endpoint`。

**人數設定**：在 `Code.gs` 最上方 `QUOTA = {FE: null, SE: null, FB: 0, SB: 0}`（0 = 停止收案、null = 不設上限、數字 = 收滿即停止）與 `TARGET = {FE: 20, SE: 20}`（目標人數，只用於顯示進度）。網頁端的收案組別在 `config.js` 的 `activeConds`。完成人數只計算注意力檢核通過者。

**查看進度**：用瀏覽器直接開啟 Apps Script 網址，會看到各組已完成人數。

---

## 分析

```bash
pip install -r analysis/requirements.txt
# 試算表 → 檔案 → 下載 → 逗號分隔值（.csv，選 responses 工作表）
python analysis/kuric_analysis.py responses.csv --out results
```

輸出 `results/summary.md` 及各表 CSV、圖檔：

| 原文 | 輸出 |
|---|---|
| §3.1 樣本平衡 | summary §1 |
| §3.5 Shapiro–Wilk | `shapiro_wilk.csv` |
| Table 3 | `table3_descriptives.csv` |
| Fig 2 人格／CRT 分布 | summary §3 |
| §4.1 Mantel r、AMI | `rq1_mantel_ami.csv` |
| Fig 3 相似度矩陣 | `fig3_similarity_matrices.png`、`similarity_*.csv` |
| Table 4、Jaccard、資訊量 | `table4_word_frequencies.csv`、`linguistic_summary.csv`（中文類別名稱用 jieba 斷詞） |
| Table 5、Fig 4–5 | 先人工編碼 `labels_for_coding.csv`，再加 `--coding` 重跑 |
| Fig 6、Table 6 | `fig6_bootstrap_within.png`、`table6_sample_size.csv` |
| Fig 7 與迴歸外推 | `fig7_bootstrap_between.png`、`regression_*.csv` |
| 式 (5) | summary §7 末 |
| Table 7、8、B1 | `table7_*.csv`、`table8_*.csv`、`tableB1_*.csv` |
| Table B2（子群主題分析） | 需 `--coding`；`tableB2_subgroup_themes_all.csv` |

**主題分析（§3.5.3）的人工編碼**：
1. 兩位研究者在 `labels_for_coding.csv` 的 `standardized` 欄填入標準化主題，無法歸類者填 `-`。
2. 討論解決分歧。
3. 執行 `--coding labels_for_coding.csv` 重跑。

**正式施測前先測流程**：

```bash
python analysis/simulate_data.py --n 20 --out sim_data   # 方案 B：再刪掉 sim_data 裡 SIM-FB-*、SIM-SB-* 檔案
python analysis/kuric_analysis.py sim_data --out sim_results
```

每組 20 人、兩組共 40 人約需 1 分鐘。

### 原文沒有寫清楚、本複製實驗自行決定的地方

| 項目 | 本實驗的做法 |
|---|---|
| Mantel 排列次數 | 9999 次（`--perm`） |
| k-means 輸入 | 每張卡片在相似度矩陣中的那一列 |
| 手肘法 | 以 kneedle 法自動判定，k 搜尋到 10 |
| 自助法停止準則 | 至少 20 次，且累積平均變化 < 0.001（§3.5） |
| 資訊量 | 每個詞取 8 − Zipf 詞頻（wordfreq，中文用 zh 詞頻），加總該受試者所有類別名稱的詞 |
| 式 (5) 的 log | 以 10 為底（§5.1：60% → 35 人、100% → 15 人） |
| 三分位分組 | 依分數排序，取最低與最高各 ⌊N/3⌋ 人（原文 40 人 → 各 13 人，對應 Table 8 的 N = 26、§4.4 的 U(26)）；同分以固定亂數種子決定；隨機基準為 20 次隨機分組（§3.5）。本研究每組 20 人 → 各 6 人 |

人口資料的類別數由原文 §3.1 卡方檢定的自由度反推：性別 2、年齡 4、教育 3、收入 5（改新臺幣）、造訪頻率 3；性別另加「其他／不願透露」。

---

## BFI-2-XS 中文題目來源

Zhang, B., et al. (2022). The Big Five Inventory–2 in China: A comprehensive psychometric evaluation in four diverse samples. *Assessment, 29*(6). 附錄（BFI-2 中文版 60 題與計分方式）見 p.1279–1280。（完整作者與頁碼請以期刊頁面為準。）

- 計分鍵：E 1R/6/11、A 2/7R/12、C 3R/8R/13、N 4/9/14R、O 5/10R/15（官方 BFI-2-XS）。
- 填答量表：非常不同意／不太同意／態度中立／比較同意／非常同意。
- BFI-2 題目版權屬 John & Soto（2015），開放個人與研究使用。

| XS 題號 | BFI-2 題號（Zhang 附錄） | 向度 | 題目（繁體） |
|---|---|---|---|
| 1 | 16 | 外向性（反向） | 比較安靜 |
| 2 | 2 | 親和性 | 心腸柔軟，有同情心 |
| 3 | 3 | 盡責性（反向） | 缺乏條理 |
| 4 | 34 | 負向情緒 | 時常憂心忡忡，擔心很多事情 |
| 5 | 20 | 開放性 | 著迷於藝術、音樂或文學 |
| 6 | 21 | 外向性 | 常常處於主導地位，像個領導一樣 |
| 7 | 37 | 親和性（反向） | 有時對人比較粗魯 |
| 8 | 23 | 盡責性（反向） | 很難開始行動起來去完成一項任務 |
| 9 | 54 | 負向情緒 | 時常覺得鬱鬱寡歡 |
| 10 | 55 | 開放性（反向） | 對抽象的概念和想法沒什麼興趣 |
| 11 | 41 | 外向性 | 精力充沛 |
| 12 | 57 | 親和性 | 把人往最好的方面想 |
| 13 | 43 | 盡責性 | 可靠的，總是值得他人信賴 |
| 14 | 29 | 負向情緒（反向） | 情緒穩定，不易生氣 |
| 15 | 60 | 開放性 | 有創意，能想出新點子 |

---

## 附錄：卡片中英對照（原文 Appendix A）

| # | e-commerce 中文 | 原文 | # | banking 中文 | 原文 |
|---|---|---|---|---|---|
| E01 | 冷氣機 | Air conditioners | B01 | 對帳單 | Account statements |
| E02 | 空氣清淨機 | Air purifiers | B02 | 信用卡餘額代償 | Balance transfer |
| E03 | 相機 | Cameras | B03 | 身故繼承協助 | Bereavement support |
| E04 | 充電器 | Chargers | B04 | 債券 | Bonds |
| E05 | 咖啡機 | Coffee makers | B05 | 記帳與預算工具 | Budgeting tools and resources |
| E06 | 滑鼠 | Computer mice | B06 | 車險續保 | Car insurance renewal |
| E07 | 瓦斯爐 | Cookers | B07 | 無卡提款 | Cardless cash withdrawal |
| E08 | 油炸鍋 | Deep fryers | B08 | 支票付款 | Cheque payments |
| E09 | 桌上型電腦 | Desktop computers | B09 | 保險理賠 | Claims |
| E10 | 洗碗機 | Dishwashers | B10 | 信用評分 | Credit score |
| E11 | 無人機 | Drones | B11 | 活期存款 | Current accounts |
| E12 | 電子書閱讀器 | E-readers | B12 | 活期儲蓄存款 | Daily savings |
| E13 | 電熱水壺 | Electric kettles | B13 | 個資與隱私設定 | Data and privacy control |
| E14 | 電動牙刷 | Electric toothbrushes | B14 | 簽帳金融卡 | Debit cards |
| E15 | 電風扇 | Fans | B15 | 債務協商服務 | Debt management services |
| E16 | 冷凍櫃 | Freezers | B16 | 數位金融教學 | Digital confidence |
| E17 | 冰箱 | Fridges | B17 | 經濟困難協助 | Financial assistance |
| E18 | 遊戲主機 | Gaming consoles | B18 | 理財教育線上講座 | Financial education webinars |
| E19 | 顯示卡 | Graphic cards | B19 | 定期存款 | Fixed deposit |
| E20 | 吹風機 | Hair dryers | B20 | 定期儲蓄存款 | Fixed term savings |
| E21 | 耳機 | Headphones | B21 | 固定利率信用卡 | Fixed-rate credit card |
| E22 | 電磁爐 | Hobs | B22 | 防詐警示與監控 | Fraud alerts and monitoring |
| E23 | 電熨斗 | Irons | B23 | 基金績效 | Fund performance |
| E24 | 果汁機 | Juicers | B24 | 行動支付 | Google/apple pay |
| E25 | 鍵盤 | Keyboards | B25 | 保險保障試算 | Insurance coverage calculator |
| E26 | 料理秤 | Kitchen scales | B26 | 利率 | Interest rates |
| E27 | 筆記型電腦 | Laptops | B27 | 跨境匯款 | International payments |
| E28 | 麥克風 | Microphones | B28 | 海外證券交易 | International trading |
| E29 | 微波爐 | Microwave ovens | B29 | 投資帳戶 | Investment accounts |
| E30 | 電腦螢幕 | Monitors | B30 | 個人免稅儲蓄帳戶 | Isa accounts |
| E31 | 樂器 | Musical instruments | B31 | 壽險保障 | Life insurance coverage |
| E32 | 烤箱 | Ovens | B32 | 行動銀行 | Mobile banking app |
| E33 | 電腦遊戲 | PC games | B33 | 房貸試算 | Mortgage calculator |
| E34 | 手機殼 | Phone cases | B34 | 房貸利率 | Mortgage rates |
| E35 | 印表機 | Printers | B35 | 網路購物付款 | Online purchases |
| E36 | 電腦處理器 | Processors | B36 | 其他貸款方案 | Other borrowing options |
| E37 | 電暖器 | Radiators | B37 | 透支保護 | Overdraft protection |
| E38 | 收音機 | Radios | B38 | 信用貸款試算 | Personal loan calculator |
| E39 | 掃描器 | Scanners | B39 | 個人退休金 | Personal pension |
| E40 | 電動刮鬍刀 | Shavers | B40 | 專屬理財建議 | Personalized financial advice |
| E41 | 智慧手錶 | Smart watches | B41 | 房貸轉貸方案 | Remortgage options |
| E42 | 智慧型手機 | Smartphones | B42 | 退休規劃試算 | Retirement planning calculator |
| E43 | 喇叭 | Speakers | B43 | 紅利點數回饋 | Rewards programme |
| E44 | 桌上型攪拌機 | Stand mixers | B44 | 儲蓄方案 | Savings options |
| E45 | 平板電腦 | Tablets | B45 | 自主投資個人退休金帳戶 | Self-invested personal pension (SIPP) |
| E46 | 電視 | Televisions | B46 | 股票買賣 | Stock trading and shares |
| E47 | 電動理髮器 | Trimmers | B47 | 學生帳戶 | Student account |
| E48 | 吸塵器 | Vacuum cleaners | B48 | 就學貸款還款 | Student loan repayment |
| E49 | 虛擬實境眼鏡 | VR headsets | B49 | 旅遊保險 | Travel insurance |
| E50 | 洗衣機 | Washing machines | B50 | 信託服務 | Trustee banking |
