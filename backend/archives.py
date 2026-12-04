from __future__ import annotations

import os
import shutil
import subprocess
import tarfile
import tempfile
import threading
import zipfile
from collections import OrderedDict
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from .config import (
    ARCHIVE_CACHE_MAX_BYTES,
    ARCHIVE_CACHE_MAX_ENTRY_BYTES,
    ARCHIVE_MAX_OPEN_ZIPS,
    TMP_DIR,
    ensure_dirs,
)

# 优先匹配双后缀（.tar.gz / .tar.bz2 / .tar.xz），避免被单后缀误切
ARCHIVE_SUFFIXES = (
    ".tar.gz",
    ".tar.bz2",
    ".tar.xz",
    ".tgz",
    ".tbz2",
    ".txz",
    ".tar",
    ".zip",
    ".7z",
    ".rar",
)

TAR_SUFFIXES = (".tar.gz", ".tar.bz2", ".tar.xz", ".tgz", ".tbz2", ".txz", ".tar")
SEVENZIP_SUFFIXES = (".7z", ".rar")


def get_archive_suffix(filename: str) -> str | None:
    low = (filename or "").lower()
    for suffix in ARCHIVE_SUFFIXES:
        if low.endswith(suffix):
            return suffix
    return None


def is_archive_filename(filename: str) -> bool:
    return get_archive_suffix(filename) is not None


def decode_zip_filename(info: zipfile.ZipInfo) -> str:
    """兼容 Windows GB18030/GBK 中文文件名与标准 UTF-8 压缩包。"""
    if info.flag_bits & 0x800:
        return info.filename
    raw_bytes = info.filename.encode("cp437", errors="ignore")
    for enc in ("utf-8", "gb18030"):
        try:
            return raw_bytes.decode(enc)
        except UnicodeDecodeError:
            continue
    return info.filename


def normalize_inner_txt_path(raw_name: str) -> str | None:
    """规范化压缩包内路径，过滤非 .txt、__MACOSX、隐藏文件与路径穿越段。"""
    cleaned = raw_name.replace("\\", "/").lstrip("/")
    parts = [p for p in cleaned.split("/") if p and p not in (".", "..")]
    if not parts:
        return None
    if any(p == "__MACOSX" or p.startswith(".") for p in parts):
        return None
    if not parts[-1].lower().endswith(".txt"):
        return None
    return "/".join(parts)


def _find_7z_binary() -> str | None:
    for cmd in ("7z", "7zz", "7za"):
        found = shutil.which(cmd)
        if found:
            return found
    return None


def _run_7z_list(archive_path: Path) -> tuple[list[dict], int]:
    """
    调用 `7z l -slt -p""` 解析 .7z / .rar 内部条目列表与加密标记。
    返回 (可读取的 .txt 条目列表, 加密条目数)。
    """
    binary = _find_7z_binary()
    if not binary:
        raise RuntimeError("系统未安装 7z 工具，无法读取 .7z / .rar 压缩包")

    proc = subprocess.run(
        [binary, "l", "-slt", "-p", str(archive_path)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=120,
    )
    out_text = proc.stdout.decode("utf-8", errors="replace")
    err_text = proc.stderr.decode("utf-8", errors="replace")
    if proc.returncode != 0:
        low_err = (err_text + out_text).lower()
        if "wrong password" in low_err or "encrypted" in low_err or "password" in low_err:
            raise ValueError("该压缩包已设置密码，暂仅支持无密码压缩包")
        raise ValueError(f"无法解析压缩包: {(err_text or out_text).strip()[:160]}")

    entries: list[dict] = []
    encrypted_count = 0

    # `7z l -slt` 以空行分隔每个条目区块，第一个区块（---------- 之前）为压缩包头部信息
    marker = "----------"
    body = out_text.split(marker, 1)[1] if marker in out_text else out_text
    blocks = body.replace("\r\n", "\n").split("\n\n")

    for block in blocks:
        kv: dict[str, str] = {}
        for line in block.splitlines():
            if " = " in line:
                k, v = line.split(" = ", 1)
                kv[k.strip()] = v.strip()
        raw_path = kv.get("Path")
        if not raw_path:
            continue
        if kv.get("Folder") == "+" or kv.get("Attributes", "").startswith("D"):
            continue
        norm = normalize_inner_txt_path(raw_path)
        if not norm:
            continue
        if kv.get("Encrypted") == "+":
            encrypted_count += 1
            continue
        entries.append(
            {
                "raw_path": raw_path,
                "norm_path": norm,
                "size": int(kv.get("Size") or 0),
                "modified": kv.get("Modified", ""),
            }
        )

    return entries, encrypted_count


def _parse_7z_mtime(mod_str: str, fallback_ts: int) -> int:
    if not mod_str:
        return fallback_ts
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M:%S.%f"):
        try:
            dt = datetime.strptime(mod_str[:19], fmt).replace(tzinfo=timezone.utc)
            return int(dt.timestamp())
        except ValueError:
            continue
    return fallback_ts


def inspect_archive_stats(archive_path: Path) -> tuple[int, int]:
    """
    校验无密码压缩包完整性，返回 (有效 .txt 数量, 加密 .txt 数量)。
    """
    suffix = get_archive_suffix(archive_path.name)
    if not suffix:
        raise ValueError("不支持的压缩包格式")

    if suffix == ".zip":
        txt_count = 0
        encrypted_count = 0
        try:
            with zipfile.ZipFile(archive_path, "r") as zf:
                for info in zf.infolist():
                    if info.is_dir():
                        continue
                    norm = normalize_inner_txt_path(decode_zip_filename(info))
                    if not norm:
                        continue
                    if info.flag_bits & 0x1:
                        encrypted_count += 1
                    else:
                        txt_count += 1
        except zipfile.BadZipFile as exc:
            raise ValueError("ZIP 压缩包格式无效或已损坏") from exc
        return txt_count, encrypted_count

    if suffix in TAR_SUFFIXES:
        txt_count = 0
        try:
            with tarfile.open(archive_path, "r:*") as tf:
                for member in tf.getmembers():
                    if not member.isfile():
                        continue
                    if normalize_inner_txt_path(member.name):
                        txt_count += 1
        except (tarfile.TarError, OSError) as exc:
            raise ValueError("TAR 压缩包格式无效或已损坏") from exc
        return txt_count, 0

    if suffix in SEVENZIP_SUFFIXES:
        entries, encrypted_count = _run_7z_list(archive_path)
        return len(entries), encrypted_count

    raise ValueError("不支持的压缩包格式")


def iter_archive_txt_entries(
    archive_path: Path,
    fallback_ts: int,
    max_single_file_bytes: int = 50 * 1024 * 1024,
) -> Iterator[tuple[str, bytes, int]]:
    """
    统一流式遍历任意受支持无密码压缩包内的所有 .txt 文件，产出 (inner_norm_path, raw_bytes, pub_ts)。
    - .zip: 直接顺序遍历 ZipFile；
    - .tar / .tar.gz / .tgz / .tar.bz2 / .tar.xz: 标准库 tarfile 一次流式遍历；
    - .7z / .rar: 一次性调用 7z 解压到临时目录后极速顺序读取（比逐篇调用进程快百倍），结束后立即清理临时目录。
    """
    suffix = get_archive_suffix(archive_path.name)
    if not suffix:
        return

    if suffix == ".zip":
        with zipfile.ZipFile(archive_path, "r") as zf:
            for info in zf.infolist():
                if info.is_dir() or (info.flag_bits & 0x1):
                    continue
                if info.file_size > max_single_file_bytes:
                    continue
                norm = normalize_inner_txt_path(decode_zip_filename(info))
                if not norm:
                    continue
                try:
                    raw = zf.read(info)
                except (OSError, RuntimeError, zipfile.BadZipFile):
                    continue
                try:
                    pub_ts = int(datetime(*info.date_time, tzinfo=timezone.utc).timestamp())
                except (ValueError, OSError, OverflowError):
                    pub_ts = fallback_ts
                yield norm, raw, pub_ts
        return

    if suffix in TAR_SUFFIXES:
        with tarfile.open(archive_path, "r:*") as tf:
            for member in tf:
                if not member.isfile() or member.size > max_single_file_bytes:
                    continue
                norm = normalize_inner_txt_path(member.name)
                if not norm:
                    continue
                fobj = tf.extractfile(member)
                if fobj is None:
                    continue
                try:
                    raw = fobj.read()
                finally:
                    fobj.close()
                pub_ts = int(member.mtime) if member.mtime else fallback_ts
                yield norm, raw, pub_ts
        return

    if suffix in SEVENZIP_SUFFIXES:
        binary = _find_7z_binary()
        if not binary:
            raise RuntimeError("系统未安装 7z 工具，无法处理 .7z / .rar 压缩包")

        ensure_dirs()
        with tempfile.TemporaryDirectory(prefix="readsite_arc_", dir=str(TMP_DIR)) as tmpdir:
            proc = subprocess.run(
                [binary, "x", "-y", "-p", f"-o{tmpdir}", str(archive_path)],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=300,
            )
            if proc.returncode != 0:
                err = (proc.stderr or proc.stdout).decode("utf-8", errors="replace")
                if "password" in err.lower() or "encrypted" in err.lower():
                    raise ValueError("该压缩包已设置密码，暂仅支持无密码压缩包")
                raise ValueError(f"解压压缩包失败: {err.strip()[:160]}")

            tmp_root = Path(tmpdir)
            for dirpath, dirnames, filenames in os.walk(tmpdir):
                dirnames[:] = sorted(d for d in dirnames if not d.startswith(".") and d != "__MACOSX")
                for fname in sorted(filenames):
                    full = Path(dirpath) / fname
                    try:
                        rel_raw = full.relative_to(tmp_root).as_posix()
                    except ValueError:
                        continue
                    norm = normalize_inner_txt_path(rel_raw)
                    if not norm:
                        continue
                    try:
                        st = full.stat()
                        if st.st_size > max_single_file_bytes:
                            continue
                        raw = full.read_bytes()
                    except OSError:
                        continue
                    yield norm, raw, int(st.st_mtime) or fallback_ts


class _ArchiveReaderCache:
    """
    低内存混合随机读取缓存（带总字节硬上限，适配 512MB 小服务器）：
    - .zip 句柄与目录索引 LRU 缓存（O(1) 毫秒级直读）；
    - 非 .zip 压缩包单篇文章字节结果按总字节数严格 LRU 封顶（默认 8MB）。
    """

    def __init__(
        self,
        max_open_zips: int = ARCHIVE_MAX_OPEN_ZIPS,
        max_cache_bytes: int = ARCHIVE_CACHE_MAX_BYTES,
        max_entry_bytes: int = ARCHIVE_CACHE_MAX_ENTRY_BYTES,
    ) -> None:
        self.max_open_zips = max_open_zips
        self.max_cache_bytes = max_cache_bytes
        self.max_entry_bytes = max_entry_bytes
        self._lock = threading.Lock()
        self._zips: OrderedDict[str, tuple[int, float, zipfile.ZipFile, dict[str, zipfile.ZipInfo]]] = OrderedDict()
        self._entries: OrderedDict[tuple[str, int, float, str], bytes] = OrderedDict()
        self._entries_bytes = 0

    def clear(self) -> None:
        with self._lock:
            for _, _, zf, _ in self._zips.values():
                try:
                    zf.close()
                except OSError:
                    pass
            self._zips.clear()
            self._entries.clear()
            self._entries_bytes = 0

    def _put_entry(self, entry_key: tuple[str, int, float, str], raw: bytes) -> None:
        size = len(raw)
        if size > self.max_entry_bytes or size > self.max_cache_bytes:
            return
        with self._lock:
            old = self._entries.pop(entry_key, None)
            if old is not None:
                self._entries_bytes -= len(old)
            self._entries[entry_key] = raw
            self._entries_bytes += size
            while self._entries and self._entries_bytes > self.max_cache_bytes:
                _, evicted = self._entries.popitem(last=False)
                self._entries_bytes -= len(evicted)

    def read_tar_entries_batch(self, archive_path: Path, target_norms: set[str]) -> dict[str, bytes]:
        """单次流式扫描读取同一个 .tar* 压缩包内的多篇文章，避免搜索摘要阶段重复解压。"""
        if not target_norms:
            return {}
        st = archive_path.stat()
        sig_size = int(st.st_size)
        sig_mtime = round(float(st.st_mtime), 3)
        results: dict[str, bytes] = {}
        remaining: set[str] = set()

        with self._lock:
            for norm in target_norms:
                ek = (str(archive_path), sig_size, sig_mtime, norm)
                hit = self._entries.get(ek)
                if hit is not None:
                    self._entries.move_to_end(ek)
                    results[norm] = hit
                else:
                    remaining.add(norm)

        if not remaining:
            return results

        with tarfile.open(archive_path, "r:*") as tf:
            for member in tf:
                if not member.isfile():
                    continue
                norm = normalize_inner_txt_path(member.name)
                if norm not in remaining:
                    continue
                fobj = tf.extractfile(member)
                if fobj is not None:
                    try:
                        raw = fobj.read()
                    finally:
                        fobj.close()
                    results[norm] = raw
                    self._put_entry((str(archive_path), sig_size, sig_mtime, norm), raw)
                    remaining.discard(norm)
                    if not remaining:
                        break
        return results

    def read_entry_bytes(self, archive_path: Path, inner_norm: str) -> bytes:
        st = archive_path.stat()
        sig_size = int(st.st_size)
        sig_mtime = round(float(st.st_mtime), 3)
        suffix = get_archive_suffix(archive_path.name)

        if suffix == ".zip":
            key = str(archive_path)
            with self._lock:
                cached = self._zips.get(key)
                if cached and (cached[0], cached[1]) == (sig_size, sig_mtime):
                    self._zips.move_to_end(key)
                    _, _, zf, entry_map = cached
                else:
                    if cached:
                        try:
                            cached[2].close()
                        except OSError:
                            pass
                        self._zips.pop(key, None)
                    zf = zipfile.ZipFile(archive_path, "r")
                    entry_map = {}
                    for info in zf.infolist():
                        if info.is_dir() or (info.flag_bits & 0x1):
                            continue
                        norm = normalize_inner_txt_path(decode_zip_filename(info))
                        if norm:
                            entry_map[norm] = info
                    self._zips[key] = (sig_size, sig_mtime, zf, entry_map)
                    while len(self._zips) > self.max_open_zips:
                        _, old = self._zips.popitem(last=False)
                        try:
                            old[2].close()
                        except OSError:
                            pass
                info = entry_map.get(inner_norm)
                if info is None:
                    raise FileNotFoundError(f"压缩包内未找到文章: {inner_norm}")
                return zf.read(info)

        # 非 .zip 格式先查最近读取缓存
        entry_key = (str(archive_path), sig_size, sig_mtime, inner_norm)
        with self._lock:
            hit = self._entries.get(entry_key)
            if hit is not None:
                self._entries.move_to_end(entry_key)
                return hit

        if suffix in TAR_SUFFIXES:
            raw: bytes | None = None
            with tarfile.open(archive_path, "r:*") as tf:
                for member in tf:
                    if not member.isfile():
                        continue
                    if normalize_inner_txt_path(member.name) == inner_norm:
                        fobj = tf.extractfile(member)
                        if fobj is not None:
                            try:
                                raw = fobj.read()
                            finally:
                                fobj.close()
                        break
            if raw is None:
                raise FileNotFoundError(f"TAR 压缩包内未找到文章: {inner_norm}")
        elif suffix in SEVENZIP_SUFFIXES:
            binary = _find_7z_binary()
            if not binary:
                raise RuntimeError("系统未安装 7z 工具，无法读取 .7z / .rar 压缩包")
            proc = subprocess.run(
                [binary, "x", "-so", "-p", str(archive_path), inner_norm],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=120,
            )
            if proc.returncode != 0 or (not proc.stdout and proc.stderr):
                entries, _ = _run_7z_list(archive_path)
                matched = next((e["raw_path"] for e in entries if e["norm_path"] == inner_norm), None)
                if not matched:
                    raise FileNotFoundError(f"压缩包内未找到文章: {inner_norm}")
                proc = subprocess.run(
                    [binary, "x", "-so", "-p", str(archive_path), matched],
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    timeout=120,
                )
                if proc.returncode != 0:
                    raise OSError("无法从压缩包读取文章内容")
            raw = proc.stdout
        else:
            raise ValueError("不支持的压缩包格式")

        self._put_entry(entry_key, raw)
        return raw


_archive_cache = _ArchiveReaderCache()


def clear_archive_cache() -> None:
    _archive_cache.clear()


def read_archive_entry_bytes(archive_path: Path, inner_norm: str) -> bytes:
    return _archive_cache.read_entry_bytes(archive_path, inner_norm)


def read_tar_entries_batch(archive_path: Path, target_norms: set[str]) -> dict[str, bytes]:
    return _archive_cache.read_tar_entries_batch(archive_path, target_norms)
