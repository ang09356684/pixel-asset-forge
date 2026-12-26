#!/usr/bin/env python3
"""One character from one spec file: everything that is typed by hand today, as a few commands.

    PY=.venv/bin/python
    cd <this repository>
    $PY tools/character.py check    <slug>                  # read specs/<slug>.json, say what is missing
    $PY tools/character.py requests <slug> [names ...]      # BEFORE Flow: ask-pose references, video jobs, single-line
                                                            #   prompts, unique upload names, pending prompt-log entries
    $PY tools/character.py intake   <slug> [--dry-run]      # AFTER Flow: the new files in ~/Downloads -> art/inbox, clips
                                                            #   (each picture is matched to its request by its content)
    $PY tools/character.py build    <slug> [stage ...]      # read the poses back, compose, recolour, package, lineup,
                                                            #   collect, report (numbers and the import command)
    $PY tools/character.py report   <slug>                  # only the numbers and the import command again
    $PY tools/character.py log      <slug>                  # fill the prompt-log entries (points, result) from the spec
    $PY tools/character.py rebuild  <slug>                  # proof: build again in experiments/rebuild/<slug>/ and
                                                            #   compare every file with the shipped one, byte by byte

This file only CALLS the existing tools (pixel_look.py, pixel_motion.py, tools/*.py) with the arguments the spec
gives; it holds no drawing algorithm of its own. The commands it runs are printed (`build --dry-run` prints them
without running), so a step can always be repeated by hand.

Stages of `build` (default: all, in this order): design, master, poses, clips, every action of the spec (idle, walk,
attack, hurt ...), lineup, collect, report. Name stages to run only those (`build goblin attack`, `build goblin
clip:recover attack`, `build goblin pose:hurt hurt --force`). A step whose output exists already is kept; `--force` moves the outputs of the NAMED stages to
rejected/_replaced/<slug>/<time>/ and makes them again (nothing is deleted).

`--root DIR` runs everything inside another folder (the rebuild sandbox): inputs are symlinks into the real
workspace, outputs are real files there, and the paths the tools record stay the same relative paths.

The spec (specs/<slug>.json) is described in specs/README.md.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

FORGE_ROOT = Path(__file__).resolve().parent.parent
TOOLS = FORGE_ROOT / "tools"
SKILLS = Path(os.environ.get("FORGE_SKILLS", Path(__file__).resolve().parent.parent / "vendor/agent-sprite-forge/skills"))
PL = SKILLS / "generate2dsprite" / "scripts" / "pixel_look.py"
PM = SKILLS / "video2dsprite" / "scripts" / "pixel_motion.py"
MASTER_STILL = SKILLS / "generate2dsprite" / "scripts" / "master_still.py"
KEY_PLAN = SKILLS / "video2dsprite" / "scripts" / "video2dsprite.py"
FFMPEG = "ffmpeg"
PY = sys.executable
KEY_HEX = {"magenta": "#ff00ff", "green": "#00ff00", "blue": "#0000ff"}
WORDS = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
         "seventeen eighteen nineteen twenty").split()
TENS = {20: "twenty", 30: "thirty", 40: "forty", 50: "fifty", 60: "sixty"}


class SpecError(SystemExit):
    def __init__(self, msg: str):
        super().__init__("spec error: " + msg)


def number_words(n: int) -> str:
    if n <= 20:
        return WORDS[n]
    t, u = divmod(n, 10)
    if t * 10 not in TENS:
        raise SpecError(f"length {n} cells is not a weapon length")
    return TENS[t * 10] + ("-" + WORDS[u] if u else "")


def flat(text: str) -> str:
    """The single line that is pasted into Flow (Enter sends, so a prompt must not hold a line break)."""
    return " ".join(text.split())


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def now() -> dt.datetime:
    return dt.datetime.now()


def csv(values) -> str:
    return ",".join(str(v) for v in values)


def pair(values) -> str:
    return f"{values[0]},{values[1]}"


# ------------------------------------------------------------------------------------------------ spec

TOP_KEYS = {"schema", "slug", "side", "facing", "type", "walks", "subject", "notes", "design", "master", "prompt",
            "poses", "clips", "actions", "lineup", "game", "key", "promptLog"}
POSE_KEYS = {"round", "take", "request", "image", "read", "readName", "reader", "minShare", "trim", "given",
             "copyReview", "tip", "emitter", "motion", "weapon", "feet", "room", "label", "note", "takes", "changed", "smallest",
             "how", "stand", "swing", "detail", "identity", "on"}
STAND_KEYS = {"lift", "top", "x", "move", "wide", "head"}          # a pose with "how": "beside" (tools/pose_beside.py)
CLIP_KEYS = {"file", "job", "frames", "reverse", "framesOptions", "stripGroundLine", "measure", "fix", "request",
             "points", "note", "model"}
FRAME_KEYS = {"pose", "clip", "frame", "raw", "ms", "event", "tip", "emitter"}
ACTION_KEYS = {"kind", "loop", "ms", "frames", "events", "restoreFace", "clearCells", "finish", "clip", "raw", "pick",
               "wrap", "lock", "sequence", "eyes", "row", "room", "headBox", "lid", "fps", "framesDir", "name", "set",
               "closedOutline", "jumpOk", "base"}
FINISH_KEYS = {"mode", "start", "period", "shortest", "longest", "count", "from", "to", "headRows", "headBox", "breathe",
               "bodyBox", "bodyLock", "line", "flip", "noTrim"}


def beside(p: dict) -> bool:
    """The whole body moves: drawn beside the master and read with it as a ruler, not as a change of the stance."""
    return p.get("how") == "beside"


def unknown(where: str, got, allowed) -> None:
    extra = sorted(set(got) - set(allowed))
    if extra:
        raise SpecError(f"{where}: unknown key(s) {', '.join(extra)} (allowed: {', '.join(sorted(allowed))})")


class Spec:
    def __init__(self, path: Path):
        self.path = path
        try:
            self.d = json.loads(path.read_text(encoding="utf-8"))
        except ValueError as e:
            raise SpecError(f"{path}: {e}")
        d = self.d
        unknown(str(path), d, TOP_KEYS)
        for k in ("slug", "side", "facing", "type"):
            if k not in d:
                raise SpecError(f"{path}: `{k}` is missing")
        if d["side"] not in ("player", "enemy"):
            raise SpecError("side is player or enemy")
        if d["facing"] not in ("left", "right"):
            raise SpecError("facing is left or right")
        if d["type"] not in ("ranged", "melee", "cast"):
            raise SpecError("type is ranged, melee or cast")
        if d.get("key", "blue") not in KEY_HEX:
            raise SpecError(f"key is {', '.join(KEY_HEX)} (leave it out: the drawing script picks the colour the figure has least of)")
        self.slug = d["slug"]
        self.poses = d.get("poses", {})
        self.clips = d.get("clips", {})
        self.actions = d.get("actions", {})
        for n, p in self.poses.items():
            unknown(f"poses.{n}", p, POSE_KEYS)
            if n == "master":
                raise SpecError("a pose cannot be called master (that name is the stance sprite)")
            if p.get("how", "change") not in ("change", "beside"):
                raise SpecError(f"poses.{n}.how is change (the default: most of the stance stays) or beside (the whole body moves)")
            if beside(p):
                st = p.get("stand")
                if not isinstance(st, dict) or not {"lift", "top"} <= set(st):
                    raise SpecError(f"poses.{n}.stand is missing: a pose with \"how\": \"beside\" needs {{\"lift\": lowest cell above the ground, "
                                    f"\"top\": highest cell above the ground}}")
                unknown(f"poses.{n}.stand", st, STAND_KEYS)
                if isinstance(st.get("head"), dict):
                    unknown(f"poses.{n}.stand.head", st["head"], {"turn", "at"})
                lost = sorted({"room", "feet", "changed", "smallest", "minShare", "reader"} & set(p))
                if lost:
                    raise SpecError(f"poses.{n}: {', '.join(lost)} belong to a pose that is a change of the stance, not to \"how\": \"beside\"")
                if not isinstance(p.get("detail", []), list):
                    raise SpecError(f"poses.{n}.detail is a list of sentences")
                if "identity" in p and not (isinstance(p["identity"], str) and p["identity"].strip()):
                    raise SpecError(f"poses.{n}.identity is one whole sentence: which way the character faces and what is seen of its head")
            elif {"stand", "swing", "detail", "identity"} & set(p):
                raise SpecError(f"poses.{n}: stand, swing, detail and identity work only with \"how\": \"beside\"")
        for n, p in self.poses.items():
            if "on" not in p:
                continue
            if beside(p):
                raise SpecError(f"poses.{n}: `on` belongs to a pose that changes another drawing; with \"how\": \"beside\" the master is the ruler")
            chain = [n]
            while "on" in self.poses[chain[-1]]:
                b = self.poses[chain[-1]]["on"]
                if b == "master":
                    raise SpecError(f"poses.{chain[-1]}.on: leave it out, the master is what a pose is drawn on without it")
                if not isinstance(b, str) or b not in self.poses:
                    raise SpecError(f"poses.{chain[-1]}.on: there is no pose `{b}` in poses")
                if b in chain:
                    raise SpecError(f"poses.{n}.on goes round in a circle: {' -> '.join([*chain, b])}")
                chain.append(b)
        for n, c in self.clips.items():
            unknown(f"clips.{n}", c, CLIP_KEYS)
        for n, a in self.actions.items():
            unknown(f"actions.{n}", a, ACTION_KEYS)
            unknown(f"actions.{n}.finish", a.get("finish", {}), FINISH_KEYS)
            if a.get("kind") not in ("program", "clip", "compose"):
                raise SpecError(f"actions.{n}.kind is program, clip or compose")
            for i, fr in enumerate(a.get("frames", [])):
                unknown(f"actions.{n}.frames[{i}]", fr, FRAME_KEYS)
                if ("pose" in fr) == ("clip" in fr):
                    raise SpecError(f"actions.{n}.frames[{i}]: give pose (an exact sprite) or clip + frame, one of them")
            if "clearCells" in a and a["kind"] == "program":
                raise SpecError(f"actions.{n}.clearCells works on compose and clip (a program action is drawn from the master: mend the master)")
            if "clearCells" in a and "pick" in a:
                lost = [it["frame"] for it in a["clearCells"] if it["frame"] not in a["pick"]]
                if lost:
                    raise SpecError(f"actions.{n}.clearCells: frame {csv(lost)} is not in pick (the numbers are those of pick, not 0, 1, 2)")

    # ---- names -------------------------------------------------------------------------------------
    @property
    def key_args(self) -> list[str]:
        """`key` of the spec for ask-redraw and ask-pose; nothing when it is left out (their own choice: auto)."""
        return ["--key", self.d["key"]] if "key" in self.d else []

    @property
    def log_args(self) -> list[str]:
        """Where index_add writes: `promptLog`, a file of this character alone (not in git: it says when and what was sent)."""
        return [self.log_name]

    @property
    def log_name(self) -> str:
        return self.d.get("promptLog", f"requests/{self.slug}-index-pending.json")

    def prompt_log(self, root: Path) -> Path:
        return root / self.log_name

    @property
    def master(self) -> str:
        return self.d.get("master", {}).get("sprite", f"sprites/{self.slug}/{self.slug}.png")

    @property
    def design_mark(self) -> str:
        """`round` of the design, as for a pose: 2 or more = asked again with other words, in files of its own."""
        r = int(self.d.get("design", {}).get("round", 1))
        return "" if r == 1 else f"-r{r}"

    @property
    def design_run(self) -> str:
        return self.d.get("design", {}).get("run", f"art/master/{self.slug}-prompt{self.design_mark}")

    def pose_req(self, name: str) -> str:
        r = int(self.poses[name].get("round", 1))
        return name if r == 1 else f"{name}-r{r}"

    def pose_request_dir(self, name: str) -> str:
        return self.poses[name].get("request", f"art/pixel/{self.slug}-ask-{self.pose_req(name)}")

    def pose_image(self, name: str, take: int) -> str:
        p = self.poses[name]
        if "image" in p and take == p.get("take"):
            return p["image"]
        return f"art/inbox/{self.slug}-{self.pose_req(name)}-take{take}.jpg"

    def pose_read_dir(self, name: str, take: int) -> str:
        p = self.poses[name]
        if "read" in p and take == p.get("take"):
            return p["read"]
        # "changed": "groups" reads every differing part (pose_relaxed.py --take groups), kept apart from the linked reading
        # "how": "beside" (pose_beside.py) keeps its readings apart too: b
        mark = "b" if beside(p) else "g" if p.get("changed") == "groups" else "t"
        return f"art/pixel/{self.slug}-{self.pose_req(name)}-{mark}{take}"

    def pose_read_name(self, name: str) -> str:
        return self.poses[name].get("readName", f"{self.slug}-{name}")

    def pose_sprite(self, name: str) -> str:
        if name == "master":
            return self.master
        if name not in self.poses:
            raise SpecError(f"pose `{name}` is not in poses")
        return f"sprites/{self.slug}-{name}/{self.slug}-{name}.png"

    def bases(self, name: str) -> list[str]:
        """The poses this one is drawn on (`on`), the nearest first; nothing: it is drawn on the master."""
        out = []
        while "on" in self.poses.get(name, {}):
            name = self.poses[name]["on"]
            out.append(name)
        return out

    def clip_file(self, name: str) -> str:
        return self.clips[name]["file"]

    def clip_read_file(self, name: str) -> str:
        f = self.clip_file(name)
        return f[:-4] + "-rev.mp4" if self.clips[name].get("reverse") else f

    def clip_job(self, name: str) -> str:
        return self.clips[name].get("job", f"jobs/{self.slug}-px-{name}")

    def clip_frames(self, name: str) -> str:
        return self.clips[name].get("frames", f"frames/{self.slug}-{name}")

    def clip_best_frames(self, name: str, raw: bool = False) -> str:
        """The frames folder an action reads: the recoloured one, else the one without the ground line, else raw."""
        if name not in self.clips:
            raise SpecError(f"clip `{name}` is not in clips")
        c, base = self.clips[name], self.clip_frames(name)
        if raw:
            return base
        if c.get("stripGroundLine"):
            base = base + "-noline"
        if c.get("fix"):
            base = self.clip_frames(name) + "-fixed"
        return base

    def set_dir(self, action: str) -> str:
        return self.actions[action].get("set", f"sets/{self.slug}-px/{action}")


def load_spec(slug_or_path: str) -> Spec:
    p = Path(slug_or_path)
    if not p.suffix == ".json":
        p = FORGE_ROOT / "specs" / f"{slug_or_path}.json"
    if not p.is_file():
        raise SpecError(f"{p} does not exist")
    return Spec(p)


def on_disk(root: Path, rel: str) -> str:
    """The picture of a take as it was downloaded: a transparent one is a .png, a flat-background one a .jpg."""
    png = str(Path(rel).with_suffix(".png"))
    return png if not (root / rel).exists() and (root / png).exists() else rel


def on_key(rel: str) -> str:
    return str(Path(rel).with_name(Path(rel).stem + "-onkey.png"))


def alpha_argv(img: str, req: str) -> list[str]:
    return [PY, tool("alpha_to_key.py"), "--image", img, "--request", req, "--out", on_key(img)]


def sprite_json(root: Path, sprite_rel: str) -> dict:
    j = (root / sprite_rel).with_suffix(".json")
    return json.loads(j.read_text()) if j.is_file() else {}


def pose_offset(root: Path, spec: Spec, name: str) -> tuple[int, int]:
    """Where a pose's top-left cell goes, in cells from the master's top-left: minus its masterAt."""
    if name == "master":
        return 0, 0
    rec = sprite_json(root, spec.pose_sprite(name))
    if "masterAt" not in rec:
        raise SystemExit(f"{spec.pose_sprite(name)}: its json has no masterAt (read the pose first: build {spec.slug} poses)")
    mx, my = rec["masterAt"]
    return -int(mx), -int(my)


# ------------------------------------------------------------------------------------------------ a pose drawn on another pose (`on`)

def plain(e: SystemExit) -> str:
    return str(e).removeprefix("spec error: ")


def sprite_cells(path: Path):
    """The cells of a sprite, what lies under transparent ones left out: two files with the same drawing are equal."""
    import numpy as np
    from PIL import Image
    a = np.array(Image.open(path).convert("RGBA"))
    a[a[..., 3] == 0] = 0
    return a


def base_ready(root: Path, spec: Spec, name: str) -> tuple[str, list[int]]:
    """(sprite, masterAt) of the pose that `name` is drawn on. It has to be read and built: the master never stands in for it."""
    b = spec.poses[name]["on"]
    p, sprite = spec.poses[b], spec.pose_sprite(b)
    why = f"pose {name} is drawn on `{b}` (poses.{name}.on), not on the master, and `{b}` is not ready: "
    if not p.get("given") and "take" not in p:
        raise SpecError(why + f"no take of it is chosen yet (requests {spec.slug} {b} -> Flow -> intake -> build {spec.slug} takes -> \"take\": N -> "
                        f"build {spec.slug} pose:{b})")
    rec = sprite_json(root, sprite)
    if not (root / sprite).is_file() or "masterAt" not in rec:
        raise SpecError(why + f"{sprite} with its json is not there yet (build {spec.slug} pose:{b})")
    if not p.get("given") and rec.get("source", {}).get("image"):
        got, chosen = (Path(x).stem.removesuffix("-onkey") for x in (rec["source"]["image"], spec.pose_image(b, int(p["take"]))))
        if got != chosen:
            raise SpecError(why + f"{sprite} was read from {got}, the spec chooses {chosen} (build {spec.slug} pose:{b} --force)")
    return sprite, [int(v) for v in rec["masterAt"]]


def note_base(root: Path, spec: Spec, name: str, req: str) -> None:
    """Write in the request what it was drawn on: the reading needs the place of that drawing on the master's cells."""
    _, at = base_ready(root, spec, name)
    f = root / req / "request.json"
    r = json.loads(f.read_text(encoding="utf-8"))
    r["on"] = {"pose": spec.poses[name]["on"], "masterAt": at}
    f.write_text(json.dumps(r, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def base_fault(root: Path, spec: Spec, name: str) -> str | None:
    """What is wrong between a prepared request and the pose it should be drawn on; None: nothing."""
    f = root / spec.pose_request_dir(name) / "request.json"
    if not f.is_file():
        return None
    r = json.loads(f.read_text(encoding="utf-8"))
    want, had = spec.poses[name].get("on"), r.get("on", {}).get("pose")
    again = f"prepare it again: not sent yet: requests {spec.slug} {name} --redo; sent: raise `round` of the pose"
    if want != had:
        return f"pose {name}: its request was drawn on {had or 'the master'}, the spec says {want or 'the master'} ({again})"
    if want is None:
        return None
    try:
        sprite, at = base_ready(root, spec, name)
    except SpecError as e:
        return plain(e)
    now_, then = sprite_cells(root / sprite), sprite_cells(f.parent / r["master"]["file"])
    if at != r["on"]["masterAt"] or now_.shape != then.shape or (now_ != then).any():
        return (f"pose {name}: `{want}` was changed after this request was prepared, so the two would no longer have the same body ({again}; or put the "
                f"`{want}` of the request back, read {name}, and then make the same change in both)")
    return None


def read_on_base(root: Path, spec: Spec, name: str, argv: list[str], out: str, quiet: bool = False) -> None:
    """The ordinary reading (`argv`, its last word is the output folder `out`), against the pose of `on`. That reading says where the BASE
    lies; `masterAt` has to say where the MASTER lies, as for every other pose. The folder appears only when that is written."""
    import tempfile
    fault = base_fault(root, spec, name)
    if fault:
        raise SpecError(fault)
    if argv[-1] != out:
        raise SystemExit(f"pose {name}: the reader's last argument is not its output folder")
    base, at = spec.poses[name]["on"], base_ready(root, spec, name)[1]
    (root / out).parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=(root / out).parent, prefix=".reading-") as tmp:
        r = subprocess.run([*argv[:-1], f"{tmp}/read"], cwd=root, capture_output=True, text=True)
        if r.returncode:
            raise SystemExit(f"pose {name}, read on `{base}`: {(r.stderr.strip() or r.stdout.strip())[-400:]}")
        f = Path(tmp) / "read" / f"{spec.pose_read_name(name)}.json"
        rec = json.loads(f.read_text(encoding="utf-8"))
        rec["on"] = {"pose": base, "baseAt": rec["masterAt"], "masterAtOfBase": at}
        rec["masterAt"] = [rec["masterAt"][0] + at[0], rec["masterAt"][1] + at[1]]
        f.write_text(json.dumps(rec, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        shutil.move(f"{tmp}/read", str(root / out))
    if not quiet:
        print(f"    read on `{base}`, which lies at {at}: the master lies at {rec['masterAt']}, {rec['masterKeptShare']:.0%} of `{base}` is as it was")


# ------------------------------------------------------------------------------------------------ steps

class Step:
    def __init__(self, stage: str, label: str, outputs: list[str], inputs: list[str], argv: list[str] | None = None,
                 fn=None, ok_codes=(0,), lazy_argv=None):
        self.stage, self.label, self.outputs, self.inputs = stage, label, outputs, inputs
        self.argv, self.fn, self.ok_codes, self.lazy_argv = argv, fn, ok_codes, lazy_argv


def tool(name: str) -> str:
    return str(TOOLS / name)


def finish_argv(spec: Spec, action: str, frames_dir: str, n_frames: int | None) -> list[str]:
    a = spec.actions[action]
    f = a.get("finish", {})
    argv = [PY, str(PM), "finish", "--frames-dir", frames_dir, "--name", a.get("name", f"{spec.slug}_{action}")]
    for key, flag in (("mode", "--mode"), ("start", "--start"), ("period", "--period"), ("shortest", "--shortest"),
                      ("longest", "--longest"), ("count", "--count"), ("from", "--from"), ("to", "--to")):
        if key in f:
            argv += [flag, str(f[key])]
    pick = None
    if a["kind"] == "compose":
        pick = list(range(len(a["frames"])))
    elif a["kind"] == "program":
        pick = list(range(len(a["sequence"].split(","))))
    elif "pick" in a:
        pick = a["pick"]
    ms = action_ms(spec, action)
    if pick is not None:
        argv += ["--pick", csv(pick)]
        if ms is None or len(ms) != len(pick):
            raise SpecError(f"actions.{action}: {len(pick)} drawings need {len(pick)} durations (ms)")
    if ms is not None:
        argv += ["--ms-list", csv(ms)]
    if "loop" in a:
        argv += ["--loop", a["loop"]]
    for name, at in action_events(spec, action):
        argv += ["--event", f"{name}={at}"]
    for key, flag in (("headRows", "--head-rows"), ("headBox", "--head-box"), ("breathe", "--breathe"),
                      ("bodyBox", "--body-box"), ("bodyLock", "--body-lock")):
        if key in f:
            argv += [flag, str(f[key])]
    if a.get("closedOutline", True):
        argv += ["--closed-outline"]
    if "line" in f:
        argv += ["--line", f["line"]]
    if f.get("flip"):
        argv += ["--flip"]
    if f.get("noTrim"):
        argv += ["--no-trim"]
    argv += ["--output-dir", spec.set_dir(action)]
    return argv


def action_ms(spec: Spec, action: str) -> list[int] | None:
    a = spec.actions[action]
    if a["kind"] == "compose":
        if any("ms" not in fr for fr in a["frames"]):
            raise SpecError(f"actions.{action}: every frame needs ms")
        return [int(fr["ms"]) for fr in a["frames"]]
    return [int(v) for v in a["ms"]] if "ms" in a else None


def action_events(spec: Spec, action: str) -> list[tuple[str, int]]:
    """Events as (name, ms). An event on drawing i starts when drawing i is first shown: the durations before it."""
    a = spec.actions[action]
    ms = action_ms(spec, action)
    out = []
    if a["kind"] == "compose":
        for i, fr in enumerate(a["frames"]):
            names = fr.get("event", [])
            for n in ([names] if isinstance(names, str) else names):
                out.append((n, sum(ms[:i])))
    for ev in a.get("events", []):
        if "ms" in ev:
            out.append((ev["name"], int(ev["ms"])))
        elif "frame" in ev:
            if ms is None:
                raise SpecError(f"actions.{action}: an event by frame needs ms for every drawing")
            out.append((ev["name"], sum(ms[:int(ev["frame"])])))
        else:
            raise SpecError(f"actions.{action}.events: give ms or frame")
    return out


def plan(spec: Spec, root: Path) -> list[Step]:
    s, slug = spec, spec.slug
    steps: list[Step] = []
    d = spec.d

    # ---- design still and pixel master (optional: only when the spec describes them) --------------
    des = d.get("design")
    if des and "take" in des:
        run = s.design_run
        still = on_disk(root, des.get("still", f"art/inbox/{slug}-take{des['take']}.jpg"))
        out = des.get("out", f"art/master/{slug}")
        steps.append(Step("design", "approve the design still", [out], [run, still],
                          [PY, str(MASTER_STILL), "approve", "--run", run, "--still", still, "--route",
                           des.get("route", "flow-nano-banana-3"), "--output-dir", out]))
    mas = d.get("master", {})
    if "take" in mas:
        h = mas["height"]
        req = mas.get("request", f"art/pixel/{slug}-ask-h{h}")
        img = mas.get("image", f"art/inbox/{slug}-redraw-take{mas['take']}.jpg")
        rd = mas.get("read", f"art/pixel/{slug}-redraw-t{mas['take']}")
        img = on_disk(root, img)
        if img.endswith(".png"):
            steps.append(Step("master", "the transparent picture on the request's key colour", [on_key(img)], [img, req], alpha_argv(img, req)))
            img = on_key(img)
        steps.append(Step("master", "read the pixel master beside its ruler", [rd], [req, img],
                          [PY, str(PL), "redraw", "--image", img, "--request", req, "--name", slug, "--output-dir", rd,
                           *(["--colors", str(mas["readColors"])] if "readColors" in mas else [])]))
        steps.append(Step("master", "copy the chosen master to sprites/", [f"sprites/{slug}"], [rd],
                          fn=lambda r, rd=rd: copy_files(r, [(f"{rd}/{slug}.png", f"sprites/{slug}/{slug}.png"),
                                                             (f"{rd}/{slug}.json", f"sprites/{slug}/{slug}.json")])))
    master_in = [] if "take" in mas else [str(Path(s.master).parent)]

    # ---- poses: the model's picture -> the exact 1x sprite --------------------------------------------
    order = list(dict.fromkeys(n for name in spec.poses for n in [*reversed(spec.bases(name)), name]))      # what is drawn on comes first
    for name in order:
        p = spec.poses[name]
        sprite_dir = str(Path(s.pose_sprite(name)).parent)
        if p.get("given"):
            steps.append(Step("poses", f"pose {name}: given (not read again)", [], [sprite_dir]))
            continue
        if "take" not in p:
            steps.append(Step("poses", f"pose {name}: NO TAKE CHOSEN", [], [], fn=lambda r, n=name: need_take(n)))
            continue
        take = int(p["take"])
        req, img, rd, rn = s.pose_request_dir(name), s.pose_image(name, take), s.pose_read_dir(name, take), s.pose_read_name(name)
        img = on_disk(root, img)
        if img.endswith(".png"):
            steps.append(Step("poses", f"pose {name}: the transparent picture on the request's key colour", [on_key(img)], [img, req],
                              alpha_argv(img, req)))
            img = on_key(img)
        argv = read_argv(p, img, req, rn, rd, spec.d.get("master", {}).get("head"))
        on = [str(Path(s.pose_sprite(b)).parent) for b in spec.bases(name)[:1]]
        if not on and (fault := base_fault(root, spec, name)):          # `on` was taken out of the spec after the request
            raise SpecError(fault)
        steps.append(Step("poses", f"pose {name}: read take {take}", [rd], [req, img] + on + master_in, argv,
                          fn=(lambda r, n=name, a=argv, o=rd: read_on_base(r, spec, n, a, o)) if on else None))
        if "trim" in p:
            t = p["trim"]
            argv = [PY, tool("trim_blade.py"), "--pose", f"{rd}/{rn}.png", "--guard", pair(t["guard"]), "--tip", pair(t["tip"]),
                    f"--shift={pair(t['shift'])}", "--keep-tip", str(t.get("keepTip", 6))]
            for key, flag in (("width", "--width"), ("start", "--start")):
                if key in t:
                    argv += [flag, str(t[key])]
            argv += ["--out", sprite_dir]
            outs = [sprite_dir]
            if "review" in t:
                argv += ["--review", t["review"]]
                outs.append(t["review"])
            if rn != f"{slug}-{name}":
                raise SpecError(f"poses.{name}: a trimmed pose keeps its read name; readName must be {slug}-{name}")
            steps.append(Step("poses", f"pose {name}: shorten the weapon", outs, [rd], argv))
        else:
            files = [(f"{rd}/{rn}.png", f"{sprite_dir}/{slug}-{name}.png"), (f"{rd}/{rn}.json", f"{sprite_dir}/{slug}-{name}.json")]
            if p.get("copyReview"):
                files.append((f"{rd}/{rn}-review.png", f"{sprite_dir}/{slug}-{name}-review.png"))
            steps.append(Step("poses", f"pose {name}: copy to sprites/", [sprite_dir], [rd],
                              fn=lambda r, files=files: copy_files(r, files)))

    # ---- clips: the video -> frames on the sprite's grid ----------------------------------------------
    for name, c in spec.clips.items():
        st = f"clip:{name}"
        src, job, fr = s.clip_file(name), s.clip_job(name), s.clip_frames(name)
        read = s.clip_read_file(name)
        if c.get("reverse"):
            steps.append(Step(st, f"clip {name}: reverse (frames are read against the stance)", [read], [src],
                              [FFMPEG, "-nostdin", "-loglevel", "error", "-i", src, "-vf", "reverse", "-an", "-c:v", "libx264",
                               "-crf", "0", "-preset", "veryfast", "-pix_fmt", "yuv444p", read]))
        argv = [PY, str(PM), "frames", "--clip", read, "--job", job, "--output-dir", fr]
        fo = c.get("framesOptions", {})
        if "room" in fo:
            argv += ["--room", fo["room"]]
        if fo.get("refit"):
            argv += ["--refit"]
        if fo.get("rawEdges"):
            argv += ["--raw-edges"]
        steps.append(Step(st, f"clip {name}: frames", [fr], [read, job] + master_in, argv))
        cur = fr
        if c.get("stripGroundLine"):
            g = c["stripGroundLine"] if isinstance(c["stripGroundLine"], dict) else {}
            argv = [PY, tool("strip_ground_line.py"), "--frames", cur, "--out", fr + "-noline"]
            if "rows" in g:
                argv += ["--rows", str(g["rows"])]
            steps.append(Step(st, f"clip {name}: take out the ground line the model drew", [fr + "-noline"], [cur], argv))
            cur = fr + "-noline"
        if c.get("measure"):
            m = c["measure"] if isinstance(c["measure"], dict) else {}
            argv = [PY, str(PM), "measure", "--frames-dir", cur, "--output-dir", fr + "-measure", "--facing",
                    m.get("facing", spec.d["facing"])]
            if "perStep" in m:
                argv += ["--per-step", str(m["perStep"])]
            steps.append(Step(st, f"clip {name}: measure the walk (footfalls, step, ground speed)", [fr + "-measure"], [cur], argv))
        if c.get("fix"):
            x = c["fix"]
            stance, pose = x.get("stance", "master"), x["pose"]

            def fix_argv(r, x=x, stance=stance, pose=pose, cur=cur, fr=fr):
                if pose_offset(r, s, stance) != (0, 0):
                    raise SpecError(f"clips fix: `stance` ({stance}) must sit at the master's place (masterAt 0,0); "
                                    f"put the moved pose in `pose`")
                return [PY, tool("fix_transition_frames.py"), "--frames", cur, "--out", fr + "-fixed",
                        "--stance", s.pose_sprite(stance), "--stance-frame", str(x.get("stanceFrame", 0)),
                        "--pose", s.pose_sprite(pose), f"--pose-at={pair(pose_offset(r, s, pose))}",
                        "--pose-frame", str(x["poseFrame"]), "--learn", x["learn"], "--fix", csv(x["frames"])]
            steps.append(Step(st, f"clip {name}: exact book-ends, in-between colours corrected", [fr + "-fixed"],
                              [cur, str(Path(s.pose_sprite(stance)).parent), str(Path(s.pose_sprite(pose)).parent)],
                              lazy_argv=fix_argv))

    # ---- actions ------------------------------------------------------------------------------------
    for action, a in spec.actions.items():
        kind = a["kind"]
        set_dir = s.set_dir(action)
        if kind == "program":
            fr = a.get("framesDir", f"frames/{slug}-{action}-prog")
            argv = [PY, tool("idle_frames.py"), "--sprite", s.master, "--out", fr, "--sequence", a["sequence"]]
            for key, flag in (("eyes", "--eyes"), ("lid", "--lid"), ("row", "--row"), ("room", "--room"),
                              ("headBox", "--head-box"), ("fps", "--fps")):
                if key in a:
                    argv += [flag, str(a[key])]
            steps.append(Step(action, f"{action}: drawings from the sprite itself (no video)", [fr], master_in, argv))
            steps.append(Step(action, f"{action}: package", [set_dir], [fr], finish_argv(s, action, fr, None)))
        elif kind == "clip":
            cur = s.clip_best_frames(a["clip"], a.get("raw", False))
            if "wrap" in a:
                fr = a.get("framesDir", f"frames/{slug}-{action}-wrap")
                argv = [PY, tool("compose_frames.py"), "--out", fr]
                for lo, hi in a["wrap"]:
                    for i in range(int(lo), int(hi) + 1):
                        argv += ["--item", f"{cur}:{i}"]
                steps.append(Step(action, f"{action}: the clip's clean stretch as one piece", [fr], [cur], argv))
                cur = fr
            if "lock" in a:
                lk = a["lock"]
                fr = f"frames/{slug}-{action}-locked"
                argv = [PY, tool("lock_parts.py"), "--frames", cur, "--out", fr, "--master", s.master, "--picks", csv(a["pick"])]
                for part in lk["parts"]:
                    argv += ["--part", part]
                if "reach" in lk:
                    argv += ["--reach", str(lk["reach"])]
                outs = [fr]
                if "review" in lk:
                    argv += ["--review", lk["review"]]
                    outs.append(lk["review"])
                steps.append(Step(action, f"{action}: the master's own head and body put back on the video frames", outs,
                                  [cur] + master_in, argv))
                cur = fr
            if "clearCells" in a:
                fr = f"frames/{slug}-{action}-cleared"
                steps.append(Step(action, f"{action}: clear the listed cells (recorded hand fix)", [fr], [cur],
                                  fn=lambda r, cur=cur, fr=fr, cc=a["clearCells"]: clear_copy(r, cur, fr, cc)))
                cur = fr
            steps.append(Step(action, f"{action}: package", [set_dir], [cur], finish_argv(s, action, cur, None)))
        else:  # compose
            fr = a.get("framesDir", f"frames/{slug}-{action}-final")
            ins = set()
            base = None
            if "base" in a:   # an all-pose action: the canvas comes from the stance itself (no clip needed)
                base = f"frames/{slug}-{action}-base"
                steps.append(Step(action, f"{action}: the canvas (the stance with room around it)", [base], master_in or [str(Path(s.master).parent)],
                                  [PY, tool("idle_frames.py"), "--sprite", s.master, "--out", base, "--sequence", "b",
                                   "--room", a["base"]["room"]]))
                ins.add(base)
            for f in a["frames"]:
                if "clip" in f:
                    ins.add(s.clip_best_frames(f["clip"], f.get("raw", False)))
                else:
                    ins.add(str(Path(s.pose_sprite(f["pose"])).parent))

            def compose_argv(r, a=a, fr=fr, action=action, base=base):
                argv = [PY, tool("compose_frames.py"), "--out", fr]
                if base and not any(f.get("pose") == "master" for f in a["frames"]):
                    raise SpecError(f"actions.{action}: an action with a `base` needs at least one master frame")
                if not base and not any("clip" in f for f in a["frames"]):
                    raise SpecError(f"actions.{action}: compose_frames.py takes the canvas from a frames folder, so one "
                                    f"frame must come from a clip or from a `base` (see specs/README.md, all-pose actions)")
                for f in a["frames"]:
                    if "clip" in f:
                        argv += ["--item", f"{s.clip_best_frames(f['clip'], f.get('raw', False))}:{int(f['frame'])}"]
                    elif base and f["pose"] == "master":
                        argv += ["--item", f"{base}:0"]
                    else:
                        argv += ["--item", f"sprite:{s.pose_sprite(f['pose'])}:{pair(pose_offset(r, s, f['pose']))}"]
                return argv
            steps.append(Step(action, f"{action}: exact poses and clip frames in order", [fr], sorted(ins), lazy_argv=compose_argv))
            cur = fr
            if "restoreFace" in a:
                rf = a["restoreFace"]
                picks = rf.get("picks", [i for i, f in enumerate(a["frames"]) if "clip" in f])
                argv = [PY, tool("restore_face.py"), "--frames", cur, "--out", cur + "-face", "--master", s.master,
                        "--head-box", rf["headBox"], "--face-box", rf["faceBox"], "--picks", csv(picks)]
                for key, flag in (("search", "--search"), ("minScore", "--min-score")):
                    if key in rf:
                        argv += [flag, str(rf[key])]
                steps.append(Step(action, f"{action}: the master's face put back on the clip frames", [cur + "-face"],
                                  [cur] + master_in, argv))
                cur = cur + "-face"
            if "clearCells" in a:
                steps.append(Step(action, f"{action}: clear the listed cells (recorded hand fix)", [cur + "/cells-cleared.json"], [cur],
                                  fn=lambda r, cur=cur, cc=a["clearCells"]: clear_cells(r, cur, cc)))
            steps.append(Step(action, f"{action}: package", [set_dir], [cur], finish_argv(s, action, cur, len(a["frames"]))))

    # ---- lineup, collect, report -----------------------------------------------------------------------
    if spec.actions:
        lu = d.get("lineup", {})
        out = lu.get("out", f"review/{slug}-lineup-sets")
        items = [s.pose_sprite(n) for n in lu.get("poses", [])] + [s.set_dir(a) for a in lu.get("actions", list(spec.actions))]
        argv = [PY, str(PL), "lineup", "--master", s.master]
        for it in items:
            argv += ["--item", it]
        argv += ["--output-dir", out]
        steps.append(Step("lineup", "every action on one ground line", [out], items + master_in, argv))
    steps.append(Step("collect", "characters/<slug>/ (the folder for people)", [], [],
                      fn=lambda r: collect(r, slug)))
    steps.append(Step("report", "numbers for the game and the import command", [], [],
                      fn=lambda r: report(r, spec)))
    return steps


def read_argv(p: dict, img: str, req: str, name: str, out: str, head: dict | None = None) -> list[str]:
    if beside(p):
        st = p["stand"]
        argv = [PY, tool("pose_beside.py"), "read", "--image", img, "--request", req, "--name", name, "--lift", str(st["lift"]),
                "--top", str(st["top"]), f"--x={st.get('x', 0)}"]
        if "move" in st:
            argv.append(f"--move={int(st['move'])}")
        if head and st.get("head") is not False:
            argv += ["--head", head["box"]]
            for part in head.get("without", []):
                argv += ["--without", part]
            by_hand = st.get("head") or {}
            if "turn" in by_hand:
                argv.append(f"--turn={by_hand['turn']}")
            if "at" in by_hand:
                argv.append(f"--head-at={pair(by_hand['at'])}")
        return argv + ["--output-dir", out]
    if p.get("reader", "relaxed") == "forge":
        return [PY, str(PL), "pose", "--image", img, "--request", req, "--name", name, "--output-dir", out]
    argv = [PY, tool("pose_relaxed.py"), "--image", img, "--request", req, "--name", name]
    if "minShare" in p:
        argv += ["--min-share", str(p["minShare"])]
    if "changed" in p:
        argv += ["--take", p["changed"]]
    if "smallest" in p:
        argv += ["--smallest", str(int(p["smallest"]))]
    return argv + ["--output-dir", out]


def need_take(name: str) -> None:
    raise SystemExit(f"pose {name}: look at review/<slug>-pose-takes.png (build <slug> takes) and write \"take\": N in the spec")


def copy_files(root: Path, files: list[tuple[str, str]]) -> None:
    for src, dst in files:
        (root / dst).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(root / src, root / dst)


def clear_cells(root: Path, frames_dir: str, items: list[dict]) -> None:
    """A recorded hand fix: clear single cells of composed frames (canvas cells of frames/<...>/frames/frame_NNN.png)."""
    import numpy as np
    from PIL import Image
    done = []
    for it in items:
        f = root / frames_dir / "frames" / f"frame_{int(it['frame']):03d}.png"
        a = np.array(Image.open(f).convert("RGBA"))
        n = 0
        for x, y in it["cells"]:
            n += int(a[y, x, 3] > 0)
            a[y, x] = 0
        Image.fromarray(a, "RGBA").save(f)
        done.append({"frame": int(it["frame"]), "cells": it["cells"], "wereOpaque": n, "why": it.get("why")})
    (root / frames_dir / "cells-cleared.json").write_text(json.dumps(done, indent=1))


def clear_copy(root: Path, src: str, dst: str, items: list[dict]) -> None:
    """clear_cells for a video action: other steps read the same frames, so the cells are cleared in a copy."""
    shutil.copytree(root / src, root / dst)
    clear_cells(root, dst, items)


def collect(root: Path, slug: str) -> None:
    if root.resolve() != FORGE_ROOT.resolve():
        print("    (skipped: collect_character.py always writes to the real characters/ folder; not run in a sandbox)")
        return
    run([PY, tool("collect_character.py"), slug], root, quiet=True)


# ------------------------------------------------------------------------------------------------ running

def show(argv: list[str]) -> str:
    short = []
    for a in argv:
        if a == PY:
            short.append("$PY")
        elif a in (str(PL), str(PM), str(MASTER_STILL)):
            short.append({str(PL): "$PL", str(PM): "$PM", str(MASTER_STILL): "$FORGE/generate2dsprite/scripts/master_still.py"}[a])
        else:
            short.append(shlex.quote(a.replace(str(TOOLS) + "/", "tools/")))
    return " ".join(short)


def run(argv: list[str], cwd: Path, ok_codes=(0,), quiet: bool = False) -> str:
    r = subprocess.run(argv, cwd=cwd, capture_output=True, text=True)
    if r.returncode not in ok_codes:
        print(r.stdout)
        print(r.stderr, file=sys.stderr)
        raise SystemExit(f"FAILED ({r.returncode}): {show(argv)}")
    out = r.stdout.strip()
    if out and not quiet:
        print("    " + (out if len(out) < 700 else out[:340] + " ... " + out[-340:]))
    return out


def inside(root: Path, rel: str) -> bool:
    """True when the path, with every symlink followed, is still inside root (an output must be)."""
    p = (root / rel)
    probe = p
    while not probe.exists():
        probe = probe.parent
    return str(probe.resolve()).startswith(str(root.resolve()))


def stage_selected(stage: str, wanted: list[str], spec: Spec) -> bool:
    if not wanted:
        return True
    if stage in wanted:
        return True
    if stage.startswith("clip:") and "clips" in wanted:
        return True
    return False


def needed_clips(spec: Spec, wanted: list[str]) -> set[str]:
    """Clips that the named actions read (so `build goblin attack` also makes the clip frames when they are missing)."""
    out = set()
    for action, a in spec.actions.items():
        if wanted and action not in wanted:
            continue
        if a["kind"] == "clip":
            out.add(a["clip"])
        elif a["kind"] == "compose":
            out |= {f["clip"] for f in a["frames"] if "clip" in f}
    return out


def keep_fixed_master(spec: Spec, root: Path, steps: list[Step]) -> None:
    """Stop before --force copies the read master over one that requests/<slug>-fix_master.py changed afterwards."""
    fix = f"requests/{spec.slug}-fix_master.py"
    st = next((s for s in steps if s.label == "copy the chosen master to sprites/"), None)
    have = root / "sprites" / spec.slug / f"{spec.slug}.png"
    if st is None or not (FORGE_ROOT / fix).exists() or not have.exists():
        return
    from PIL import Image
    read = root / st.inputs[0] / f"{spec.slug}.png"
    pixels = lambda p: (im := Image.open(p).convert("RGBA")).size + (im.tobytes(),)
    if not read.exists() or pixels(have) != pixels(read):
        raise SystemExit(f"stopped, nothing written: {have.relative_to(root)} differs from the read master {st.inputs[0]}, "
                         f"and {fix} exists, so it holds a local fix that this would overwrite.\n"
                         f"To rebuild anyway add --overwrite-fixed-master, then run {fix} again (its header says where it writes).")


def stale(root: Path, steps, actions) -> dict:
    """tools/stale_check.py, loaded by path (python -I does not put tools/ on the module path)."""
    import runpy
    return runpy.run_path(str(Path(__file__).with_name("stale_check.py")))["stale"](root, steps, actions)


def build(spec: Spec, root: Path, wanted: list[str], force: bool, dry: bool, overwrite_fixed: bool = False) -> None:
    steps = plan(spec, root)
    known = {s.stage for s in steps} | {"clips", "takes"} | {f"pose:{n}" for n in spec.poses}
    one_pose = {w[5:] for w in wanted if w.startswith("pose:")}
    for w in wanted:
        if w not in known:
            raise SystemExit(f"unknown stage `{w}` (stages: {', '.join(sorted(known))})")
    if "takes" in wanted:
        read_all_takes(spec, root)
        wanted = [w for w in wanted if w != "takes"]
        if not wanted:
            return
    everything = not wanted
    if force and not overwrite_fixed and (everything or "master" in wanted):
        keep_fixed_master(spec, root, steps)
    # a named action also needs its poses and clip frames (made only when missing, never replaced), and is followed by
    # the lineup, the collected folder and the report, which all read the finished sets
    support, used_poses = set(), set()
    named = [w for w in wanted if w in spec.actions]
    if named:
        clips = needed_clips(spec, wanted)
        support = {f"clip:{c}" for c in clips} | {"poses"}
        used_poses = {f["pose"] for a in named for f in spec.actions[a].get("frames", []) if "pose" in f}
        for c in clips:
            used_poses |= {spec.clips[c].get(k, {}).get("pose") for k in ("fix", "request")}
        used_poses |= {b for n in used_poses if n in spec.poses for b in spec.bases(n)}
        later = [a for a in spec.actions if a not in named and not (root / spec.set_dir(a)).exists()]
        if later:       # an idle can be made before the poses are chosen (12/22)
            print(f"[later] lineup, collect and report wait for: {', '.join(later)}")
        else:
            wanted = wanted + ["lineup", "collect", "report"]
    # the raw pictures from Flow are not in git: a pose whose sprite is here without its picture is finished, it is used as it is
    finished = {m[1] for st in steps if st.stage == "poses" and (m := re.match(r"pose ([^:]+):", st.label)) and m[1] in spec.poses
                and (root / spec.pose_sprite(m[1])).exists()
                and any(i.startswith("art/inbox/") and not (root / i).exists() for i in st.inputs)}
    told = set()
    stamp = now().strftime("%Y%m%d-%H%M%S")
    for st in steps:
        of_pose = re.match(r"pose ([^:]+):", st.label) if st.stage == "poses" else None
        chosen = everything or stage_selected(st.stage, wanted, spec) or bool(of_pose and of_pose.group(1) in one_pose)
        if not chosen and st.stage not in support:
            continue
        if not chosen and of_pose and of_pose.group(1) not in used_poses:
            continue
        if not chosen and of_pose and of_pose.group(1) in finished:
            if of_pose.group(1) not in told:
                told.add(of_pose.group(1))
                print(f"[kept] pose {of_pose.group(1)}: {spec.pose_sprite(of_pose.group(1))}  (its raw picture is not here)")
            continue
        existing = [o for o in st.outputs if (root / o).exists()]
        if existing and not (force and chosen):
            if len(existing) != len(st.outputs):
                raise SystemExit(f"{st.label}: only part of its outputs exist ({existing}); use --force on stage {st.stage}")
            print(f"[kept] {st.label}  ({', '.join(st.outputs)})")
            newer = stale(root, steps, spec.actions).get(st.outputs[0])
            if newer:
                print(f"!!!!!! 沿用舊的，來源已經改過，要加 --force：{', '.join(st.outputs)} 比 {', '.join(newer)} 舊")
            continue
        if st.argv is None and st.fn is None and st.lazy_argv is None:
            continue
        print(f"[{st.stage}] {st.label}")
        if dry:
            argv = st.argv
            if st.lazy_argv is not None:
                try:
                    argv = st.lazy_argv(root)
                except SystemExit as e:
                    argv = None
                    print(f"    (the arguments are known once the earlier steps have run: {e})")
            if argv:
                print("    " + show(argv))
            continue
        for o in st.outputs:
            if not inside(root, o):
                raise SystemExit(f"{o} would be written through a symlink outside {root}: refused")
        for o in existing:
            dst = root / "rejected" / "_replaced" / spec.slug / stamp / o
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(root / o), str(dst))
            print(f"    moved the old {o} to {dst.relative_to(root)}")
        for o in st.outputs:
            (root / o).parent.mkdir(parents=True, exist_ok=True)
        t_start = now()
        if st.fn is not None:
            st.fn(root)
        else:
            argv = st.lazy_argv(root) if st.lazy_argv is not None else st.argv
            print("    " + show(argv), flush=True)
            run(argv, root, st.ok_codes)
        took = (now() - t_start).total_seconds()
        if took >= 5:
            print(f"    ({took:.0f} s)", flush=True)
        missing = [o for o in st.outputs if not (root / o).exists()]
        if missing:
            raise SystemExit(f"{st.label}: ran, but {missing} was not written")


# ------------------------------------------------------------------------------------------------ takes

def read_all_takes(spec: Spec, root: Path) -> None:
    """Read every downloaded take of every pose that has no chosen take yet, and put them on one sheet to choose from."""
    import numpy as np
    from PIL import Image, ImageDraw
    rows = []
    for name, p in spec.poses.items():
        if p.get("given"):
            continue
        req = spec.pose_request_dir(name)
        k = 1
        while (root / on_disk(root, spec.pose_image(name, k))).is_file():
            img, rd, rn = on_disk(root, spec.pose_image(name, k)), spec.pose_read_dir(name, k), spec.pose_read_name(name)
            if img.endswith(".png"):
                if not (root / on_key(img)).exists():
                    run(alpha_argv(img, req), root, quiet=True)
                img = on_key(img)
            rec = {"pose": name, "take": k, "read": rd}
            if not (root / rd).exists() and "on" in p:
                try:
                    read_on_base(root, spec, name, read_argv(p, img, req, rn, rd), rd, quiet=True)
                except SystemExit as e:
                    rec["error"] = str(e)
            elif not (root / rd).exists():
                r = subprocess.run(read_argv(p, img, req, rn, rd, spec.d.get("master", {}).get("head")), cwd=root, capture_output=True, text=True)
                if r.returncode != 0:
                    rec["error"] = (r.stderr.strip() or r.stdout.strip())[-200:]
            j = root / rd / f"{rn}.json"
            if j.is_file():
                m = json.loads(j.read_text())
                rec.update(size=m.get("size"), masterAt=m.get("masterAt"), masterKeptShare=m.get("masterKeptShare"),
                           newColours=m.get("newColours"), sprite=f"{rd}/{rn}.png")
                if "stand" in m:        # "how": "beside": up to 2 cells off are kept as drawn, so say it
                    st = m["stand"]
                    rec["error"] = "; ".join(f"{k} {st['measured'][k]:g} (asked {st['asked'][k]})" for k in ("lift", "top")) + (
                        f"; head {m['head']['likeness']} alike, leans {m['head']['turnForward']:g}" if m.get("head") else "")
            rows.append(rec)
            k += 1
        if k == 1:
            rows.append({"pose": name, "take": None, "error": f"no file {spec.pose_image(name, 1)} (run intake first)"})
    master = Image.open(root / spec.master).convert("RGBA")
    z, pad, label = 5, 8, 14
    cells = [("master", master)] + [(f"{r['pose']} t{r['take']}" + (" *" if spec.poses[r['pose']].get('take') == r['take'] else ""),
                                     Image.open(root / r["sprite"]).convert("RGBA")) for r in rows if "sprite" in r]
    w = max(im.width for _, im in cells) * z + pad
    h = max(im.height for _, im in cells) * z + pad + label
    per_row = 6
    sheet = Image.new("RGBA", (w * min(per_row, len(cells)), h * ((len(cells) + per_row - 1) // per_row)), (90, 92, 104, 255))
    dr = ImageDraw.Draw(sheet)
    for i, (text, im) in enumerate(cells):
        x, y = (i % per_row) * w, (i // per_row) * h
        big = im.resize((im.width * z, im.height * z), Image.NEAREST)
        sheet.alpha_composite(big, (x + pad // 2, y + label + (h - label - big.height)))
        dr.text((x + 4, y + 1), text, fill=(255, 255, 0, 255))
    out = root / "review" / f"{spec.slug}-pose-takes.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)
    print(f"{'pose':<14}{'take':<6}{'size':<12}{'masterAt':<12}{'kept':<8}{'new colours':<12}note")
    for r in rows:
        print(f"{r['pose']:<14}{str(r.get('take')):<6}{str(r.get('size', '')):<12}{str(r.get('masterAt', '')):<12}"
              f"{str(r.get('masterKeptShare', '')):<8}{str(r.get('newColours', '')):<12}{r.get('error', '')}")
    print(f"look at {out.relative_to(root)} (every take beside the master, x{z}; * = the take in the spec), then write "
          f"\"take\": N for each pose in {spec.path.name}")


# ------------------------------------------------------------------------------------------------ report

LEG_BAND = 0.15                       # shins and feet: this share of the figure's height, from the ground up
LEG_LIGHT, LEG_DARK = 0.15, 0.25      # remind when the light / dark share moves this much on average (see leg_light)


def leg_light(master, frames: list, ground: float) -> dict | None:
    """The lower legs of every walk drawing against the master's: the share of dark, middle and light cells. The steps
    are the master's own (its lower-leg cells cut in three by light), the outline is left out, all arrays are RGBA.
    The clip reader can put boots or shins on the darkest colours; each colour is then still one of the character's, so
    the colour check passes, and only the shares show it. Measured on 8 walks (2026-12-24): the rejected goblin_2 walk
    lost 0.18 of its light share, six others at most 0.11, undead_knight 0.18. A reminder to look, not a verdict."""
    import numpy as np

    def cells(a, foot):
        op = a[..., 3] > 0
        q = np.pad(op, 1)
        inner = op & q[:-2, 1:-1] & q[2:, 1:-1] & q[1:-1, :-2] & q[1:-1, 2:]
        inner[:max(0, int(round(foot - LEG_BAND * height)))] = False
        return a[inner][:, :3] @ np.array([0.3, 0.59, 0.11])

    rows = np.nonzero((master[..., 3] > 0).any(axis=1))[0]
    height = int(rows[-1] - rows[0] + 1)
    own = cells(master, int(rows[-1]) + 1)
    if len(own) < 30:
        return None
    lo, hi = np.quantile(own, [1 / 3, 2 / 3])
    share = lambda v: [round(float(x), 3) for x in ((v <= lo).mean(), ((v > lo) & (v <= hi)).mean(), (v > hi).mean())]
    base = share(own)
    each = [share(v) if len(v) else None for v in (cells(f, ground) for f in frames)]
    seen = [e for e in each if e]
    if not seen:
        return None
    mean = [round(sum(e[k] for e in seen) / len(seen), 3) for k in range(3)]
    dark, light = round(mean[0] - base[0], 3), round(mean[2] - base[2], 3)
    says = ("darker" if light <= -LEG_LIGHT or dark >= LEG_DARK else "lighter" if light >= LEG_LIGHT or dark <= -LEG_DARK else None)
    worst = min((i for i, e in enumerate(each) if e), key=lambda i: each[i][2] - each[i][0])
    return {"rowsFromGround": round(LEG_BAND * height), "stepsAt": [round(float(lo), 1), round(float(hi), 1)], "master": base,
            "walk": mean, "drawings": each, "darkMoved": dark, "lightMoved": light, "darkestDrawing": worst, "says": says}


def upper_body_moved(master, drawing, height: int, ground: int) -> int:
    """How many rows the upper body of a drawing sits lower (+) or higher (-) than the master's. The master's rows from 45 % of
    its height up to its top are laid over the drawing, which is moved up to 4 rows up or down and 8 columns to the side; the
    move with the least colour difference counts (the same measure as tools/walk_level.py)."""
    import numpy as np

    def ink(p):
        return p[..., :3] * (p[..., 3:] > 0)
    rows = slice(ground - height - 4, ground - int(height * .45))
    want, got, best = ink(master)[rows], ink(drawing), []
    for dy in range(-4, 5):
        for dx in range(-8, 9):
            best.append((int(np.abs(want - np.roll(got, (-dy, -dx), (0, 1))[rows]).sum()), abs(dy), dy))
    return min(best)[2]


def off_the_ground(root: Path, slug: str, actions) -> tuple[list[str], list[str]]:
    """Which actions of a set do not stand where the master stands: (wrong, only noted).

    Two things are measured against the master, in cells: the lowest row of all the feet, and the upper body
    (upper_body_moved). Idle, attack and hurt start in the master's stance, so their first drawing counts; of a walk the
    lowest foot of all drawings and the average of the body, because the body goes up and down.
      too low   the feet AND the body are lower: the whole picture was set down too low. Wrong. Only the feet lower, the body
                where it was: the sole of a stepping foot, which nobody sees in the game. Noted, not wrong.
      too high  no foot of any drawing reaches the ground line: he floats, wrong whatever the body does (a walker who bends his
                knees may still have a low body). Or the feet are on it but the body is 0.75 or more higher on average."""
    import numpy as np
    from PIL import Image
    G, H, X, W = 230, 330, 240, 480                               # one canvas for all: ground line under row 229, anchor at column 240

    def laid(picture: Path, anchor):
        c = np.asarray(Image.open(picture).convert("RGBA")).astype(int)
        y, x, out = G - int(round(anchor[1])), X - int(round(anchor[0])), np.zeros((H, W, 4), int)
        out[y:y + c.shape[0], x:x + c.shape[1]] = c
        return out

    def rows(g):
        return np.where((g[..., 3] > 0).any(axis=1))[0]
    sprite = root / "sprites" / slug / f"{slug}.png"
    master = laid(sprite, json.loads(sprite.with_suffix(".json").read_text())["anchor"])
    height, wrong, noted = G - int(rows(master)[0]), [], []
    for action in actions:
        folder = root / "sets" / f"{slug}-px" / action
        files = sorted((folder / "clean").glob("frame_*.png"))
        if not files or not (folder / "motion.json").is_file():
            continue
        anchor = json.loads((folder / "motion.json").read_text())["anchor"]
        drawings = [laid(f, anchor) for f in (files if action == "walk" else files[:1])]
        feet = max(int(rows(g)[-1]) for g in drawings) - int(rows(master)[-1])
        body = float(np.mean([upper_body_moved(master, g, height, G) for g in drawings]))
        where = f"feet {abs(feet)} cell(s) {'below' if feet > 0 else 'above'} the master's" if feet else "feet right"
        where += f", body {abs(body):.1f} {'lower' if body > 0 else 'higher'}" if round(body, 1) else ", body right"
        if feet < 0 or (feet > 0 and body >= .25) or (feet == 0 and body <= -.75):
            wrong.append(f"{action} stands too {'low' if feet > 0 else 'high'} ({where})")
        elif feet > 0:
            noted.append(f"{action}: only the sole is lower ({where})")
    return wrong, noted


def report(root: Path, spec: Spec) -> None:
    import numpy as np
    from PIL import Image
    slug, d = spec.slug, spec.d
    facing = d["facing"]
    out: dict = {"slug": slug, "type": d["type"], "side": d["side"], "facing": facing, "actions": {}, "checks": [],
                 "reminders": []}
    master = np.array(Image.open(root / spec.master).convert("RGBA"))
    palette = {tuple(c) for c in master[master[..., 3] > 0][:, :3]}
    for n in spec.poses:
        f = root / spec.pose_sprite(n)
        if f.is_file():
            a = np.array(Image.open(f).convert("RGBA"))
            palette |= {tuple(c) for c in a[a[..., 3] > 0][:, :3]}
    game_args: list[str] = []
    for action, a in spec.actions.items():
        sd = root / spec.set_dir(action)
        if not (sd / "motion.json").is_file():
            out["actions"][action] = {"missing": True}
            continue
        m = json.loads((sd / "motion.json").read_text())
        anim = json.loads((sd / "package" / "animation.json").read_text()) if (sd / "package" / "animation.json").is_file() else {}
        frames = [np.array(Image.open(f).convert("RGBA")) for f in sorted((sd / "clean").glob("frame_*.png"))]
        rec = {"set": spec.set_dir(action), "drawings": len(frames), "durationsMs": m["durationsMs"], "totalMs": m["totalMs"],
               "loop": m["loopPolicy"], "cleanSize": m["frameSize"], "cellSize": anim.get("fallback", {}).get("cellSize"),
               "anchor": m["anchor"], "events": [{"name": e["name"], "atMs": e["atMs"], "drawing": drawing_at(m["durationsMs"], e["atMs"])}
                                                  for e in m.get("events", [])], "warnings": m.get("warnings", [])}
        # only the sprite's colours, alpha only 0 / 255
        soft = sum(int(((f[..., 3] > 0) & (f[..., 3] < 255)).sum()) for f in frames)
        line = tuple(int(m["line"][i:i + 2], 16) for i in (1, 3, 5)) if m.get("line") else None
        foreign = set()
        for f in frames:
            foreign |= {tuple(c) for c in f[f[..., 3] > 0][:, :3]} - palette - ({line} if line else set())
        rec["softAlphaCells"], rec["coloursNotInSprites"] = soft, len(foreign)
        if soft or foreign:
            out["checks"].append(f"{action}: {soft} half-transparent cells, {len(foreign)} colours that no sprite of the character has")
        # continuity: how far the figure's centre and silhouette move between neighbouring drawings
        jumps = []
        cents = []
        for f in frames:
            ys, xs = np.nonzero(f[..., 3] > 0)
            cents.append((float(xs.mean()), float(ys.mean())))
        ok_pairs = {tuple(p) for p in a.get("jumpOk", [])}
        n = len(frames)
        pairs = [(i, i + 1) for i in range(n - 1)] + ([(n - 1, 0)] if m["loopPolicy"] == "cycle" else [])
        for i, j in pairs:
            dx, dy = cents[j][0] - cents[i][0], cents[j][1] - cents[i][1]
            diff = int(((frames[i] != frames[j]).any(axis=2)).sum())
            big = (dx * dx + dy * dy) ** 0.5 > 2.5
            jumps.append({"from": i, "to": j, "centreMoves": [round(dx, 1), round(dy, 1)], "cellsThatDiffer": diff,
                          "flag": bool(big and (i, j) not in ok_pairs)})
        rec["continuity"] = jumps
        flagged = [f"{j['from']}->{j['to']} centre {j['centreMoves']}" for j in jumps if j["flag"]]
        if flagged:
            out["checks"].append(f"{action}: the figure's centre jumps more than 2.5 cells between " + "; ".join(flagged)
                                 + " (look at review.png; a wanted jump goes in jumpOk)")
        # where a pose's marked point (weapon tip, spell emitter) is in each drawing of the set
        if a["kind"] == "compose":
            fdir = a.get("framesDir", f"frames/{slug}-{action}-final")
            fj = root / fdir / "frames.json"
            if fj.is_file():
                sx, sy = json.loads(fj.read_text())["spriteAt"]
                x0, y0 = m["trimmedTo"][:2]
                pts = []
                for i, fr in enumerate(a["frames"]):
                    p = spec.poses.get(fr.get("pose", ""), {})
                    for kind in ("tip", "emitter"):
                        if kind in fr:          # given on the frame: cells from the MASTER's top-left (any frame, also a clip frame)
                            cx, cy = sx + fr[kind][0] - x0, sy + fr[kind][1] - y0
                        elif kind in p:         # given on the pose: cells of the pose sprite
                            ox, oy = pose_offset(root, spec, fr["pose"])
                            cx, cy = sx + ox + p[kind][0] - x0, sy + oy + p[kind][1] - y0
                        else:
                            continue
                        inside_frame = 0 <= cy < frames[i].shape[0] and 0 <= cx < frames[i].shape[1]
                        near = frames[i][max(0, cy - 3):cy + 4, max(0, cx - 3):cx + 4, 3] if inside_frame else np.zeros((1, 1))
                        pts.append({"drawing": i, "pose": fr.get("pose", f"clip {fr.get('clip')}:{fr.get('frame')}"), "kind": kind,
                                    "cell": [cx, cy], "fromAnchor": [cx + 0.5 - m["anchor"][0], cy + 0.5 - m["anchor"][1]],
                                    "opaque": bool(inside_frame and frames[i][cy, cx, 3] > 0), "nearFigure": bool((near > 0).any())})
                rec["points"] = pts
                if action == "attack":
                    for pt in pts:
                        flag = "--blade" if pt["kind"] == "tip" else "--emitter"
                        game_args += [flag, f"{pt['drawing']}:{pt['cell'][0]},{pt['cell'][1]}"]
        # the front-most cell of every drawing (what the game takes as the blade tip of the hit drawing)
        if action == "attack":
            fronts = []
            for i, f in enumerate(frames):
                ys, xs = np.nonzero(f[..., 3] > 0)
                fx = int(xs.max()) if facing == "right" else int(xs.min())
                rows = np.sort(ys[xs == fx])
                fy = int(rows[len(rows) // 2])
                fronts.append({"drawing": i, "cell": [fx, fy], "fromAnchor": [fx + 0.5 - m["anchor"][0], fy + 0.5 - m["anchor"][1]]})
            rec["frontMostCell"] = fronts
        # the walk's lower legs: as light as the master's?
        if action == "walk" and a["kind"] == "clip":
            legs = leg_light(master, frames, m["anchor"][1])
            if legs:
                rec["legLight"] = legs
                if legs["says"]:
                    out["reminders"].append(f"walk: the lower legs are {legs['says']} than the master's (light cells {legs['lightMoved']:+.0%}, "
                                            f"dark cells {legs['darkMoved']:+.0%} of the area; darkest drawing {legs['darkestDrawing']}): "
                                            f"put them beside the master, enlarged, before handing the walk in")
        out["actions"][action] = rec
    # the walk: how far the feet travel on the ground in one cycle
    for cname, c in spec.clips.items():
        mj = root / (spec.clip_frames(cname) + "-measure") / "measure.json"
        if c.get("measure") and mj.is_file():
            mm = json.loads(mj.read_text())
            walk = next((n for n, a in spec.actions.items() if a["kind"] == "clip" and a.get("clip") == cname), None)
            tot = out["actions"].get(walk, {}).get("totalMs")
            if tot:
                frames_in_cycle = round(tot / 1000.0 * float(mm["fps"]))
                stride = round(float(mm["cellsBackPerFrame"]) * frames_in_cycle, 2)
                out["walk"] = {"clip": cname, "cycleMs": tot, "videoFramesInCycle": frames_in_cycle,
                               "cellsBackPerFrame": mm["cellsBackPerFrame"], "strideCells": stride,
                               "speedPxPerSecond": mm["speedPxPerSecond"], "evenSteps": mm.get("evenSteps"),
                               "measureSuggests": mm.get("finish"), "warnings": mm.get("warnings", [])}
                game_args += ["--walk-stride", f"{stride:g}"]
    lu = root / d.get("lineup", {}).get("out", f"review/{slug}-lineup-sets") / "lineup.json"
    if lu.is_file():
        out["lineupVerdict"] = json.loads(lu.read_text()).get("verdict")
        off, sole_only = off_the_ground(root, slug, d["actions"])
        out["reminders"] += [f"ground line: {o}" for o in sole_only]
        # pixel_look's lineup measures the master over its lowest foot. An anchor that was set by hand (midway between the feet)
        # makes it say "differs" although nothing moved: then only the ground rows count.
        by_hand = "anchorFromFeet" in json.loads((root / "sprites" / slug / f"{slug}.json").read_text())
        if off:
            out["lineupVerdict"] = "differs"
            out["checks"] += [f"ground line: {o}" for o in off]
        elif by_hand or sole_only:
            out["lineupVerdict"] = "same"
        elif out["lineupVerdict"] != "same":
            out["checks"].append(f"lineup verdict is {out['lineupVerdict']} (must be same: every action on one ground line)")
    # the import command
    g = d.get("game", {})
    style = g.get("style", d["type"])
    cmd = ["$PY", "tools/export_sprite.py", "--side", d["side"], "--slug", g.get("slug", slug),
           "--set-root", f"$WS/sets/{slug}-px"]
    if style != "ranged":
        cmd += ["--style", style]
    keys = set()
    for cname in spec.clips:
        fj = root / spec.clip_frames(cname) / "frames.json"
        if fj.is_file():
            keys.add(json.loads(fj.read_text()).get("keyColor", "magenta"))
    if not keys:  # actions composed from poses have no clip: the key is the one the master was cut from
        mj = root / "sprites" / slug / f"{slug}.json"
        if mj.is_file():
            keys.add(json.loads(mj.read_text()).get("key", "magenta"))
    key = g.get("key") or next((KEY_HEX[k] for k in sorted(keys) if k != "magenta" and k in KEY_HEX), "#ff00ff")
    if len(keys) > 1 and not g.get("key"):
        out["checks"].append(f"the clips were keyed on different colours ({sorted(keys)}): set game.key to the one the import should clean")
    if key != "#ff00ff":
        cmd += ["--key", f"'{key}'"]
    if g.get("ramp"):
        cmd += ["--ramp", g["ramp"]]
    cmd += game_args + [str(x) for x in g.get("extraArgs", [])]
    cmd += ["--speck-review", f"$WS/review/game/{slug}-specks.png"]
    out["import"] = {"cwd": str(root), "command": " ".join(cmd),
                     "run": f"$PY tools/export.py {slug}"}
    if "projectile" in g:
        pj = g["projectile"]
        out["import"]["before"] = (f"$PY tools/cut_projectile.py --frame $WS/sets/{slug}-px/attack/clean/frame_{int(pj['frame']):03d}.png "
                                   f"--compare $WS/sets/{slug}-px/attack/clean/frame_{int(pj['compare']):03d}.png --cells \"{pj['cells']}\""
                                   + (f" --exclude \"{pj['exclude']}\"" if pj.get("exclude") else "")
                                   + f" --out {pj['png']} --review $WS/review/game/{slug}-arrow-cut.png")
    # packaging must not repaint the drawings (a bow string one cell wide turned black): tools/pack_check.py
    import runpy
    out["reminders"] += runpy.run_path(str(Path(__file__).with_name("pack_check.py")))["check"](root, slug, spec.actions)
    # `build` keeps what exists: a set made before its sprites were changed would pass with the old picture
    old = stale(root, plan(spec, root), spec.actions)
    for action in spec.actions:
        if spec.set_dir(action) in old:
            out["checks"].append(f"{action}: the set is older than what it is made from ({', '.join(old[spec.set_dir(action)])}): "
                                 f"build {slug} {action} --force")
    dst = root / "review" / f"{slug}-report.json"
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(json.dumps(out, indent=1, ensure_ascii=False))
    print_report(out)


def drawing_at(durations: list[int], at_ms: int) -> int:
    t = 0
    for i, ms in enumerate(durations):
        if at_ms < t + ms:
            return i
        t += ms
    return len(durations) - 1


def print_report(out: dict) -> None:
    print(f"\n===== {out['slug']} ({out['side']}, {out['type']}, faces {out['facing']}) =====")
    for action, r in out["actions"].items():
        if r.get("missing"):
            print(f"{action}: NOT BUILT")
            continue
        ev = ", ".join(f"{e['name']}={e['atMs']} ms (drawing {e['drawing']})" for e in r["events"]) or "none"
        print(f"{action}: {r['drawings']} drawings, {r['totalMs']} ms {r['loop']} ({csv(r['durationsMs'])}); clean {r['cleanSize']}, "
              f"cell {r['cellSize']}, anchor {r['anchor']}; events: {ev}")
        for pt in r.get("points", []):
            print(f"    drawing {pt['drawing']} ({pt['pose']}) {pt['kind']}: cell {pt['cell']}, from the feet anchor {pt['fromAnchor']}"
                  + ("" if pt["opaque"] or (pt["kind"] == "emitter" and pt["nearFigure"]) else
                     "   <-- this cell is EMPTY in the set: check the tip / emitter in the spec"))
        if "frontMostCell" in r:
            hit = next((e["drawing"] for e in r["events"] if e["name"] == "hit"), None)
            if hit is not None:
                f = r["frontMostCell"][hit]
                print(f"    hit drawing {hit}: front-most cell {f['cell']}, from the feet anchor {f['fromAnchor']}")
        worst = max(r["continuity"], key=lambda j: abs(j["centreMoves"][0]) + abs(j["centreMoves"][1]), default=None)
        if worst:
            print(f"    continuity: largest centre move {worst['centreMoves']} cells ({worst['from']}->{worst['to']}); "
                  f"cells that differ between neighbours: {csv(j['cellsThatDiffer'] for j in r['continuity'])}")
        if "legLight" in r:
            g = r["legLight"]
            pc = lambda v: "/".join(f"{x:.0%}" for x in v)
            print(f"    lower legs (bottom {g['rowsFromGround']} rows, no outline), dark/middle/light: master {pc(g['master'])}, walk {pc(g['walk'])}; "
                  f"darkest drawing {g['darkestDrawing']} {pc(g['drawings'][g['darkestDrawing']])}")
        for w in r["warnings"]:
            print(f"    finish warning: {w}")
    if "walk" in out:
        w = out["walk"]
        print(f"walk: the feet travel {w['strideCells']} cells (1x) on the ground in one cycle of {w['cycleMs']} ms "
              f"({w['cellsBackPerFrame']} x {w['videoFramesInCycle']} video frames; {w['speedPxPerSecond']} px/s; even steps: {w['evenSteps']})")
    if "lineupVerdict" in out:
        print(f"lineup verdict: {out['lineupVerdict']}")
    print("checks: " + ("all passed (colours, alpha, continuity, ground line)" if not out["checks"] else ""))
    for c in out["checks"]:
        print("  !! " + c)
    for c in out["reminders"]:
        print("  look: " + c)
    imp = out["import"]
    print("\nimport (copy; $PY and $WS as in section 13 of the plan):")
    print(f"  cd {imp['cwd']}")
    if "before" in imp:
        print("  " + imp["before"])
    print("  " + imp["command"])
    print("  " + imp["run"])


# ------------------------------------------------------------------------------------------------ sandbox, compare

def sandbox(spec: Spec, root: Path) -> None:
    """Make root a copy of the workspace in which every INPUT of the plan is a symlink to the real file or folder and
    every output is missing, so `build --root` makes all of them again without touching the real ones."""
    if root.resolve() == FORGE_ROOT.resolve():
        raise SystemExit("the sandbox cannot be the workspace itself")
    steps = plan(spec, FORGE_ROOT)      # planned on the workspace: the empty sandbox cannot tell a .png take from a .jpg
    outputs = [o for st in steps for o in st.outputs]
    made = 0
    for st in steps:
        for i in st.inputs:
            if any(i == o or i.startswith(o + "/") for o in outputs):
                continue
            src, dst = FORGE_ROOT / i, root / i
            if dst.is_symlink() or dst.exists():
                continue
            if not src.exists():
                raise SystemExit(f"input {i} does not exist in the workspace")
            dst.parent.mkdir(parents=True, exist_ok=True)
            os.symlink(src, dst)
            made += 1
    print(f"sandbox {root}: {made} input links")


def all_files(base: Path) -> list[Path]:
    if base.is_file():
        return [base]
    return sorted(p for p in base.rglob("*") if p.is_file())


def json_diff(a, b, path="") -> list[str]:
    if type(a) != type(b):
        return [path or "."]
    if isinstance(a, dict):
        out = []
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                out.append(f"{path}.{k}" if path else k)
            else:
                out += json_diff(a[k], b[k], f"{path}.{k}" if path else k)
        return out
    if isinstance(a, list):
        if len(a) != len(b):
            return [path + "[len]"]
        out = []
        for i, (x, y) in enumerate(zip(a, b)):
            out += json_diff(x, y, f"{path}[{i}]")
        return out
    return [] if a == b else [path or "."]


def compare(spec: Spec, root: Path) -> dict:
    steps = plan(spec, root)
    result = {"slug": spec.slug, "time": now().strftime("%Y-%m-%d %H:%M"), "sandbox": str(root), "groups": []}
    total = {"same": 0, "differ": 0, "notShipped": 0, "onlyShipped": 0}
    for st in steps:
        for o in st.outputs:
            mine, theirs = root / o, FORGE_ROOT / o
            if not mine.exists():
                continue
            g = {"stage": st.stage, "output": o, "same": 0, "differ": [], "notShipped": [], "onlyShipped": []}
            rel = lambda p, base: str(p.relative_to(base)) if p != base else p.name
            mf = {rel(p, mine): p for p in all_files(mine)}
            tf = {rel(p, theirs): p for p in all_files(theirs)} if theirs.exists() else {}
            for k, p in mf.items():
                if k not in tf:
                    g["notShipped"].append(k)
                elif p.read_bytes() == tf[k].read_bytes():
                    g["same"] += 1
                else:
                    item = {"file": k}
                    if k.endswith(".json"):
                        try:
                            item["jsonKeys"] = json_diff(json.loads(p.read_text()), json.loads(tf[k].read_text()))[:12]
                        except ValueError:
                            pass
                    elif k.endswith(".png"):
                        item["pixels"] = png_diff(p, tf[k])
                    g["differ"].append(item)
            g["onlyShipped"] = sorted(set(tf) - set(mf))
            for k in total:
                total[k] += g[k] if isinstance(g[k], int) else len(g[k])
            result["groups"].append(g)
    result["total"] = total
    (root / "compare.json").write_text(json.dumps(result, indent=1, ensure_ascii=False))
    print(f"\n===== rebuild of {spec.slug} against the shipped files =====")
    print(f"{'stage':<14}{'output':<52}{'same':>5}{'differ':>7}{'new':>5}{'only shipped':>13}")
    for g in result["groups"]:
        print(f"{g['stage']:<14}{g['output']:<52}{g['same']:>5}{len(g['differ']):>7}{len(g['notShipped']):>5}{len(g['onlyShipped']):>13}")
        for it in g["differ"]:
            print(f"      differs: {it['file']}  {it.get('jsonKeys', it.get('pixels', ''))}")
        if g["notShipped"]:
            print(f"      not in the shipped folder: {g['notShipped'][:6]}")
        if g["onlyShipped"]:
            print(f"      only in the shipped folder: {g['onlyShipped'][:6]}")
    print(f"total: {total['same']} files byte-identical, {total['differ']} differ, {total['notShipped']} not shipped, "
          f"{total['onlyShipped']} only shipped -> {root / 'compare.json'}")
    return result


def png_diff(a: Path, b: Path) -> str:
    import numpy as np
    from PIL import Image
    x, y = np.array(Image.open(a).convert("RGBA")), np.array(Image.open(b).convert("RGBA"))
    if x.shape != y.shape:
        return f"size {x.shape[1]}x{x.shape[0]} against {y.shape[1]}x{y.shape[0]}"
    n = int((x != y).any(axis=2).sum())
    return f"{n} pixels differ" if n else "same pixels, another encoding"


# ------------------------------------------------------------------------------------------------ requests

def need(d: dict, key: str, where: str):
    if key not in d or d[key] in ("", None, []):
        raise SpecError(f"{where}.{key} is missing: it is one of the conditions every pose request must state "
                        f"(see specs/README.md, prompt)")
    return d[key]


def pose_change(spec: Spec, name: str) -> str:
    """The text after THE ONLY CHANGE, with the conditions learned on goblin built in (plan section 2, ask-pose)."""
    pr = spec.d.get("prompt")
    if not pr:
        raise SpecError("`prompt` is missing (pronoun, identity, weapon, keep, noAdded)")
    p = spec.poses[name]
    where = f"poses.{name}"
    motion = need(p, "motion", where).strip().rstrip(";. ")
    mode = need(p, "weapon", where)
    subj = need(pr, "pronoun", "prompt")
    poss = {"he": "his", "she": "her", "it": "its"}[subj]
    facing = pr.get("facing", spec.d["facing"])
    identity = need(pr, "identity", "prompt")
    no_added = need(pr, "noAdded", "prompt").strip().rstrip(";. ")
    if "keep" not in pr:
        raise SpecError("prompt.keep is missing: list what must stay as it is (a shield, a quiver ...), or [] when there is nothing")
    parts = [motion]
    if "weapon" not in pr:
        raise SpecError("prompt.weapon is missing: describe the weapon, or write null and give prompt.unarmed (why)")
    w = pr["weapon"]
    if w is None:
        need(pr, "unarmed", "prompt")
        if mode != "none":
            raise SpecError(f"{where}.weapon must be none: the character holds nothing")
    else:
        noun = need(w, "noun", "prompt.weapon")
        if mode == "moves":
            n = need(w, "lengthCells", "prompt.weapon")
            parts.append(f"the {noun} keeps exactly its size, curve and design: {need(w, 'design', 'prompt.weapon')}, exactly as "
                         f"long as it is now (about {number_words(int(n))} pixels from {need(w, 'lengthFrom', 'prompt.weapon')} "
                         f"to the tip, NOT longer)")
            parts.append(f"nothing is left in the place where the {noun} was held before")
        elif mode == "still":
            parts.append(w.get("stillClause", f"the {noun} stays lowered in {need(w, 'heldIn', 'prompt.weapon')} exactly as it "
                                              f"is held now and exactly as long"))
        elif mode != "none":
            raise SpecError(f"{where}.weapon is moves, still or none")
    parts += [k.strip().rstrip(";. ") for k in pr["keep"]]
    parts.append(no_added)
    if mode == "still":
        parts.append(f"{subj} keeps exactly the same view facing {facing}")
    else:
        parts.append(f"{subj} keeps facing {facing} with {identity}")
    if spec.d["type"] == "cast" or pr.get("noEffects"):
        parts.append(need(pr, "noEffects", "prompt").strip().rstrip(";. "))
    feet = p.get("feet", pr.get("feet", "stay"))
    if feet == "stay":
        parts.append(f"{poss} feet stay exactly where they are" if mode == "still" else f"{poss} feet stay where they are")
    elif feet != "free":
        parts.append(feet.strip().rstrip(";. "))
    parts.append("nothing else changes")
    return "; ".join(parts)


def beside_argv(spec: Spec, name: str) -> list[str]:
    """The request of a pose in which the whole body moves (tools/pose_beside.py ask), from the same `prompt` of the spec. What only
    makes sense for a change of the stance is not used: `keep` (it says "in the same place"), `feet`, "nothing else changes"."""
    pr = spec.d.get("prompt")
    p, where = spec.poses[name], f"poses.{name}"
    if not pr:
        raise SpecError("`prompt` is missing (pronoun, identity, weapon, noAdded, swing)")
    clean = lambda t: t.strip().rstrip(";. ")
    motion, mode, st = clean(need(p, "motion", where)), need(p, "weapon", where), p["stand"]
    swing = p.get("swing", pr.get("swing"))         # of this pose (where they fly to), else the same for all poses
    if swing is None:
        raise SpecError(f"{where}.swing is missing (or prompt.swing for all poses): name the loose parts that swing (ribbon ends, sash ends, a braid) "
                        "and where they fly, each keeps its length in every pose; or \"\" when there are none")
    facing = pr.get("facing", spec.d["facing"])
    same = clean(need(pr, "identity", "prompt"))
    # a pose seen from behind has no face: its own `identity` stands in place of the whole sentence
    said = [clean(p["identity"]) if "identity" in p else f"it faces {facing} like the first figure, with {same}"]
    if pr.get("looks"):
        said.append(clean(pr["looks"]))
    if "weapon" not in pr:
        raise SpecError("prompt.weapon is missing: describe the weapon, or write null and give prompt.unarmed (why)")
    w = pr["weapon"]
    if w is None:
        need(pr, "unarmed", "prompt")
        if mode != "none":
            raise SpecError(f"{where}.weapon must be none: the character holds nothing")
    elif mode in ("moves", "still"):
        n = need(w, "lengthCells", "prompt.weapon")
        noun = need(w, "noun", "prompt.weapon")
        said.append(f"the {noun} keeps exactly its size, curve and design: {clean(need(w, 'design', 'prompt.weapon'))}")
        said.append(f"the whole {noun} is exactly as long as on the first figure, NOT longer: about {number_words(int(n))} squares from "
                    f"{need(w, 'lengthFrom', 'prompt.weapon')} at one end to its other end")
    elif mode != "none":
        raise SpecError(f"{where}.weapon is moves, still or none")
    said.append(clean(need(pr, "noAdded", "prompt")))
    if spec.d["type"] == "cast" or pr.get("noEffects"):
        said.append(clean(need(pr, "noEffects", "prompt")))
    said += [clean(t) for t in p.get("detail", [])]
    slot = [n for n, q in spec.poses.items() if beside(q)].index(name)
    argv = [PY, tool("pose_beside.py"), "ask", "--master", spec.master, "--pose", motion, "--lift", str(st["lift"]), "--top", str(st["top"]),
            "--slot", str(slot), "--facing", spec.d["facing"], "--background", pr.get("background", "transparent")]
    if swing:
        argv += ["--swing", clean(swing)]
    if "wide" in st:
        argv += ["--wide", str(st["wide"])]
    for t in said:
        argv += ["--detail", t[0].upper() + t[1:]]
    return argv


def state_path(root: Path, slug: str) -> Path:
    return root / "requests" / f"{slug}.json"


def load_state(root: Path, slug: str) -> dict:
    p = state_path(root, slug)
    return json.loads(p.read_text()) if p.is_file() else {"slug": slug, "requests": []}


def save_state(root: Path, state: dict) -> None:
    p = state_path(root, state["slug"])
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(state, indent=1, ensure_ascii=False))


def index_add(root: Path, entry: dict, log_file: str) -> None:
    p = root / log_file
    p.parent.mkdir(parents=True, exist_ok=True)
    entries = json.loads(p.read_text()) if p.is_file() else []
    if any(e["id"] == entry["id"] for e in entries):
        return
    entries.append(entry)
    tmp = p.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(entries, indent=1, ensure_ascii=False))
    os.replace(tmp, p)


def index_entry(spec: Spec, rid: str, purpose: str, image: bool, attachments: str, prompt_file: str, flat_file: str,
                ratio: str = "1:1", takes: int = 1) -> dict:
    return {"id": rid, "time": now().strftime("%Y-%m-%d %H:%M"), "timeSource": "date（tools/character.py requests 準備時）",
            "character": spec.slug, "purpose": purpose, "mode": "圖片" if image else "影片-影格",
            "model": "Nano Banana 3" if image else "Veo 3.1 Lite 影格",
            "settings": {"ratio": ratio, "resolution": "2k", "seconds": "不適用", "count": f"x{takes}"} if image else
                        {"ratio": "16:9", "resolution": "720p", "seconds": "8 秒", "count": "x1"},
            "attachments": attachments, "points": None, "result": None, "resultShort": None,
            "promptFile": prompt_file, "flatFile": flat_file, "status": "pending", "note": "tools/character.py"}


def put_upload(root: Path, src: str, name: str) -> str:
    dst = root / "upload" / name
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists() and dst.read_bytes() != (root / src).read_bytes():
        raise SystemExit(f"upload/{name} exists with other content: Flow finds files by name, so every upload name is used once")
    shutil.copy2(root / src, dst)
    return f"upload/{name}"


KEY_WORDS = r"(?:magenta|green|blue)"
CLEAR = ("Everything outside the figure's outline, including the gaps between its arms, its legs and its body, is fully "
         "transparent: the output is a PNG with a real alpha channel, with no colour, no shadow and nothing else behind the figure.")


def ask_transparent(root: Path, prompt_file: str, kind: str) -> None:
    """Rewrite the background sentences of a forge prompt: the attached picture stays on its key colour, the answer comes
    back transparent (12/22). The forge text is kept beside it as prompt-forge.txt. A wording this does not know stops
    here, so a prompt can never ask for both backgrounds."""
    p = root / prompt_file
    text = p.read_text(encoding="utf-8")
    if kind == "pose":
        subs = [(r"^Create exactly ONE square image\.", "Create exactly ONE square image with a fully transparent background."),
                (rf"The background stays the same flat pure {KEY_WORDS} \(#[0-9A-F]{{6}}\) everywhere, with no shadow and nothing else in the picture\.",
                 "The flat background of the attached image is removed. " + CLEAR)]
    elif kind == "master":
        subs = [(r"^Create exactly ONE wide landscape image \(3:2\),", "Create exactly ONE wide landscape image (3:2) with a fully transparent background,"),
                (rf"The background stays the same flat pure {KEY_WORDS} \(#[0-9A-F]{{6}}\) everywhere, there is no [a-z ]+ on the second figure, "
                 r"and there is no shadow, no floor, no glow, no text and nothing else in the picture\.",
                 "The flat background of the FIRST image is removed. " + CLEAR.replace("the figure's outline", "the outlines of the two figures")
                 .replace("its arms, its legs and its body", "their arms, legs and bodies").replace("behind the figure", "in the picture"))]
    else:
        subs = [(rf"generous empty {KEY_WORDS} margin", "generous empty transparent margin"),
                (rf"Background: solid flat pure {KEY_WORDS} #[0-9A-F]{{6}} everywhere outside the character, no shadow, no ground, no glow on the background\.",
                 "Background: fully transparent. " + CLEAR)]
    new = text
    for pattern, put in subs:
        new, n = re.subn(pattern, lambda _m, put=put: put, new, flags=re.M)
        if n != 1:
            raise SystemExit(f"{prompt_file}: the background sentence was not found ({pattern[:60]}...): the forge wording changed, "
                             f"update ask_transparent, or set prompt.background to \"key\"")
    p.with_name("prompt-forge.txt").write_text(text, encoding="utf-8")
    p.write_text(new, encoding="utf-8")


FOUR_LEGS = (
    (r"the feet stay on the same invisible ground line", "all FOUR feet stay on the same invisible ground line"),
    (r"Alternating left and right steps with heel contact, bent-knee passing and toe-off, one foot always supporting on the "
     r"original ground line, arms swinging opposite to the legs, small natural vertical weight transfer\.",
     "The one that walks has FOUR legs, and no arms swing: a calm four-beat walk in which the four legs step one after another, first a hind "
     "leg, then the front leg of the same side, then the other hind leg, then the other front leg. Each leg in its turn lifts its "
     "foot a little, swings forward with a bent knee, is set down flat on the original ground line and then slides backward along "
     "it; at least two feet are always on the ground line. The back stays level, with a small natural vertical weight transfer."),
    (r"one full left-right pair of steps about every 0\.8 seconds",
     "one full stride, in which each of the four legs steps once, about every 1.2 seconds"),
    (r"bring the feet back into the starting stance", "bring all four feet back into the starting stance"),
    (r"no hopping, skating, running, turning or sliding the whole image; both feet stay distinct and intact",
     "no hopping, trotting, galloping, rearing, skating, turning or sliding the whole image; all four legs stay distinct and intact"),
)


def hand_anchor(root: Path, master: str) -> list[str]:
    """`--anchor x,y` for a master whose anchor was set by hand (its json has `anchorNote`). Without it, prepare looks for the
    feet itself and takes the lower one, which is the rear foot when the two feet do not stand on the same row (ogre: 18 cells off)."""
    p = (root / master).with_suffix(".json")
    if not p.exists():  # a dry run before the master is read back
        return []
    d = json.loads(p.read_text())
    return ["--anchor", ",".join(f"{v:g}" for v in d["anchor"])] if d.get("anchorNote") else []


def ask_square_size(root: Path, req: str, height: int) -> None:
    """The master's prompt says how big one square of the second figure is, in place of "not more detailed than the first
    figure" (12/24: hellhound's first master came back drawn in squares of 16 px, twice as coarse as its ruler; the picture
    asked with this sentence did not). A wording this does not know stops here."""
    p = root / req / "prompt.txt"
    text = p.read_text(encoding="utf-8")
    cell = int(json.loads((root / req / "request.json").read_text(encoding="utf-8"))["cell"])
    old = "It is not more detailed than the first figure."
    if text.count(old) != 1:
        raise SystemExit(f"{req}/prompt.txt: the sentence about the detail of the second figure was not found once: the forge "
                         f"wording changed, update ask_square_size")
    if not (root / req / "prompt-forge.txt").exists():      # ask_transparent has kept the forge text already
        (root / req / "prompt-forge.txt").write_text(text, encoding="utf-8")
    p.write_text(text.replace(old, f"It is exactly as detailed as the first figure: every square of the second figure is {cell} px "
                              f"wide, the same as in the first figure, never a block of {2 * cell} px; the whole second figure is about "
                              f"{height} squares tall, and neighbouring squares outside the clothes differ in shade as often as in the first figure."),
                 encoding="utf-8")


OUTLINE_AFTER = "the same kind of shading and the same colour mood."


def ask_outline(root: Path, req: str) -> None:
    """Every master's prompt says that its outline is not pure black, that no shadow is filled with black, and that cloth is painted in solid
    areas (12/24: huntress came back with a black outline, black folds and clothes full of single light and dark squares). For the outline the
    words alone are not enough: see `master.line` and outline_is_dark. A wording this does not know stops here."""
    p = root / req / "prompt.txt"
    text = p.read_text(encoding="utf-8")
    if text.count(OUTLINE_AFTER) != 1:
        raise SystemExit(f"{req}/prompt.txt: the sentence about the kind of outline was not found once: the forge wording changed, update ask_outline")
    p.write_text(text.replace(OUTLINE_AFTER, OUTLINE_AFTER + " The outline of the second figure is one square wide, in a very dark brown or in the darkest "
                              "colour of this character, never pure black, and no shadow and no fold is filled with black. The clothes are calmer than on the "
                              "first figure: every piece of clothing is painted as one solid area in two or three flat colours, neighbouring squares inside it "
                              "mostly have the SAME colour, dark lines stand only at its edges, and no single light or dark squares are scattered inside it."), encoding="utf-8")


def outline_is_dark(root: Path, req: str) -> str | None:
    """The ruler's outline colour (`line` of request.json) when it is nearly black, else None. The ruler takes the darkest colour of the design,
    and the reading closes the new master's outline with the ruler's colour, so a nearly black ruler gives a black outline whatever the prompt says."""
    line = json.loads((root / req / "request.json").read_text(encoding="utf-8")).get("line")
    if not line:
        return None
    r, g, b = (int(line[i:i + 2], 16) for i in (1, 3, 5))
    return line if 0.2126 * r + 0.7152 * g + 0.0722 * b < DARK_LINE else None


TALL = re.compile(r"It is exactly as tall as the first figure: the top of its head .*? may rise above that line\.")
FACE = re.compile(r"The face reads at this size, as pixel artists draw it: .*?never a dot or a line smaller than one pixel\.")


def ask_words(root: Path, req: str, words: dict) -> None:
    """`master.words` of the spec: how big the figure is in squares, how the eyes are drawn, how the hair is shaded (12/24:
    two masters of scholar came back too tall or too fine, the third, asked with such sentences, was taken). `size` and
    `face` take the place of the forge's own sentences, so the prompt cannot say both that a feather may rise above the line and
    that nothing is above it, or ask for eyes of one pixel and of two squares. `crest` (squares) with `crestName` says the
    height to the top of the hair and what rises above it apart (no guarantee: measure the picture against the ruler anyway).
    With `size` or `crest` the prompt also says that the framing of the ruler is kept, unless `size` says it itself."""
    unknown("master.words", words, {"size", "face", "more", "crest", "crestName"})
    if ("crest" in words) != ("crestName" in words):
        raise SystemExit("master.words: `crest` and `crestName` go together")
    p = root / req / "prompt.txt"
    text = p.read_text(encoding="utf-8")
    r = json.loads((root / req / "request.json").read_text(encoding="utf-8"))
    columns, rows = r["master"]["size"]
    if "size" in words or "crest" in words:
        high = r["canvas"][1] / r["cell"]
        top, low = (round(100 * v / high) for v in (r["masterAt"][1], high - r["masterAt"][1] - rows))
        text, n = TALL.subn(f"It is exactly as tall as the first figure and NOT larger: the highest point of BOTH figures lies on one horizontal line, "
                            f"about {top} percent of the picture's height below the top edge, so that everything above that line is empty, and the soles "
                            f"of both lie on one line about {low} percent above the bottom edge.", text)
        if n != 1:
            raise SystemExit(f"{req}/prompt.txt: the forge's sentence about the height was not found once: update TALL")
        old = f"never a block of {2 * r['cell']} px; the whole second figure is about {rows_asked(text)} squares tall, and neighbouring"
        if text.count(old) != 1:
            raise SystemExit(f"{req}/prompt.txt: the sentence of ask_square_size was not found once: update ask_words")
        said = [words["size"].strip().rstrip(";. ").format(rows=rows, columns=columns, cell=r["cell"])] if "size" in words else []
        if "crest" in words:
            crest = words["crest"]
            if not isinstance(crest, int) or not 0 < crest < rows:
                raise SystemExit(f"master.words.crest: a whole number of squares from 1 to {rows - 1}")
            said.append(f"from the soles to the top of the hair the second figure is only {rows - crest} squares tall, and "
                        f"{words['crestName'].strip()} rises only {crest} squares above the hair, so that the whole second figure "
                        f"WITH it is {rows} squares tall")
        size = "; ".join(said)
        if "NOTHING of the second figure" not in size:  # 12/24: astronomer's first master came back 113 rows tall instead of 83; with this sentence 83
            size += (f"; the highest point of the second figure lies on the same horizontal line as the highest point of the first figure, and NOTHING "
                     f"of the second figure lies in the upper {top} percent of the picture")
        if "the framing of the FIRST image is kept" not in size:  # 12/24: ballista_engineer's first master came back zoomed in and centred, both figures 115 rows tall; with this sentence 82
            size = (f"the framing of the FIRST image is kept: nothing is zoomed in, cropped or moved to the middle, the first figure stays small in the "
                    f"lower LEFT corner, {r['masterAt'][0]} squares from the left edge, and the upper {top} percent of the picture stays completely empty; {size}")
        text = text.replace(old, f"never a block of {2 * r['cell']} px; {size}; and neighbouring")
    if "face" in words:
        text, n = FACE.subn(lambda _m: words["face"].strip(), text)
        if n != 1:
            raise SystemExit(f"{req}/prompt.txt: the forge's sentence about the face was not found once: update FACE")
    if "more" in words:
        end = words["face"].strip() if "face" in words else FACE.search(text).group(0)
        text = text.replace(end, end + " " + words["more"].strip())
    p.write_text(text, encoding="utf-8")


def rows_asked(text: str) -> str:
    m = re.search(r"the whole second figure is about (\d+) squares tall", text)
    return m.group(1) if m else "?"


def ask_four_legs(root: Path, prompt_file: str) -> None:
    """The walk template of pixel_motion.py prepare speaks of two legs and swinging arms; `legs: 4` of a walk request says
    the same things for four (the wording of the horse walks of 12/22, which came back usable). The template's text is kept
    beside it as prompt-forge.txt. A wording this does not know stops here, so a prompt can never ask for both."""
    p = root / prompt_file
    text = new = p.read_text(encoding="utf-8")
    for pattern, put in FOUR_LEGS:
        new, n = re.subn(pattern, lambda _m, put=put: put, new)
        if n != 1:
            raise SystemExit(f"{prompt_file}: the two-legged walk sentence was not found once ({pattern[:60]}...): the template "
                             f"changed, or the action is not `walk`; update FOUR_LEGS")
    was = sha256(p)
    p.with_name("prompt-forge.txt").write_text(text, encoding="utf-8")
    p.write_text(new, encoding="utf-8")
    job = p.with_name("registration_job.json")      # it records the prompt's hash
    job.write_text(job.read_text(encoding="utf-8").replace(was, sha256(p)), encoding="utf-8")


def put_flat(root: Path, prompt_file: str, name: str) -> str:
    dst = root / "upload" / name
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(flat((root / prompt_file).read_text(encoding="utf-8")), encoding="utf-8")
    return f"upload/{name}"


UNWRITTEN = "TO BE WRITTEN"        # tools/new_spec.py puts it in place of every sentence about the character that was copied


def unwritten(value, where: str) -> list[str]:
    """The fields below `where` that still say TO BE WRITTEN."""
    if isinstance(value, dict):
        return [f for k, v in value.items() for f in unwritten(v, f"{where}.{k}" if where else k)]
    if isinstance(value, list):
        return [f for i, v in enumerate(value) for f in unwritten(v, f"{where}[{i}]")]
    return [where] if isinstance(value, str) and UNWRITTEN in value.upper() else []


def stop_unwritten(spec: Spec, root: Path, names: list[str]) -> None:
    """Before anything is made or moved: no request may be built from a field that is not written yet."""
    d, left = spec.d, []
    want = lambda kind, name: not names or kind in names or name in names
    des = d.get("design") or {}
    if "spec" in des and want("design", "design") and (root / des["spec"]).is_file():
        left += unwritten(json.loads((root / des["spec"]).read_text(encoding="utf-8")), des["spec"])
    if want("master", "master"):
        left += unwritten(d.get("master"), "master")
    poses = {n: p for n, p in spec.poses.items() if "motion" in p and not p.get("given") and want("poses", n)}
    if poses:
        left += unwritten(d.get("prompt"), "prompt") + unwritten(poses, "poses")
    clips = {n: c["request"] for n, c in spec.clips.items() if c.get("request") and want("clips", n)}
    if clips:
        left += unwritten(d.get("subject"), "subject") + [f for n, q in clips.items() for f in unwritten(q, f"clips.{n}.request")]
    if left:
        raise SpecError(f"nothing was prepared, these fields still say {UNWRITTEN}: {', '.join(left)}"
                        + ("" if names else f". Or name only what is ready, e.g. requests {spec.slug} design"))


def next_take(root: Path, state: dict, stem: str) -> int:
    """The next free number of art/inbox/<stem>-take<N>: after every target of requests/<slug>.json and every picture that is there,
    so that `--again` and a request with other words never wait for the same file name."""
    names = [Path(t).name for r in state["requests"] for t in r.get("targets", [])] + [p.name for p in (root / "art/inbox").glob(f"{stem}-take*")]
    return max((int(m.group(1)) for m in (re.match(re.escape(stem) + r"-take(\d+)(?!\d)", n) for n in names) if m), default=0) + 1


def left_to_get(r: dict) -> int:
    return r["takes"] - len(r["downloads"])


def request_name(r: dict) -> str:
    return r.get("pose") or r.get("clip") or r["kind"]


def again(spec: Spec, root: Path, names: list[str], dry: bool) -> None:
    """The same prompt sent once more, because no picture so far is good: one more take of a request that was sent.
    (Another wording is another request: raise the pose's `round` and change `motion`.)"""
    state = load_state(root, spec.slug)
    if not names:
        raise SystemExit("--again needs the names: design, master, or poses")
    print("Send again in Flow, x1, the same prompt and pictures:")
    for name in names:
        rs = [r for r in state["requests"] if request_name(r) == name and r["kind"] != "video"]
        if not rs:
            raise SystemExit(f"{name}: no picture request was prepared (requests {spec.slug} {name})")
        if name in spec.poses and (fault := base_fault(root, spec, name)):
            raise SpecError(fault)
        r = rs[-1]
        if r["status"] != "downloaded":
            raise SystemExit(f"{r['id']}: still waits for {left_to_get(r)} download(s); intake first")
        t = Path(r["targets"][0])
        stem = re.sub(r"-take\d+$", "", t.stem)
        k = next_take(root, state, stem)
        target = str(t.with_name(f"{stem}-take{k}.jpg"))
        print(f"  {r['id']}, take {k}\n      附圖：{', '.join(Path(u).name for u in r['upload']) or '無'}\n      提示詞：{r['flat']}")
        if dry:
            continue
        r["takes"] += 1
        r["targets"] = r["targets"] + [target]
        r["status"] = "prepared"
        r["preparedAt"] = now().strftime("%Y-%m-%d %H:%M:%S")
        entries = json.loads(spec.prompt_log(root).read_text())
        e = dict(next(e for e in entries if e["id"] == r["id"]))
        e.update(id=f"{r['id']}-again{k}", time=now().strftime("%Y-%m-%d %H:%M"), settings={**e["settings"], "count": "x1"},
                 purpose=e["purpose"] + f"（同一句再出一張，take{k}）", points=None, result=None, resultShort=None, status="pending")
        index_add(root, e, *spec.log_args)
    if not dry:
        save_state(root, state)


def redo(spec: Spec, root: Path, names: list[str], dry: bool) -> None:
    """A request that was prepared but NOT sent, prepared again after the spec changed. The old files are moved to
    rejected/_replaced/, its pending prompt-log entry goes. One that was sent keeps its files: use --again or `round`."""
    state = load_state(root, spec.slug)
    if not names:
        raise SystemExit("--redo needs the names: design, master, poses or clips by name")
    stop_unwritten(spec, root, names)
    for name in names:                      # before the old files are moved away
        if "on" in spec.poses.get(name, {}):
            base_ready(root, spec, name)
    stamp = now().strftime("%Y%m%d-%H%M%S")
    for name in names:
        rs = [r for r in state["requests"] if request_name(r) == name]
        if not rs:
            raise SystemExit(f"{name}: nothing was prepared (requests {spec.slug} {name})")
        r = rs[-1]
        if r["downloads"] or r["status"] != "prepared":
            raise SystemExit(f"{r['id']}: a picture of it was downloaded already; use --again, or raise `round`")
        if r["kind"] == "master" and not r["id"].endswith("-t01"):
            raise SystemExit(f"{r['id']} was made by tools/master_resend.py: run that again with the next round, it replaces the files of a request that was not sent")
        m = spec.d.get("master", {})
        folder = r.get("requestDir") or {"design": spec.design_run,
                                         "master": m.get("request", f"art/pixel/{spec.slug}-ask-h{m.get('height')}")}.get(r["kind"]) or r.get("job")
        for rel in [folder, *r["upload"], r["flat"]]:
            if (root / rel).exists():
                dst = root / "rejected" / "_replaced" / spec.slug / stamp / rel
                print(f"  {rel} -> {dst.relative_to(root)}")
                if not dry:
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.move(str(root / rel), str(dst))
        if dry:
            continue
        state["requests"].remove(r)
        p = spec.prompt_log(root)
        left = [e for e in json.loads(p.read_text()) if not (e["id"] == r["id"] and e.get("status") == "pending")]
        tmp = p.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(left, indent=1, ensure_ascii=False))
        os.replace(tmp, p)
    if not dry:
        save_state(root, state)
        requests(spec, root, names, dry)


def requests(spec: Spec, root: Path, names: list[str], dry: bool) -> None:
    slug, d = spec.slug, spec.d
    stop_unwritten(spec, root, names)
    state = load_state(root, slug)
    have = {r["id"] for r in state["requests"]}
    made = []
    kinds = set(names) & {"design", "master", "poses", "clips"}
    want = lambda kind, name=None: not names or kind in kinds or (name in names)
    background = (d.get("prompt") or {}).get("background", "transparent")
    if background not in ("transparent", "key"):
        raise SpecError("prompt.background is transparent (the default) or key (the flat colour, cut out by the readers)")
    clear = background == "transparent"

    # a pose drawn on another pose waits for that one: said before anything is prepared
    for name, p in spec.poses.items():
        if "on" in p and "motion" in p and not p.get("given") and want("poses", name) and f"{slug}-ask-{spec.pose_req(name)}" not in have \
                and not (root / spec.pose_request_dir(name)).exists():
            try:
                base_ready(root, spec, name)
            except SpecError as e:
                raise SpecError(f"{plain(e)}. Nothing was prepared; the others go by name: requests {slug} <names>")

    # the design still (the clear picture that fixes the look)
    des = d.get("design")
    if des and want("design") and "spec" in des:
        run_dir = spec.design_run
        rid = f"{slug}-design-t{int(des.get('round', 1)):02d}"
        if rid not in have and not (root / run_dir).exists():
            if not (root / des["spec"]).exists():
                raise SpecError(f"{des['spec']} is not there yet: it holds the words of the design picture. "
                                f"How to write it: references/02-flow-images.md, without an old picture 02b-no-old-picture.md")
            words = json.loads((root / des["spec"]).read_text(encoding="utf-8"))
            if bool(des.get("ref")) != bool(words.get("identity_ref") or words.get("style_ref")):
                raise SpecError(f"`design.ref` and `identity_ref` of {des['spec']} go together: a character without an old picture has neither, "
                                f"or the prompt speaks of a picture that is not attached")
            if "key" in d:
                still_key = str(words.get("key", "#ff00ff")).lower()
                if still_key != KEY_HEX[d["key"]]:
                    raise SpecError(f"key is {d['key']} ({KEY_HEX[d['key']]}) but {des['spec']} says {still_key}: write the same colour in both")
            argv = [PY, str(MASTER_STILL), "prompt", "--spec", des["spec"], "--output-dir", run_dir]
            print(f"[design] {show(argv)}")
            if not dry:
                n, first = int(des.get("takes", 1)), next_take(root, state, slug)
                run(argv, root, quiet=True)
                if clear:
                    ask_transparent(root, f"{run_dir}/prompt.txt", "design")
                ups = [put_upload(root, des["ref"], Path(des["ref"]).name)] if des.get("ref") else []
                fl = put_flat(root, f"{run_dir}/prompt.txt", f"{slug}-design{spec.design_mark}-prompt-flat.txt")
                index_add(root, index_entry(spec, rid, "設定稿", True, f"參考圖：{des.get('ref', '無')}", f"{run_dir}/prompt.txt", fl, takes=n), *spec.log_args)
                made.append({"id": rid, "kind": "design", "requestDir": run_dir, "upload": ups, "flat": fl, "takes": n,
                             "targets": [f"art/inbox/{slug}-take{k}.jpg" for k in range(first, first + n)],
                             "flow": f"圖片 Nano Banana 3、1:1、2k、x{n}；{'附參考圖' if ups else '不附圖'}；下載原始大小（透明背景是 PNG）"})

    # the pixel master beside its ruler
    mas = d.get("master", {})
    if "height" in mas and want("master"):
        h = mas["height"]
        req = mas.get("request", f"art/pixel/{slug}-ask-h{h}")
        rid = f"{slug}-redraw-h{h}-t01"
        if rid not in have and not (root / req).exists():
            argv = [PY, str(PL), "ask-redraw", "--design", mas.get("design", f"art/master/{slug}"), "--height", str(h),
                    "--ruler", "pixel", "--cell", str(mas.get("cell", RULER_CELL)), "--output-dir", req, *spec.key_args]
            if "rulerColors" in mas:
                argv += ["--colors", str(mas["rulerColors"])]
            if "line" in mas:       # the ruler's outline colour, and so the outline of the new master
                argv += ["--line", mas["line"]]
            print(f"[master] {show(argv)}")
            if not dry:
                n = int(mas.get("takes", 1))
                run(argv, root, quiet=True)
                if clear:
                    ask_transparent(root, f"{req}/prompt.txt", "master")
                ask_square_size(root, req, h)
                ask_outline(root, req)
                if "words" in mas:
                    ask_words(root, req, mas["words"])
                ups = [put_upload(root, f"{req}/reference.png", f"{slug}-h{h}-ruler.png"),
                       put_upload(root, f"{req}/design.png", f"{slug}-h{h}-design.png")]
                fl = put_flat(root, f"{req}/prompt.txt", f"{slug}-h{h}-prompt-flat.txt")
                index_add(root, index_entry(spec, rid, f"像素母圖（redraw，{h} 列）", True,
                                            f"先尺規 {ups[0]}、後設定稿 {ups[1]}", f"{req}/prompt.txt", fl, ratio="3:2", takes=n), *spec.log_args)
                made.append({"id": rid, "kind": "master", "upload": ups, "flat": fl, "takes": n,
                             "targets": [f"art/inbox/{slug}-redraw-take{k}.jpg" for k in range(1, n + 1)],
                             "flow": f"圖片 Nano Banana 3、3:2、2k、x{n}；附圖順序：先 ruler 後 design；下載原始大小（透明背景是 PNG）"})
                if "line" not in mas and outline_is_dark(root, req):
                    print(f"    !! the ruler's outline is {outline_is_dark(root, req)}, nearly black, and the master gets the same one. Before sending: write a dark colour of "
                          f"this character in the spec, e.g. \"line\": \"#1e130f\" in `master`, then  $PY tools/character.py requests {slug} master --redo")
                if mas.get("beside"):
                    out = f"review/{slug}-lineup-h{h}"
                    if not (root / out).exists():
                        run([PY, str(PL), "lineup", "--master", mas["beside"], "--item", f"{req}/master.png", "--output-dir", out], root, quiet=True)
                        print(f"    height beside {mas['beside']}: look at {out}/lineup.png before sending")

    # the poses: one ask-pose request each, all in one batch
    for name, p in spec.poses.items():
        if p.get("given") or "motion" not in p or not want("poses", name):
            continue
        req_name = spec.pose_req(name)
        rid = f"{slug}-ask-{req_name}"
        req = spec.pose_request_dir(name)
        if rid in have or (root / req).exists():
            continue
        whole = beside(p)
        if whole:
            change = p["motion"]
            argv = beside_argv(spec, name)
        else:
            change = pose_change(spec, name)
            argv = [PY, str(PL), "ask-pose", "--master", base_ready(root, spec, name)[0] if "on" in p else spec.master, "--change", change]
            if "room" in p:
                argv += ["--room", p["room"]]
        argv += ["--output-dir", req, *spec.key_args]
        print(f"[pose {name}] {show(argv)[:260]} ...")
        if dry:
            print(f"    {'THE POSE' if whole else 'THE ONLY CHANGE'}: {change}")
            continue
        run(argv, root, quiet=True)
        if clear and not whole:         # pose_beside.py asks for the background itself
            ask_transparent(root, f"{req}/prompt.txt", "pose")
        if "on" in p:
            note_base(root, spec, name, req)
        takes = int(p.get("takes", 1))      # one picture; a pose that fails is sent again with a higher `round`
        up = put_upload(root, f"{req}/reference.png", f"{slug}-{req_name}-pose-ref.png")
        fl = put_flat(root, f"{req}/prompt.txt", f"{slug}-{req_name}-pose-prompt-flat.txt")
        index_add(root, index_entry(spec, rid, f"姿勢 {'整個人換位置' if whole else 'ask-pose'}{'，底圖是 ' + p['on'] if 'on' in p else ''}（{p.get('label', req_name)}）", True,
                                    f"reference.png（上傳名 {Path(up).name}）", f"{req}/prompt.txt", fl, takes=takes,
                                    **({"ratio": "3:2"} if whole else {})), *spec.log_args)
        made.append({"id": rid, "kind": "pose", "pose": name, "requestDir": req, "upload": [up], "flat": fl, "takes": takes,
                     "targets": [f"art/inbox/{slug}-{req_name}-take{k}.jpg" for k in range(1, takes + 1)],
                     "flow": f"圖片 Nano Banana 3、{'3:2' if whole else '1:1'}、2k、x{takes}；附 1 張參考圖；下載原始大小（透明背景是 PNG）"})

    # the video jobs: a walk pinned at its start, or a transition between two exact images
    for name, c in spec.clips.items():
        rq = c.get("request")
        if not rq or not want("clips", name):
            continue
        job = spec.clip_job(name)
        rid = f"{slug}-px-{name}-t01"
        if rid in have or (root / job).exists():
            continue
        subject = need(d, "subject", "spec")
        legs = rq.get("legs", 2)
        if legs not in (2, 4) or (legs == 4 and rq.get("kind", "walk") != "walk"):
            raise SpecError(f"clips.{name}.request.legs is 2 (the default) or 4, and 4 only for a walk")
        if rq.get("kind", "walk") == "walk":
            argv = [PY, str(PM), "prepare", "--sprite", spec.master, "--action", rq.get("action", "walk"), "--facing", d["facing"],
                    "--subject", subject, "--duration", str(rq.get("duration", 8)), "--extra", need(rq, "extra", f"clips.{name}.request"),
                    *hand_anchor(root, spec.master), "--output-dir", job]
            print(f"[clip {name}] {show(argv)[:260]} ...")
            if dry:
                continue
            run(argv, root, quiet=True)
            if legs == 4:
                ask_four_legs(root, f"{job}/prompt.txt")
            ups = [put_upload(root, f"{job}/input.png", f"{slug}-px-{name}-in.png")]
            att = f"開始＝{Path(ups[0]).name}（{job}/input.png）；結束不填"
            flow = "影片 → 影格 → Veo 3.1 - Lite、16:9、720p、8 秒、x1；只填「開始」，「結束」空著；面板寫 10 點才送"
            start_image = f"{job}/input.png"
        else:  # transition: start and end are two different exact images on one placement
            base = rq.get("baseJob", f"jobs/{slug}-px-attack")
            if not (root / base).exists():
                argv = [PY, str(PM), "prepare", "--sprite", spec.master, "--action", "attack", "--facing", d["facing"], "--subject", subject,
                        "--duration", "8", "--extra", rq.get("baseExtra", "One attack. No effects appear."), "--output-dir", base]
                print(f"[clip {name}] base job (never sent): {show(argv)[:200]} ...")
                if not dry:
                    run(argv, root, quiet=True)
            pose = need(rq, "pose", f"clips.{name}.request")
            argv = [PY, tool("pose_input.py"), "--job", base, "--pose", spec.pose_sprite(pose), "--out", job]
            if rq.get("poseIs", "end") == "start":
                argv += ["--start"]
            argv += ["--prompt-file", need(rq, "promptFile", f"clips.{name}.request")]
            print(f"[clip {name}] {show(argv)}")
            if dry:
                continue
            run(argv, root, quiet=True)
            stance_up = put_upload(root, f"{job}/input.png", f"{slug}-px-action-in.png")
            if rq.get("poseIs", "end") == "start":
                pose_up = put_upload(root, f"{job}/input-start.png", f"{slug}-{name}-start-in.png")
                ups, att = [pose_up, stance_up], f"開始＝{Path(pose_up).name}（精確 {pose} 姿勢）、結束＝{Path(stance_up).name}（站姿）"
                start_image = f"{job}/input-start.png"
            else:
                pose_up = put_upload(root, f"{job}/input-end.png", f"{slug}-{name}-end-in.png")
                ups, att = [stance_up, pose_up], f"開始＝{Path(stance_up).name}（站姿）、結束＝{Path(pose_up).name}（精確 {pose} 姿勢）"
                start_image = f"{job}/input.png"
            flow = "影片 → 影格 → Veo 3.1 - Lite、16:9、720p、8 秒、x1；「開始」「結束」照附圖欄；面板寫 10 點才送"
        fl = put_flat(root, f"{job}/prompt.txt", f"{slug}-{name}-prompt-flat.txt")
        index_add(root, index_entry(spec, rid, f"影片-{rq.get('label', name)}", False, att, f"{job}/prompt.txt", fl), *spec.log_args)
        made.append({"id": rid, "kind": "video", "clip": name, "job": job, "startImage": start_image, "upload": ups, "flat": fl,
                     "takes": 1, "targets": [c["file"]], "flow": flow})

    if dry:
        return
    stamp = now().strftime("%Y-%m-%d %H:%M:%S")
    for m in made:
        m.update(preparedAt=stamp, status="prepared", downloads=[])
    state["requests"] += made
    save_state(root, state)
    if not made:
        print("nothing new to prepare (every request of the spec exists already; a retake needs a higher `round`)")
        return
    print(f"\n{len(made)} request(s) prepared at {stamp}. Send them in Flow in this order (references/02-flow-images.md, 4), all before downloading:")
    for i, m in enumerate(made, 1):
        print(f" {i}. {m['id']}\n      設定：{m['flow']}\n      附圖（在 Flow 用檔名搜尋）：{', '.join(Path(u).name for u in m['upload']) or '無'}"
              f"\n      提示詞（單行，整段貼上）：{m['flat']}")
    twins = {}
    for m in state["requests"]:         # the new ones and those that still wait for their picture
        if m["kind"] == "pose" and m["status"] == "prepared":
            rj = json.loads((root / m["requestDir"] / "request.json").read_text())
            twins.setdefault((rj["cell"], tuple(rj["masterAt"])), []).append(m["pose"])
    for k, v in twins.items():
        if len(v) > 1 and set(v) & {m.get("pose") for m in made}:
            print(f" note: {', '.join(v)} have the same placement (cell {k[0]}, masterAt {list(k[1])}); intake tells them apart "
                  f"only by download order, so download them in this order. Or give one of them TWO more cells of `room` on one side "
                  f"(one is not always enough) and prepare it again with --redo")
    print(f"then: download every result (2K / 720p original) and run  $PY tools/character.py intake {slug}")


# ------------------------------------------------------------------------------------------------ intake

FLOW_NAME = re.compile(r"^(?P<title>.+?)_(?P<id>[0-9a-f]{8})(?: \(\d+\))?\.(?P<ext>jpe?g|png|webp|mp4)$", re.I)


def placement_score(picture, request_dir: Path) -> float:
    """Share of the master's cells that a downloaded picture shows in the same colour at the place THIS request put
    the master (cell size and masterAt of request.json). The right request scores high (the model keeps what the change
    does not name); a request with another placement scores low, because the figure sits somewhere else."""
    import numpy as np
    from PIL import Image
    rj = json.loads((request_dir / "request.json").read_text())
    master = np.asarray(Image.open(request_dir / rj["master"]["file"]).convert("RGBA")).astype(int)
    cw, ch = rj["canvas"]
    H, W = picture.shape[:2]
    if abs(W / H - cw / ch) > 0.02:
        return 0.0
    k = W / cw
    c = rj["cell"]
    mx, my = rj["masterAt"]
    ys, xs = np.nonzero(master[..., 3] > 0)
    px = np.clip(((mx + xs + 0.5) * c * k).astype(int), 0, W - 1)
    py = np.clip(((my + ys + 0.5) * c * k).astype(int), 0, H - 1)
    got = picture[py, px, :3].astype(int)
    return float((np.abs(got - master[ys, xs, :3]).sum(axis=1) < 90).mean())


def video_score(clip: Path, start_image: Path) -> float:
    """1 - mean absolute difference between the clip's first frame and the image the request pinned as its start."""
    import numpy as np
    from PIL import Image
    r = subprocess.run([FFMPEG, "-nostdin", "-loglevel", "error", "-i", str(clip), "-frames:v", "1", "-f", "image2pipe",
                        "-vcodec", "png", "-"], capture_output=True)
    if r.returncode != 0 or not r.stdout:
        return 0.0
    import io
    a = np.asarray(Image.open(io.BytesIO(r.stdout)).convert("RGB")).astype(int)
    b = np.asarray(Image.open(start_image).convert("RGB").resize((a.shape[1], a.shape[0]), Image.NEAREST)).astype(int)
    return 1.0 - float(np.abs(a - b).mean()) / 255.0


# A figure drawn in squares twice too big changes colour (nearly) only on every second column and row of the 1x grid. 12/24, all
# 33 masters so far: 31 good ones 0.50-0.51, the two bad ones 0.83 (hellhound, first try) and 0.70 (rock_troll, first try).
# The share of one-colour 2x2 blocks does not tell them apart: plain dark cloth gives 0.11-0.14, rock_troll's bad one only 0.18.
COARSE = 0.60
# One square of the master's ruler, px on the 1536 wide request; `cell` in `master` of a spec overrides it. pixel_look.py on its own takes
# the largest that fits. 12/24, all masters so far: with 8 px 1 of 29 came back in finer squares than its ruler (priestess), with 9 px
# 5 of 12 (scholar twice, shaman, dark_nun, goblin_archer's second). So 8 is the better start; it is not proven to be the reason.
RULER_CELL = 8
# an outline darker than this (0-255) is nearly black: huntress 4, ninja 11; the players that were taken have 15 to 36 (sorceress 9)
DARK_LINE = 14
# half of the figure lies in runs of one colour shorter than this share of a square: drawn too finely (huntress 0.31; every other master of 12/24 0.77 or more)
TOO_FINE = 0.5
# How far the rows Flow really drew may be from the rows asked for. 12/24: masters that were fine are off by 9 percent at most (naga 87 of 80).
ROWS_OFF = 0.10


def drawn_squares(picture: Path, req: Path) -> tuple[float, float, float] | None:
    """The square size of a downloaded master, measured on the picture itself and not on the ruler: (one square of the ruler, one square
    of the new figure, rows the new figure was drawn in), px of this picture. The reading always uses the ruler's squares, so a figure
    drawn in finer ones is read with cells left out, and nothing in the sprite says so. None: no figure beside the ruler.
    The colour changes of a pixel figure lie on the lines of its grid, so their strongest period is its square."""
    import numpy as np
    from PIL import Image
    r = json.loads((req / "request.json").read_text(encoding="utf-8"))
    a = np.asarray(Image.open(picture).convert("RGBA")).astype(int)
    on = a[..., 3] > 40
    if on.mean() > 0.98:        # a flat background instead of a transparent one
        on = np.abs(a[..., :3] - np.median(a[:8, :, :3].reshape(-1, 3), axis=0)).sum(axis=2) > 90
    ruler = r["cell"] * a.shape[1] / r["canvas"][0]
    left = int((r["masterAt"][0] + r["master"]["size"][0] + 3) * ruler)
    xs = np.where(on[:, left:].sum(axis=0) > 2)[0] + left
    if not len(xs):
        return None
    ys = np.where(on[:, xs[0]:xs[-1] + 1].sum(axis=1) > 2)[0]
    if not len(ys):
        return None
    b = a[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1, :3].sum(axis=2)
    lines = [np.abs(np.diff(b, axis=1)).sum(axis=0).astype(float), np.abs(np.diff(b, axis=0)).sum(axis=1).astype(float)]

    def strength(p: float) -> float:
        return sum(abs(((g - g.mean()) * np.exp(-2j * np.pi * np.arange(len(g)) / p)).sum()) / max(1.0, g.sum()) for g in lines)
    own = max(np.arange(0.35 * ruler, 1.6 * ruler, 0.02), key=strength)
    # half a square is a period of the same lines: when the double one is (nearly) as strong, that is the square
    while 2 * own < 1.6 * ruler:
        twice = max(np.arange(1.96 * own, 2.04 * own, 0.02), key=strength)
        if strength(twice) < 0.6 * strength(own):
            break
        own = twice
    return ruler, float(own), (ys[-1] - ys[0] + 1) / float(own)


def same_colour_runs(picture: Path, req: Path) -> float | None:
    """How long the runs of one colour are in the new figure, in squares of the ruler: half of the figure's area lies in runs at least this long
    (along its rows and its columns together). A plain median says nothing: every picture of Flow has specks of 1 px inside its squares, so it is
    1 px for the good ones too. A step of up to 8 in a channel is the same colour. None: no figure beside the ruler."""
    import numpy as np
    from PIL import Image
    r = json.loads((req / "request.json").read_text(encoding="utf-8"))
    a = np.asarray(Image.open(picture).convert("RGBA")).astype(int)
    on = a[..., 3] > 40
    if on.mean() > 0.98:        # a flat background instead of a transparent one
        on = np.abs(a[..., :3] - np.median(a[:8, :, :3].reshape(-1, 3), axis=0)).sum(axis=2) > 90
    ruler = r["cell"] * a.shape[1] / r["canvas"][0]
    left = int((r["masterAt"][0] + r["master"]["size"][0] + 3) * ruler)
    runs = []
    for b, m in ((a[:, left:, :3], on[:, left:]), (a[:, left:, :3].transpose(1, 0, 2), on[:, left:].T)):
        same = (np.abs(np.diff(b, axis=1)).max(axis=2) <= 8) & m[:, 1:] & m[:, :-1]
        for y in np.where(m.any(axis=1))[0]:
            cut = np.r_[0, np.where(~same[y])[0] + 1, b.shape[1]]
            runs.append(np.diff(cut)[m[y][cut[:-1]]])
    if not runs:
        return None
    long = np.sort(np.concatenate(runs))
    area = np.cumsum(long)
    return float(long[np.searchsorted(area, area[-1] / 2)] / ruler)


def coarse_grid(sprite: Path) -> float:
    """Of all colour changes between neighbouring cells of a 1x sprite, the share that falls on the same side of the grid (even
    or odd columns; even or odd rows; the lower of the two). About 0.5 = drawn in single squares, towards 1 = in 2x2 squares."""
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(sprite).convert("RGBA")).astype(int)
    a = np.where(a[..., 3:] > 0, a, 0)
    shares = []
    for b in (a, a.transpose(1, 0, 2)):
        n = (np.abs(b[:, 1:] - b[:, :-1]).sum(axis=2) > 24).sum(axis=0)
        even, odd = int(n[0::2].sum()), int(n[1::2].sum())
        shares.append(max(even, odd) / max(1, even + odd))
    return min(shares)


def look_at_master(root: Path, slug: str, picture: str, req: str, height: int) -> None:
    """First the size of the squares Flow really drew, and so the rows, against the rows asked for. Then read the picture the way
    `build <slug> master` does, in a folder that is thrown away, and say whether it is drawn in squares twice too big. It never
    stops the intake: a picture that cannot be read says so."""
    got = drawn_squares(root / picture, root / req)
    runs = same_colour_runs(root / picture, root / req)
    fine = runs is not None and runs < TOO_FINE
    if fine:
        print(f"  !! {picture}: drawn too finely: half of the figure lies in runs of one colour shorter than {runs:.2f} of a square (a good master: 0.77 or more). "
              f"The reading keeps one colour per square, so thin lines, eyes and cloth get lost or noisy. No grid was found that can be trusted: ignore "
              f"the size of the squares and the rows printed next, count the rows of the sprite")
    if got is None:
        print(f"  !! {picture}: no figure found beside the ruler, its squares were not measured")
    else:
        ruler, own, rows = got
        print(f"  {picture}: one square of the figure is {own:.1f} px, of the ruler {ruler:.1f} px: drawn in {rows:.0f} rows, asked {height}")
        if abs(rows / height - 1) >= ROWS_OFF:
            why = ("its squares are not the ruler's, so the reading leaves cells out (eyes, hair)" if abs(own / ruler - 1) > 0.05
                   else "its squares are the ruler's, the figure itself has the wrong height")
            print(f"  !! {rows / height - 1:+.0%} rows: {why}; look at the face before using it")
    with tempfile.TemporaryDirectory() as tmp:
        img = str(Path(tmp) / Path(picture).name)
        shutil.copy2(root / picture, img)
        steps = [alpha_argv(img, req)] if img.endswith(".png") else []
        img = on_key(img) if steps else img
        steps.append([PY, str(PL), "redraw", "--image", img, "--request", req, "--name", slug, "--output-dir", str(Path(tmp) / "read")])
        for argv in steps:
            r = subprocess.run(argv, cwd=root, capture_output=True, text=True)
            if r.returncode:
                print(f"  !! {picture}: could not be read as a pixel master: {(r.stderr or r.stdout).strip()[-300:]}")
                return
        share = coarse_grid(Path(tmp) / "read" / f"{slug}.png")
    print(f"  {picture}: {share:.2f} of its colour changes fall on every second line of the grid (drawn in single squares: 0.50)")
    if share > COARSE:
        print(f"  !! more than {COARSE:.2f}: the figure is drawn in squares twice too big; do not use it, send the master again")


def intake(spec: Spec, root: Path, downloads: Path, dry: bool, order: list[str] | None, since: str | None) -> None:
    import numpy as np
    from PIL import Image
    state = load_state(root, spec.slug)
    pending = [r for r in state["requests"] if r["status"] == "prepared"]
    if order:
        by_id = {r["id"]: r for r in pending}
        short = {r.get("pose") or r.get("clip") or r["kind"]: r for r in pending}
        pending = [by_id.get(o) or short.get(o) for o in order]
        if None in pending:
            raise SystemExit(f"--order names a request that is not waiting; waiting: {', '.join(by_id)}")
    if not pending:
        raise SystemExit("no request is waiting for a download (requests/<slug>.json)")
    t0 = dt.datetime.strptime(since or min(r["preparedAt"] for r in pending), "%Y-%m-%d %H:%M:%S").timestamp()
    used = {d["sha256"] for r in state["requests"] for d in r.get("downloads", [])}
    cands, seen = [], set()
    for f in sorted(downloads.iterdir(), key=lambda p: (p.stat().st_mtime, p.name)):
        if not f.is_file() or f.name.startswith(".") or f.suffix.lower() not in (".jpg", ".jpeg", ".png", ".webp", ".mp4"):
            continue
        if f.stat().st_mtime < t0:
            continue
        h = sha256(f)
        if h in used or h in seen:
            continue
        seen.add(h)
        cands.append({"file": f, "sha256": h, "video": f.suffix.lower() == ".mp4",
                      "title": (FLOW_NAME.match(f.name).group("title") if FLOW_NAME.match(f.name) else f.stem)})
    pics = [c for c in cands if not c["video"]]
    vids = [c for c in cands if c["video"]]
    assign: dict[str, list[dict]] = {r["id"]: [] for r in pending}
    problems = []
    # pictures of pose requests: by content
    pose_reqs = [r for r in pending if r["kind"] == "pose"]
    other_pic_reqs = [r for r in pending if r["kind"] in ("design", "master")]
    left = []
    table = []
    for c in pics:
        if not pose_reqs or order:
            left.append(c)
            continue
        pic = np.asarray(Image.open(c["file"]).convert("RGB"))
        scores = sorted(((placement_score(pic, root / r["requestDir"]), r["id"]) for r in pose_reqs), reverse=True)
        best, second = scores[0], scores[1] if len(scores) > 1 else (0.0, "")
        c["scores"] = scores
        table.append((c, best, second))
        if best[0] >= 0.30 and best[0] - second[0] >= 0.06:
            assign[best[1]].append(c)
        elif best[0] >= 0.30 and second[0] >= 0.30:
            c["twins"] = [s[1] for s in scores if best[0] - s[0] < 0.06]
            left.append(c)
        else:
            left.append(c)
    # same placement (twins) and non-pose pictures: by download order, pair by pair
    if order:
        queue = list(left)
        for r in pending:
            if r["kind"] != "video":
                assign[r["id"]] = queue[:left_to_get(r)]
                queue = queue[left_to_get(r):]
        left = queue
    else:
        for c in list(left):
            if "twins" in c:
                for r in pose_reqs:      # the order they were prepared (= printed, sent, downloaded), not the score's
                    rid = r["id"]
                    if rid in c["twins"] and len(assign[rid]) < left_to_get(r):
                        assign[rid].append(c)
                        c["byOrder"] = rid
                        left.remove(c)
                        break
        for r in other_pic_reqs:
            take = [c for c in left if "twins" not in c][:left_to_get(r)]
            assign[r["id"]] = take
            for c in take:
                left.remove(c)
                if len(other_pic_reqs) > 1:
                    c["byOrder"] = r["id"]
    for c in left:
        problems.append(f"picture {c['file'].name} matches no waiting request" + (f" (best {c['scores'][0]})" if "scores" in c else ""))
    # videos: by the first frame, else by order
    vreqs = [r for r in pending if r["kind"] == "video"]
    for c in vids:
        if not vreqs:
            problems.append(f"video {c['file'].name}: no video request is waiting")
            continue
        scores = sorted(((video_score(c["file"], root / r["startImage"]), r["id"]) for r in vreqs if len(assign[r["id"]]) < left_to_get(r)),
                        reverse=True)
        if not scores:
            problems.append(f"video {c['file'].name}: every video request has its clip already")
            continue
        if len(scores) > 1 and scores[0][0] - scores[1][0] < 0.01:
            scores.sort(key=lambda s: [r["id"] for r in vreqs].index(s[1]))     # same start image: download order
            c["byOrder"] = scores[0][1]
        assign[scores[0][1]].append(c)
        table.append((c, scores[0], scores[1] if len(scores) > 1 else (0.0, "")))
    print(f"{len(cands)} new file(s) in {downloads} since {dt.datetime.fromtimestamp(t0):%H:%M:%S}")
    for c, best, second in table:
        if c.get("byOrder", best[1]) != best[1]:         # the order gave it to the other one of two equal scores
            best, second = next(s for s in c["scores"] if s[1] == c["byOrder"]), best
        print(f"  {c['file'].name:<58} -> {best[1]:<34} {best[0]:.2f}   (next {second[0]:.2f} {second[1]})")
    for c in cands:
        if "byOrder" in c:
            print(f"  !! {c['file'].name} -> {c['byOrder']}：靠下載順序分的，請自己看圖確認")
    for r in pending:
        got = assign[r["id"]]
        if len(got) > left_to_get(r):
            problems.append(f"{r['id']}: {len(got)} files, {left_to_get(r)} expected ({', '.join(c['file'].name for c in got)})")
        if len(got) < left_to_get(r):
            print(f"  {r['id']}: {len(r['downloads']) + len(got)} of {r['takes']} downloaded so far")
        titles = {c["title"] for c in got}
        if len(titles) > 1:
            print(f"  note: {r['id']} got files with different Flow titles {sorted(titles)} (two generations?)")
    if problems:
        for p in problems:
            print("  !! " + p)
        raise SystemExit("nothing was copied. Fix the list above (delete a wrong download, or pass --order id,id,... in the "
                         "order the files were downloaded)")
    for r in pending:
        got = sorted(assign[r["id"]], key=lambda c: (c["file"].stat().st_mtime, c["file"].name))
        done = len(r["downloads"])
        for i, c in enumerate(got):
            target = r["targets"][done + i]
            if r["kind"] != "video" and c["file"].suffix.lower() != Path(target).suffix:
                target = str(Path(target).with_suffix(c["file"].suffix.lower()))
            print(f"  {c['file'].name} -> {target}")
            if dry:
                continue
            if (root / target).exists():
                raise SystemExit(f"{target} exists already: refused")
            (root / target).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(c["file"], root / target)
            r["downloads"].append({"from": c["file"].name, "sha256": c["sha256"], "to": target})
        if not dry and len(r["downloads"]) >= r["takes"]:
            r["status"] = "downloaded"
            r["downloadedAt"] = now().strftime("%Y-%m-%d %H:%M:%S")
    if not dry:
        save_state(root, state)
        mas = spec.d.get("master", {})
        for r in pending:
            if r["kind"] == "master":
                for c in assign[r["id"]]:
                    look_at_master(root, spec.slug, next(x["to"] for x in r["downloads"] if x["sha256"] == c["sha256"]),
                                   mas.get("request", f"art/pixel/{spec.slug}-ask-h{mas['height']}"), mas["height"])
        for r in pending:
            if r["status"] == "downloaded" and r["kind"] in ("design", "master"):
                print(f"next: look at {r['downloads'][-1]['to']}, write \"take\": N in `{r['kind']}`, then  $PY tools/character.py build {spec.slug} {r['kind']}")
        if any(r["kind"] == "pose" for r in pending):
            print(f"next: $PY tools/character.py build {spec.slug} takes   (reads every take; then choose and write \"take\" in the spec)")
        for r in pending:
            if r["status"] == "downloaded" and r["kind"] == "video":
                print(f"next: $PY tools/character.py build {spec.slug} clip:{r['clip']}")


# ------------------------------------------------------------------------------------------------ log

def take_number(path: str) -> int:
    return int(re.search(r"-take(\d+)", Path(path).name).group(1))


def takes_of(entry_id: str, r: dict, entries: list[dict]) -> set[int]:
    """The take numbers one prompt-log entry stands for: `<id>-again<N>` is take N, `<id>` is the takes that were not asked for again."""
    if entry_id != r["id"]:
        return {int(entry_id.rsplit("-again", 1)[1])}
    later = (re.fullmatch(re.escape(r["id"]) + r"-again(\d+)", e["id"]) for e in entries)
    return {take_number(t) for t in r["targets"]} - {int(m.group(1)) for m in later if m}


def log(spec: Spec, root: Path) -> None:
    """Fill the pending prompt-log entries of this character from the spec: points, which take was used, the note. Only the entry whose
    picture is the `take` of the spec says 採用, the other pictures say 未採用, a request that Flow refused to the end says 被擋."""
    p = spec.prompt_log(root)
    entries = json.loads(p.read_text())
    state = load_state(root, spec.slug)
    by_id = {r["id"]: r for r in state["requests"]}
    changed = 0
    for e in entries:
        r = by_id.get(re.sub(r"-again\d+$", "", e["id"]))
        if not r or e.get("status") == "done":
            continue
        if r["kind"] == "video":
            if r["status"] != "downloaded":
                continue
            c = spec.clips[r["clip"]]
            e["points"] = int(c.get("points", 10))
            e["resultShort"] = c.get("note", "已下載")
            e["result"] = c.get("note", "已下載")
        else:
            pose = r["kind"] == "pose"
            blk = spec.poses[r["pose"]] if pose else spec.d.get(r["kind"], {})
            tries = r.get("attempts", [])
            refused = left_to_get(r) > 0 and bool(tries) and tries[-1]["result"] != "ok"
            if r["status"] != "downloaded" and not refused:
                continue
            if "take" not in blk and not (pose and blk.get("note")):
                continue
            mine = takes_of(e["id"], r, entries)
            if refused and not mine & {take_number(d["to"]) for d in r["downloads"]}:
                short, text = "被擋", f"被擋：{tries[-1]['result']}"
            elif "take" not in blk or (pose and spec.pose_req(r["pose"]) != r["id"][len(f"{spec.slug}-ask-"):]):
                short = "沒採用（之後的輪次取代）"
                text = blk.get("note") or short
            elif int(blk["take"]) not in mine:
                short, text = "未採用", f"未採用（採用的是 take{blk['take']}）"
            else:
                short = f"採用（take{blk['take']}）"
                text = (blk.get("note") or short) + ("；刀尖用 tools/trim_blade.py 縮短" if pose and "trim" in blk else "")
            e.update(points=0, resultShort=short, result=text)
        e["status"] = "done"
        changed += 1
    tmp = p.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(entries, indent=1, ensure_ascii=False))
    os.replace(tmp, p)
    print(f"{changed} prompt-log entr{'y' if changed == 1 else 'ies'} filled in {p.relative_to(root)} (stays on this computer)")


# ------------------------------------------------------------------------------------------------ check, main

def design_todo(spec: Spec, root: Path) -> list[str]:
    """What is still missing before the master can be asked for: the description, the design still, and the copy `master.design` names."""
    slug, des, todo = spec.slug, spec.d.get("design", {}), []
    if "spec" not in des:
        return todo
    for key in ("spec", "ref"):
        if key in des and not (root / des[key]).is_file():
            todo.append(f"design.{key}: {des[key]} does not exist yet")
    approved = des.get("out", f"art/master/{slug}")
    if not (root / approved / "master_rgba.png").is_file():
        if not (root / spec.design_run).exists():
            todo.append(f"the design {approved}: no request yet (requests {slug} design -> Flow -> intake)")
        elif "take" not in des:
            todo.append(f"the design {approved}: prepared, no take chosen (Flow -> intake {slug}, then \"take\": N in `design` and build {slug} design)")
        else:
            todo.append(f"the design {approved}: not built (build {slug} design)")
    used = spec.d.get("master", {}).get("design", approved)
    if used != approved and not (root / used / "master_rgba.png").is_file():
        todo.append(f"master.design: {used} does not exist yet (tools/narrow_design.py {slug}, or a script of its own)")
    return todo


def check(spec: Spec, root: Path) -> None:
    d = spec.d
    left = unwritten({k: v for k, v in d.items() if k != "notes"}, "")
    print(f"{spec.path}: {spec.slug}, {d['side']}, {d['type']}, faces {d['facing']}")
    todo = []
    if not (root / spec.master).is_file():
        todo += design_todo(spec, root)
        todo.append(f"the pixel master {spec.master} does not exist yet (requests {spec.slug} master -> Flow -> intake -> build {spec.slug} master)")
    if left:
        todo.append(f"still {UNWRITTEN}: {', '.join(left)}")
    for name, p in spec.poses.items():
        if p.get("given"):
            continue
        if "motion" in p and not any(f.startswith(("prompt.", f"poses.{name}.")) for f in left):
            try:
                beside_argv(spec, name) if beside(p) else pose_change(spec, name)
            except SystemExit as e:
                todo.append(str(e))
        fault = base_fault(root, spec, name)
        if fault:
            todo.append(fault)
        if not (root / spec.pose_request_dir(name)).exists():
            todo.append(f"pose {name}: no request yet (requests {spec.slug})" + (f"; it is drawn on `{p['on']}`, which has to be read first" if "on" in p else ""))
        elif "take" not in p:
            todo.append(f"pose {name}: no take chosen (intake, build {spec.slug} takes, then \"take\": N)")
    for name, c in spec.clips.items():
        if not (root / c["file"]).is_file():
            todo.append(f"clip {name}: {c['file']} is not downloaded")
    for action, a in spec.actions.items():
        try:
            finish_argv(spec, action, "x", None)
        except SystemExit as e:
            todo.append(str(e))
        if a["kind"] == "compose":
            for f in a["frames"]:
                if "pose" in f and f["pose"] != "master" and f["pose"] not in spec.poses:
                    todo.append(f"actions.{action}: pose {f['pose']} is not in poses")
                if "clip" in f and f["clip"] not in spec.clips:
                    todo.append(f"actions.{action}: clip {f['clip']} is not in clips")
        if not (root / spec.set_dir(action)).exists():
            todo.append(f"action {action}: not built")
    if d["type"] == "melee" and "attack" in spec.actions:
        tips = [f.get("pose") for f in spec.actions["attack"].get("frames", []) if "tip" in spec.poses.get(f.get("pose", ""), {})]
        if len(tips) < 3:
            todo.append("melee: give `tip` [x, y] (cells of the pose sprite) for the poses before, at and after hit, so the "
                        "import gets --blade for the slash arc")
    if d["type"] == "cast" and "attack" in spec.actions:
        if not any("emitter" in spec.poses.get(f.get("pose", ""), {}) for f in spec.actions["attack"].get("frames", [])):
            todo.append("cast: give `emitter` [x, y] (cells of the pose sprite: where the spell appears) for the casting pose")
    print("nothing is missing" if not todo else "\n".join("  - " + t for t in todo))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    def common(p):
        p.add_argument("slug", help="specs/<slug>.json, or the path of a spec file")
        p.add_argument("--root", type=Path, default=FORGE_ROOT, help="workspace to work in (default: the real one)")
        return p
    common(sub.add_parser("check"))
    b = common(sub.add_parser("build"))
    b.add_argument("stages", nargs="*")
    b.add_argument("--force", action="store_true", help="make the outputs of the named stages again (the old ones are moved to rejected/_replaced/)")
    b.add_argument("--dry-run", action="store_true")
    b.add_argument("--overwrite-fixed-master", action="store_true", help="let --force replace a master that requests/<slug>-fix_master.py changed")
    common(sub.add_parser("report"))
    r = common(sub.add_parser("requests"))
    r.add_argument("names", nargs="*", help="design, master, poses, clips, or pose / clip names (default: everything not prepared yet)")
    r.add_argument("--again", action="store_true", help="the named requests (design, master, poses) once more with the same prompt: one more take")
    r.add_argument("--redo", action="store_true", help="the named requests were prepared but not sent, and the spec changed: prepare them again")
    r.add_argument("--dry-run", action="store_true")
    i = common(sub.add_parser("intake"))
    i.add_argument("--downloads", type=Path, default=Path.home() / "Downloads")
    i.add_argument("--dry-run", action="store_true")
    i.add_argument("--order", help="id,id,...: trust the download order instead of the content (each request takes as many files as it was sent for)")
    i.add_argument("--since", help="'YYYY-MM-DD HH:MM:SS': only files newer than this (default: when the requests were prepared)")
    common(sub.add_parser("log"))
    common(sub.add_parser("sandbox"))
    common(sub.add_parser("compare"))
    rb = sub.add_parser("rebuild")
    rb.add_argument("slug")
    rb.add_argument("--root", type=Path, help="default: experiments/rebuild/<slug>")
    o = ap.parse_args()
    spec = load_spec(o.slug)
    if o.cmd == "rebuild":
        root = (o.root or FORGE_ROOT / "experiments" / "rebuild" / spec.slug).resolve()
        if root.exists():
            raise SystemExit(f"{root} exists already (a rebuild starts from an empty folder)")
        root.mkdir(parents=True)
        sandbox(spec, root)
        build(spec, root, [], False, False)
        res = compare(spec, root)
        return 0 if res["total"]["differ"] == 0 else 3
    root = o.root.resolve()
    if o.cmd == "check":
        check(spec, root)
    elif o.cmd == "build":
        build(spec, root, o.stages, o.force, o.dry_run, o.overwrite_fixed_master)
    elif o.cmd == "report":
        report(root, spec)
    elif o.cmd == "requests":
        (again if o.again else redo if o.redo else requests)(spec, root, o.names, o.dry_run)
    elif o.cmd == "intake":
        intake(spec, root, o.downloads, o.dry_run, o.order.split(",") if o.order else None, o.since)
    elif o.cmd == "log":
        log(spec, root)
    elif o.cmd == "sandbox":
        root.mkdir(parents=True, exist_ok=True)
        sandbox(spec, root)
    elif o.cmd == "compare":
        compare(spec, root)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
