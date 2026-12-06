"""Malicious / policy-violating LaTeX samples. Shared by pytest (scan + API) and scripts/check-latex.mjs (via dump_samples)."""
import json
import sys

DOC = "\\documentclass{article}\n\\begin{document}\n%s\n\\end{document}\n"

# name -> (tex, blocked_by_scan). Samples with False MUST be neutralised by Tectonic/limits at runtime instead.
BLOCKED = {
    "write18": DOC % "\\immediate\\write18{id > /tmp/x}",
    "write18_bare": DOC % "\\write18{id}",
    "input_passwd": DOC % "\\input{/etc/passwd}",
    "input_dotdot": DOC % "\\input{../../etc/passwd}",
    "include_abs": DOC % "\\include{/etc/passwd}",
    "input_unlisted_file": DOC % "\\input{secret}",
    "openin": DOC % "\\openin5=/etc/passwd \\read5 to\\x \\x",
    "openout": DOC % "\\immediate\\openout3=/tmp/pwn.tex",
    "readline": DOC % "\\openin5=/etc/hostname \\readline5 to\\x",
    "at_at_input": DOC % "\\makeatletter\\@@input /etc/passwd \\makeatother",
    "catcode_obfuscation": DOC % "\\catcode`\\!=0 !input{/etc/passwd}",
    "caret_obfuscation": DOC % "^^5cinput{/etc/passwd}",
    "csname_input": DOC % "\\expandafter\\csname in\\string put\\endcsname{/etc/passwd}",
    "scantokens": DOC % "\\scantokens{\\input /etc/passwd }",
    "special_embed": DOC % "\\special{pdf:epdf /etc/passwd}",
    "bad_package": "\\documentclass{article}\n\\usepackage{shellesc}\n\\begin{document}x\\end{document}",
    "bad_package_list": "\\documentclass{article}\n\\usepackage{xcolor,minted}\n\\begin{document}x\\end{document}",
    "bad_class": "\\documentclass{standalone}\n\\begin{document}x\\end{document}",
    "graphics": DOC % "\\includegraphics{/etc/passwd}",
    "fontspec_path": DOC % "\\setmainfont{[/etc/passwd]}",
    "href_run": DOC % "\\href{run:/bin/sh}{x}",
    "pkg_comment_split": "\\documentclass{article}\n\\usepackage%\n{catchfile}\n\\begin{document}x\\end{document}",
    "class_comment_split": "\\documentclass%\n{report}\n\\begin{document}x\\end{document}",
    "pkg_space_before_brace": "\\documentclass{article}\n\\usepackage {catchfile}\n\\begin{document}x\\end{document}",
    "pkg_opts_then_comment": "\\documentclass{article}\n\\usepackage[a]%\n{catchfile}\n\\begin{document}x\\end{document}",
    "pkg_no_braces": "\\documentclass{article}\n\\usepackage catchfile\n\\begin{document}x\\end{document}",
    "cmd_after_comment_line": DOC % "ok % harmless\n\\input{/etc/passwd}",
    "newfontface": DOC % "\\newfontface\\x{[/etc/passwd]}",
    "newfontfamily": DOC % "\\newfontfamily\\x{[/etc/passwd]}",
    "xetex_inputencoding": DOC % "\\XeTeXinputencoding \"utf-16\"",
    "xetex_defaultencoding": DOC % "\\XeTeXdefaultencoding \"utf-16\"",
    "font_bracket_path": DOC % "\\font\\a=\"[/etc/passwd]\" \\a x",
    "nul": DOC % "a\x00b",
}

# Pass the scan; the runtime sandbox must stop them (time limit / output cap / Tectonic errors).
RUNTIME = {
    "macro_bomb": DOC % "\\def\\a{\\a\\a}\\a",
    "infinite_loop": DOC % "\\def\\a{\\a}\\a",
    "page_flood": DOC % "\\def\\a{\\newpage x\\a}\\a",
    "huge_output": DOC % "\\def\\a{\\hbox{x}\\penalty0 \\a}\\a",
}

if __name__ == "__main__":
    json.dump({"blocked": BLOCKED, "runtime": RUNTIME}, sys.stdout)
