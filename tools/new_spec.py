#!/usr/bin/env python3
"""從一份已完成角色的設定檔，做出新角色的 specs/<新 slug>.json：舊角色量出來的數字拿掉，舊角色的句子換成 TO BE WRITTEN。

用法（從 forge 工作區跑）：
  $PY -I tools/new_spec.py <舊 slug> <新 slug>                                        # 有來源圖的角色
  $PY -I tools/new_spec.py <舊 slug> <新 slug> --no-picture --key green|magenta|blue   # 沒有來源圖的角色（不附圖）

TO BE WRITTEN 會放在：subject、prompt（weapon、keep 也是）、每個姿勢的 motion、影片的 request.extra。
還有 TO BE WRITTEN 的時候，`character.py requests` 會停下來說是哪幾欄；`character.py check` 也會列。句子怎麼寫，看舊的那份和 references/02 的 2.6。
master.words 留著舊的句子當樣板，要自己改。目標檔已經存在就停，不覆蓋。
"""
import argparse
import json
import re
from pathlib import Path

F = Path(__file__).resolve().parent.parent
TODO = "TO BE WRITTEN"
MEASURED = ("take", "note", "request", "design", "given", "round", "image", "read", "readColors", "emitter", "tip", "trim", "still", "out", "run")
CHOICES = {"pronoun", "facing", "background"}          # one word from a list, not a sentence
FEET = {"stay", "free"}


def blank(value, key: str = ""):
    if isinstance(value, dict):
        return {k: blank(v, k) for k, v in value.items()}
    if isinstance(value, list):
        return [TODO] if value else []
    if value is None or key in CHOICES or (key == "feet" and value in FEET):
        return value
    return TODO


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("old")
    ap.add_argument("new")
    ap.add_argument("--no-picture", action="store_true")
    ap.add_argument("--key", choices=("green", "magenta", "blue"))
    ap.add_argument("--root", type=Path, default=F, help="write into another workspace (for a trial)")
    o = ap.parse_args()
    if not re.fullmatch(r"[a-z][a-z0-9_]*", o.new):
        raise SystemExit("the new slug: small letters, digits and _")
    if o.no_picture and not o.key:
        raise SystemExit("--no-picture needs --key: there is no old picture to measure the colour on")
    out = o.root / f"specs/{o.new}.json"
    if out.exists():
        raise SystemExit(f"{out} exists already: nothing written")
    source = (F / f"specs/{o.old}.json").read_text(encoding="utf-8")
    d = json.loads(re.sub(rf"(?<![A-Za-z0-9_]){o.old}(?![A-Za-z0-9_])", o.new, source))
    if missing := [k for k in ("design", "master", "prompt") if not isinstance(d.get(k), dict)]:
        raise SystemExit(f"specs/{o.old}.json is one of the oldest, it has no {', '.join(missing)}: take another one (the table in references/02, 2.2)")
    for k in ("notes", "actions", "lineup", "game"):
        d.pop(k, None)
    d["poses"] = {n: p for n, p in d["poses"].items() if "motion" in p}
    d["clips"] = {n: c for n, c in d.get("clips", {}).items() if "request" in c}
    for b in [d["design"], d["master"], *d["poses"].values()]:
        for k in MEASURED:
            b.pop(k, None)
    for c in d["clips"].values():
        for k in ("note", "frames", "job", "fix"):
            c.pop(k, None)
        if "extra" in c["request"]:
            c["request"]["extra"] = TODO
    d["subject"], d["prompt"] = TODO, blank(d["prompt"])
    for p in d["poses"].values():
        p["motion"] = TODO
        if p.get("feet", "stay") not in FEET:
            p["feet"] = TODO
    d["promptLog"] = f"requests/{o.new}-index-pending.json"
    d["design"].setdefault("spec", f"art/specs/{o.new}.json")
    if o.no_picture:
        d["design"], d["notes"] = {"spec": f"art/specs/{o.new}.json"}, ["造型候選與選擇："]
    if o.key:
        d["key"] = o.key
    out.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{out}\n姿勢 {'、'.join(d['poses']) or '無'}；影片 {'、'.join(d['clips']) or '無'}；底色 {d.get('key', '還沒寫')}；設定稿 {d['design']}")
    print("接著改 master（height、beside、line、words 還是舊角色的），再寫其他 TO BE WRITTEN 的欄位")


if __name__ == "__main__":
    main()
