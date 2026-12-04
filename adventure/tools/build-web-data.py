#!/usr/bin/env python3
"""Build the offline web port's classic data script from the Adventure sources."""

import argparse
import json
from pathlib import Path
import re


ADVENTURE = Path(__file__).resolve().parents[1]
OUTPUT = ADVENTURE / "web" / "data.js"

C_STRING = r'"(?:[^"\\]|\\.)*"'
C_FIELD = re.compile(rf"\s*({C_STRING}(?:\s*{C_STRING})*|NULL)\s*(?:,|$)")
DATA_ROW = re.compile(r"(-?\d+)(?:(?:\t| +)(.*))?")


def read_sections():
    sections = {}
    section = None
    for line in (ADVENTURE / "glorkz").read_text(encoding="ascii").split("\n"):
        if section is None:
            section = int(line)
            if section == 0:
                break
            sections[section] = []
        else:
            row = DATA_ROW.fullmatch(line)
            if row is None:
                raise ValueError(f"Invalid row in glorkz section {section}: {line!r}")
            number, value = row.groups()
            if number == "-1":
                section = None
            else:
                sections[section].append((int(number), value))
    if section != 0 or list(sections) != list(range(1, 13)):
        raise ValueError("Incomplete or unexpected glorkz sections")
    return sections


def c_initializer(header, name):
    source = (ADVENTURE / header).read_text(encoding="utf-8")
    match = re.search(rf"\b{name}\[\](?:\[\d+\])? = \{{\n(.*?)\n\}};", source, re.S)
    if match is None:
        raise ValueError(f"Missing initializer for {name} in {header}")
    return match[1]


def c_values(initializer):
    # These headers use C string literals with JSON-compatible escapes.
    values = []
    while initializer.strip():
        field = C_FIELD.match(initializer)
        if field is None:
            raise ValueError(f"Unexpected C initializer: {initializer!r}")
        token = field[1]
        values.append(None if token == "NULL" else "".join(
            json.loads(part) for part in re.findall(C_STRING, token)
        ))
        initializer = initializer[field.end():]
    return values


def c_indexed(header, name):
    prefix, *entries = re.split(r"(?m)^[ \t]*\[(\d+)\]\s*=\s*", c_initializer(header, name))
    if prefix.strip():
        raise ValueError(f"Expected designated entries in {name}")
    return {int(index): entry.strip().rstrip(",").rstrip()
            for index, entry in zip(entries[::2], entries[1::2])}


def translations(header, name):
    return {index: value for index, (value,) in
            ((index, c_values(entry)) for index, entry in c_indexed(header, name).items())}


def group_lines(lines):
    grouped = {}
    for number, value in lines:
        grouped.setdefault(number, []).append(value)
    return grouped


def text_pair(lines, zh):
    visible = []
    for line in lines:
        if line.startswith(">$<"):
            break
        visible.append(line)
    return [zh, "\n".join(visible)] if visible else None


def text_table(rows, zh):
    return {number: text_pair(lines, zh.get(number)) or [None, None]
            for number, lines in group_lines(rows).items()}


def object_table(rows, zh_rows):
    groups = {}
    states = None
    for number, text in rows:
        if 0 < number < 100:
            object_id = number
            states = groups[object_id] = {}
            slot = 0
        else:
            state, remainder = divmod(number, 100)
            if remainder or states is None:
                raise ValueError(f"Unexpected object state code: {number}")
            slot = state + 1
        states.setdefault(slot, []).append(text)

    objects = {}
    for object_id, states in groups.items():
        zh = zh_rows.get(object_id, [])
        objects[object_id] = [
            text_pair(states.get(slot, []), zh[slot] if slot < len(zh) else None)
            for slot in range(max(states) + 1)
        ]
    return objects


def build_data(sections):
    long = text_table(sections[1], translations("zh-rooms.h", "zh_long"))
    short = text_table(sections[2], translations("zh-rooms.h", "zh_short"))
    messages = text_table(sections[6], translations("zh-messages.h", "zh_messages"))
    zh_objects = {index: c_values(entry[1:-1]) for index, entry in
                  c_indexed("zh-objects.h", "zh_objects").items()}
    objects = object_table(sections[5], zh_objects)

    travel = {}
    for loc, fields in sections[3]:
        encoded_destination, *motions = map(int, fields.split())
        condition, destination = divmod(encoded_destination, 1000)
        travel.setdefault(loc, []).append({"c": condition, "d": destination, "v": motions})

    vocab = {}
    for code, fields in sections[4]:
        token = fields.split(maxsplit=1)[0].lower()
        vocab.setdefault(token, []).append(code)

    start = {}
    for object_id, fields in sections[7]:
        place, *fixed = map(int, fields.split())
        start[object_id] = [place, fixed[0] if fixed else 0]
    defaults = {verb: int(message) for verb, message in sections[8]}

    cond = dict.fromkeys(long, 0)
    for bit, locations in sections[9]:
        for loc in map(int, locations.split()):
            cond[loc] |= 1 << bit
    # linkdata() replaces, rather than combines, the mask at a forced location.
    for loc, exits in travel.items():
        if loc in long and exits[0]["v"][0] == 1:
            cond[loc] = 2

    hints = {hint: list(map(int, fields.split())) for hint, fields in sections[11]}
    zh_ranks = c_values(c_initializer("zh-ranks.h", "zh_ranks"))
    ranks = sorted([score, zh_ranks[index], "\n".join(lines)]
                   for index, (score, lines) in enumerate(group_lines(sections[10]).items(), 1))

    return {"long": long, "short": short, "messages": messages, "objects": objects,
            "travel": travel, "vocab": vocab, "start": start, "defaults": defaults,
            "cond": cond, "hints": hints, "ranks": ranks}


def render(data):
    def dump(value):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))

    fields = []
    for name, entries in data.items():
        if isinstance(entries, dict):
            rows = [f"    {dump(str(key))}: {dump(value)}" for key, value in sorted(entries.items())]
            opening, closing = "{", "}"
        else:
            rows = [f"    {dump(entry)}" for entry in entries]
            opening, closing = "[", "]"
        body = ",\n".join(rows)
        fields.append(f"  {dump(name)}: {opening}\n{body}\n  {closing}")
    payload = ",\n".join(fields)
    return ("// Generated by adventure/tools/build-web-data.py; do not edit.\n"
            f"globalThis.CaveData = {{\n{payload}\n}};\n").encode("utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="fail if data.js is out of date")
    args = parser.parse_args()
    generated = render(build_data(read_sections()))
    if args.check:
        if not OUTPUT.is_file() or OUTPUT.read_bytes() != generated:
            parser.exit(1, f"{OUTPUT} is out of date; rerun {Path(__file__).name}\n")
    else:
        OUTPUT.write_bytes(generated)


if __name__ == "__main__":
    main()
