"""给官方 Dockerfile 加上罗马界面。官方改了对应的行就报错停下，不会悄悄打出没有界面的镜像。"""
import sys

path = sys.argv[1]
text = open(path, encoding="utf-8").read()


def swap(old, new):
    global text
    if text.count(old) != 1:
        sys.exit("官方 Dockerfile 变了，找不到唯一的一行：" + old)
    text = text.replace(old, new)


swap("RUN pnpm run build\n", """RUN pnpm run build
COPY rome/ /rome/
RUN apk add --no-cache python3 && python3 -I /rome/docker/apply.py /app/backend/internal/web/dist
""")
# 后台“一键更新”会下载官方程序，把界面换回去。source 类型只提示新版本，不显示更新按钮。
swap("-X main.BuildType=release", "-X main.BuildType=source")
open(path, "w", encoding="utf-8", newline="\n").write(text)
