#!/usr/bin/env python3
"""
独立命令行扫描工具：适用于初次导入 1 万～10 万篇 .txt 文章，带实时进度与速度统计。

用法：
    python3 scan.py            # 增量扫描（仅处理新增/修改/删除）
    python3 scan.py --rebuild  # 清空并全量重建 SQLite 与 Tantivy 索引
"""

from __future__ import annotations

import argparse
import os
import sys


def main() -> None:
    parser = argparse.ArgumentParser(description="扫描 books/ 目录下的 .txt 文章并构建 Tantivy 全文索引")
    parser.add_argument("--rebuild", action="store_true", help="清空并全量重建索引")
    parser.add_argument(
        "--heap-mb",
        type=int,
        default=128,
        help="Tantivy 写入内存堆大小（MB，本地电脑默认 128；512MB 小服务器建议 16）",
    )
    parser.add_argument(
        "--commit-docs",
        type=int,
        default=5000,
        help="每隔多少篇做一次安全检查点提交并回收内存（本地默认 5000）",
    )
    args = parser.parse_args()

    # 在导入 backend.config 前设置写入堆大小，避免本地大内存机器频繁产生碎片段文件
    os.environ.setdefault("READSITE_INDEX_HEAP", str(max(16, args.heap_mb) * 1024 * 1024))

    from backend.config import BOOKS_DIR
    from backend.db import init_db
    from backend.scanner import scan_books_directory

    init_db()
    print(f"文章目录: {BOOKS_DIR}")
    print(f"模式: {'全量重建' if args.rebuild else '增量扫描'} | 写入堆: {max(16, args.heap_mb)}MB | 检查点: 每 {args.commit_docs} 篇")

    def on_progress(st: dict) -> None:
        sec = max(st["durationSec"], 0.01)
        rate = int((st["added"] + st["updated"]) / sec)
        print(
            f"\r已扫 {st['scanned']} | 新增 {st['added']} | 更新 {st['updated']} "
            f"| 跳过 {st['skipped']} | 耗时 {st['durationSec']:.1f}s ({rate} 篇/秒)",
            end="",
            flush=True,
        )

    result = scan_books_directory(
        full_rebuild=args.rebuild,
        commit_docs=args.commit_docs,
        progress_cb=on_progress,
    )
    print()
    print(
        f"扫描完成！总扫描 {result['scanned']} 篇，新增 {result['added']}，更新 {result['updated']}，"
        f"跳过 {result['skipped']}，删除 {result['deleted']}，错误 {result['errors']}，"
        f"耗时 {result['durationSec']:.2f}s。"
    )
    if result.get("lastError"):
        print("错误:", result["lastError"], file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
