from __future__ import annotations

import gc
import os
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from .archives import clear_archive_cache, is_archive_filename, iter_archive_txt_entries
from .config import (
    BOOKS_DIR,
    DEFAULT_CATEGORY,
    SCAN_COMMIT_BYTES,
    SCAN_COMMIT_DOCS,
    ensure_dirs,
)
from .db import get_db
from .search_engine import get_search_engine, trim_process_memory
from .text_utils import (
    ARCHIVE_ENTRY_SEP,
    count_words,
    decode_txt_bytes,
    read_txt_file,
)

_scan_lock = threading.Lock()
_scan_state: dict[str, Any] = {
    "running": False,
    "startedAt": None,
    "finishedAt": None,
    "scanned": 0,
    "added": 0,
    "updated": 0,
    "deleted": 0,
    "skipped": 0,
    "errors": 0,
    "durationSec": 0.0,
    "lastError": None,
}


def get_scan_status() -> dict[str, Any]:
    return dict(_scan_state)


def _derive_category(rel_path: str) -> str:
    """按一级子目录名作为分类/书库（根目录下的文件归入「默认」）。"""
    parts = rel_path.split("/")
    return parts[0] if len(parts) >= 2 and parts[0] else DEFAULT_CATEGORY


def _upsert_article_sql(
    conn,
    *,
    prev_id: int | None,
    rel_path: str,
    title: str,
    category: str,
    word_count: int,
    file_size: int,
    file_mtime: float,
    published_ts: int,
    published_at: str,
) -> int:
    if prev_id is not None:
        conn.execute(
            """
            UPDATE articles
            SET title = ?, category = ?, word_count = ?, file_size = ?,
                file_mtime = ?, published_ts = ?, published_at = ?
            WHERE id = ?
            """,
            (
                title,
                category,
                word_count,
                file_size,
                file_mtime,
                published_ts,
                published_at,
                prev_id,
            ),
        )
        return prev_id

    cur = conn.execute(
        """
        INSERT INTO articles
            (rel_path, title, category, word_count, file_size, file_mtime, published_ts, published_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            rel_path,
            title,
            category,
            word_count,
            file_size,
            file_mtime,
            published_ts,
            published_at,
        ),
    )
    return int(cur.lastrowid)


def scan_books_directory(
    *,
    full_rebuild: bool = False,
    commit_docs: int = SCAN_COMMIT_DOCS,
    commit_bytes: int = SCAN_COMMIT_BYTES,
    progress_cb: Callable[[dict[str, Any]], None] | None = None,
) -> dict[str, Any]:
    """
    低内存流式增量扫描 books/ 目录下的 .txt 及全部受支持无密码压缩包：
    - 内存中任意时刻只保留当前 1 篇文章正文（零文本列表囤积）；
    - 使用单个 Tantivy IndexWriter 流式直写，按较大间隔执行安全 checkpoint
      （commit -> wait_merging_threads -> malloc_trim），彻底消除合并线程堆积与 Swap 抖动；
    - 未变更的文件或压缩包直接零打开跳过；已删除的文件同步清除。
    """
    if not _scan_lock.acquire(blocking=False):
        return get_scan_status()

    t0 = time.perf_counter()
    _scan_state.update(
        {
            "running": True,
            "startedAt": datetime.now(timezone.utc).isoformat(),
            "finishedAt": None,
            "scanned": 0,
            "added": 0,
            "updated": 0,
            "deleted": 0,
            "skipped": 0,
            "errors": 0,
            "durationSec": 0.0,
            "lastError": None,
        }
    )

    try:
        ensure_dirs()
        clear_archive_cache()
        engine = get_search_engine()

        if full_rebuild:
            with get_db() as conn:
                conn.execute("DELETE FROM articles")
            engine.reset()

        existing: dict[str, tuple[int, int, float]] = {}
        existing_by_archive: dict[str, list[tuple[str, int, int, float]]] = {}
        with get_db() as conn:
            for row in conn.execute("SELECT id, rel_path, file_size, file_mtime FROM articles"):
                rel = row["rel_path"]
                rec = (int(row["id"]), int(row["file_size"]), float(row["file_mtime"]))
                existing[rel] = rec
                if ARCHIVE_ENTRY_SEP in rel:
                    arel = rel.split(ARCHIVE_ENTRY_SEP, 1)[0]
                    existing_by_archive.setdefault(arel, []).append((rel, rec[0], rec[1], rec[2]))

        seen_paths: set[str] = set()
        docs_since_commit = 0
        chars_since_commit = 0
        sql_dirty = 0

        with get_db() as conn, engine.streaming_writer() as sw:
            def report_progress() -> None:
                if progress_cb:
                    _scan_state["durationSec"] = round(time.perf_counter() - t0, 2)
                    progress_cb(dict(_scan_state))

            def maybe_checkpoint() -> None:
                nonlocal docs_since_commit, chars_since_commit, sql_dirty
                if sql_dirty >= 100:
                    conn.commit()
                    sql_dirty = 0
                if docs_since_commit >= commit_docs or chars_since_commit >= commit_bytes:
                    conn.commit()
                    sql_dirty = 0
                    sw.checkpoint()
                    docs_since_commit = 0
                    chars_since_commit = 0
                    report_progress()
                elif docs_since_commit > 0 and docs_since_commit % 50 == 0:
                    gc.collect()
                    report_progress()

            def ingest_one(
                *,
                prev_id: int | None,
                rel_path: str,
                title: str,
                category: str,
                file_size: int,
                file_mtime: float,
                pub_ts: int,
                content: str,
            ) -> None:
                nonlocal docs_since_commit, chars_since_commit, sql_dirty
                wc = count_words(content)
                char_len = len(content)
                pub_at = datetime.fromtimestamp(pub_ts, tz=timezone.utc).isoformat()

                aid = _upsert_article_sql(
                    conn,
                    prev_id=prev_id,
                    rel_path=rel_path,
                    title=title,
                    category=category,
                    word_count=wc,
                    file_size=file_size,
                    file_mtime=file_mtime,
                    published_ts=pub_ts,
                    published_at=pub_at,
                )
                if prev_id is not None:
                    sw.delete_id(aid)
                    _scan_state["updated"] += 1
                else:
                    _scan_state["added"] += 1

                sw.add_article(
                    article_id=aid,
                    title=title,
                    category=category,
                    word_count=wc,
                    published_ts=pub_ts,
                    content=content,
                )
                del content

                sql_dirty += 1
                docs_since_commit += 1
                chars_since_commit += char_len
                maybe_checkpoint()

            root_str = str(BOOKS_DIR)
            for dirpath, dirnames, filenames in os.walk(root_str):
                dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
                for fname in filenames:
                    if fname.startswith("."):
                        continue
                    is_txt = fname.lower().endswith(".txt")
                    is_arc = not is_txt and is_archive_filename(fname)
                    if not is_txt and not is_arc:
                        continue

                    full_path = Path(dirpath) / fname
                    try:
                        st = full_path.stat()
                    except OSError:
                        _scan_state["errors"] += 1
                        continue

                    rel_file = full_path.relative_to(BOOKS_DIR).as_posix()
                    file_size = int(st.st_size)
                    file_mtime = round(float(st.st_mtime), 3)

                    if is_txt:
                        seen_paths.add(rel_file)
                        _scan_state["scanned"] += 1
                        prev = existing.get(rel_file)
                        if prev and prev[1] == file_size and abs(prev[2] - file_mtime) < 0.01:
                            _scan_state["skipped"] += 1
                            continue

                        try:
                            content = read_txt_file(full_path)
                        except OSError:
                            _scan_state["errors"] += 1
                            continue

                        stem = full_path.stem.strip() or fname
                        ingest_one(
                            prev_id=prev[0] if prev else None,
                            rel_path=rel_file,
                            title=stem,
                            category=_derive_category(rel_file),
                            file_size=file_size,
                            file_mtime=file_mtime,
                            pub_ts=int(st.st_mtime),
                            content=content,
                        )
                        del content
                    else:
                        arc_entries = existing_by_archive.get(rel_file)
                        if arc_entries and all(
                            e[2] == file_size and abs(e[3] - file_mtime) < 0.01 for e in arc_entries
                        ):
                            for entry_rel, _, _, _ in arc_entries:
                                seen_paths.add(entry_rel)
                            _scan_state["scanned"] += len(arc_entries)
                            _scan_state["skipped"] += len(arc_entries)
                            continue

                        category = _derive_category(rel_file)
                        try:
                            for inner_norm, raw_bytes, pub_ts in iter_archive_txt_entries(
                                full_path, fallback_ts=int(st.st_mtime)
                            ):
                                entry_rel = f"{rel_file}{ARCHIVE_ENTRY_SEP}{inner_norm}"
                                seen_paths.add(entry_rel)
                                _scan_state["scanned"] += 1
                                content = decode_txt_bytes(raw_bytes)
                                del raw_bytes
                                stem = Path(inner_norm.rsplit("/", 1)[-1]).stem.strip() or inner_norm
                                prev = existing.get(entry_rel)
                                ingest_one(
                                    prev_id=prev[0] if prev else None,
                                    rel_path=entry_rel,
                                    title=stem,
                                    category=category,
                                    file_size=file_size,
                                    file_mtime=file_mtime,
                                    pub_ts=pub_ts,
                                    content=content,
                                )
                                del content
                        except Exception:
                            _scan_state["errors"] += 1

            deleted_ids = [aid for rel, (aid, _, _) in existing.items() if rel not in seen_paths]
            existing.clear()
            existing_by_archive.clear()
            seen_paths.clear()

            if deleted_ids:
                for i in range(0, len(deleted_ids), 500):
                    chunk = deleted_ids[i : i + 500]
                    placeholders = ",".join("?" for _ in chunk)
                    conn.execute(f"DELETE FROM articles WHERE id IN ({placeholders})", chunk)
                for aid in deleted_ids:
                    sw.delete_id(aid)
                _scan_state["deleted"] = len(deleted_ids)

            conn.commit()
            report_progress()

    except Exception as exc:
        _scan_state["lastError"] = str(exc)
        raise
    finally:
        trim_process_memory()
        _scan_state["running"] = False
        _scan_state["durationSec"] = round(time.perf_counter() - t0, 2)
        _scan_state["finishedAt"] = datetime.now(timezone.utc).isoformat()
        _scan_lock.release()

    return get_scan_status()


def index_specific_files(
    rel_paths: list[str],
    *,
    commit_docs: int = SCAN_COMMIT_DOCS,
    commit_bytes: int = SCAN_COMMIT_BYTES,
) -> dict[str, Any]:
    """定向低内存流式索引：支持 .txt 路径与任意受支持压缩包路径。"""
    unique_paths = list(dict.fromkeys(p for p in rel_paths if p))
    if not unique_paths:
        return {"indexed": 0, "added": 0, "updated": 0, "deleted": 0, "errors": 0, "durationSec": 0.0}

    with _scan_lock:
        t0 = time.perf_counter()
        ensure_dirs()
        clear_archive_cache()
        engine = get_search_engine()

        added = 0
        updated = 0
        deleted = 0
        errors = 0
        stale_delete_ids: list[int] = []

        arc_rels = [p for p in unique_paths if is_archive_filename(p)]
        txt_rels = [p for p in unique_paths if not is_archive_filename(p)]

        existing_ids: dict[str, int] = {}
        with get_db() as conn:
            for i in range(0, len(txt_rels), 500):
                chunk = txt_rels[i : i + 500]
                placeholders = ",".join("?" for _ in chunk)
                for r in conn.execute(
                    f"SELECT id, rel_path FROM articles WHERE rel_path IN ({placeholders})",
                    chunk,
                ):
                    existing_ids[r["rel_path"]] = int(r["id"])

            for arel in arc_rels:
                prefix = f"{arel}{ARCHIVE_ENTRY_SEP}"
                for r in conn.execute(
                    "SELECT id, rel_path FROM articles WHERE rel_path LIKE ?",
                    (prefix + "%",),
                ):
                    existing_ids[r["rel_path"]] = int(r["id"])

        docs_since_commit = 0
        chars_since_commit = 0
        sql_dirty = 0

        with get_db() as conn, engine.streaming_writer() as sw:
            def maybe_checkpoint() -> None:
                nonlocal docs_since_commit, chars_since_commit, sql_dirty
                if sql_dirty >= 100:
                    conn.commit()
                    sql_dirty = 0
                if docs_since_commit >= commit_docs or chars_since_commit >= commit_bytes:
                    conn.commit()
                    sql_dirty = 0
                    sw.checkpoint()
                    docs_since_commit = 0
                    chars_since_commit = 0

            def ingest_one(
                *,
                prev_id: int | None,
                rel_path: str,
                title: str,
                category: str,
                file_size: int,
                file_mtime: float,
                pub_ts: int,
                content: str,
            ) -> None:
                nonlocal added, updated, docs_since_commit, chars_since_commit, sql_dirty
                wc = count_words(content)
                char_len = len(content)
                pub_at = datetime.fromtimestamp(pub_ts, tz=timezone.utc).isoformat()
                aid = _upsert_article_sql(
                    conn,
                    prev_id=prev_id,
                    rel_path=rel_path,
                    title=title,
                    category=category,
                    word_count=wc,
                    file_size=file_size,
                    file_mtime=file_mtime,
                    published_ts=pub_ts,
                    published_at=pub_at,
                )
                if prev_id is not None:
                    sw.delete_id(aid)
                    updated += 1
                else:
                    added += 1

                sw.add_article(
                    article_id=aid,
                    title=title,
                    category=category,
                    word_count=wc,
                    published_ts=pub_ts,
                    content=content,
                )
                del content

                sql_dirty += 1
                docs_since_commit += 1
                chars_since_commit += char_len
                maybe_checkpoint()

            for rel in txt_rels:
                full_path = (BOOKS_DIR / rel).resolve()
                if not full_path.is_file() or not full_path.is_relative_to(BOOKS_DIR):
                    errors += 1
                    continue
                try:
                    st = full_path.stat()
                    content = read_txt_file(full_path)
                except OSError:
                    errors += 1
                    continue

                stem = full_path.stem.strip() or full_path.name
                ingest_one(
                    prev_id=existing_ids.get(rel),
                    rel_path=rel,
                    title=stem,
                    category=_derive_category(rel),
                    file_size=int(st.st_size),
                    file_mtime=round(float(st.st_mtime), 3),
                    pub_ts=int(st.st_mtime),
                    content=content,
                )
                del content

            for arel in arc_rels:
                full_path = (BOOKS_DIR / arel).resolve()
                if not full_path.is_file() or not full_path.is_relative_to(BOOKS_DIR):
                    errors += 1
                    continue
                try:
                    st = full_path.stat()
                    asize = int(st.st_size)
                    amtime = round(float(st.st_mtime), 3)
                    prefix = f"{arel}{ARCHIVE_ENTRY_SEP}"
                    category = _derive_category(arel)
                    seen_in_arc: set[str] = set()

                    for inner_norm, raw_bytes, pub_ts in iter_archive_txt_entries(
                        full_path, fallback_ts=int(st.st_mtime)
                    ):
                        entry_rel = f"{arel}{ARCHIVE_ENTRY_SEP}{inner_norm}"
                        seen_in_arc.add(entry_rel)
                        content = decode_txt_bytes(raw_bytes)
                        del raw_bytes
                        stem = Path(inner_norm.rsplit("/", 1)[-1]).stem.strip() or inner_norm
                        ingest_one(
                            prev_id=existing_ids.get(entry_rel),
                            rel_path=entry_rel,
                            title=stem,
                            category=category,
                            file_size=asize,
                            file_mtime=amtime,
                            pub_ts=pub_ts,
                            content=content,
                        )
                        del content

                    for old_rel, old_id in existing_ids.items():
                        if old_rel.startswith(prefix) and old_rel not in seen_in_arc:
                            stale_delete_ids.append(old_id)
                except Exception:
                    errors += 1

            if stale_delete_ids:
                for i in range(0, len(stale_delete_ids), 500):
                    chunk = stale_delete_ids[i : i + 500]
                    placeholders = ",".join("?" for _ in chunk)
                    conn.execute(f"DELETE FROM articles WHERE id IN ({placeholders})", chunk)
                for aid in stale_delete_ids:
                    sw.delete_id(aid)
                deleted = len(stale_delete_ids)

            conn.commit()

        trim_process_memory()
        duration = round(time.perf_counter() - t0, 3)

    return {
        "indexed": added + updated,
        "added": added,
        "updated": updated,
        "deleted": deleted,
        "errors": errors,
        "durationSec": duration,
    }
