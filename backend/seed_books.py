"""
当 books/ 目录为空时，生成一组干净的示例 .txt 文章（按分类文件夹组织），
方便开箱直接体验真实的磁盘读取 + Tantivy 全文毫秒检索。
"""

from __future__ import annotations

import os
import re
import time
from pathlib import Path

from .config import BASE_DIR, BOOKS_DIR, ensure_dirs

CATEGORY_MAP = {
    "travel": "游记",
    "essay": "随笔",
    "scifi": "科幻",
    "history": "历史",
    "tech": "技术",
}


def seed_demo_txt_books() -> int:
    ensure_dirs()
    # 如果 books/ 里已经有任意 .txt 文件，则绝不覆盖用户文件
    if any(BOOKS_DIR.rglob("*.txt")):
        return 0

    mock_path = BASE_DIR / "js" / "mockData.js"
    if not mock_path.is_file():
        return 0

    raw = mock_path.read_text(encoding="utf-8")
    # 轻量解析 mockData.js 里的标题、分类、正文，生成真实的 books/<分类>/<标题>.txt
    pattern = re.compile(
        r'title:\s*"([^"]+)",\s*category:\s*"([^"]+)",[\s\S]*?content:\s*`([\s\S]*?)`',
    )
    matches = pattern.findall(raw)
    now = time.time()
    created = 0

    for idx, (title, cat_slug, content) in enumerate(matches):
        cat_name = CATEGORY_MAP.get(cat_slug, "默认")
        cat_dir = BOOKS_DIR / cat_name
        cat_dir.mkdir(parents=True, exist_ok=True)
        safe_title = re.sub(r'[\\/:*?"<>|]', "·", title).strip()
        txt_file = cat_dir / f"{safe_title}.txt"
        txt_file.write_text(content.strip() + "\n", encoding="utf-8")
        # 错开文件修改时间，让排序与相对时间显示更自然
        mtime = now - (idx + 1) * 5400
        os.utime(txt_file, (mtime, mtime))
        created += 1

    return created


if __name__ == "__main__":
    n = seed_demo_txt_books()
    print(f"Seeded {n} sample .txt files into {BOOKS_DIR}")
