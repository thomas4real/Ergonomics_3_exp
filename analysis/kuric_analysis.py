#!/usr/bin/env python3
"""
本版本：繁體中文卡片（cards.json 的 label；en 為原文英文）、每組 10 人。

Kuric, Demcak & Krajcovic (2026) "Card Sorting with Fewer Cards and the Same Mental Models?"
IJHCI 42(16), 13422–13446 — 複製實驗分析程式

對應原文：
  §3.1  樣本平衡檢定（卡方）
  §3.5  Shapiro–Wilk、Mann–Whitney U、卡方、自助法（bootstrapping）、迴歸、三分位比較 + 20 次排列檢定
  §3.5.1 相似度矩陣（式 1–3）、Mantel 檢定（Spearman）、k-means + 手肘法、AMI
  §3.5.2 語言分析（詞頻卡方、Jaccard、資訊量 informativeness）
  §3.5.3 主題分析（人工標準化 + 式 4 一致度）
  §4    Table 3、Fig 3、Table 4、Table 5、Fig 4–7、Table 6、Table 7、Table 8、Table B1
  §5.1  式 (5) 樣本數公式

用法：
  python kuric_analysis.py DATA_PATH [DATA_PATH ...] --out results
      DATA_PATH 可以是：資料夾（讀取其中所有 .json / .csv）、單一 .json（一筆或一個 list）、
      或 Google 試算表匯出的 .csv（需含 json 欄位）。
  可選：
      --coding results/labels_for_coding.csv   兩位研究者完成標準化編碼後，計算 Table 5 / Fig 4–5
      --perm 9999        Mantel 檢定的排列次數
      --kmax 10          手肘法搜尋的最大 k
      --no-bootstrap     略過自助法（最耗時的部分）
      --keep-failed      不排除注意力檢核未通過者
      --seed 2026

需要：numpy pandas scipy scikit-learn matplotlib
選用：wordfreq（資訊量）、jieba（中文類別名稱斷詞）
"""
import argparse, glob, json, math, os, re, sys, warnings
from collections import Counter

import numpy as np
import pandas as pd
from scipy import stats, optimize
from sklearn.cluster import KMeans
from sklearn.metrics import adjusted_mutual_info_score

warnings.filterwarnings("ignore", category=RuntimeWarning)
HERE = os.path.dirname(os.path.abspath(__file__))
CONDS = ["FE", "SE", "FB", "SB"]
CNAME = {"FE": "Full-E", "SE": "Subset-E", "FB": "Full-B", "SB": "Subset-B"}
PAIRS = {"E": ("FE", "SE"), "B": ("FB", "SB")}
DNAME = {"E": "e-commerce", "B": "banking"}
TRAITS = {"E": "Extraversion", "A": "Agreeableness", "C": "Conscientiousness",
          "N": "Negative Emotionality", "O": "Open-Mindedness"}

# ---------------------------------------------------------------- I/O
def load_records(paths):
    recs = []
    def add(obj):
        if isinstance(obj, list):
            for o in obj: add(o)
        elif isinstance(obj, dict) and "categories" in obj:
            recs.append(obj)
    files = []
    for p in paths:
        if os.path.isdir(p):
            files += sorted(glob.glob(os.path.join(p, "*.json")) + glob.glob(os.path.join(p, "*.csv")))
        else:
            files.append(p)
    for f in files:
        if f.endswith(".json"):
            add(json.load(open(f, encoding="utf-8")))
        elif f.endswith(".csv"):
            df = pd.read_csv(f)
            if "json" in df.columns:
                for s in df["json"].dropna(): add(json.loads(s))
    # 同一 pid 重複上傳時保留最後一筆
    uniq = {}
    for r in recs: uniq[r["pid"]] = r
    return list(uniq.values())

def participant_table(recs, info=None):
    rows = []
    for r in recs:
        fb, d, b = r["feedback"], r["demographics"], r["bfi2xs"]["scores"]
        row = dict(pid=r["pid"], cond=r["condition"], domain=r["domain"], set=r["set"],
                   time_spent=r["time_spent_s"], n_categories=r["n_categories"],
                   label_clarity=fb["label_clarity"], difficulty=fb["difficulty"], focus=fb["focus"],
                   perceived_time=fb["time_spent"], perceived_count=fb["number_of_cards"],
                   crt=r["crt_score"], attention_pass=r.get("attention_pass", True), **d)
        row.update({t: b[t] for t in TRAITS})
        if info is not None: row["informativeness"] = info.get(r["pid"], np.nan)
        rows.append(row)
    return pd.DataFrame(rows)

# ---------------------------------------------------------------- 統計工具
def mwu(x, y):
    """Mann–Whitney U（雙尾），回傳 U、z（含同分校正）、p、效果量 r = |z|/√N。"""
    x, y = np.asarray(x, float), np.asarray(y, float)
    x, y = x[~np.isnan(x)], y[~np.isnan(y)]
    n1, n2 = len(x), len(y)
    if n1 < 2 or n2 < 2: return dict(U=np.nan, z=np.nan, p=np.nan, r=np.nan, n=n1 + n2)
    res = stats.mannwhitneyu(x, y, alternative="two-sided", method="asymptotic")
    U = res.statistic
    ranks = stats.rankdata(np.concatenate([x, y]))
    _, t = np.unique(ranks, return_counts=True)
    N = n1 + n2
    sd = math.sqrt(n1 * n2 / 12 * ((N + 1) - (t ** 3 - t).sum() / (N * (N - 1))))
    z = (U - n1 * n2 / 2) / sd if sd > 0 else 0.0
    return dict(U=U, z=z, p=res.pvalue, r=abs(z) / math.sqrt(N), n=N)

def chi2_table(df, col, by):
    tab = pd.crosstab(df[by], df[col])
    if tab.shape[0] < 2 or tab.shape[1] < 2: return dict(chi2=np.nan, df=0, p=np.nan, n=len(df))
    chi2, p, dof, _ = stats.chi2_contingency(tab, correction=False)
    return dict(chi2=chi2, df=dof, p=p, n=int(tab.values.sum()))

def pstr(p):
    return "p = —" if p is None or np.isnan(p) else ("p < .001" if p < .001 else f"p = {p:.3f}")

def fmt_p(p):
    return "—" if p is None or np.isnan(p) else ("< .001" if p < .001 else f"{p:.3f}")

# ---------------------------------------------------------------- 相似度矩陣（式 1–3）
class CardSet:
    def __init__(self, domain):
        cards = json.load(open(os.path.join(HERE, "cards.json"), encoding="utf-8"))[domain]["cards"]
        self.ids = [c["id"] for c in cards]
        self.labels = [c["label"] for c in cards]
        self.idx = {c: i for i, c in enumerate(self.ids)}
        self.M = len(self.ids)

def pair_arrays(recs, cs):
    """每位受試者的 p_ij(k)（是否放在一起）與 s_ij(k)（是否同時看到），形狀 (N, M, M)。"""
    N, M = len(recs), cs.M
    P = np.zeros((N, M, M), np.float32); Sh = np.zeros((N, M, M), np.float32)
    for k, r in enumerate(recs):
        sh = [cs.idx[c] for c in r["shown_cards"]]
        Sh[k][np.ix_(sh, sh)] = 1
        for cat in r["categories"]:
            ids = [cs.idx[c] for c in cat["cards"]]
            P[k][np.ix_(ids, ids)] = 1
        np.fill_diagonal(P[k], 0); np.fill_diagonal(Sh[k], 0)   # 式 1–2：i = j 時為 0
    return P, Sh

def sim_from(P, Sh, idx=None):
    if idx is not None: P, Sh = P[idx], Sh[idx]
    num, den = P.sum(0), Sh.sum(0)
    S = np.full(num.shape, np.nan)
    np.divide(num, den, out=S, where=den > 0)                  # 式 3
    np.fill_diagonal(S, np.nan)
    return S

IU_CACHE = {}
def upper(S):
    M = S.shape[0]
    if M not in IU_CACHE: IU_CACHE[M] = np.triu_indices(M, 1)
    return S[IU_CACHE[M]]

def spearman_nan(a, b):
    m = ~(np.isnan(a) | np.isnan(b))
    if m.sum() < 3: return np.nan
    return stats.spearmanr(a[m], b[m]).correlation

def mantel(S1, S2, perms, rng):
    """Mantel 檢定（Spearman）：同時排列 S2 的列與欄，單尾 p（r_perm ≥ r_obs）。"""
    a = upper(S1); r_obs = spearman_nan(a, upper(S2))
    M = S1.shape[0]; ge = 0
    for _ in range(perms):
        p = rng.permutation(M)
        if spearman_nan(a, upper(S2[np.ix_(p, p)])) >= r_obs: ge += 1
    return r_obs, (ge + 1) / (perms + 1)

# ---------------------------------------------------------------- k-means + 手肘法 + AMI
def kmeans_features(S):
    X = S.copy()
    fill = np.nanmean(upper(S)) if np.isfinite(upper(S)).any() else 0.0
    X[np.isnan(X)] = fill                    # 小樣本自助法中「從未同時出現」的卡片對
    np.fill_diagonal(X, 1.0)
    return X

def elbow_k(X, kmax, seed):
    ks = np.arange(1, kmax + 1)
    inertia = np.array([KMeans(k, n_init=4, random_state=seed).fit(X).inertia_ for k in ks])
    # 手肘：距離「k=1 到 k=kmax 連線」最遠的點（kneedle 法）
    x = (ks - ks[0]) / (ks[-1] - ks[0])
    y = (inertia - inertia.min()) / (np.ptp(inertia) or 1)
    d = np.abs((1 - x) - y)                  # 曲線為遞減，連線為 y = 1 - x
    d[0] = -1
    return int(ks[np.argmax(d)])

def kmeans_labels(S, kmax, seed):
    X = kmeans_features(S)
    k = elbow_k(X, kmax, seed)
    return KMeans(k, n_init=10, random_state=seed).fit_predict(X), k

# ---------------------------------------------------------------- 自助法（§3.5、§4.2）
def bootstrap_curve(P, Sh, ref_S, ref_lab, ns, rng, kmax, seed, min_iter=20, tol=1e-3, max_iter=200, do_ami=True):
    """對每個樣本數 n：有放回抽 n 人 → 相似度矩陣 → 與參考矩陣的 Spearman r 及 k-means AMI。
    停止準則：累積平均的變化 < 0.001，且至少 20 次（原文 §3.5、Fig 6–7）。"""
    N = P.shape[0]; ref_u = upper(ref_S); out = []
    for n in ns:
        rs, amis, prev = [], [], None
        for it in range(max_iter):
            idx = rng.integers(0, N, n)
            S = sim_from(P, Sh, idx)
            rs.append(spearman_nan(ref_u, upper(S)))
            if do_ami:
                lab, _ = kmeans_labels(S, kmax, seed + it)
                amis.append(adjusted_mutual_info_score(ref_lab, lab))
            m = np.nanmean(rs)
            if it + 1 >= min_iter and prev is not None and abs(m - prev) < tol: break
            prev = m
        out.append(dict(n=n, r_mean=np.nanmean(rs), r_sd=np.nanstd(rs),
                        ami_mean=np.mean(amis) if amis else np.nan, ami_sd=np.std(amis) if amis else np.nan,
                        iterations=len(rs)))
    return pd.DataFrame(out)

def first_n(df, col, thr):
    hit = df[df[col] >= thr]
    return (int(hit.iloc[0]["n"]), float(hit.iloc[0][col])) if len(hit) else (None, None)

# ---------------------------------------------------------------- 迴歸（§3.5、§4.2）
def _models(nmax):
    sc = lambda a: a
    return {
        "normal":      (lambda n, a, mu, s: a * stats.norm.cdf(n, mu, abs(s) + 1e-9), [0.9, 10, 10]),
        "exponential": (lambda n, a, lam: a * (1 - np.exp(-abs(lam) * n)), [0.9, 0.1]),
        "Weibull":     (lambda n, a, lam, k: a * (1 - np.exp(-(n / (abs(lam) + 1e-9)) ** abs(k))), [0.9, 10, 1]),
        "logistic":    (lambda n, a, mu, s: a / (1 + np.exp(-(n - mu) / (abs(s) + 1e-9))), [0.9, 10, 5]),
        "Gompertz":    (lambda n, a, b, c: a * np.exp(-abs(b) * np.exp(-abs(c) * n)), [0.9, 2, 0.1]),
        "gamma":       (lambda n, a, k, th: a * stats.gamma.cdf(n, abs(k) + 1e-9, scale=abs(th) + 1e-9), [0.9, 2, 5]),
        "beta":        (lambda n, a, al, be: a * stats.beta.cdf(np.clip(n / (3 * nmax), 0, 1), abs(al) + 1e-9, abs(be) + 1e-9), [0.9, 1, 3]),
        "Rayleigh":    (lambda n, a, s: a * (1 - np.exp(-n ** 2 / (2 * (abs(s) + 1e-9) ** 2))), [0.9, 10]),
        "lognormal":   (lambda n, a, mu, s: a * stats.norm.cdf((np.log(n) - mu) / (abs(s) + 1e-9)), [0.9, 2, 1]),
        "Pareto":      (lambda n, a, xm, al: a * (1 - (np.minimum(abs(xm), n) / n) ** abs(al)), [0.9, 1, 1]),
    }

def fit_models(n, y, target):
    n, y = np.asarray(n, float), np.asarray(y, float)
    m = ~np.isnan(y); n, y = n[m], y[m]
    rows = []
    for name, (f, p0) in _models(n.max()).items():
        try:
            popt, _ = optimize.curve_fit(f, n, y, p0=p0, maxfev=20000)
            yhat = f(n, *popt)
            r2 = 1 - ((y - yhat) ** 2).sum() / ((y - y.mean()) ** 2).sum()
            need = None
            if f(5000, *popt) >= target:
                grid = np.arange(2, 5001)
                ok = np.where(f(grid, *popt) >= target)[0]
                need = int(grid[ok[0]]) if len(ok) else None
            rows.append(dict(model=name, R2=r2, n_for_target=need, params=np.round(popt, 4).tolist()))
        except Exception as e:
            rows.append(dict(model=name, R2=np.nan, n_for_target=None, params=str(e)[:40]))
    return pd.DataFrame(rows).sort_values("R2", ascending=False)

def terciles(dc, v, seed):
    """依分數排序取最低與最高各 floor(N/3) 人（原文 N=40 → 各 13 人，對應 Table 8 的 N=26、§4.4 的 U(26)）。
    同分時以固定亂數種子隨機排序決定（原文未說明同分處理）。"""
    k = len(dc) // 3
    order = dc.sample(frac=1, random_state=seed).sort_values(v, kind="mergesort")
    return order.head(k), order.tail(k)

def eq5(n_cards, subset):
    """式 (5)：N = 15 − 90·log10(|S|/|C|)。log 以 10 為底（60% → 35、100% → 15，與原文 §5.1 一致）。"""
    return 15 - 90 * math.log10(subset / n_cards)

# ---------------------------------------------------------------- 語言分析（§3.5.2）
STOP_EN = set("and or of the a an for to in on with & + / - other others misc stuff things items".split())
STOP_ZH = set("的 與 和 及 或 類 類別 相關 其他 用品 產品".split())
try:
    import jieba; jieba.setLogLevel(60)
except Exception:
    jieba = None
try:
    from wordfreq import zipf_frequency
except Exception:
    zipf_frequency = None

def lemma_en(w):
    if len(w) > 4 and w.endswith("ies"): return w[:-3] + "y"
    if len(w) > 4 and re.search(r"(ss|sh|ch|x|z)es$", w): return w[:-2]
    if len(w) > 3 and w.endswith("s") and not w.endswith("ss"): return w[:-1]
    return w

def tokenize(label):
    s = label.lower()
    toks = [(lemma_en(w), "en") for w in re.findall(r"[a-z]+", s) if w not in STOP_EN and len(w) > 1]
    for seg in re.findall(r"[一-鿿]+", s):
        parts = jieba.lcut(seg) if jieba else [seg]
        toks += [(t, "zh") for t in parts if t.strip() and t not in STOP_ZH]
    return toks

def informativeness(recs):
    """資訊量：以 wordfreq 的 Zipf 頻率取反（8 − Zipf），加總受試者所有類別名稱的詞。
    原文 §3.5.2 只說明「依反向詞頻計算」（Xiao et al., 2020），此為一種可重現的操作化定義。"""
    if zipf_frequency is None: return {}
    out = {}
    for r in recs:
        out[r["pid"]] = sum(max(0.0, 8 - zipf_frequency(w, lang)) for c in r["categories"] for w, lang in tokenize(c["label"]))
    return out

def linguistic(recs_by_cond, out):
    rows, summary = [], []
    for d, (fc, sc) in PAIRS.items():
        cf = Counter(w for r in recs_by_cond[fc] for c in r["categories"] for w, _ in tokenize(c["label"]))
        cs_ = Counter(w for r in recs_by_cond[sc] for c in r["categories"] for w, _ in tokenize(c["label"]))
        Tf, Ts = sum(cf.values()), sum(cs_.values())
        if Tf == 0 or Ts == 0: continue
        vf, vs = set(cf), set(cs_)
        summary.append(dict(card_set=DNAME[d], words_total=Tf + Ts, jaccard=len(vf & vs) / len(vf | vs),
                            top_full=", ".join(w for w, _ in cf.most_common(5)), top_subset=", ".join(w for w, _ in cs_.most_common(5))))
        for w in vf | vs:
            a, b = cf.get(w, 0), cs_.get(w, 0)
            if a + b < 5: continue
            tab = np.array([[a, Tf - a], [b, Ts - b]])
            exp = stats.contingency.expected_freq(tab)
            if (exp < 5).any() or a == 0 or b == 0:
                chi2 = p = np.nan                     # 原文 Table 4 以「—」表示不符卡方假設
            else:
                chi2, p, _, _ = stats.chi2_contingency(tab, correction=False)
            rows.append(dict(card_set=DNAME[d], word=w, freq_full=a, freq_subset=b, chi2=chi2, p=p, N=Tf + Ts))
    t4 = pd.DataFrame(rows)
    if len(t4): t4 = t4.sort_values(["card_set", "p"], na_position="last")
    t4.to_csv(os.path.join(out, "table4_word_frequencies.csv"), index=False)
    pd.DataFrame(summary).to_csv(os.path.join(out, "linguistic_summary.csv"), index=False)
    return t4, pd.DataFrame(summary)

# ---------------------------------------------------------------- 主題分析（§3.5.3）
def export_labels(recs, sets, out):
    rows = []
    for r in recs:
        cs = sets[r["domain"]]
        for c in r["categories"]:
            rows.append(dict(cond=CNAME[r["condition"]], pid=r["pid"], cat_index=c["index"], label=c["label"],
                             n_cards=len(c["cards"]), cards=" | ".join(cs.labels[cs.idx[x]] for x in c["cards"]),
                             card_ids=" ".join(c["cards"]), standardized=""))
    pd.DataFrame(rows).sort_values(["cond", "label"]).to_csv(os.path.join(out, "labels_for_coding.csv"), index=False, encoding="utf-8-sig")

UNSTD = ["", "-", "UNSTANDARDIZED", "未標準化"]

def load_coding(coding_csv):
    df = pd.read_csv(coding_csv).fillna({"standardized": ""})
    df["standardized"] = df["standardized"].astype(str).str.strip()
    df["pid"] = df["pid"].astype(str)
    return df

def theme_stats(d):
    """一組類別（某組別或某子群）的主題統計：標準化類別數、式 4 一致度、原始類別數、未標準化類別數。"""
    unstd = d["standardized"].isin(UNSTD)
    s = d[~unstd]; rows = []
    for std, g in s.groupby("standardized"):
        N = g["pid"].nunique()
        P = Counter(cid for ids in g["card_ids"] for cid in str(ids).split())
        M = len(P)
        rows.append(dict(standardization=std, participants=N, cards=M, agreement=100 * sum(P.values()) / (M * N)))   # 式 4
    scores = [r["agreement"] for r in rows]
    return dict(raw_categories=len(d), standardizations=s["standardized"].nunique(),
                agreement_M=np.mean(scores) if scores else np.nan, unstandardized_categories=int(unstd.sum())), rows

def thematic(coding_csv, out):
    df = load_coding(coding_csv)
    t5, agr = [], []
    for cond in [CNAME[c] for c in CONDS]:
        d = df[df["cond"] == cond]
        if not len(d): continue
        st, rows = theme_stats(d)
        t5.append(dict(condition=cond, **st))
        agr += [dict(cond=cond, **r) for r in rows]
    t5 = pd.DataFrame(t5); agr = pd.DataFrame(agr)
    tests = []
    if len(agr) and agr["cond"].nunique() > 1:
        groups = [g["agreement"].values for _, g in agr.groupby("cond")]
        H, p = stats.kruskal(*groups)
        tests.append(dict(test="Kruskal–Wallis agreement across conditions", stat=f"H({len(groups)-1}, {len(agr)}) = {H:.2f}", p=p))
    for d, (fc, sc) in PAIRS.items():
        a, b = t5[t5.condition == CNAME[fc]], t5[t5.condition == CNAME[sc]]
        if len(a) and len(b):
            tab = np.array([[a.standardizations.iloc[0], a.raw_categories.iloc[0] - a.standardizations.iloc[0]],
                            [b.standardizations.iloc[0], b.raw_categories.iloc[0] - b.standardizations.iloc[0]]])
            chi2, p, _, _ = stats.chi2_contingency(tab, correction=False)
            tests.append(dict(test=f"{DNAME[d]}: standardization count full vs subset",
                              stat=f"χ²(1, {tab.sum()}) = {chi2:.2f}", p=p))
    t5.to_csv(os.path.join(out, "table5_thematic.csv"), index=False)
    agr.to_csv(os.path.join(out, "thematic_agreement_by_standardization.csv"), index=False)
    # Fig 4–5：每個標準化類別有幾位受試者使用（門檻 ≥ 4 人）
    freq = (df[~df["standardized"].isin(UNSTD)].groupby(["cond", "standardized"])["pid"].nunique().rename("participants").reset_index())
    freq.to_csv(os.path.join(out, "fig4_5_standardization_frequency.csv"), index=False)
    return t5, pd.DataFrame(tests), freq

# ---------------------------------------------------------------- 圖表（dataviz：單一色相連續色階、固定順序類別色）
SERIES = {"FE": "#257de0", "SE": "#f47230", "FB": "#00b894", "SB": "#f2a600"}
SEQ = ["#ffffff", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"]

def _plt():
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.colors import LinearSegmentedColormap
    plt.rcParams.update({"font.size": 9, "axes.edgecolor": "#999999", "axes.labelcolor": "#191919",
                         "xtick.color": "#666666", "ytick.color": "#666666", "axes.spines.top": False,
                         "axes.spines.right": False, "font.family": ["Noto Sans CJK TC", "DejaVu Sans"]})
    return plt, LinearSegmentedColormap.from_list("seq_blue", SEQ)

def fig_matrices(mats, sets, orders, out):
    plt, cmap = _plt()
    present = [c for c in CONDS if c in mats]
    nr = (len(present) + 1) // 2
    fig, axes = plt.subplots(nr, 2, figsize=(15, 6.8 * nr), gridspec_kw=dict(wspace=0.55, hspace=0.45), squeeze=False)
    for ax, c in zip(axes.flat, present + [None] * (2 * nr - len(present))):
        if c not in mats: ax.axis("off"); continue
        cs = sets[c[1]]; o = orders[c[1]]
        S = mats[c].copy(); np.fill_diagonal(S, 1)
        S = S[np.ix_(o, o)]
        im = ax.imshow(S, cmap=cmap, vmin=0, vmax=1, interpolation="nearest")
        ax.set_title(f"{CNAME[c]}（n = {len_by[c]}）", loc="left", fontsize=11, color="#191919")
        lab = [cs.labels[i] for i in o]
        ax.set_xticks(range(cs.M)); ax.set_yticks(range(cs.M))
        ax.set_xticklabels(lab, rotation=90, fontsize=5); ax.set_yticklabels(lab, fontsize=5)
        ax.tick_params(length=0)
    cb = fig.colorbar(im, ax=axes, shrink=0.5, pad=0.02); cb.set_label("相似度 S_ij（放在同一類的比例）")
    fig.suptitle("相似度矩陣（對應原文 Fig 3；卡片依全集組的階層集群順序排列）", x=0.02, ha="left", fontsize=12)
    fig.savefig(os.path.join(out, "fig3_similarity_matrices.png"), dpi=200, bbox_inches="tight"); plt.close(fig)

def fig_bootstrap(curves, title, fname, out):
    plt, _ = _plt()
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.2))
    for ax, (col, ylab) in zip(axes, [("r_mean", "Spearman r（與參考矩陣）"), ("ami_mean", "AMI（k-means 分群）")]):
        ends = []
        for key, df in curves.items():
            if col not in df or df[col].isna().all(): continue
            c = key.split("|")[0]
            ax.plot(df["n"], df[col], color=SERIES[c], lw=2, label=key.split("|")[-1])
            last = df.dropna(subset=[col]).iloc[-1]
            ends.append([last[col], last["n"], key.split("|")[-1].split(" vs ")[0]])
        ends.sort(key=lambda e: e[0])                       # 直接標籤：避免重疊（最小間距 0.05）
        for i in range(1, len(ends)):
            ends[i][0] = max(ends[i][0], ends[i - 1][0] + 0.05)
        xmax = max((e[1] for e in ends), default=1)
        for y, x_, name in ends:
            ax.annotate(name, (xmax, y), xytext=(6, 0), textcoords="offset points", fontsize=8, color="#191919", va="center")
        ax.set_xlim(right=xmax * 1.12)
        for thr in ([0.9, 0.95] if col == "r_mean" else [0.7, 0.8]):
            ax.axhline(thr, color="#cccccc", lw=1, zorder=0)
        ax.set_xlabel("受試者人數 n"); ax.set_ylabel(ylab); ax.grid(axis="y", color="#eeeeee")
        ax.set_ylim(0, 1.08)
    axes[0].legend(frameon=False, loc="lower right")
    fig.suptitle(title, x=0.02, ha="left", fontsize=11)
    fig.tight_layout(); fig.savefig(os.path.join(out, fname), dpi=200); plt.close(fig)

# ---------------------------------------------------------------- 主流程
len_by = {}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data", nargs="+"); ap.add_argument("--out", default="results")
    ap.add_argument("--coding"); ap.add_argument("--perm", type=int, default=9999)
    ap.add_argument("--kmax", type=int, default=10); ap.add_argument("--seed", type=int, default=2026)
    ap.add_argument("--no-bootstrap", action="store_true"); ap.add_argument("--keep-failed", action="store_true")
    ap.add_argument("--max-iter", type=int, default=200)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    rng = np.random.default_rng(a.seed)
    md = ["# Kuric et al. (2026) 複製實驗分析結果\n"]

    recs_all = load_records(a.data)
    n_fail = sum(not r.get("attention_pass", True) for r in recs_all)
    recs = recs_all if a.keep_failed else [r for r in recs_all if r.get("attention_pass", True)]
    by = {c: [r for r in recs if r["condition"] == c] for c in CONDS}
    for c in CONDS: len_by[c] = len(by[c])
    # 只分析有資料的卡片組（例如方案 B 只做網路購物時，banking 自動略過）
    for d in [d for d, (fc, sc) in PAIRS.items() if not by[fc] and not by[sc]]: PAIRS.pop(d)
    md.append(f"讀入 {len(recs_all)} 筆；注意力檢核未通過 {n_fail} 筆" + ("（保留）" if a.keep_failed else "（排除）") +
              f"；分析 {len(recs)} 筆：" + "、".join(f"{CNAME[c]} {len_by[c]}" for c in CONDS if len_by[c]) + "\n")
    if not a.keep_failed and n_fail:
        md.append(f"> 補人提醒：被排除者不計入各組人數，需補足到目標人數（原文每組 40 人，§3.1）。\n")

    sets = {"E": CardSet("E"), "B": CardSet("B")}
    info = informativeness(recs)
    df = participant_table(recs, info)
    df.to_csv(os.path.join(a.out, "participants.csv"), index=False)

    # ---- §3.1 樣本平衡
    md.append("\n## 1. 樣本平衡（原文 §3.1）\n\n| 變項 | 檢定 | p |\n|---|---|---|")
    for col in ["gender", "age", "education", "income"]:
        t = chi2_table(df, col, "cond"); md.append(f"| {col} | χ²({t['df']}, {t['n']}) = {t['chi2']:.2f} | {fmt_p(t['p'])} |")
    for d, (fc, sc) in PAIRS.items():
        t = chi2_table(df[df.domain == d], "domain_visit_freq", "cond")
        md.append(f"| {DNAME[d]} 網站造訪頻率 | χ²({t['df']}, {t['n']}) = {t['chi2']:.2f} | {fmt_p(t['p'])} |")

    # ---- §3.5 常態性
    sw = []
    for c in CONDS:
        for v in ["time_spent", "n_categories", "crt", *TRAITS]:
            x = df.loc[df.cond == c, v].dropna()
            if len(x) >= 3:
                W, p = stats.shapiro(x); sw.append(dict(cond=CNAME[c], variable=v, W=W, p=p))
    pd.DataFrame(sw).to_csv(os.path.join(a.out, "shapiro_wilk.csv"), index=False)
    md.append(f"\nShapiro–Wilk：{sum(r['p'] < .05 for r in sw)}/{len(sw)} 個（組別×變項）偏離常態 → 以 Mann–Whitney U 為主（原文 §3.5）。詳見 shapiro_wilk.csv\n")

    # ---- Table 3
    t3 = []
    md.append("\n## 2. Table 3：描述與推論統計（原文 §4、Table 3）\n\n| 測量 | 組別 | 集中 | 離散 | 檢定 |\n|---|---|---|---|---|")
    measures = [("time_spent", "分類時間 (s)", "median"), ("n_categories", "類別數", "median"),
                ("perceived_count", "知覺卡片數量", "mean"), ("perceived_time", "知覺花費時間", "mean"),
                ("label_clarity", "標籤清晰度", "mean"), ("difficulty", "難易度", "mean"), ("focus", "專注", "mean")]
    for v, name, kind in measures:
        for d, (fc, sc) in PAIRS.items():
            x, y = df.loc[df.cond == fc, v], df.loc[df.cond == sc, v]
            t = mwu(x, y)
            for c, z in [(fc, x), (sc, y)]:
                if kind == "median":
                    cen, disp = z.median(), f"{z.quantile(.25):.2f}–{z.quantile(.75):.2f}"
                else:
                    cen, disp = z.mean(), f"SD {z.std():.2f}"
                t3.append(dict(measure=name, condition=CNAME[c], center=cen, spread=disp, **{k: t[k] for k in ["U", "z", "p", "r"]}))
            test = f"U({t['n']}) = {t['U']:.1f}, z = {t['z']:.2f}, {pstr(t['p'])}, r = {t['r']:.2f}"
            md.append(f"| {name} | {CNAME[fc]} | {df.loc[df.cond==fc, v].agg(kind):.2f} | {t3[-2]['spread']} | {test} |")
            md.append(f"|  | {CNAME[sc]} | {df.loc[df.cond==sc, v].agg(kind):.2f} | {t3[-1]['spread']} |  |")
    pd.DataFrame(t3).to_csv(os.path.join(a.out, "table3_descriptives.csv"), index=False)

    # ---- 人格與 CRT 分布（Fig 2）
    md.append("\n## 3. 人格與 CRT 分布：全集 vs 子集（原文 §4、Fig 2）\n\n| 變項 | 檢定 | p |\n|---|---|---|")
    for t_ in TRAITS:
        r_ = mwu(df.loc[df.set == "full", t_], df.loc[df.set == "subset", t_])
        md.append(f"| {TRAITS[t_]} | U({r_['n']}) = {r_['U']:.1f} | {fmt_p(r_['p'])} |")
    t = chi2_table(df, "crt", "set"); md.append(f"| Cognitive Reflection | χ²({t['df']}, {t['n']}) = {t['chi2']:.2f} | {fmt_p(t['p'])} |")
    ct = pd.crosstab(df["set"].map({"full": "全集", "subset": "子集"}), df["crt"]).reindex(columns=[0, 1, 2, 3], fill_value=0)
    md.append("\nCRT 分數分布（答對題數 0–3，對應原文 Fig 2f；以卡方檢定比較，df = 3）：\n")
    md.append("| | 0 | 1 | 2 | 3 |\n|---|---|---|---|---|")
    for idx, r in ct.iterrows(): md.append(f"| {idx} | " + " | ".join(str(int(x)) for x in r.values) + " |")

    # ---- RQ1：相似度矩陣、Mantel、k-means AMI
    arrays, mats, labs, ks = {}, {}, {}, {}
    for c in CONDS:
        if len(by[c]) < 2: continue
        arrays[c] = pair_arrays(by[c], sets[c[1]])
        mats[c] = sim_from(*arrays[c])
        labs[c], ks[c] = kmeans_labels(mats[c], a.kmax, a.seed)
        pd.DataFrame(np.round(mats[c], 4), index=sets[c[1]].labels, columns=sets[c[1]].labels).to_csv(
            os.path.join(a.out, f"similarity_{CNAME[c]}.csv"))
    md.append("\n## 4. RQ1：全集 vs 子集（原文 §4.1）\n\n| 卡片組 | Mantel r（Spearman） | p | k（全集/子集） | AMI |\n|---|---|---|---|---|")
    rq1 = []
    for d, (fc, sc) in PAIRS.items():
        if fc in mats and sc in mats:
            r_, p_ = mantel(mats[fc], mats[sc], a.perm, rng)
            ami = adjusted_mutual_info_score(labs[fc], labs[sc])
            rq1.append(dict(card_set=DNAME[d], mantel_r=r_, p=p_, k_full=ks[fc], k_subset=ks[sc], AMI=ami))
            md.append(f"| {DNAME[d]} | {r_:.2f} | {fmt_p(p_)}（{a.perm} 次排列） | {ks[fc]} / {ks[sc]} | {ami:.2f} |")
    pd.DataFrame(rq1).to_csv(os.path.join(a.out, "rq1_mantel_ami.csv"), index=False)
    md.append("\n原文結果（每組 40 人）：e-commerce r = .93、AMI = .71；banking r = .78、AMI = .49。\n")
    for c in mats:
        cs = sets[c[1]]
        pd.DataFrame({"card": cs.labels, "cluster": labs[c]}).sort_values("cluster").to_csv(
            os.path.join(a.out, f"kmeans_{CNAME[c]}.csv"), index=False)
    # 圖：依全集組的平均連結階層集群排序
    from scipy.cluster.hierarchy import linkage, leaves_list
    from scipy.spatial.distance import squareform
    orders = {}
    for d, (fc, sc) in PAIRS.items():
        ref = mats.get(fc, mats.get(sc))
        if ref is None: continue
        D = 1 - kmeans_features(ref); np.fill_diagonal(D, 0)
        orders[d] = leaves_list(linkage(squareform(D, checks=False), "average"))
    if mats:
        fig_matrices(mats, sets, orders, a.out)

    # ---- 語言分析（Table 4）
    t4, ling = linguistic(by, a.out)
    md.append("\n## 5. 語言分析（原文 §3.5.2、§4.1、Table 4）\n")
    for _, r in ling.iterrows():
        md.append(f"- {r.card_set}：共 {r.words_total} 個詞；Jaccard = {r.jaccard:.2f}；全集前五：{r.top_full}；子集前五：{r.top_subset}")
    if len(t4):
        sig = t4[t4.p < .1]
        md.append("\n| 卡片組 | 詞 | 全集頻率 | 子集頻率 | χ² | p |\n|---|---|---|---|---|---|")
        for _, r in sig.iterrows():
            md.append(f"| {r.card_set} | {r.word} | {r.freq_full} | {r.freq_subset} | χ²(1, {r.N}) = {r.chi2:.2f} | {fmt_p(r.p)} |")
    if info:
        md.append("\n資訊量（informativeness）全集 vs 子集：")
        for d, (fc, sc) in PAIRS.items():
            r_ = mwu(df.loc[df.cond == fc, "informativeness"], df.loc[df.cond == sc, "informativeness"])
            md.append(f"- {DNAME[d]}：U = {r_['U']:.1f}, z = {r_['z']:.2f}, {pstr(r_['p'])}")
    else:
        md.append("\n（未安裝 wordfreq，略過資訊量。pip install wordfreq）")

    # ---- 主題分析（Table 5）
    export_labels(recs, sets, a.out)
    md.append("\n## 6. 主題分析（原文 §3.5.3、Table 5、Fig 4–5）\n")
    if a.coding:
        t5, tt, _ = thematic(a.coding, a.out)
        md.append("| 組別 | 原始類別數 | 標準化類別數 | 一致度 M (%) | 未標準化類別數 |\n|---|---|---|---|---|")
        for _, r in t5.iterrows():
            md.append(f"| {r.condition} | {r.raw_categories} | {r.standardizations} | {r.agreement_M:.2f} | {r.unstandardized_categories} |")
        for _, r in tt.iterrows(): md.append(f"\n- {r.test}：{r.stat}, {pstr(r.p)}")
    else:
        md.append("已輸出 labels_for_coding.csv。請兩位研究者在 standardized 欄填入標準化主題名稱（無法歸類者填 -），"
                  "討論解決分歧後，以 --coding 參數重跑即可得到 Table 5。")

    # ---- RQ2：自助法
    if not a.no_bootstrap and mats:
        md.append("\n## 7. RQ2：樣本數（原文 §4.2、Fig 6–7、Table 6）\n")
        within = {}
        for c in mats:
            N = arrays[c][0].shape[0]
            within[c] = bootstrap_curve(*arrays[c], mats[c], labs[c], range(2, N + 1), rng, a.kmax, a.seed, max_iter=a.max_iter)
            within[c].to_csv(os.path.join(a.out, f"bootstrap_within_{CNAME[c]}.csv"), index=False)
            print("bootstrap within", CNAME[c], "done", flush=True)
        md.append("| 組別 | r ≥ .90 | r ≥ .95 | AMI ≥ .70 | AMI ≥ .80 |\n|---|---|---|---|---|")
        t6 = []
        for c in within:
            cells = [first_n(within[c], col, thr) for col, thr in [("r_mean", .9), ("r_mean", .95), ("ami_mean", .7), ("ami_mean", .8)]]
            t6.append(dict(condition=CNAME[c], **{k: v[0] for k, v in zip(["r90", "r95", "ami70", "ami80"], cells)}))
            md.append(f"| {CNAME[c]} | " + " | ".join(f"{n_} ({v:.2f})" if n_ else "未達到" for n_, v in cells) + " |")
        pd.DataFrame(t6).to_csv(os.path.join(a.out, "table6_sample_size.csv"), index=False)
        md.append("\n原文 Table 6：Full-E 5/8/4/11、Subset-E 15/22/14/23、Full-B 14/22/20/35、Subset-B 25/31/30/37。"
                  f"本研究每組 {min(v for v in len_by.values() if v)}–{max(len_by.values())} 人，n 只能算到組內人數；"
                  "「未達到」代表在現有人數內沒有達到門檻，需以迴歸外推或說明為限制。\n")
        fig_bootstrap({f"{c}|{CNAME[c]}": within[c] for c in within}, "組內自助法（對應原文 Fig 6）", "fig6_bootstrap_within.png", a.out)

        between = {}
        for d, (fc, sc) in PAIRS.items():
            if fc in mats and sc in mats:
                N = arrays[sc][0].shape[0]
                between[sc] = bootstrap_curve(*arrays[sc], mats[fc], labs[fc], range(2, N + 1), rng, a.kmax, a.seed, max_iter=a.max_iter)
                between[sc].to_csv(os.path.join(a.out, f"bootstrap_between_{CNAME[sc]}_vs_{CNAME[fc]}.csv"), index=False)
                print("bootstrap between", CNAME[sc], "done", flush=True)
        if between:
            fig_bootstrap({f"{c}|{CNAME[c]} vs {CNAME['F' + c[1]]}": between[c] for c in between},
                          "組間自助法：子集重抽樣 vs 完整全集（對應原文 Fig 7）", "fig7_bootstrap_between.png", a.out)
            md.append("組間自助法（子集重抽樣 vs 完整全集，原文 Fig 7）與迴歸外推（原文 §4.2 用 n > 10 的點）：\n")
            for sc, cur in between.items():
                for thr in [.6, .7, .8, .9]:
                    n_, v = first_n(cur, "r_mean", thr)
                    if n_: md.append(f"- {CNAME[sc]}：r ≥ {thr:.2f} 需 {n_} 人（r = {v:.2f}）")
                # 原文只用 n > 10 的點（§4.2）；每組人數太少時改用 n ≥ 3 的所有點並註明
                cut = 10 if cur.n.max() >= 16 else 2
                use = cur[cur.n > cut]
                if len(use) < 4:
                    md.append(f"- {CNAME[sc]}：可用點數不足，略過迴歸外推"); continue
                if cut != 10:
                    md.append(f"- {CNAME[sc]}：人數不足 16，迴歸改用 n ≥ 3 的點（原文用 n > 10），外推結果僅供參考")
                fit = fit_models(use["n"], use["r_mean"], 0.90)
                fit.to_csv(os.path.join(a.out, f"regression_{CNAME[sc]}.csv"), index=False)
                b = fit.iloc[0]
                md.append(f"- {CNAME[sc]} 最佳迴歸模型：{b.model}（R² = {b.R2:.3f}），推估達 r ≥ .90 需 "
                          + (f"{int(b.n_for_target)} 人" if pd.notna(b.n_for_target) else "（模型漸近值未達 .90）"))
                w = fit[fit.model == "Weibull"].iloc[0]
                md.append(f"- {CNAME[sc]} Weibull（原文採用的模型）：R² = {w.R2:.3f}，推估達 r ≥ .90 需 "
                          + (f"{int(w.n_for_target)} 人" if pd.notna(w.n_for_target) else "（模型漸近值未達 .90）"))
            md.append("\n原文：Subset-E r ≥ .80 需 11 人、≥ .90 需 24 人；Subset-B r ≥ .60 需 15 人、≥ .70 需 23 人；Weibull R² = .993，推估 r ≥ .90 需 82 人。\n")

    md.append(f"\n式 (5) 樣本數公式（原文 §5.1）：50 張中抽 30 張 → N = {eq5(50, 30):.1f}；全集 → N = {eq5(50, 50):.1f}\n")

    # ---- RQ3 / RQ4：高低三分位
    md.append("\n## 8. RQ3–RQ4：人格與認知反思（原文 §4.3–4.4、Table 7、Table 8、Table B1–B2）\n")
    t7, t8, b1 = [], [], []
    meas = ["time_spent", "n_categories", "perceived_time", "perceived_count", "label_clarity", "difficulty", "focus"] + (["informativeness"] if info else [])
    groups = {}
    for c in mats:
        dc = df[df.cond == c].reset_index(drop=True)
        rec_c = {r["pid"]: r for r in by[c]}
        cs = sets[c[1]]
        def S_of(pids):
            P, Sh = pair_arrays([rec_c[p] for p in pids], cs); return sim_from(P, Sh)
        row = dict(condition=CNAME[c])
        for v in list(TRAITS) + ["crt"]:
            lo, hi = terciles(dc, v, a.seed)
            groups[(c, v)] = (lo, hi)
            if len(lo) >= 2 and len(hi) >= 2:
                row[v] = spearman_nan(upper(S_of(lo.pid)), upper(S_of(hi.pid)))
                for m_ in meas:
                    t = mwu(lo[m_], hi[m_])
                    t8.append(dict(condition=CNAME[c], trait=TRAITS.get(v, "Cognitive Reflection"), measure=m_,
                                   low_M=lo[m_].mean(), low_SD=lo[m_].std(),
                                   high_M=hi[m_].mean(), high_SD=hi[m_].std(), **t))
        k3 = len(dc) // 3
        perm = []
        for _ in range(20):                                   # 20 次隨機分組基準（原文 §3.5）
            p_ = rng.permutation(dc.pid.values)
            perm.append(spearman_nan(upper(S_of(p_[:k3])), upper(S_of(p_[-k3:]))))
        row["chance_M"], row["chance_SD"] = np.nanmean(perm), np.nanstd(perm)
        t7.append(row)
    t7 = pd.DataFrame(t7); t8 = pd.DataFrame(t8)
    t7.to_csv(os.path.join(a.out, "table7_high_low_correlations.csv"), index=False)
    t8.to_csv(os.path.join(a.out, "table8_high_low_tests_all.csv"), index=False)
    if len(t7):
        md.append("Table 7：高、低分組相似度矩陣的相關，與 20 次隨機分組基準比較\n")
        md.append("| 組別 | Big Five（範圍） | CRT | 隨機基準 M (SD) |\n|---|---|---|---|")
        for _, r in t7.iterrows():
            bf = [r[t_] for t_ in TRAITS if t_ in r and not pd.isna(r[t_])]
            md.append(f"| {r.condition} | {min(bf):.2f}–{max(bf):.2f} | {r.get('crt', np.nan):.2f} | {r.chance_M:.2f} ({r.chance_SD:.2f}) |")
    if len(t8):
        sig = t8[t8.p < .05]
        md.append(f"\nTable 8：高低分組有顯著差異者（p < .05，共 {len(sig)} 項；完整結果見 table8_high_low_tests_all.csv）\n")
        md.append("| 組別 | 特質 | 測量 | 低分組 M (SD) | 高分組 M (SD) | 檢定 |\n|---|---|---|---|---|---|")
        for _, r in sig.iterrows():
            md.append(f"| {r.condition} | {r.trait} | {r.measure} | {r.low_M:.2f} ({r.low_SD:.2f}) | {r.high_M:.2f} ({r.high_SD:.2f}) | "
                      f"U = {r.U:.1f}, z = {r.z:.2f}, {pstr(r.p)}, r = {r.r:.2f} |")
    # Table B1：同一高／低分組內，全集 vs 子集
    for d, (fc, sc) in PAIRS.items():
        for v in list(TRAITS) + ["crt"]:
            if (fc, v) not in groups or (sc, v) not in groups: continue
            for side, i in [("low", 0), ("high", 1)]:
                gf, gs = groups[(fc, v)][i], groups[(sc, v)][i]
                for m_ in meas:
                    t = mwu(gf[m_], gs[m_])
                    b1.append(dict(card_set=DNAME[d], trait=TRAITS.get(v, "Cognitive Reflection"), score=side, measure=m_,
                                   full_M=gf[m_].mean(), subset_M=gs[m_].mean(), **t))
    b1 = pd.DataFrame(b1); b1.to_csv(os.path.join(a.out, "tableB1_full_vs_subset_within_groups.csv"), index=False)
    if len(b1):
        md.append(f"\nTable B1：同一高／低分組內全集 vs 子集，p < .05 共 {int((b1.p < .05).sum())} 項（見 tableB1_full_vs_subset_within_groups.csv）")
    # Table B2：高／低分子群各自的主題分析（需先完成人工編碼；原文 Appendix B 只列標準化類別數差 > 6 者）
    if a.coding and groups:
        cod = load_coding(a.coding); b2 = []
        for (c, v), (lo, hi) in groups.items():
            dcod = cod[cod["cond"] == CNAME[c]]
            st = {side: theme_stats(dcod[dcod["pid"].isin(g.pid.astype(str))])[0] for side, g in [("Low", lo), ("High", hi)]}
            diff = abs(st["High"]["standardizations"] - st["Low"]["standardizations"])
            for side in ["Low", "High"]:
                b2.append(dict(trait=TRAITS.get(v, "Cognitive Reflection"), condition=CNAME[c], group=side,
                               std_diff=diff, **st[side]))
        b2 = pd.DataFrame(b2); b2.to_csv(os.path.join(a.out, "tableB2_subgroup_themes_all.csv"), index=False)
        big = b2[b2.std_diff > 6]
        md.append(f"\nTable B2：子群主題分析，標準化類別數高低差 > 6 者共 {len(big)//2} 組（全部見 tableB2_subgroup_themes_all.csv）\n")
        if len(big):
            md.append("| 特質 | 組別 | 子群 | 標準化類別數 | 一致度 M | 原始類別數 | 未標準化類別數 |\n|---|---|---|---|---|---|---|")
            for _, r in big.iterrows():
                md.append(f"| {r.trait} | {r.condition} | {r.group} | {r.standardizations} | {r.agreement_M:.2f} | {r.raw_categories} | {r.unstandardized_categories} |")

    open(os.path.join(a.out, "summary.md"), "w", encoding="utf-8").write("\n".join(md) + "\n")
    print("\n".join(md))

if __name__ == "__main__":
    main()
