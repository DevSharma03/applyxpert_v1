"""Build-time only (network available): compile a doc touching every allowlisted package + font shape so the Tectonic cache is complete for offline runtime."""

import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, "/srv")
from app.scan import ALLOWED_PACKAGES

BS = chr(92)
SIZES = "tiny scriptsize footnotesize small normalsize large Large LARGE huge Huge".split()
FAMS = ["", "bfseries", "sffamily", "sffamily" + BS + "bfseries", "scshape", "itshape", "ttfamily"]
sz = " ".join(f"{{{BS}{z}{BS}{f} Ag fi}}" for z in SIZES for f in FAMS)  # every size x shape: Latin Modern ships one file per optical size
pk = "\n".join(f"{BS}usepackage{{{p}}}" for p in sorted(ALLOWED_PACKAGES - {"hyperref", "fontspec", "geometry"}))
doc = r"""\documentclass[%OPT%]{article}
\usepackage{fontspec}
\usepackage{geometry}
\usepackage[hidelinks]{hyperref}
%PK%
\begin{document}
\section{S} Regular \textbf{b} \textit{i} \textbf{\textit{bi}} \textsc{sc} \textsf{sans \textbf{b} \textit{i} \textbf{\textit{bi}}} \texttt{mono} \url{http://x.y} \href{mailto:a@b.c}{m} \textcolor[HTML]{1F3A5F}{c}
\begin{itemize}\item a\end{itemize}
%SZ%
\end{document}
"""
d = Path(tempfile.mkdtemp())
for opt in ("10pt", "11pt", "12pt"):  # each size loads its own sizeNN.clo
    (d / "warm.tex").write_text(doc.replace("%PK%", pk).replace("%OPT%", opt).replace("%SZ%", sz))
    subprocess.run(["tectonic", "-X", "compile", "--untrusted", str(d / "warm.tex")], check=True)
