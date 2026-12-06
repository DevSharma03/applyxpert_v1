"""Host-side helper (needs jinja2): print {"templates": {name: rendered tex}} for sample_resume.json. The real renderer is T-018."""

import json
import pathlib
import sys

from jinja2 import Environment

ROOT = pathlib.Path(__file__).resolve().parent.parent
BS = chr(92)
SPECIAL = {
    BS: BS + "textbackslash{}",
    "&": BS + "&",
    "%": BS + "%",
    "$": BS + "$",
    "#": BS + "#",
    "_": BS + "_",
    "{": BS + "{",
    "}": BS + "}",
    "~": BS + "textasciitilde{}",
    "^": BS + "textasciicircum{}",
}


def tex(s) -> str:
    return "".join(SPECIAL.get(c, c) for c in str(s))


env = Environment()
env.filters["tex"] = tex
data = json.loads((ROOT / "tests" / "sample_resume.json").read_text(encoding="utf-8"))
out = {
    p.parent.name: env.from_string(p.read_text(encoding="utf-8")).render(**data) for p in sorted((ROOT / "templates").glob("*/main.tex"))
}
json.dump({"templates": out}, sys.stdout)
