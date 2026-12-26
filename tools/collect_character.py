#!/usr/bin/env python3
"""Collect one character's files into a single folder, so the design, the pixel master and every action sit together.

    python tools/collect_character.py archer

Re-runnable: it copies whatever exists so far (forge's own working folders stay where they are, because the forge
tools record paths between them). Output: characters/<name>/
    01-design/        the clear design still (the look of the character; never shipped in the game)
    02-pixel-master/  the 1x pixel sprite made from the design (ruler, the model's redraw, the read-back sprite)
    03-actions/<act>/ per action: the video input, the prompt, the clip, the frames sheet and the finished set
"""
from __future__ import annotations

import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def cp(src: Path, dst: Path) -> None:
    if not src.exists():
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    if src.is_dir():
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(src, dst)
    else:
        shutil.copy2(src, dst)
    print("  +", dst.relative_to(ROOT))


def main(name: str) -> None:
    out = ROOT / "characters" / name
    print("collecting into", out)
    # 01 design
    d = ROOT / "art" / "master" / name
    for src, dst in [("source.jpg", "design-source.jpg"), ("source.png", "design-source.png"),
                     ("master.png", "design-on-key.png"), ("master_rgba.png", "design-cutout.png"),
                     ("prompt.txt", "design-prompt.txt")]:
        cp(d / src, out / "01-design" / dst)
    for ref in sorted((ROOT / "art" / "refs").glob(f"{name}-*")):
        cp(ref, out / "01-design" / f"old-{ref.name}")
    # 02 pixel master
    ask = next(iter(sorted((ROOT / "art" / "pixel").glob(f"{name}-ask-h[0-9]*"), reverse=True)), None)
    spr = ROOT / "sprites" / name
    if ask:
        cp(ask / "master.png", out / "02-pixel-master" / "ruler-1x.png")
        cp(ask / "reference.png", out / "02-pixel-master" / "ruler-sent-to-model.png")
        cp(ask / "prompt.txt", out / "02-pixel-master" / "redraw-prompt.txt")
    for take in sorted((ROOT / "art" / "inbox").glob(f"{name}-redraw-take*")):
        cp(take, out / "02-pixel-master" / f"model-{take.name}")
    cp(spr / f"{name}.png", out / "02-pixel-master" / f"{name}-1x.png")
    cp(spr / f"{name}.json", out / "02-pixel-master" / f"{name}-1x.json")
    for r in sorted((ROOT / "art" / "pixel").glob(f"{name}-redraw-t*")):
        chosen = (spr / f"{name}.png").exists() and (r / f"{name}.png").read_bytes() == (spr / f"{name}.png").read_bytes()
        if chosen:
            for f in ("review", "grounds", "how"):
                cp(r / f"{name}-{f}.png", out / "02-pixel-master" / f"{name}-{f}.png")
    for f in sorted((ROOT / "review").glob(f"{name}-pixel-master-*.png")):
        cp(f, out / "02-pixel-master" / f.name)
    # 03 actions: one folder per finished set (sets/<name>-px/<act>). The job of an action is jobs/<name>-px-<act>,
    # or, when an action was taken again, the retake with the highest number (jobs/<name>-px-hurt3 for hurt); the
    # failed takes stay in rejected/ and in the plan's spend log.
    sets_root = ROOT / "sets" / f"{name}-px"
    acts = sorted(p.name for p in sets_root.iterdir() if p.is_dir() and p.name != "idle-breath") if sets_root.exists() else []
    for act in acts:
        a = out / "03-actions" / act
        tries = [j for j in (ROOT / "jobs").glob(f"{name}-px-{act}*")
                 if j.name == f"{name}-px-{act}" or j.name[len(f"{name}-px-{act}"):].isdigit()]
        job = max(tries, key=lambda j: int(j.name[len(f"{name}-px-{act}"):] or 0)) if tries else None
        jact = job.name.split("-px-")[-1] if job else act
        if job:
            cp(job / "input.png", a / "video-input.png")
            cp(job / "input-end.png", a / "video-input-end.png")          # a transition clip: start != end
            cp(job / "prompt.txt", a / "video-prompt.txt")
            cp(job / "registration_job.json", a / "video-job.json")
        for clip in sorted((ROOT / "clips").glob(f"{name}-{act}-*.mp4")):
            cp(clip, a / clip.name)
        fr = ROOT / "frames" / f"{name}-{jact}"
        cp(fr / "frames-sheet.png", a / "frames-sheet.png")
        cp(ROOT / "frames" / f"{name}-{jact}-fixed" / "fix.json", a / "frames-fix.json")
        st = sets_root / act
        for f in ("review.png", "strip.png", "motion.json"):
            cp(st / f, a / f"final-{f}")
        cp(st / "package", a / "final-package")
        # a set composed from several takes (tools/compose_frames.py) and faces put back (tools/restore_face.py):
        # frames/<name>-<act>-final*/ ; then every retake job is kept under takes/<job>/ so each clip's input is there
        finals = sorted((ROOT / "frames").glob(f"{name}-{act}-final*"))
        for fin in finals:
            tag = fin.name[len(f"{name}-{act}-"):]
            cp(fin / "frames.json", a / f"composed-{tag}-frames.json")
            cp(fin / "restore-review.png", a / "face-restore-review.png")
            cp(fin / "restore.json", a / "face-restore.json")
        if finals:
            for j in tries:
                t = a / "takes" / j.name
                for src, dst in (("input.png", "video-input.png"), ("input-end.png", "video-input-end.png"),
                                 ("prompt.txt", "video-prompt.txt"), ("registration_job.json", "video-job.json")):
                    cp(j / src, t / dst)
                cp(ROOT / "frames" / f"{name}-{j.name.split('-px-')[-1]}" / "frames-sheet.png", t / "frames-sheet.png")
        # composed sets: every source named in frames/<name>-<act>-final*/frames.json (tools/compose_frames.py) is kept:
        # each transition clip's job (input / input-end / input-start / prompt), its clip, its frames sheet and colour fix,
        # and each exact key pose (sprites/<name>-<pose>/) with the ask-pose request, prompt and the model's takes
        for fin in finals:
            meta = __import__("json").loads((fin / "frames.json").read_text())
            seen, seen_pose = set(), set()
            for src in meta.get("sources", []):
                if "from" in src:
                    fdir = Path(src["from"]).name                      # e.g. spellblade-raise-fixed
                    base = fdir[:-len("-fixed")] if fdir.endswith("-fixed") else fdir
                    tag = base[len(name) + 1:]                          # raise, recover, cast, ...
                    if tag in seen or base.startswith(f"{name}-{act}-final"):
                        continue
                    seen.add(tag)
                    jobs = [j for j in (ROOT / "jobs").glob(f"{name}-px-{tag}*")]
                    for j in jobs:
                        t = a / "takes" / j.name
                        for s_, d_ in (("input.png", "video-input-start-or-stance.png"), ("input-end.png", "video-input-end.png"),
                                       ("input-start.png", "video-input-start.png"), ("prompt.txt", "video-prompt.txt"),
                                       ("registration_job.json", "video-job.json"), ("pose_input.json", "pose-input.json")):
                            cp(j / s_, t / d_)
                    for clip in sorted((ROOT / "clips").glob(f"{name}-{tag}*.mp4")):
                        cp(clip, a / "takes" / f"{name}-px-{tag}" / clip.name)
                    cp(ROOT / "frames" / base / "frames-sheet.png", a / "takes" / f"{name}-px-{tag}" / "frames-sheet.png")
                    cp(ROOT / "frames" / f"{base}-fixed" / "fix.json", a / "takes" / f"{name}-px-{tag}" / "frames-fix.json")
                elif "sprite" in src:
                    sdir = Path(src["sprite"]).parent
                    pose = sdir.name[len(name) + 1:] if sdir.name.startswith(name + "-") else None
                    if not pose or pose in seen_pose:
                        continue
                    seen_pose.add(pose)
                    for f in sorted(sdir.iterdir()):
                        cp(f, a / f"pose-{pose}" / f.name)
                    # a weapon shortened by tools/trim_blade.py: its before/after picture
                    cp(ROOT / "review" / f"{name}-{pose}-blade-trim.png", a / f"pose-{pose}" / "blade-trim-review.png")
                    for ask in sorted((ROOT / "art" / "pixel").glob(f"{name}-ask-{pose}*")):
                        tg = ask.name[len(f"{name}-ask-{pose}"):] or "-r1"
                        cp(ask / "reference.png", a / f"pose-{pose}" / f"pose-reference-sent-to-model{tg}.png")
                        cp(ask / "prompt.txt", a / f"pose-{pose}" / f"pose-prompt{tg}.txt")
                    for take in sorted((ROOT / "art" / "inbox").glob(f"{name}-{pose}-*take*")):
                        cp(take, a / f"pose-{pose}" / f"model-{take.name}")
        # a key pose drawn for an attack (the full draw): sprites/<name>-draw/
        if act == "attack" and (ROOT / "sprites" / f"{name}-draw").exists():
            for ask in sorted((ROOT / "art" / "pixel").glob(f"{name}-ask-draw*")):
                cp(ask / "reference.png", a / "pose-draw" / "pose-reference-sent-to-model.png")
                cp(ask / "prompt.txt", a / "pose-draw" / "pose-prompt.txt")
            for take in sorted((ROOT / "art" / "inbox").glob(f"{name}-draw-take*")):
                cp(take, a / "pose-draw" / f"model-{take.name}")
            for f in sorted((ROOT / "sprites" / f"{name}-draw").iterdir()):
                cp(f, a / "pose-draw" / f.name)
        # a pose drawn for the action (ask-pose -> the model's takes -> the read sprite): sprites/<name>-<act>/
        pose = ROOT / "sprites" / f"{name}-{act}"
        if pose.exists():
            # every round of the pose request (…-ask-hurt, …-ask-hurt-r2): the chosen sprite's json names its source
            for ask in sorted((ROOT / "art" / "pixel").glob(f"{name}-ask-{act}*")):
                tag = ask.name[len(f"{name}-ask-{act}"):] or "-r1"
                cp(ask / "reference.png", a / "pose" / f"pose-reference-sent-to-model{tag}.png")
                cp(ask / "prompt.txt", a / "pose" / f"pose-prompt{tag}.txt")
            for take in sorted((ROOT / "art" / "inbox").glob(f"{name}-{act}-take*")):
                cp(take, a / "pose" / f"model-{take.name}")
            for f in sorted(pose.iterdir()):
                cp(f, a / "pose" / f.name)
        # a walk: the measure record (footfalls, step, ground speed, legs.png) and the ground line taken out
        # (tools/strip_ground_line.py)
        if act == "walk":
            cp(ROOT / "frames" / f"{name}-walk-measure", a / "measure")
            cp(ROOT / "frames" / f"{name}-walk-noline" / "frames.json", a / "frames-noline.json")
        # parts put back from the master (tools/lock_parts.py): the per-frame record and the before/after picture
        cp(ROOT / "frames" / f"{name}-{act}-locked" / "lock.json", a / "lock.json")
        cp(ROOT / "review" / f"{name}-{act}-lock", a / "lock-review")
        # an action made with no video (tools/idle_frames.py): its drawings record and sheet; the comparison with a
        # video idle (review/<name>-idle-compare/)
        prog = ROOT / "frames" / f"{name}-{act}-prog"
        cp(prog / "frames.json", a / "program-frames.json")
        cp(prog / "sheet.png", a / "program-sheet.png")
        cp(ROOT / "review" / f"{name}-{act}-compare", a / "compare")
    # clips that no set uses (a transition that came back unusable): job, clip and frames sheet under _unused-takes/
    used = set(acts)
    for fin in sorted((ROOT / "frames").glob(f"{name}-*-final*")):
        try:
            meta = __import__("json").loads((fin / "frames.json").read_text())
        except (OSError, ValueError):
            continue
        for src in meta.get("sources", []):
            if "from" in src:
                fdir = Path(src["from"]).name
                base = fdir[:-len("-fixed")] if fdir.endswith("-fixed") else fdir
                used.add(base[len(name) + 1:])
    for clip in sorted((ROOT / "clips").glob(f"{name}-*-t[0-9]*.mp4")):
        tag = clip.name[len(name) + 1:].split("-t")[0]
        if tag in used or "_" in clip.name[:len(name) + 1]:
            continue
        u = out / "03-actions" / "_unused-takes" / tag
        cp(clip, u / clip.name)
        for j in sorted((ROOT / "jobs").glob(f"{name}-px-{tag}")):
            for s_, d_ in (("input.png", "video-input.png"), ("input-end.png", "video-input-end.png"),
                           ("input-start.png", "video-input-start.png"), ("prompt.txt", "video-prompt.txt"),
                           ("registration_job.json", "video-job.json")):
                cp(j / s_, u / d_)
        cp(ROOT / "frames" / f"{name}-{tag}" / "frames-sheet.png", u / "frames-sheet.png")
    b = ROOT / "sets" / f"{name}-px" / "idle-breath"
    if b.exists():
        for f in ("review.png", "strip.png", "motion.json"):
            cp(b / f, out / "03-actions" / "idle-breath (no video)" / f"final-{f}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "archer")
