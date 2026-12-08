# 在 node:24-bookworm-slim 上补齐报价单 PDF 所需环境。
# 不拷贝业务代码：compose 仍然挂载宿主机目录，只把 image 换成构建结果。
#
# 在 saleshub_serv 目录执行：
#   docker build -t saleshub-node:24-bookworm-chrome -f docker/Dockerfile docker
#
# Puppeteer channel:'chrome' 在 Linux 上固定查找 /opt/google/chrome/chrome。
# 阿里云镜像只有 rpm，解包后二进制就在这个路径，quotationPdf.ts 不用改。

FROM node:24-bookworm-slim

USER root

ENV PUPPETEER_SKIP_DOWNLOAD=true \
    PUPPETEER_SKIP_CHROME_DOWNLOAD=true \
    LANG=C.UTF-8

COPY 99-cjk-aliases.conf /etc/fonts/conf.d/99-cjk-aliases.conf

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        rpm \
        cpio \
        fontconfig \
        fonts-liberation \
        fonts-noto-cjk \
        libasound2 \
        libatk-bridge2.0-0 \
        libatk1.0-0 \
        libatspi2.0-0 \
        libcairo2 \
        libcups2 \
        libdbus-1-3 \
        libdrm2 \
        libexpat1 \
        libgbm1 \
        libglib2.0-0 \
        libnspr4 \
        libnss3 \
        libpango-1.0-0 \
        libpangocairo-1.0-0 \
        libx11-6 \
        libx11-xcb1 \
        libxcb1 \
        libxcomposite1 \
        libxdamage1 \
        libxext6 \
        libxfixes3 \
        libxkbcommon0 \
        libxrandr2 \
        libxrender1 \
        libxshmfence1 \
        libxss1 \
    && curl -fsSL -o /tmp/google-chrome.rpm \
        https://mirrors.aliyun.com/google-chrome/google-chrome-stable_current_x86_64.rpm \
    && rpm2cpio /tmp/google-chrome.rpm | cpio -idmu -D / \
    && rm -f /tmp/google-chrome.rpm \
    && apt-get purge -y curl rpm cpio \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/* \
    && fc-cache -f \
    && test -x /opt/google/chrome/chrome \
    && missing="$(ldd /opt/google/chrome/chrome | awk '/not found/ { print }')" \
    && if [ -n "$missing" ]; then echo "$missing"; exit 1; fi

USER node
