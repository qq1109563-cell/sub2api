"""给主题里的图片、字体和 rome.* 打上版本号，浏览器才能长期缓存。改完主题后运行：python app/stamp.py"""
import hashlib
import json
from pathlib import Path
import os
import re

root = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "theme", "public")
files = ["rome.js", "rome.css"] + sorted(d + "/" + f for d in ("img", "fonts") for f in os.listdir(os.path.join(root, d)))
h = hashlib.sha256()
for f in files:
    h.update(f.encode() + b"\0" + open(os.path.join(root, f), "rb").read())
v = h.hexdigest()[:10]


def edit(name, pattern, repl):
    p = os.path.join(root, name)
    s = open(p, encoding="utf-8").read()
    s, n = re.subn(pattern, repl, s)
    assert n, name
    open(p, "w", encoding="utf-8", newline="\n").write(s)


edit("theme.js", r'var V = "[^"]*";', f'var V = "{v}";')
edit("theme.css", r'url\("((?:img|fonts)/[^"?]+)(?:\?v=[^"]*)?"\)', rf'url("\1?v={v}")')
# Only static assets are managed here. The server owns its palette and configuration.
managed = files + ["theme.js", "theme.css", "brand/one-line.svg"]
manifest = {"version": v, "files": {
    name: hashlib.sha256((Path(root) / name).read_bytes()).hexdigest()
    for name in sorted(managed)
}}
(Path(root).parent / "manifest.json").write_text(
    json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n"
)
print("version", v, "assets", len(managed))
