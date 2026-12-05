from __future__ import annotations

import ctypes
import gc
import random
import re
import shutil
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

import tantivy

from .archives import TAR_SUFFIXES, get_archive_suffix, read_tar_entries_batch
from .config import (
    BOOKS_DIR,
    TANTIVY_DIR,
    TANTIVY_WRITER_HEAP,
    TANTIVY_WRITER_THREADS,
    ensure_dirs,
)
from .db import get_articles_by_ids
from .text_utils import (
    decode_txt_bytes,
    extract_snippet,
    iter_bigram_chunks,
    read_article_text,
    read_txt_snippet_streaming,
    split_archive_rel_path,
    split_keywords,
    to_bigram_tokens,
    to_unigram_tokens,
)


_LIBC = None
try:
    _LIBC = ctypes.CDLL("libc.so.6")
    _LIBC.malloc_trim.argtypes = [ctypes.c_size_t]
except Exception:
    _LIBC = None


def trim_process_memory() -> None:
    """触发 Python GC 并调用 glibc malloc_trim(0)，把空闲堆页立刻归还操作系统。"""
    gc.collect()
    if _LIBC is not None:
        try:
            _LIBC.malloc_trim(0)
        except Exception:
            pass


def _build_schema() -> tantivy.Schema:
    sb = tantivy.SchemaBuilder()
    sb.add_integer_field("id", stored=True, indexed=True, fast=True)
    sb.add_integer_field("word_count", stored=False, indexed=False, fast=True)
    sb.add_integer_field("published_ts", stored=False, indexed=False, fast=True)
    sb.add_text_field("category", stored=False, tokenizer_name="raw")
    sb.add_text_field("title", stored=False, tokenizer_name="whitespace", index_option="position")
    sb.add_text_field("title_uni", stored=False, tokenizer_name="whitespace", index_option="basic")
    sb.add_text_field("fulltext", stored=False, tokenizer_name="whitespace", index_option="position")
    return sb.build()


class SearchEngine:
    """基于 Rust Tantivy 的嵌入式毫秒级中文全文检索引擎。"""

    def __init__(self, index_dir: Path = TANTIVY_DIR) -> None:
        self.index_dir = index_dir
        self._write_lock = threading.Lock()
        ensure_dirs()
        self.schema = _build_schema()
        self.index = self._open_or_create_index()

    def _open_or_create_index(self) -> tantivy.Index:
        self.index_dir.mkdir(parents=True, exist_ok=True)
        try:
            return tantivy.Index(self.schema, path=str(self.index_dir))
        except Exception:
            # 释放可能残留的索引句柄，兼容 Windows NTFS 文件锁
            gc.collect()
            for child in list(self.index_dir.iterdir()):
                try:
                    if child.is_dir():
                        shutil.rmtree(child, ignore_errors=True)
                    else:
                        child.unlink(missing_ok=True)
                except OSError:
                    pass
            return tantivy.Index(self.schema, path=str(self.index_dir))

    def reset(self) -> None:
        with self._write_lock:
            # 使用 Tantivy 原生 delete_all_documents 清空索引，避免 Windows 下 rmtree 导致目录进入 DELETE_PENDING 拒绝访问
            try:
                writer = self.index.writer(
                    heap_size=TANTIVY_WRITER_HEAP,
                    num_threads=TANTIVY_WRITER_THREADS,
                )
                writer.delete_all_documents()
                self._close_writer(writer, commit=True)
                return
            except Exception:
                pass

            # 兜底：先释放旧 Index 引用与句柄再清理文件
            self.index = None  # type: ignore[assignment]
            trim_process_memory()
            if self.index_dir.exists():
                for child in list(self.index_dir.iterdir()):
                    try:
                        if child.is_dir():
                            shutil.rmtree(child, ignore_errors=True)
                        else:
                            child.unlink(missing_ok=True)
                    except OSError:
                        pass
            self.index_dir.mkdir(parents=True, exist_ok=True)
            self.index = tantivy.Index(self.schema, path=str(self.index_dir))

    def _make_document(
        self,
        *,
        article_id: int,
        title: str,
        category: str,
        word_count: int,
        published_ts: int,
        content: str,
    ) -> tantivy.Document:
        doc = tantivy.Document()
        doc.add_integer("id", int(article_id))
        doc.add_integer("word_count", int(word_count))
        doc.add_integer("published_ts", int(published_ts))
        doc.add_text("category", category)
        title_bi = to_bigram_tokens(title)
        doc.add_text("title", title_bi)
        doc.add_text("title_uni", to_unigram_tokens(title))
        # 标题与正文分块写入 fulltext，百万字长文也仅占用 < 1MB 临时内存
        if title_bi:
            doc.add_text("fulltext", title_bi)
        for chunk_bi in iter_bigram_chunks(content):
            doc.add_text("fulltext", chunk_bi)
        return doc

    def _close_writer(self, writer: tantivy.IndexWriter, *, commit: bool = True) -> None:
        """
        安全提交并阻塞等待 Tantivy 后台合并线程彻底结束，再释放 Writer 并归还内存，
        彻底杜绝多个后台 merge 线程叠加引发的 OOM 与 Swap 抖动。
        """
        try:
            if commit:
                writer.commit()
            try:
                writer.garbage_collect_files()
            except Exception:
                pass
            writer.wait_merging_threads()
        finally:
            del writer
            trim_process_memory()
        if commit:
            self.index.reload()

    @contextmanager
    def streaming_writer(self) -> Iterator["_StreamingWriter"]:
        """
        单 Writer 流式直写上下文：
        - 逐篇写入后立刻释放原文，不在内存中囤积大文本列表；
        - 支持 checkpoint() 周期性安全提交 + 等待合并完成 + malloc_trim 归还内存。
        """
        with self._write_lock:
            sw = _StreamingWriter(self)
            try:
                yield sw
                sw.finish(commit=True)
            except BaseException:
                sw.finish(commit=False)
                raise

    def upsert_batch(self, docs_data: list[dict[str, Any]], delete_ids: list[int] | None = None) -> None:
        if not docs_data and not delete_ids:
            return
        with self.streaming_writer() as sw:
            all_delete = set(delete_ids or [])
            for item in docs_data:
                if item.get("is_update"):
                    all_delete.add(int(item["id"]))
            for aid in all_delete:
                sw.delete_id(aid)
            for item in docs_data:
                content = item.pop("content", "")
                sw.add_article(
                    article_id=int(item["id"]),
                    title=item["title"],
                    category=item["category"],
                    word_count=int(item["word_count"]),
                    published_ts=int(item["published_ts"]),
                    content=content,
                )
                del content

    def _term_to_query(self, term: str, field: str) -> tantivy.Query:
        low = term.lower()
        n = len(low)
        if n >= 3:
            bigrams = [low[i : i + 2] for i in range(n - 1)]
            return tantivy.Query.phrase_query(self.schema, field, bigrams)
        if n == 2:
            return tantivy.Query.term_query(self.schema, field, low)
        if field == "title":
            return tantivy.Query.term_query(self.schema, "title_uni", low)
        escaped = re.escape(low)
        return tantivy.Query.regex_query(self.schema, field, f"{escaped}.*|.*{escaped}")

    def _build_query(
        self,
        *,
        query: str,
        search_mode: str,
        category: str,
    ) -> tantivy.Query | None:
        terms = split_keywords(query)
        if not terms:
            return None

        clauses: list[tuple[tantivy.Occur, tantivy.Query]] = []
        field = "title" if search_mode == "title" else "fulltext"

        for term in terms:
            clauses.append((tantivy.Occur.Must, self._term_to_query(term, field)))

        if category and category != "all":
            clauses.append(
                (tantivy.Occur.Must, tantivy.Query.term_query(self.schema, "category", category))
            )

        return tantivy.Query.boolean_query(clauses)

    def search(
        self,
        *,
        query: str,
        search_mode: str = "content",
        category: str = "all",
        sort_by: str = "publishedAt",
        sort_order: str = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> dict[str, Any]:
        t0 = time.perf_counter()
        tq = self._build_query(
            query=query,
            search_mode=search_mode,
            category=category,
        )
        if tq is None:
            return {"items": [], "total": 0, "page": 1, "totalPages": 1, "tookMs": 0.0}

        searcher = self.index.searcher()
        safe_page = max(1, page)
        offset = (safe_page - 1) * page_size

        order = tantivy.Order.Asc if sort_order == "asc" else tantivy.Order.Desc
        order_field: str | None = None
        if sort_by == "wordCount":
            order_field = "word_count"
        elif sort_by == "publishedAt":
            order_field = "published_ts"

        search_kwargs: dict[str, Any] = {
            "limit": page_size,
            "offset": offset,
            "count": True,
        }
        if order_field:
            search_kwargs["order_by_field"] = order_field
            search_kwargs["order"] = order

        res = searcher.search(tq, **search_kwargs)
        total = int(res.count)
        total_pages = max(1, (total + page_size - 1) // page_size)

        if safe_page > total_pages and total > 0:
            safe_page = total_pages
            search_kwargs["offset"] = (safe_page - 1) * page_size
            res = searcher.search(tq, **search_kwargs)

        hit_ids: list[int] = []
        for _, addr in res.hits:
            doc = searcher.doc(addr)
            vals = doc["id"]
            if vals:
                hit_ids.append(int(vals[0]))

        meta_map = get_articles_by_ids(hit_ids)
        need_snippet = search_mode != "title"

        # 若本页多条命中位于同一个 .tar* 压缩包内，合并为单次流式扫描读取，避免重复解压
        tar_prefetched: dict[str, bytes] = {}
        if need_snippet:
            tar_groups: dict[Path, set[str]] = {}
            tar_rel_lookup: dict[tuple[Path, str], str] = {}
            for aid in hit_ids:
                meta = meta_map.get(aid)
                if not meta:
                    continue
                file_rel, inner = split_archive_rel_path(meta["relPath"])
                if inner is not None and get_archive_suffix(file_rel) in TAR_SUFFIXES:
                    arc_path = (BOOKS_DIR / file_rel).resolve()
                    if arc_path.is_file() and arc_path.is_relative_to(BOOKS_DIR):
                        tar_groups.setdefault(arc_path, set()).add(inner)
                        tar_rel_lookup[(arc_path, inner)] = meta["relPath"]
            for arc_path, norms in tar_groups.items():
                if len(norms) >= 2:
                    try:
                        batch_bytes = read_tar_entries_batch(arc_path, norms)
                        for norm, raw in batch_bytes.items():
                            rel_key = tar_rel_lookup.get((arc_path, norm))
                            if rel_key:
                                tar_prefetched[rel_key] = raw
                    except Exception:
                        pass

        items: list[dict[str, Any]] = []
        for aid in hit_ids:
            meta = meta_map.get(aid)
            if not meta:
                continue
            snippet = ""
            if need_snippet:
                try:
                    rel_path = meta["relPath"]
                    if rel_path in tar_prefetched:
                        snippet = extract_snippet(decode_txt_bytes(tar_prefetched.pop(rel_path)), query)
                    else:
                        file_rel, inner = split_archive_rel_path(rel_path)
                        if inner is None:
                            full_path = (BOOKS_DIR / file_rel).resolve()
                            if full_path.is_file() and full_path.is_relative_to(BOOKS_DIR):
                                snippet = read_txt_snippet_streaming(full_path, query)
                        else:
                            raw_text = read_article_text(BOOKS_DIR, rel_path)
                            snippet = extract_snippet(raw_text, query)
                except Exception:
                    snippet = ""

            items.append(
                {
                    "id": meta["id"],
                    "fileName": meta["fileName"],
                    "title": meta["title"],
                    "category": meta["category"],
                    "wordCount": meta["wordCount"],
                    "publishedAt": meta["publishedAt"],
                    "snippet": snippet,
                }
            )

        took_ms = round((time.perf_counter() - t0) * 1000, 2)
        return {
            "items": items,
            "total": total,
            "page": safe_page,
            "totalPages": total_pages,
            "tookMs": took_ms,
        }

    def pick_random_match_id(
        self,
        *,
        query: str,
        search_mode: str = "content",
        category: str = "all",
    ) -> int | None:
        tq = self._build_query(query=query, search_mode=search_mode, category=category)
        if tq is None:
            return None
        searcher = self.index.searcher()
        probe = searcher.search(tq, limit=1, count=True)
        total = int(probe.count)
        if total <= 0:
            return None
        pick_offset = random.randint(0, min(total - 1, 5000))
        res = searcher.search(tq, limit=1, offset=pick_offset, count=False)
        if not res.hits:
            return None
        doc = searcher.doc(res.hits[0][1])
        return int(doc["id"][0]) if doc["id"] else None


class _StreamingWriter:
    """
    单 Writer 流式索引写入器：
    - 惰性创建 Tantivy IndexWriter（无写入时零内存分配）；
    - checkpoint() 串行完成 commit + garbage_collect + wait_merging_threads + malloc_trim，
      彻底杜绝多个后台段合并线程并发叠加导致内存飙升。
    """

    def __init__(self, engine: SearchEngine) -> None:
        self._engine = engine
        self._writer: tantivy.IndexWriter | None = None
        self._dirty = False

    def _ensure_writer(self) -> tantivy.IndexWriter:
        if self._writer is None:
            self._writer = self._engine.index.writer(
                heap_size=TANTIVY_WRITER_HEAP,
                num_threads=TANTIVY_WRITER_THREADS,
            )
        return self._writer

    def delete_id(self, article_id: int) -> None:
        writer = self._ensure_writer()
        writer.delete_documents_by_query(
            tantivy.Query.term_query(self._engine.schema, "id", int(article_id))
        )
        self._dirty = True

    def add_article(
        self,
        *,
        article_id: int,
        title: str,
        category: str,
        word_count: int,
        published_ts: int,
        content: str,
    ) -> None:
        writer = self._ensure_writer()
        doc = self._engine._make_document(
            article_id=article_id,
            title=title,
            category=category,
            word_count=word_count,
            published_ts=published_ts,
            content=content,
        )
        writer.add_document(doc)
        del doc
        self._dirty = True

    def checkpoint(self) -> None:
        """周期性安全提交：等待后台合并彻底结束并归还内存，再把新文章刷新为可搜状态。"""
        if self._writer is None:
            return
        w = self._writer
        self._writer = None
        should_commit = self._dirty
        self._dirty = False
        self._engine._close_writer(w, commit=should_commit)

    def finish(self, *, commit: bool = True) -> None:
        if self._writer is None:
            return
        w = self._writer
        self._writer = None
        should_commit = commit and self._dirty
        self._dirty = False
        self._engine._close_writer(w, commit=should_commit)


_engine_singleton: SearchEngine | None = None
_engine_lock = threading.Lock()


def get_search_engine() -> SearchEngine:
    global _engine_singleton
    if _engine_singleton is None:
        with _engine_lock:
            if _engine_singleton is None:
                _engine_singleton = SearchEngine()
    return _engine_singleton
