from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

# 可通过环境变量自定义文章目录与数据目录，方便挂载大容量磁盘
BOOKS_DIR = Path(os.environ.get("READSITE_BOOKS_DIR", str(BASE_DIR / "books"))).resolve()
DATA_DIR = Path(os.environ.get("READSITE_DATA_DIR", str(BASE_DIR / "data"))).resolve()
DB_PATH = DATA_DIR / "readsite.db"
TANTIVY_DIR = DATA_DIR / "tantivy_index"
# 临时目录放在磁盘数据目录下，避免 512MB 容器的 /tmp (tmpfs 内存盘) 被大压缩包撑爆
TMP_DIR = DATA_DIR / ".tmp"

# 长文阅读单段目标字数（约 25,000 字一段，兼顾流畅阅读与手机浏览器渲染速度）
READER_SEGMENT_CHARS = int(os.environ.get("READSITE_SEGMENT_CHARS", "25000"))

# 低内存防 OOM 默认参数（512MB~1GB 内存稳跑；大内存服务器可通过环境变量调大提速）
# Tantivy 单线程最低堆约 15MB，默认 16MB 可将合并峰值压到最低
TANTIVY_WRITER_HEAP = max(
    15 * 1024 * 1024,
    int(os.environ.get("READSITE_INDEX_HEAP", str(16 * 1024 * 1024))),
)
TANTIVY_WRITER_THREADS = max(1, int(os.environ.get("READSITE_INDEX_THREADS", "1")))
# 流式扫描的检查点提交间隔（避免每几 MB 就 commit 导致 Tantivy 碎片段合并风暴）
SCAN_COMMIT_DOCS = max(50, int(os.environ.get("READSITE_COMMIT_DOCS", "1000")))
SCAN_COMMIT_BYTES = max(8 * 1024 * 1024, int(os.environ.get("READSITE_COMMIT_BYTES", str(48 * 1024 * 1024))))
SQLITE_CACHE_KB = max(1024, int(os.environ.get("READSITE_SQLITE_CACHE_KB", "4096")))
ARCHIVE_CACHE_MAX_BYTES = max(1024 * 1024, int(os.environ.get("READSITE_ARCHIVE_CACHE_BYTES", str(8 * 1024 * 1024))))
ARCHIVE_CACHE_MAX_ENTRY_BYTES = int(os.environ.get("READSITE_ARCHIVE_ENTRY_MAX_BYTES", str(2 * 1024 * 1024)))
ARCHIVE_MAX_OPEN_ZIPS = max(1, int(os.environ.get("READSITE_ARCHIVE_OPEN_ZIPS", "6")))

# 启动服务时若数据库为空是否自动扫描 books/
AUTO_SCAN_ON_STARTUP = os.environ.get("READSITE_AUTO_SCAN", "1") != "0"

# 是否在 books/ 为空时生成示例文章（生产/Docker 部署默认关闭）
SEED_DEMO_BOOKS = os.environ.get("READSITE_SEED_DEMO", "0") == "1"

# 是否开启 Swagger/OpenAPI 文档（默认关闭，避免暴露接口结构）
ENABLE_API_DOCS = os.environ.get("READSITE_ENABLE_DOCS", "0") == "1"

DEFAULT_CATEGORY = "默认"


def ensure_dirs() -> None:
    BOOKS_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    TANTIVY_DIR.mkdir(parents=True, exist_ok=True)
    TMP_DIR.mkdir(parents=True, exist_ok=True)
