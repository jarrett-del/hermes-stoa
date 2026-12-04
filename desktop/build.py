"""Joins the files in ``desktop/src`` into ``desktop/plugin.js``, the one file the app loads.

    python3 desktop/build.py            write desktop/plugin.js
    python3 desktop/build.py --check    say whether it is up to date, and change nothing

The page is written in the files in ``src``; ``plugin.js`` is made from them and is kept in the repository, so
whoever installs the plugin needs no build step. Edit the files in ``src``, run this, and commit both. A test
(``test_the_page_is_what_its_source_files_join_to``) fails when ``plugin.js`` is not what they join to.

The files are joined in the order of their names, with one blank line between them. They share one scope: a
name defined in one file is used in the next, as when they were one file. A ``.js`` file goes in as it is. A
``.css`` file is a real stylesheet, and goes in as a string the page puts in a ``<style>`` tag: ``10-css.css``
becomes ``const CSS = `…```, ``12-css-gtm.css`` becomes ``const CSS_GTM = `…```. A stylesheet may therefore hold
no backtick, no backslash and no ``${``.

Standard library only.
"""
from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "src"
OUT = HERE / "plugin.js"


def _styles_name(path: Path) -> str:
    """``12-css-gtm.css`` -> ``CSS_GTM``: the name the page knows that stylesheet by."""
    return path.stem.split("-", 1)[1].replace("-", "_").upper()


def bundle() -> str:
    """What ``plugin.js`` should be, from the files in ``src``."""
    parts = []
    for path in sorted(SRC.iterdir()):
        text = path.read_text(encoding="utf-8").strip("\n")
        if path.suffix == ".js":
            parts.append(text)
        elif path.suffix == ".css":
            for mark in ("`", "\\", "${"):
                if mark in text:
                    raise ValueError("%s holds %r, which a stylesheet kept in a string cannot" % (path.name, mark))
            parts.append("const %s = `\n%s\n`" % (_styles_name(path), text))
    return "\n\n".join(parts) + "\n"


def main(argv: list) -> int:
    made = bundle()
    if "--check" in argv:
        if OUT.read_text(encoding="utf-8") == made:
            print("desktop/plugin.js is up to date")
            return 0
        print("desktop/plugin.js is not what desktop/src joins to: run  python3 desktop/build.py")
        return 1
    OUT.write_text(made, encoding="utf-8")
    print("wrote desktop/plugin.js (%d lines from %d files)" % (made.count("\n"), len(list(SRC.iterdir()))))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
