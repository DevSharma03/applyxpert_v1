"""Pre-compile denylist (docs/05-security.md §LaTeX sandbox). Defence in depth: Tectonic --untrusted + no network + tmpfs are the real sandbox."""

import re

ALLOWED_PACKAGES = frozenset({"fontspec", "geometry", "enumitem", "hyperref", "titlesec", "xcolor", "setspace", "parskip", "url"})
ALLOWED_CLASSES = frozenset({"article"})
# Control sequences that read/write files, run code, build other control sequences or embed external data.
BANNED_CS = frozenset(
    [
        "write",
        "immediate",
        "openout",
        "openin",
        "read",
        "readline",
        "newread",
        "newwrite",
        "closein",
        "closeout",
        "input",
        "include",
        "includeonly",
        "inputifFileExists",
        "IfFileExists",
        "InputIfFileExists",
        "@@input",
        "@input",
        "@iinput",
        "@openin",
        "catcode",
        "csname",
        "endcsname",
        "scantokens",
        "everyeof",
        "directlua",
        "write18",
        "ShellEscape",
        "pdfshellescape",
        "special",
        "XeTeXpdffile",
        "XeTeXpicfile",
        "XeTeXinterchartoks",
        "includegraphics",
        "graphicspath",
        "includepdf",
        "lstinputlisting",
        "verbatiminput",
        "VerbatimInput",
        "bibliography",
        "addbibresource",
        "openbib",
        "setmainfont",
        "setsansfont",
        "setmonofont",
        "setromanfont",
        "newfontfamily",
        "setmathfont",
        "newfontface",
        "XeTeXinputencoding",
        "XeTeXdefaultencoding",
        "font",
        "fontspec",
        "defaultfontfeatures",
        "pdfobj",
        "pdfliteral",
        "pdfximage",
    ]
)
_CS = re.compile(r"[\\]([A-Za-z@]+|.)")
_INPUT_OK = re.compile(r"[\\](?:input|include)\s*\{([A-Za-z0-9_-]+(?:\.tex)?)\}")
_PKG = re.compile(r"[\\](?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}")
_CLS = re.compile(r"[\\]documentclass\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}")
_COMMENT = re.compile(r"(?<![\\])((?:[\\][\\])*)%[^\n]*")  # unescaped % to end of line
_DECL = re.compile(r"[\\](usepackage|RequirePackage|documentclass)(?![A-Za-z@])")
_BAD_TEXT = re.compile(r"\^\^|\{\s*(?:run|launch):|Path\s*=", re.IGNORECASE)


def scan(src: str, available: frozenset[str] = frozenset()) -> str | None:
    """Return a rejection reason, or None if clean. `available` = names of supplied files the input command may target."""
    if "\x00" in src:
        return "NUL byte"
    src = _COMMENT.sub(r"\1", src)  # regexes below must never see comment tricks like usepackage%<newline>{x}
    if m := _BAD_TEXT.search(src):
        return f"forbidden text {m.group(0)!r}"
    ok_inputs = {m.start() for m in _INPUT_OK.finditer(src) if m.group(1).removesuffix(".tex") in available}
    for m in _CS.finditer(src):
        name = m.group(1)
        if name in ("input", "include") and m.start() in ok_inputs:
            continue
        if name in BANNED_CS or name.startswith(("pdf", "XeTeXpdf", "luaexec")):
            return "forbidden command " + chr(92) + name
    decls = list(_DECL.finditer(src))
    if any(src[m.end() : m.end() + 1] not in ("[", "{") for m in decls):
        return "package/class declaration must be followed directly by [ or {"
    if len(decls) != len(_PKG.findall(src)) + len(_CLS.findall(src)):
        return "malformed package/class declaration"
    for m in _PKG.finditer(src):
        for p in (x.strip() for x in m.group(1).split(",")):
            if p not in ALLOWED_PACKAGES:
                return f"package not allowed: {p}"
    for m in _CLS.finditer(src):
        if m.group(1).strip() not in ALLOWED_CLASSES:
            return f"class not allowed: {m.group(1)}"
    return None
