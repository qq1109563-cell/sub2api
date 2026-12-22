#!/usr/bin/env python3
"""one-theme「换乘站」：配色重映射生成器（不改官方镜像，升级后自动重算）。

读取站点当前实际下发的全部 CSS（首页引用 + JS 里懒加载的分包 CSS），
把官方的 teal 主色 / slate 深色底 / 浅色底 映射成新配色，只输出“改了颜色的规则”。
- 主样式 index/vendor：同选择器、后加载即覆盖
- 懒加载分包：会在我们之后插入 <head>，所以改动声明加 !important
用法：gen_palette.py <站点根URL> <输出css>   （源 CSS 没变则跳过，返回码 0）
"""
import hashlib, json, os, re, sys, urllib.request, urllib.parse

BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8080"
OUT = sys.argv[2] if len(sys.argv) > 2 else "palette.css"
FORCE = "--force" in sys.argv

# ---------- 配色表 ----------
def hx(s):
    s = s.lstrip("#")
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))

TEAL = ["#f0fdfa", "#ccfbf1", "#99f6e4", "#5eead4", "#2dd4bf", "#14b8a6",
        "#0d9488", "#0f766e", "#115e59", "#134e4a", "#042f2e"]
NEON = ["#ecfbff", "#d2f4ff", "#a6e9ff", "#6fd8ff", "#38c0ff", "#0a9dff",
        "#0a7cff", "#2a5cf0", "#3b3fc4", "#312a8a", "#1d1652"]
STEPS = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"]
# 主色改为 CSS 变量（--ot-p500: "R G B"），换配色只需改变量，不用重新生成
PRIMARY = {hx(a): ("var", step) for a, step in zip(TEAL, STEPS)}

# 中性色全部落到 CSS 变量（值在 theme.css 里，深浅色各一套），换配色不用重新生成
def _vars(d):
    return {hx(k): ("var", v) for ks, v in d.items() for k in ks.split()}


_BG_DARK = {"#020617 #030712": "-d0", "#0f172a #111827": "-d1", "#1e293b #1f2937": "-d2", "#334155 #374151": "-d3"}
# 浅色底只在浅色规则里换；深色规则（选择器含 .dark）里的浅色底是有意为之，不动
SURFACE = _vars({"#ffffff": "-panel", "#f9fafb #f8fafc": "-soft", "#f3f4f6 #f1f5f9": "-soft2", **_BG_DARK})
SURFACE_IN_DARK = _vars(_BG_DARK)
BORDER = _vars({
    "#f3f4f6 #f1f5f9 #e5e7eb #e2e8f0": "-line", "#d1d5db #cbd5e1": "-line2",
    "#1e293b #1f2937 #334155 #374151": "-line", "#475569 #4b5563": "-line2",
})
_TX_MID = {"#6b7280 #64748b #9ca3af #94a3b8": "-ink3"}
# 浅色规则里的浅灰字一定是写在深色底上的（代码框、提示气泡），保持原色；深色规则反过来
TEXT = _vars({"#111827 #0f172a #030712 #1f2937 #1e293b": "-ink", "#374151 #334155 #4b5563 #475569": "-ink2", **_TX_MID})
TEXT_IN_DARK = _vars({"#f3f4f6 #f1f5f9 #e5e7eb #e2e8f0 #f9fafb #f8fafc": "-ink", "#d1d5db #cbd5e1": "-ink2", **_TX_MID})

# ---------- Tailwind 各色系保留明度，只改色相和浓度 ----------
FAMILIES = {
    # 色系: (目标色相, 浓度系数)。绿、黄、红表示状态；橙色（Claude 标签等）收成中性灰，让位给状态色
    "blue indigo": (264, 1.0), "sky cyan": (245, .9), "purple violet fuchsia pink": (278, .7),
    "emerald green lime": (160, .72), "yellow amber": (78, .72), "orange": (60, .12), "red rose": (20, .85),
}
TW = {
    "blue": "eff6ff dbeafe bfdbfe 93c5fd 60a5fa 3b82f6 2563eb 1d4ed8 1e40af 1e3a8a 172554",
    "indigo": "eef2ff e0e7ff c7d2fe a5b4fc 818cf8 6366f1 4f46e5 4338ca 3730a3 312e81 1e1b4b",
    "sky": "f0f9ff e0f2fe bae6fd 7dd3fc 38bdf8 0ea5e9 0284c7 0369a1 075985 0c4a6e 082f49",
    "cyan": "ecfeff cffafe a5f3fc 67e8f9 22d3ee 06b6d4 0891b2 0e7490 155e75 164e63 083344",
    "emerald": "ecfdf5 d1fae5 a7f3d0 6ee7b7 34d399 10b981 059669 047857 065f46 064e3b 022c22",
    "green": "f0fdf4 dcfce7 bbf7d0 86efac 4ade80 22c55e 16a34a 15803d 166534 14532d 052e16",
    "lime": "f7fee7 ecfccb d9f99d bef264 a3e635 84cc16 65a30d 4d7c0f 3f6212 365314 1a2e05",
    "yellow": "fefce8 fef9c3 fef08a fde047 facc15 eab308 ca8a04 a16207 854d0e 713f12 422006",
    "amber": "fffbeb fef3c7 fde68a fcd34d fbbf24 f59e0b d97706 b45309 92400e 78350f 451a03",
    "orange": "fff7ed ffedd5 fed7aa fdba74 fb923c f97316 ea580c c2410c 9a3412 7c2d12 431407",
    "red": "fef2f2 fee2e2 fecaca fca5a5 f87171 ef4444 dc2626 b91c1c 991b1b 7f1d1d 450a0a",
    "rose": "fff1f2 ffe4e6 fecdd3 fda4af fb7185 f43f5e e11d48 be123c 9f1239 881337 4c0519",
    "purple": "faf5ff f3e8ff e9d5ff d8b4fe c084fc a855f7 9333ea 7e22ce 6b21a8 581c87 3b0764",
    "violet": "f5f3ff ede9fe ddd6fe c4b5fd a78bfa 8b5cf6 7c3aed 6d28d9 5b21b6 4c1d95 2e1065",
    "fuchsia": "fdf4ff fae8ff f5d0fe f0abfc e879f9 d946ef c026d3 a21caf 86198f 701a75 4a044e",
    "pink": "fdf2f8 fce7f3 fbcfe8 f9a8d4 f472b6 ec4899 db2777 be185d 9d174d 831843 500724",
}


def _to_oklch(rgb):
    import math
    l = [(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (v / 255 for v in rgb)]
    m = [(.4122214708 * l[0] + .5363325363 * l[1] + .0514459929 * l[2]) ** (1 / 3),
         (.2119034982 * l[0] + .6806995451 * l[1] + .1073969566 * l[2]) ** (1 / 3),
         (.0883024619 * l[0] + .2817188376 * l[1] + .6299787005 * l[2]) ** (1 / 3)]
    L = .2104542553 * m[0] + .7936177850 * m[1] - .0040720468 * m[2]
    a = 1.9779984951 * m[0] - 2.4285922050 * m[1] + .4505937099 * m[2]
    b = .0259040371 * m[0] + .7827717662 * m[1] - .8086757660 * m[2]
    return L, math.hypot(a, b)


def _from_oklch(L, C, h):
    import math
    while True:
        a, b = C * math.cos(math.radians(h)), C * math.sin(math.radians(h))
        m = [(L + .3963377774 * a + .2158037573 * b) ** 3, (L - .1055613458 * a - .0638541728 * b) ** 3,
             (L - .0894841775 * a - 1.2914855480 * b) ** 3]
        rgb = [4.0767416621 * m[0] - 3.3077115913 * m[1] + .2309699292 * m[2],
               -1.2684380046 * m[0] + 2.6097574011 * m[1] - .3413193965 * m[2],
               -.0041960863 * m[0] - .7034186147 * m[1] + 1.7076147010 * m[2]]
        if all(-.0005 <= c <= 1.0005 for c in rgb) or C < .002:
            break
        C *= .97  # 超出屏幕色域就降一点浓度
    out = []
    for c in rgb:
        c = min(1, max(0, c))
        out.append(round(255 * (12.92 * c if c <= .0031308 else 1.055 * c ** (1 / 2.4) - .055)))
    return tuple(out)


LINES = {}
for _names, (_h, _k) in FAMILIES.items():
    for _n in _names.split():
        for _c in TW[_n].split():
            _L, _C = _to_oklch(hx(_c))
            LINES[hx(_c)] = _from_oklch(_L, _C * _k, _h) + (1.0,)

BG_PROPS = {"background-color", "background"}
BORDER_PROPS = {"border-color", "border-top-color", "border-right-color", "border-bottom-color",
                "border-left-color", "border-x-color", "border-y-color"}

RE_RGB_SP = re.compile(r"rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:/\s*([^)]*?(?:\([^)]*\))?[^)]*))?\)")
RE_RGBA = re.compile(r"rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+%?))?\s*\)")
RE_HEX = re.compile(r"#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b")


def fmt_var(step, a):
    a_s = ("%.3f" % a).rstrip("0").rstrip(".") if isinstance(a, float) else a
    if a_s in ("1", 1):
        return "rgb(var(--ot-p%s))" % step
    return "rgb(var(--ot-p%s) / %s)" % (step, a_s)


def fmt(r, g, b, a):
    a_s = ("%.3f" % a).rstrip("0").rstrip(".") if isinstance(a, float) else a
    if a_s in ("1", 1):
        return "rgb(%d %d %d)" % (r, g, b)
    return "rgb(%d %d %d / %s)" % (r, g, b, a_s)


def mix_alpha(t_a, orig):
    """t_a: 目标基础透明度；orig: 原透明度（数字或表达式字符串或 None）"""
    if orig is None or orig == "":
        return t_a
    if isinstance(orig, float):
        return round(t_a * orig, 3)
    o = orig.strip()
    try:
        v = float(o[:-1]) / 100 if o.endswith("%") else float(o)
        return round(t_a * v, 3)
    except ValueError:
        return o if t_a == 1.0 else "calc(%s * %s)" % (("%.3f" % t_a).rstrip("0"), o)


def solidify(t):
    """固定列/表头等需要不透明：把半透明目标色预先叠到页面底色上。"""
    r, g, b, a = t
    base = (11, 11, 13) if r + g + b < 384 else (255, 255, 255)
    return tuple(round(c * a + bc * (1 - a)) for c, bc in zip((r, g, b), base)) + (1.0,)


def remap_value(val, table, solid=False):
    changed = False

    def lookup(rgb):
        t = table.get(rgb)
        if t and solid and t[0] != "var":
            return solidify(t)
        return t or PRIMARY.get(rgb) or LINES.get(rgb)

    def sp(m):
        nonlocal changed
        t = lookup((int(m.group(1)), int(m.group(2)), int(m.group(3))))
        if not t:
            return m.group(0)
        changed = True
        if t[0] == "var":
            return fmt_var(t[1], mix_alpha(1.0, m.group(4)))
        return fmt(t[0], t[1], t[2], mix_alpha(t[3], m.group(4)))

    def cm(m):
        nonlocal changed
        t = lookup((int(m.group(1)), int(m.group(2)), int(m.group(3))))
        if not t:
            return m.group(0)
        changed = True
        if t[0] == "var":
            return fmt_var(t[1], mix_alpha(1.0, m.group(4)))
        return fmt(t[0], t[1], t[2], mix_alpha(t[3], m.group(4)))

    def hm(m):
        nonlocal changed
        h = m.group(1)
        if len(h) in (3, 4):
            h = "".join(c * 2 for c in h)
        rgb = tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
        t = lookup(rgb)
        if not t:
            return m.group(0)
        a = round(int(h[6:8], 16) / 255, 3) if len(h) == 8 else None
        changed = True
        if t[0] == "var":
            return fmt_var(t[1], mix_alpha(1.0, a))
        return fmt(t[0], t[1], t[2], mix_alpha(t[3], a))

    out = RE_RGB_SP.sub(sp, val)
    out = RE_RGBA.sub(cm, out)
    out = RE_HEX.sub(hm, out)
    return out, changed


# ---------- 极简 CSS 解析（压缩后的 Vite 产物够用） ----------
def split_top(s, sep):
    parts, buf, depth, q = [], [], 0, None
    for ch in s:
        if q:
            buf.append(ch)
            if ch == q:
                q = None
            continue
        if ch in "\"'":
            q = ch
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == sep and depth == 0:
            parts.append("".join(buf)); buf = []
        else:
            buf.append(ch)
    if buf:
        parts.append("".join(buf))
    return parts


def parse(css, i=0):
    nodes, n = [], len(css)
    while i < n:
        while i < n and css[i] in " \n\t\r":
            i += 1
        if i >= n:
            break
        if css[i] == "}":
            return nodes, i + 1
        if css.startswith("/*", i):
            j = css.find("*/", i + 2)
            i = n if j < 0 else j + 2
            continue
        # 读 prelude
        j, q, depth = i, None, 0
        while j < n:
            ch = css[j]
            if q:
                if ch == q:
                    q = None
            elif ch in "\"'":
                q = ch
            elif ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
            elif depth == 0 and ch in "{;":
                break
            j += 1
        prelude = css[i:j].strip()
        if j >= n:
            break
        if css[j] == ";":
            i = j + 1
            continue
        low = prelude.lower()
        if low.startswith(("@media", "@supports", "@layer", "@container", "@document")):
            kids, i = parse(css, j + 1)
            nodes.append(("group", prelude, kids))
        else:
            # 读到配对的 }
            k, d, q = j + 1, 1, None
            while k < n and d:
                ch = css[k]
                if q:
                    if ch == q:
                        q = None
                elif ch in "\"'":
                    q = ch
                elif ch == "{":
                    d += 1
                elif ch == "}":
                    d -= 1
                k += 1
            body = css[j + 1:k - 1]
            if not low.startswith("@"):
                nodes.append(("rule", prelude, body))
            i = k
    return nodes, i


RE_PSEUDO_EL = re.compile(r"(::[a-zA-Z-]+(\([^)]*\))?|:(before|after|first-line|first-letter)\b).*$")


def boost(sel):
    """给选择器加 :not(#ot)（+1 个 id 的优先级），压过后加载的分包里同样带 !important 的原规则。"""
    out = []
    for part in split_top(sel, ","):
        p = part.strip()
        m = RE_PSEUDO_EL.search(p)
        out.append(p[:m.start()] + ":not(#ot)" + p[m.start():] if m else p + ":not(#ot)")
    return ",".join(out)


def transform(nodes, important):
    out = []
    for node in nodes:
        if node[0] == "group":
            inner = transform(node[2], important)
            if inner:
                out.append("%s{%s}" % (node[1], "".join(inner)))
            continue
        _, sel, body = node
        decls = []
        for d in split_top(body, ";"):
            if ":" not in d:
                continue
            prop, val = d.split(":", 1)
            p = prop.strip().lower()
            dark = ".dark" in sel
            table = (SURFACE_IN_DARK if dark else SURFACE) if p in BG_PROPS else BORDER if p in BORDER_PROPS \
                else (TEXT_IN_DARK if dark else TEXT) if p == "color" else {}
            nv, ch = remap_value(val, table, solid=bool(re.search(r"sticky|terminal", sel)))
            if ch:
                if important and "!important" not in nv:
                    nv = nv.rstrip() + " !important"
                decls.append("%s:%s" % (prop.strip(), nv.strip()))
        if decls:
            out.append("%s{%s}" % (boost(sel) if important else sel, ";".join(decls)))
    return out


def get(url):
    # 支持新版构建产物的本地目录，避免升级检查依赖线上站点。
    if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", url):
        path = url.split("?", 1)[0]
        if os.path.isdir(path) or path.endswith("/"):
            path = os.path.join(path, "index.html")
        return open(os.path.normpath(path), "r", encoding="utf-8", errors="replace").read()
    if url.startswith("file://"):
        path = urllib.parse.unquote(urllib.parse.urlparse(url).path)
        if os.name == "nt" and path.startswith("/") and len(path) > 2 and path[2] == ":":
            path = path[1:]
        if path.endswith(os.sep) or os.path.isdir(path):
            path = os.path.join(path, "index.html")
        return open(path, "r", encoding="utf-8", errors="replace").read()
    req = urllib.request.Request(url, headers={"User-Agent": "one-theme-gen", "Accept-Encoding": "identity"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")

def join_base(base, path):
    if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", base):
        return os.path.join(base, path.lstrip("/"))
    return base.rstrip("/") + "/" + path.lstrip("/")


def main():
    html = get(join_base(BASE, "/"))
    main_css = re.findall(r'href="(/assets/[^"]+\.css)"', html)
    main_js = re.findall(r'src="(/assets/index-[^"]+\.js)"', html)
    chunk_css = []
    for js in main_js:
        chunk_css += ["/" + p for p in re.findall(r'"(assets/[A-Za-z0-9_.-]+\.css)"', get(join_base(BASE, js)))]
    chunk_css = sorted(set(chunk_css) - set(main_css))
    sig = hashlib.sha256(json.dumps([main_css, chunk_css]).encode()).hexdigest()[:16]
    sig_path = OUT + ".sig"
    if not FORCE and os.path.exists(OUT) and os.path.exists(sig_path) and open(sig_path, encoding="utf-8").read().strip() == sig:
        print("unchanged", sig)
        return
    parts = ["/* one-theme palette — generated from %d main + %d chunk css, sig %s */" % (len(main_css), len(chunk_css), sig)]
    stats = []
    for path in main_css + chunk_css:
        css = get(join_base(BASE, path))
        nodes, _ = parse(css)
        rules = transform(nodes, important=path in chunk_css)
        if rules:
            parts.append("/* %s */" % path.rsplit("/", 1)[-1])
            parts.extend(rules)
        stats.append((path.rsplit("/", 1)[-1], len(rules)))
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(parts) + "\n")
    os.replace(tmp, OUT)
    with open(sig_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(sig + "\n")
    total = sum(s[1] for s in stats)
    print("generated", OUT, "rules=%d" % total, "size=%dKB" % (os.path.getsize(OUT) // 1024), "sig", sig)
    for name, cnt in sorted(stats, key=lambda x: -x[1])[:6]:
        print("  ", name, cnt)


if __name__ == "__main__":
    main()
