"""（選用）修改 analysis/cards.json 的卡片後，執行 python build.py 重新產生 cards.js。其他設定請直接改 config.js。"""
import json, pathlib
root = pathlib.Path(__file__).parent
cards = json.loads((root/"analysis/cards.json").read_text(encoding="utf-8"))
(root/"cards.js").write_text("/* 卡片內容（由 analysis/cards.json 產生：python build.py）。label＝中文卡片，en＝原文 Appendix A。 */\nwindow.CARDSETS = "
                             + json.dumps(cards, ensure_ascii=False, indent=1) + ";\n", encoding="utf-8")
print("cards.js written")
