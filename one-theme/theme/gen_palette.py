#!/usr/bin/env python3
"""one.jqai.si 赛博主题：配色重映射生成器（不改官方镜像，升级后自动重算）。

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

# 背景面：v9 中性纯色（浅色纯白系，深色近黑系）
SURFACE = {
    hx("#020617"): (11, 11, 13, 1), hx("#030712"): (11, 11, 13, 1),
    hx("#0f172a"): (20, 20, 23, 1), hx("#111827"): (20, 20, 23, 1),
    hx("#1e293b"): (28, 28, 32, 1), hx("#1f2937"): (28, 28, 32, 1),
    hx("#334155"): (38, 38, 43, 1), hx("#374151"): (38, 38, 43, 1),
    hx("#ffffff"): (255, 255, 255, 1),
    hx("#f9fafb"): (250, 250, 251, 1), hx("#f8fafc"): (250, 250, 251, 1),
    hx("#f3f4f6"): (246, 246, 248, 1), hx("#f1f5f9"): (246, 246, 248, 1),
}
# 边框：中性发丝线
BORDER = {
    hx("#1e293b"): (30, 30, 34, 1), hx("#334155"): (38, 38, 43, 1),
    hx("#475569"): (52, 52, 58, 1), hx("#374151"): (38, 38, 43, 1),
    hx("#1f2937"): (30, 30, 34, 1),
    hx("#f3f4f6"): (240, 240, 243, 1), hx("#e5e7eb"): (232, 232, 236, 1),
    hx("#d1d5db"): (214, 214, 220, 1), hx("#e2e8f0"): (232, 232, 236, 1),
    hx("#f1f5f9"): (240, 240, 243, 1),
}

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
        if t and solid:
            return solidify(t)
        return t or PRIMARY.get(rgb)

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
            table = SURFACE if p in BG_PROPS else (BORDER if p in BORDER_PROPS else {})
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
