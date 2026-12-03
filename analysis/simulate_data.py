#!/usr/bin/env python3
"""
產生「模擬受試者」資料（與 index.html 輸出的 JSON 格式完全相同），用來在正式施測前測試分析流程。
※ 模擬資料只用於驗證程式，不可當作研究結果。

用法：python simulate_data.py --n 10 --out sim_data   （本研究每組 10 人）
"""
import argparse, json, os, random
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
CARDS = json.load(open(os.path.join(HERE, "cards.json"), encoding="utf-8"))

LATENT = {
 "E": {
  "Kitchen": ["Coffee makers","Cookers","Deep fryers","Dishwashers","Electric kettles","Freezers","Fridges","Hobs","Juicers","Kitchen scales","Microwave ovens","Ovens","Stand mixers"],
  "Home appliances": ["Air conditioners","Air purifiers","Fans","Irons","Radiators","Vacuum cleaners","Washing machines"],
  "Computers": ["Computer mice","Desktop computers","Graphic cards","Keyboards","Laptops","Monitors","Printers","Processors","Scanners"],
  "Phones & tablets": ["Chargers","E-readers","Phone cases","Smart watches","Smartphones","Tablets"],
  "Audio & TV": ["Headphones","Microphones","Musical instruments","Radios","Speakers","Televisions"],
  "Gaming & gadgets": ["Cameras","Drones","Gaming consoles","PC games","VR headsets"],
  "Personal care": ["Electric toothbrushes","Hair dryers","Shavers","Trimmers"]},
 "B": {
  "Accounts": ["Account statements","Current accounts","Debit cards","Student account","Mobile banking app","Cardless cash withdrawal","Trustee banking"],
  "Payments": ["Cheque payments","Google/apple pay","International payments","Online purchases","Balance transfer"],
  "Savings": ["Daily savings","Fixed deposit","Fixed term savings","Isa accounts","Savings options","Interest rates"],
  "Borrowing": ["Fixed-rate credit card","Mortgage calculator","Mortgage rates","Other borrowing options","Overdraft protection","Personal loan calculator","Remortgage options","Student loan repayment","Credit score"],
  "Investments & pensions": ["Bonds","Fund performance","International trading","Investment accounts","Personal pension","Retirement planning calculator","Self-invested personal pension (SIPP)","Stock trading and shares"],
  "Insurance": ["Car insurance renewal","Claims","Insurance coverage calculator","Life insurance coverage","Travel insurance"],
  "Help & security": ["Bereavement support","Budgeting tools and resources","Data and privacy control","Debt management services","Digital confidence","Financial assistance","Financial education webinars","Fraud alerts and monitoring","Personalized financial advice","Rewards programme"]}
}
SUPER = {
 "E": {"Home": ["Kitchen", "Home appliances", "Personal care"], "Electronics": ["Computers", "Phones & tablets", "Audio & TV", "Gaming & gadgets"]},
 "B": {"Everyday": ["Accounts", "Payments", "Help & security"], "Money": ["Savings", "Investments & pensions"], "Credit & cover": ["Borrowing", "Insurance"]},
}
SUPER_NAMES = {"Home": ["居家家電", "家電用品", "生活家電"], "Electronics": ["3C 產品", "電子產品", "科技產品"],
 "Everyday": ["日常銀行業務", "帳戶與服務", "一般服務"], "Money": ["儲蓄與投資", "理財", "資產管理"], "Credit & cover": ["貸款與保險", "借貸保障", "信用與保險"]}
NAMES = {
 "Kitchen": ["廚房家電", "廚房用品", "烹飪", "廚具"], "Home appliances": ["居家家電", "生活家電", "家電", "空調與清潔"],
 "Computers": ["電腦周邊", "電腦", "電腦設備", "電腦與配件"], "Phones & tablets": ["手機平板", "行動裝置", "手機與配件", "隨身裝置"],
 "Audio & TV": ["影音", "影音娛樂", "音響設備", "視聽設備"], "Gaming & gadgets": ["遊戲娛樂", "電玩", "科技玩具", "休閒娛樂"],
 "Personal care": ["個人護理", "美容家電", "個人用品", "生活保健"],
 "Accounts": ["帳戶", "帳戶管理", "存款帳戶", "銀行帳戶"], "Payments": ["付款", "轉帳付款", "支付", "付款與轉帳"],
 "Savings": ["儲蓄", "存款", "儲蓄方案", "定存"], "Borrowing": ["貸款", "借款", "信用貸款", "房貸與信貸"],
 "Investments & pensions": ["投資理財", "投資", "退休規劃", "理財投資"], "Insurance": ["保險", "保險服務", "保障", "保險理賠"],
 "Help & security": ["客戶服務", "協助與支援", "安全與服務", "其他服務"],
}

def simulate(cond, k, rng, t0):
    domain, full = cond[1], cond[0] == "F"
    ids = [c["id"] for c in CARDS[domain]["cards"]]; lab = {c["id"]: c["label"] for c in CARDS[domain]["cards"]}
    en = {c["id"]: c["en"] for c in CARDS[domain]["cards"]}
    shown = ids[:] if full else rng.sample(ids, 30)
    by_label = {card: cat for cat, cards in LATENT[domain].items() for card in cards}
    latent = {i: by_label[en[i]] for i in ids}
    assert len(by_label) == 50
    cats = list(LATENT[domain])
    crt = rng.choices([0, 1, 2, 3], [.25, .3, .25, .2])[0]
    noise = (0.12 if domain == "E" else 0.28) * (1.3 - 0.2 * crt) * (1.2 if not full else 1.0)
    # 階層結構：每個人的分類粒度不同（粗／中／細），雜訊多落在同一大類內 → 產生有層次的相似度
    sup = SUPER[domain]; sup_of = {c: g for g, cs in sup.items() for c in cs}
    u = rng.random()
    if u < 0.3:   merge = {c: g for g, cs in sup.items() for c in cs}                     # 粗：只分大類
    elif u < 0.7:
        merge = {}
        for g, cs in sup.items():
            if len(cs) > 1 and rng.random() < 0.6:
                a, b = rng.sample(cs, 2); merge[b] = a
    else:         merge = {}                                                               # 細
    groups = {}
    for c in shown:
        g = latent[c]
        if rng.random() < noise:
            g = rng.choice(sup[sup_of[g]]) if rng.random() < 0.7 else rng.choice(cats)
        g = merge.get(g, g)
        groups.setdefault(g, []).append(c)
    categories = [{"index": i + 1, "label": rng.choice(NAMES.get(g) or SUPER_NAMES[g]), "cards": cs, "card_labels": [lab[x] for x in cs]}
                  for i, (g, cs) in enumerate(groups.items())]
    resp = [rng.randint(1, 5) for _ in range(15)]
    key = [("E",1),("A",0),("C",1),("N",0),("O",0),("E",0),("A",1),("C",1),("N",0),("O",1),("E",0),("A",0),("C",0),("N",1),("O",0)]
    items = [{"n": i + 1, "trait": t, "reverse": bool(r), "response": resp[i]} for i, (t, r) in enumerate(key)]
    scores = {t: sum((6 - it["response"]) if it["reverse"] else it["response"] for it in items if it["trait"] == t) / 3 for t in "EACNO"}
    base = (700 if domain == "B" else 600) * (len(shown) / 50) ** 0.7
    time_spent = round(max(120, rng.gauss(base, base * 0.35)), 1)
    att = rng.random() > 0.05
    start = t0 + timedelta(minutes=37 * k)
    return {
        "schema": "kuric2026-rep/v1", "study_id": "SIMULATED", "pid": f"SIM-{cond}-{k:03d}",
        "condition": cond, "condition_name": {"FE":"Full-E","SE":"Subset-E","FB":"Full-B","SB":"Subset-B"}[cond],
        "domain": domain, "set": "full" if full else "subset", "n_cards_shown": len(shown),
        "shown_cards": shown, "presentation_order": rng.sample(shown, len(shown)),
        "categories": categories, "n_categories": len(categories), "time_spent_s": time_spent,
        "timestamps": {"created": start.isoformat(), "sort_start": start.isoformat(),
                       "sort_end": (start + timedelta(seconds=time_spent)).isoformat(), "submitted": start.isoformat()},
        "demographics": {"gender": rng.choice(["male", "female"]), "age": rng.choice(["18-24", "25-34", "35-44", "45+"]),
                         "education": rng.choice(["secondary", "bachelor", "graduate"]),
                         "income": rng.choice(["none", "<30k", "30-50k", "50-80k", ">80k"]),
                         "domain_visit_freq": rng.choice(["rarely", "monthly", "weekly"])},
        "crt": [{"item": f"crt{i+1}", "correct": i < crt} for i in range(3)], "crt_score": crt,
        "feedback": {"label_clarity": rng.randint(2, 5), "difficulty": rng.randint(1, 5) if full else rng.randint(2, 5),
                     "focus": rng.randint(2, 5), "time_spent": rng.randint(2, 4), "number_of_cards": rng.randint(2, 4) if full else rng.randint(2, 5),
                     "open": ""},
        "bfi2xs": {"items": items, "scores": scores, "item_text_filled": True},
        "attention": {"pre": att, "post": True}, "attention_pass": att,
    }

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--n", type=int, default=10); ap.add_argument("--out", default="sim_data")
    ap.add_argument("--seed", type=int, default=7); a = ap.parse_args()
    rng = random.Random(a.seed); os.makedirs(a.out, exist_ok=True)
    t0 = datetime(2026, 12, 1, tzinfo=timezone.utc)
    for cond in ["FE", "SE", "FB", "SB"]:
        for k in range(1, a.n + 1):
            r = simulate(cond, k, rng, t0)
            json.dump(r, open(os.path.join(a.out, f"{r['pid']}.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print(f"wrote {4 * a.n} simulated records to {a.out}/")
