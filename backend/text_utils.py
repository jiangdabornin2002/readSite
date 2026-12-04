from __future__ import annotations

import codecs
import re
from pathlib import Path
from typing import Iterator

from .archives import clear_archive_cache, read_archive_entry_bytes

WS_RE = re.compile(r"\s+")
ARCHIVE_ENTRY_SEP = "::"


def decode_txt_bytes(raw: bytes) -> str:
    """自动识别常见中文编码（UTF-8 / UTF-8-BOM / GB18030 / UTF-16）解码纯文本字节。"""
    if not raw:
        return ""

    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        try:
            return raw.decode("utf-16")
        except UnicodeDecodeError:
            pass

    for enc in ("utf-8-sig", "gb18030", "utf-16"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue

    return raw.decode("utf-8", errors="replace")


def read_txt_file(path: Path) -> str:
    """读取本地单个 .txt 文件。"""
    return decode_txt_bytes(path.read_bytes())


def clear_zip_cache() -> None:
    clear_archive_cache()


def split_archive_rel_path(rel_path: str) -> tuple[str, str | None]:
    """
    区分普通 .txt 与压缩包内文章路径：
    - "科幻/星海.txt" -> ("科幻/星海.txt", None)
    - "科幻/合集.7z::星海.txt" -> ("科幻/合集.7z", "星海.txt")
    """
    if ARCHIVE_ENTRY_SEP in rel_path:
        arc_rel, inner = rel_path.split(ARCHIVE_ENTRY_SEP, 1)
        return arc_rel, inner
    return rel_path, None


def read_article_text(books_dir: Path, rel_path: str) -> str:
    """统一读取普通 .txt 或任意受支持无密码压缩包内的 .txt 正文（带路径防穿越校验）。"""
    file_rel, inner = split_archive_rel_path(rel_path)
    full_path = (books_dir / file_rel).resolve()
    if not full_path.is_file() or not full_path.is_relative_to(books_dir):
        raise FileNotFoundError(f"源文件不存在: {file_rel}")

    if inner is None:
        return read_txt_file(full_path)
    raw = read_archive_entry_bytes(full_path, inner)
    return decode_txt_bytes(raw)


def count_words(text: str) -> int:
    """统计有效字符数（去除空白符）。"""
    return len(WS_RE.sub("", text))


def split_keywords(query: str) -> list[str]:
    """按空格拆分多关键词并去重保序。"""
    seen: set[str] = set()
    terms: list[str] = []
    for part in str(query or "").strip().split():
        low = part.lower()
        if low and low not in seen:
            seen.add(low)
            terms.append(part)
    return terms


def to_bigram_tokens(text: str) -> str:
    """将文本转为带位置连续性的 2-gram 空格分隔词流（用于 Tantivy whitespace + position 索引）。"""
    if not text:
        return ""
    parts = WS_RE.split(text.strip().lower())
    out: list[str] = []
    for part in parts:
        n = len(part)
        if n >= 2:
            out.append(" ".join(part[i : i + 2] for i in range(n - 1)))
            out.append("§")
        elif n == 1:
            out.append(part)
            out.append("§")
    return " ".join(out)


def iter_bigram_chunks(text: str, chunk_chars: int = 32768, overlap: int = 32) -> Iterator[str]:
    """
    分块生成 2-gram 词流（每块 32K 字 + 32 字重叠）：
    - 避免百万字超长小说一次性拼出几十 MB 临时列表导致 512MB 机器 OOM；
    - 重叠区保证跨块边界的任意长度 ≤32 字短语依然可以精确命中。
    """
    if not text:
        return
    n = len(text)
    if n <= chunk_chars:
        toks = to_bigram_tokens(text)
        if toks:
            yield toks
        return

    step = max(1024, chunk_chars - overlap)
    pos = 0
    while pos < n:
        end = min(n, pos + chunk_chars)
        toks = to_bigram_tokens(text[pos:end])
        if toks:
            yield toks
        if end >= n:
            break
        pos += step


def detect_txt_encoding(sample: bytes) -> str:
    """根据文件头部样本快速探测文本编码（用于大文件流式读取）。"""
    if not sample:
        return "utf-8"
    if sample.startswith((b"\xff\xfe", b"\xfe\xff")):
        return "utf-16"
    if sample.startswith(b"\xef\xbb\xbf"):
        return "utf-8-sig"
    # 截去末尾可能被截断的最多 3 字节多字节字符，避免误判 UTF-8/GB18030
    trim = sample[:-3] if len(sample) > 16 else sample
    for enc in ("utf-8", "gb18030"):
        try:
            trim.decode(enc)
            return enc
        except UnicodeDecodeError:
            continue
    return "utf-8"


def read_txt_snippet_streaming(path: Path, query: str, max_len: int = 145) -> str:
    """
    对大 .txt 文件按 64KB 流式分块读取并定位首个命中关键词即停止，
    避免每页 20 条长文搜索结果把几十 MB 原文全部读入内存。
    """
    try:
        size = path.stat().st_size
    except OSError:
        return ""
    if size <= 256 * 1024:
        return extract_snippet(read_txt_file(path), query, max_len=max_len)

    terms = [t.lower() for t in split_keywords(query)]
    with path.open("rb") as f:
        first_chunk = f.read(65536)
        enc = detect_txt_encoding(first_chunk[:16384])
        decoder = codecs.getincrementaldecoder(enc)(errors="replace")
        head_sample = ""
        overlap_tail = ""
        chunk = first_chunk

        while chunk:
            decoded = decoder.decode(chunk, final=False)
            if not head_sample:
                head_sample = decoded[: max_len * 3]
            window = overlap_tail + decoded
            if terms:
                low = window.lower()
                if any(t in low for t in terms):
                    # 多读一小段尾部保证上下文完整
                    nxt = f.read(4096)
                    if nxt:
                        window += decoder.decode(nxt, final=False)
                    return extract_snippet(window, query, max_len=max_len)
            overlap_tail = window[-256:] if len(window) > 256 else window
            chunk = f.read(65536)

        tail = decoder.decode(b"", final=True)
        if tail:
            window = overlap_tail + tail
            if terms and any(t in window.lower() for t in terms):
                return extract_snippet(window, query, max_len=max_len)

    return extract_snippet(head_sample, query, max_len=max_len)


def to_unigram_tokens(text: str) -> str:
    """单字空格分隔词流（仅用于短标题字段，支持单字秒搜）。"""
    if not text:
        return ""
    return " ".join(ch for ch in text.lower() if not ch.isspace())


def extract_snippet(text: str, query: str, max_len: int = 145) -> str:
    """从原文中快速定位首个命中关键词，并截取带上下文的干净摘要。"""
    if not text:
        return ""
    terms = [t.lower() for t in split_keywords(query)]
    lower_text = text.lower()

    best_idx = -1
    for term in terms:
        idx = lower_text.find(term)
        if idx != -1 and (best_idx == -1 or idx < best_idx):
            best_idx = idx

    if best_idx == -1:
        head = WS_RE.sub(" ", text[: max_len * 2]).strip()
        return head[:max_len] + ("..." if len(head) > max_len else "")

    raw_start = max(0, best_idx - 45)
    raw_end = min(len(text), best_idx + max_len + 60)
    window = WS_RE.sub(" ", text[raw_start:raw_end]).strip()

    win_lower = window.lower()
    win_idx = -1
    for term in terms:
        idx = win_lower.find(term)
        if idx != -1 and (win_idx == -1 or idx < win_idx):
            win_idx = idx

    if win_idx == -1:
        clip = window[:max_len]
        return ("..." if raw_start > 0 else "") + clip + ("..." if raw_end < len(text) else "")

    clip_start = max(0, win_idx - 30)
    clip_end = min(len(window), clip_start + max_len)
    prefix = "..." if (raw_start > 0 or clip_start > 0) else ""
    suffix = "..." if (raw_end < len(text) or clip_end < len(window)) else ""
    return prefix + window[clip_start:clip_end] + suffix


def split_article_segments(text: str, target_chars: int = 25000) -> list[str]:
    """将几十万字的长文在换行/段落边界处切分为若干阅读分段。"""
    normalized = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not normalized:
        return [""]
    if len(normalized) <= int(target_chars * 1.25):
        return [normalized]

    lines = normalized.split("\n")
    segments: list[str] = []
    buf: list[str] = []
    buf_len = 0

    for line in lines:
        line_len = len(line) + 1
        if buf and buf_len + line_len > target_chars:
            segments.append("\n".join(buf))
            buf = [line]
            buf_len = line_len
        else:
            buf.append(line)
            buf_len += line_len

    if buf:
        if segments and buf_len < 2000:
            segments[-1] = segments[-1] + "\n" + "\n".join(buf)
        else:
            segments.append("\n".join(buf))

    return segments


def find_segment_for_query(segments: list[str], query: str) -> int:
    """定位包含搜索词的第一个分段编号（1-based）。"""
    terms = [t.lower() for t in split_keywords(query)]
    if not terms:
        return 1
    for i, seg in enumerate(segments, start=1):
        low = seg.lower()
        if any(t in low for t in terms):
            return i
    return 1
