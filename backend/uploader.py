from __future__ import annotations

import re
import shutil
from pathlib import Path
from typing import Any

from .archives import (
    get_archive_suffix,
    inspect_archive_stats,
    iter_archive_txt_entries,
)
from .config import BOOKS_DIR, DEFAULT_CATEGORY, ensure_dirs

INVALID_SEGMENT_RE = re.compile(r'[\x00-\x1f<>:"|?*\\]')


def _sanitize_segment(seg: str) -> str:
    return INVALID_SEGMENT_RE.sub("", seg).strip().strip(".")


def _resolve_target_txt_path(
    raw_rel_name: str,
    *,
    category: str,
    preserve_folder: bool,
) -> Path | None:
    normalized = raw_rel_name.replace("\\", "/").lstrip("/")
    raw_parts = [p for p in normalized.split("/") if p and p not in (".", "..")]
    if not raw_parts:
        return None
    if any(p == "__MACOSX" or p.startswith(".") for p in raw_parts):
        return None

    filename = _sanitize_segment(raw_parts[-1])
    if not filename or not filename.lower().endswith(".txt"):
        return None

    safe_cat = _sanitize_segment(category) if category else ""
    dir_parts = [_sanitize_segment(p) for p in raw_parts[:-1]]
    dir_parts = [p for p in dir_parts if p]

    if preserve_folder and dir_parts:
        rel_parts = [safe_cat, *dir_parts, filename] if safe_cat else [*dir_parts, filename]
    else:
        rel_parts = [safe_cat or DEFAULT_CATEGORY, filename]

    target = (BOOKS_DIR.joinpath(*rel_parts)).resolve()
    if not target.is_relative_to(BOOKS_DIR):
        return None
    return target


def _apply_conflict_policy(target: Path, conflict: str, *, suffix_override: str | None = None) -> tuple[Path | None, str]:
    if not target.exists():
        return target, "added"
    if conflict == "skip":
        return None, "skipped"
    if conflict == "overwrite":
        return target, "overwritten"

    suffix = suffix_override or target.suffix
    stem = target.name[: -len(suffix)] if suffix and target.name.lower().endswith(suffix.lower()) else target.stem
    parent = target.parent
    idx = 2
    while True:
        candidate = parent / f"{stem} ({idx}){suffix}"
        if not candidate.exists():
            return candidate, "added"
        idx += 1


def prepare_txt_upload_target(
    *,
    raw_name: str,
    category: str = "",
    conflict: str = "skip",
    preserve_folder: bool = True,
) -> tuple[Path | None, str | None, str]:
    """解析目标落盘路径（供流式分块写入使用，不一次性把大文件读进内存）。"""
    ensure_dirs()
    target = _resolve_target_txt_path(
        raw_name,
        category=category,
        preserve_folder=preserve_folder,
    )
    if target is None:
        return None, None, "ignored"

    final_path, status = _apply_conflict_policy(target, conflict)
    if final_path is None:
        return None, None, "skipped"

    final_path.parent.mkdir(parents=True, exist_ok=True)
    return final_path, final_path.relative_to(BOOKS_DIR).as_posix(), status


def save_single_txt_bytes(
    *,
    raw_name: str,
    data: bytes,
    category: str = "",
    conflict: str = "skip",
    preserve_folder: bool = True,
) -> tuple[str | None, str]:
    final_path, rel_path, status = prepare_txt_upload_target(
        raw_name=raw_name,
        category=category,
        conflict=conflict,
        preserve_folder=preserve_folder,
    )
    if final_path is None or rel_path is None:
        return None, status

    final_path.write_bytes(data)
    return rel_path, status


def save_archive_as_file(
    tmp_archive_path: Path,
    *,
    raw_name: str,
    category: str = "",
    conflict: str = "skip",
) -> dict[str, Any]:
    """
    将无密码压缩包（.zip / .rar / .7z / .tar / .tar.gz / .tgz / .tar.bz2 / .tar.xz）
    直接原样保存到 books/<分类>/<压缩包名>，和普通 .txt 一样存放与扫描读取。
    """
    ensure_dirs()
    txt_count, encrypted_count = inspect_archive_stats(tmp_archive_path)
    if txt_count == 0 and encrypted_count > 0:
        raise ValueError("该压缩包已设置密码，暂仅支持无密码压缩包")
    if txt_count == 0:
        raise ValueError("压缩包内未找到可读取的 .txt 文件")

    suffix = get_archive_suffix(raw_name) or get_archive_suffix(tmp_archive_path.name)
    if not suffix:
        raise ValueError("不支持的压缩包后缀")

    base_name = _sanitize_segment(Path(raw_name.replace("\\", "/")).name)
    if not base_name or not base_name.lower().endswith(suffix):
        base_name = f"archive{suffix}"

    safe_cat = _sanitize_segment(category) or DEFAULT_CATEGORY
    target = (BOOKS_DIR / safe_cat / base_name).resolve()
    if not target.is_relative_to(BOOKS_DIR):
        raise ValueError("非法文件路径")

    final_path, status = _apply_conflict_policy(target, conflict, suffix_override=suffix)
    if final_path is None:
        return {
            "savedPaths": [],
            "added": 0,
            "overwritten": 0,
            "skipped": txt_count,
            "ignored": encrypted_count,
            "errors": 0,
            "archivePath": None,
        }

    final_path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(tmp_archive_path, final_path)
    arc_rel = final_path.relative_to(BOOKS_DIR).as_posix()

    return {
        "savedPaths": [arc_rel],
        "added": txt_count if status == "added" else 0,
        "overwritten": txt_count if status == "overwritten" else 0,
        "skipped": 0,
        "ignored": encrypted_count,
        "errors": 0,
        "archivePath": arc_rel,
    }


def extract_archive_to_txt(
    tmp_archive_path: Path,
    *,
    category: str = "",
    conflict: str = "skip",
    preserve_folder: bool = True,
) -> dict[str, Any]:
    """安全解压任意受支持无密码压缩包内的所有 .txt 到 books/<分类>/。"""
    ensure_dirs()
    txt_count, encrypted_count = inspect_archive_stats(tmp_archive_path)
    if txt_count == 0 and encrypted_count > 0:
        raise ValueError("该压缩包已设置密码，暂仅支持无密码压缩包")

    saved_paths: list[str] = []
    added = 0
    overwritten = 0
    skipped = 0
    errors = 0

    for inner_norm, raw_bytes, _ in iter_archive_txt_entries(tmp_archive_path, fallback_ts=0):
        target = _resolve_target_txt_path(
            inner_norm,
            category=category,
            preserve_folder=preserve_folder,
        )
        if target is None:
            continue
        final_path, status = _apply_conflict_policy(target, conflict)
        if final_path is None:
            skipped += 1
            continue
        try:
            final_path.parent.mkdir(parents=True, exist_ok=True)
            final_path.write_bytes(raw_bytes)
            saved_paths.append(final_path.relative_to(BOOKS_DIR).as_posix())
            if status == "overwritten":
                overwritten += 1
            else:
                added += 1
        except OSError:
            errors += 1

    return {
        "savedPaths": saved_paths,
        "added": added,
        "overwritten": overwritten,
        "skipped": skipped,
        "ignored": encrypted_count,
        "errors": errors,
    }
