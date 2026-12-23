"""把罗马界面放进编译好的 sub2api 前端目录。"""
import os
import shutil
import subprocess
import sys

dist = sys.argv[1]
rome = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
theme = os.path.join(dist, "_theme")
shutil.copytree(os.path.join(rome, "theme", "public"), theme)
shutil.copytree(os.path.join(rome, "licenses"), os.path.join(theme, "licenses"))
shutil.copy(os.path.join(rome, "README.md"), os.path.join(theme, "licenses", "README.md"))

# 配色按这一版官方样式现算，要在改 index.html 之前做
palette = os.path.join(theme, "palette.css")
subprocess.run([sys.executable, "-I", os.path.join(rome, "theme", "gen_palette.py"), dist, palette, "--force"], check=True)
if os.path.getsize(palette) < 150_000:
    sys.exit("配色文件太小，官方样式结构可能变了")

index = os.path.join(dist, "index.html")
html = open(index, encoding="utf-8").read()
if html.count("</head>") != 1:
    sys.exit("index.html 里没有唯一的 </head>")
tags = "".join(f'<link rel="stylesheet" href="/_theme/{n}.css">' for n in ("palette", "theme"))
html = html.replace("</head>", tags + '<script src="/_theme/theme.js"></script></head>')
open(index, "w", encoding="utf-8", newline="\n").write(html)
shutil.copy(os.path.join(theme, "brand", "one-line.svg"), os.path.join(dist, "logo.svg"))
