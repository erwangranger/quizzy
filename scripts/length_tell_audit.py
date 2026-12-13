#!/usr/bin/env python3
"""Length-tell audit for Quizzy bank JSON files.

Flags every question whose correct_answer is LINE chars or more longer than
its longest distractor (the option-shape tell the design rules ban: the
correct answer must not stand out as the longest option).

Bars (issue #29 rulings):
  written rule : margin >= 16 against the longest distractor (the default)
  trim ruling  : margin >= 12 against the longest NON-joke distractor
                 (--exclude-last --line 12; joke = last option by convention,
                 confirm per bank before trusting --exclude-last)
  --both       : run both board bars and fail if either flags; this is what
                 `npm run validate:questions` enforces after the validate step.

Bank arguments may be files or directories; a directory expands to its
direct *.json children (non-recursive: the shipped scope is public/ and
questions/, while questions/pending/ stays out of the shipped gate).
Standard library only. Exit 0 = clean; 1 = any flag or unreadable file.
"""
import argparse
import json
import sys
from pathlib import Path


def audit(path, line, exclude_last):
    with open(path, encoding="utf-8") as f:
        bank = json.load(f)
    flags = []
    for i, q in enumerate(bank):
        correct = q.get("correct_answer") or ""
        distractors = [o for o in (q.get("incorrect_answers") or []) if o]
        if exclude_last and len(distractors) > 1:
            distractors = distractors[:-1]
        if not distractors:
            continue
        margin = len(correct) - max(len(o) for o in distractors)
        if margin >= line:
            flags.append((i, margin, (q.get("question") or "")[:70]))
    return flags


def expand(bank_args):
    files = []
    for arg in bank_args:
        p = Path(arg)
        if p.is_dir():
            files.extend(sorted(p.glob("*.json")))
        else:
            files.append(p)
    return files


def main(argv):
    p = argparse.ArgumentParser(description="Length-tell audit for Quizzy banks.")
    p.add_argument("banks", nargs="+", help="bank JSON files or directories")
    p.add_argument("--exclude-last", action="store_true",
                   help="drop each question's last option (joke) from the denominator")
    p.add_argument("--line", type=int, default=16,
                   help="flag margin (default 16; the trim ruling uses 12)")
    p.add_argument("--both", action="store_true",
                   help="run BOTH board bars: 16 incl-joke and 12 non-joke")
    args = p.parse_args(argv)
    files = expand(args.banks)
    if not files:
        print("no bank files found to audit")
        return 1
    bars = [(16, False), (12, True)] if args.both else [(args.line, args.exclude_last)]
    bad = False
    for line, excl in bars:
        label = f"line>={line}{' non-joke denominator' if excl else ''}"
        for path in files:
            try:
                flags = audit(path, line, excl)
            except (OSError, ValueError) as exc:
                print(f"{path}: UNREADABLE: {exc}")
                bad = True
                continue
            print(f"{path}: {len(flags)} flag(s) [{label}]")
            for i, margin, qtext in flags:
                print(f"  [{i}] +{margin}  {qtext}")
            bad = bad or bool(flags)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
