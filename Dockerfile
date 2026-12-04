# syntax=docker/dockerfile:1.7
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    MALLOC_ARENA_MAX=2 \
    TZ=Asia/Shanghai \
    READSITE_BOOKS_DIR=/data/books \
    READSITE_DATA_DIR=/data/state \
    READSITE_AUTO_SCAN=1 \
    READSITE_SEED_DEMO=0 \
    READSITE_INDEX_HEAP=25165824 \
    READSITE_INDEX_THREADS=1 \
    READSITE_SCAN_BATCH_DOCS=80 \
    READSITE_SCAN_BATCH_BYTES=4194304 \
    READSITE_SQLITE_CACHE_KB=4096 \
    READSITE_ARCHIVE_CACHE_BYTES=8388608

WORKDIR /app

# 安装 7zip（含 RAR/RAR5 插件）与时区数据，支持 .7z/.rar/.zip/.tar* 全部压缩包格式
RUN set -eux; \
    if [ -f /etc/apt/sources.list.d/debian.sources ]; then \
        sed -i 's/Components: main$/Components: main non-free/g' /etc/apt/sources.list.d/debian.sources; \
    fi; \
    apt-get update; \
    (apt-get install -y --no-install-recommends 7zip 7zip-rar tzdata \
      || apt-get install -y --no-install-recommends 7zip p7zip-full p7zip-rar tzdata); \
    rm -rf /var/lib/apt/lists/*

# 先安装依赖以充分利用 Docker 层缓存
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# 拷贝应用代码（books/ 与 data/ 由运行期数据卷挂载，不打包进镜像）
COPY index.html scan.py ./
COPY css ./css
COPY js ./js
COPY backend ./backend

RUN mkdir -p /data/books /data/state

EXPOSE 8765
VOLUME ["/data/books", "/data/state"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8765/api/health', timeout=3)" || exit 1

CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8765", "--proxy-headers", "--forwarded-allow-ips=*"]
