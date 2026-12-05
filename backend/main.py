from __future__ import annotations

import inspect
import sqlite3
import tempfile
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Cookie, Depends, FastAPI, File, Form, HTTPException, Query, Response, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .archives import get_archive_suffix
from .config import (
    AUTO_SCAN_ON_STARTUP,
    BASE_DIR,
    BOOKS_DIR,
    ENABLE_API_DOCS,
    READER_SEGMENT_CHARS,
    SEED_DEMO_BOOKS,
    TMP_DIR,
    ensure_dirs,
)
from .db import (
    add_user_bookmark,
    authenticate_user,
    create_invite_code,
    create_session,
    delete_invite_code,
    delete_member_user,
    delete_session,
    get_adjacent_articles,
    get_articles_by_ids,
    get_categories_with_counts,
    get_user_bookmark_ids,
    get_user_by_session,
    has_any_admin,
    init_db,
    list_articles_sql,
    list_invite_codes,
    list_users,
    pick_random_article_id,
    register_account,
    remove_user_bookmark,
)
from .scanner import get_scan_status, index_specific_files, scan_books_directory
from .search_engine import get_search_engine
from .seed_books import seed_demo_txt_books
from .text_utils import (
    find_segment_for_query,
    read_article_text,
    split_article_segments,
    split_keywords,
)
from .uploader import extract_archive_to_txt, prepare_txt_upload_target, save_archive_as_file

SESSION_COOKIE_NAME = "readsite_session"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_dirs()
    init_db()
    if SEED_DEMO_BOOKS:
        seed_demo_txt_books()
    get_search_engine()
    if AUTO_SCAN_ON_STARTUP:
        threading.Thread(
            target=scan_books_directory,
            kwargs={"full_rebuild": False},
            daemon=True,
        ).start()
    yield


_fastapi_kwargs: dict[str, Any] = {
    "title": "墨读 ReadSite API",
    "lifespan": lifespan,
    "docs_url": "/docs" if ENABLE_API_DOCS else None,
    "redoc_url": "/redoc" if ENABLE_API_DOCS else None,
    "openapi_url": "/openapi.json" if ENABLE_API_DOCS else None,
}
if "telemetry" in inspect.signature(FastAPI.__init__).parameters:
    _fastapi_kwargs["telemetry"] = {"tracing": False, "logs": False, "metrics": False}

app = FastAPI(**_fastapi_kwargs)


# ==========================================================================
# 鉴权依赖（管理员权限校验）
# ==========================================================================

def require_user(readsite_session: str | None = Cookie(default=None)) -> dict[str, Any]:
    user = get_user_by_session(readsite_session)
    if not user:
        raise HTTPException(status_code=401, detail="请先登录")
    return user


def require_admin(readsite_session: str | None = Cookie(default=None)) -> dict[str, Any]:
    user = get_user_by_session(readsite_session)
    if not user:
        raise HTTPException(status_code=401, detail="请先登录管理员账号")
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="仅管理员可执行此操作")
    return user


# ==========================================================================
# Pydantic 请求模型
# ==========================================================================

class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)
    remember: bool = True


class RegisterRequest(BaseModel):
    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=4, max_length=128)
    inviteCode: str = Field(default="", max_length=64)


class ScanRequest(BaseModel):
    rebuild: bool = False


class CommitUploadRequest(BaseModel):
    paths: list[str] = Field(default_factory=list)


class CreateInviteRequest(BaseModel):
    maxUses: int = Field(default=1, ge=0, le=1000)
    note: str = Field(default="", max_length=80)


# ==========================================================================
# 健康检查与分类元数据
# ==========================================================================

@app.get("/api/health")
def api_health() -> dict[str, Any]:
    # 仅返回最简存活状态，不泄露任何文章数量、目录或内部信息
    return {"ok": True}


@app.get("/api/categories")
def api_categories(_user: dict[str, Any] = Depends(require_user)) -> dict[str, Any]:
    return {"items": get_categories_with_counts()}


# ==========================================================================
# 文章列表 & 毫秒级标题/全文检索（全部接口均要求登录后访问）
# ==========================================================================

@app.get("/api/articles")
def api_articles(
    q: str = Query(default="", max_length=200),
    mode: str = Query(default="content", pattern="^(title|content)$"),
    category: str = Query(default="all", max_length=128),
    sort: str = Query(default="publishedAt", pattern="^(publishedAt|wordCount|title|relevance)$"),
    order: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1, le=100000),
    pageSize: int = Query(default=20, ge=1, le=100),
    bookmarksOnly: bool = Query(default=False),
    user: dict[str, Any] = Depends(require_user),
) -> dict[str, Any]:
    t0 = time.perf_counter()

    if bookmarksOnly:
        res = list_articles_sql(
            category=category,
            sort_by=sort,
            sort_order=order,
            page=page,
            page_size=pageSize,
            user_bookmarks_id=int(user["id"]),
        )
        res["tookMs"] = round((time.perf_counter() - t0) * 1000, 2)
        return res

    if split_keywords(q):
        return get_search_engine().search(
            query=q,
            search_mode=mode,
            category=category,
            sort_by=sort,
            sort_order=order,
            page=page,
            page_size=pageSize,
        )

    res = list_articles_sql(
        category=category,
        sort_by=sort,
        sort_order=order,
        page=page,
        page_size=pageSize,
    )
    res["tookMs"] = round((time.perf_counter() - t0) * 1000, 2)
    return res


@app.get("/api/articles/random")
def api_random_article(
    q: str = Query(default="", max_length=200),
    mode: str = Query(default="content", pattern="^(title|content)$"),
    category: str = Query(default="all", max_length=128),
    _user: dict[str, Any] = Depends(require_user),
) -> dict[str, Any]:
    if split_keywords(q):
        aid = get_search_engine().pick_random_match_id(
            query=q,
            search_mode=mode,
            category=category,
        )
    else:
        aid = pick_random_article_id(category=category)

    if aid is None:
        raise HTTPException(status_code=404, detail="没有符合条件的文章")
    return {"id": str(aid)}


@app.get("/api/articles/{article_id}")
def api_article_detail(
    article_id: int,
    segment: int = Query(default=0, ge=0, le=10000),
    q: str = Query(default="", max_length=200),
    user: dict[str, Any] = Depends(require_user),
) -> dict[str, Any]:
    meta_map = get_articles_by_ids([article_id])
    meta = meta_map.get(article_id)
    if not meta:
        raise HTTPException(status_code=404, detail="文章不存在")

    try:
        full_text = read_article_text(BOOKS_DIR, meta["relPath"])
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="源文件不存在或已被移除") from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"读取文件失败: {exc}") from exc

    segments = split_article_segments(full_text, target_chars=READER_SEGMENT_CHARS)
    total_segments = len(segments)
    active_seg = (find_segment_for_query(segments, q) if q.strip() else 1) if segment <= 0 else min(segment, total_segments)

    prev_art, next_art = get_adjacent_articles(article_id)
    bookmarked = str(article_id) in set(get_user_bookmark_ids(int(user["id"])))

    return {
        "id": meta["id"],
        "title": meta["title"],
        "category": meta["category"],
        "wordCount": meta["wordCount"],
        "fileName": meta["fileName"],
        "publishedAt": meta["publishedAt"],
        "content": segments[active_seg - 1],
        "segment": active_seg,
        "totalSegments": total_segments,
        "prev": prev_art,
        "next": next_art,
        "bookmarked": bookmarked,
    }


# ==========================================================================
# 登录 / 邀请制注册 / 会话管理
# ==========================================================================

@app.get("/api/auth/me")
def api_auth_me(readsite_session: str | None = Cookie(default=None)) -> dict[str, Any]:
    return {
        "user": get_user_by_session(readsite_session),
        "needsAdminSetup": not has_any_admin(),
    }


@app.post("/api/auth/register")
def api_auth_register(payload: RegisterRequest, response: Response) -> dict[str, Any]:
    username = payload.username.strip()
    if len(username) < 2:
        raise HTTPException(status_code=400, detail="用户名长度不能少于 2 个字符")
    try:
        user = register_account(username, payload.password, payload.inviteCode)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="该用户名已被注册") from exc

    token, ttl = create_session(int(user["id"]), remember=True)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=ttl,
        httponly=True,
        samesite="lax",
    )
    return {"user": user, "needsAdminSetup": False}


@app.post("/api/auth/login")
def api_auth_login(payload: LoginRequest, response: Response) -> dict[str, Any]:
    user = authenticate_user(payload.username.strip(), payload.password)
    if not user:
        raise HTTPException(status_code=401, detail="用户名或密码错误")

    token, ttl = create_session(int(user["id"]), remember=payload.remember)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=ttl if payload.remember else None,
        httponly=True,
        samesite="lax",
    )
    return {"user": user}


@app.post("/api/auth/logout")
def api_auth_logout(
    response: Response,
    readsite_session: str | None = Cookie(default=None),
) -> dict[str, Any]:
    delete_session(readsite_session)
    response.delete_cookie(SESSION_COOKIE_NAME)
    return {"ok": True}


# ==========================================================================
# 收藏接口（登录后持久化到 SQLite）
# ==========================================================================

@app.get("/api/bookmarks")
def api_get_bookmarks(user: dict[str, Any] = Depends(require_user)) -> dict[str, Any]:
    return {"ids": get_user_bookmark_ids(int(user["id"])), "authenticated": True}


@app.post("/api/bookmarks/{article_id}")
def api_add_bookmark(article_id: int, user: dict[str, Any] = Depends(require_user)) -> dict[str, Any]:
    add_user_bookmark(int(user["id"]), article_id)
    return {"ok": True, "bookmarked": True}


@app.delete("/api/bookmarks/{article_id}")
def api_remove_bookmark(article_id: int, user: dict[str, Any] = Depends(require_user)) -> dict[str, Any]:
    remove_user_bookmark(int(user["id"]), article_id)
    return {"ok": True, "bookmarked": False}


# ==========================================================================
# 管理员专属：邀请码、成员、书库扫描与分批上传（仅 role == 'admin' 可调用）
# ==========================================================================

@app.get("/api/admin/invites")
def api_list_invites(_admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    return {"items": list_invite_codes()}


@app.post("/api/admin/invites")
def api_create_invite(
    payload: CreateInviteRequest = CreateInviteRequest(),
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    item = create_invite_code(
        created_by=int(admin["id"]),
        max_uses=payload.maxUses,
        note=payload.note,
    )
    return {"item": item}


@app.delete("/api/admin/invites/{code}")
def api_delete_invite(code: str, _admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    if not delete_invite_code(code):
        raise HTTPException(status_code=404, detail="邀请码不存在")
    return {"ok": True}


@app.get("/api/admin/users")
def api_list_users(_admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    return {"items": list_users()}


@app.delete("/api/admin/users/{user_id}")
def api_delete_user(user_id: int, _admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    if not delete_member_user(user_id):
        raise HTTPException(status_code=400, detail="无法删除管理员或用户不存在")
    return {"ok": True}


@app.post("/api/admin/scan")
def api_trigger_scan(
    payload: ScanRequest = ScanRequest(),
    _admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    status = get_scan_status()
    if status["running"]:
        return status
    threading.Thread(
        target=scan_books_directory,
        kwargs={"full_rebuild": payload.rebuild},
        daemon=True,
    ).start()
    time.sleep(0.05)
    return get_scan_status()


@app.get("/api/admin/scan/status")
def api_scan_status(_admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    return get_scan_status()


@app.post("/api/upload/files")
async def api_upload_files(
    files: list[UploadFile] = File(...),
    relativePaths: list[str] = Form(default=[]),
    category: str = Form(default=""),
    conflict: str = Form(default="skip"),
    preserveFolder: bool = Form(default=True),
    deferIndex: bool = Form(default=False),
    _admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    if conflict not in ("skip", "overwrite", "rename"):
        raise HTTPException(status_code=400, detail="不支持的重名处理策略")

    saved_paths: list[str] = []
    added = 0
    overwritten = 0
    skipped = 0
    ignored = 0
    errors = 0

    for idx, up in enumerate(files):
        raw_name = (
            relativePaths[idx]
            if idx < len(relativePaths) and relativePaths[idx].strip()
            else (up.filename or "")
        )
        try:
            final_path, rel_path, status = prepare_txt_upload_target(
                raw_name=raw_name,
                category=category,
                conflict=conflict,
                preserve_folder=preserveFolder,
            )
            if final_path is not None and rel_path:
                # 1MB 分块流式写盘，避免超大 .txt 占用内存
                with final_path.open("wb") as out_f:
                    while True:
                        chunk = await up.read(1024 * 1024)
                        if not chunk:
                            break
                        out_f.write(chunk)
                if status == "added":
                    added += 1
                else:
                    overwritten += 1
                saved_paths.append(rel_path)
            elif status == "skipped":
                skipped += 1
            else:
                ignored += 1
        except OSError:
            errors += 1
        finally:
            await up.close()

    index_result = None
    if not deferIndex and saved_paths:
        index_result = index_specific_files(saved_paths)

    return {
        "savedPaths": saved_paths,
        "added": added,
        "overwritten": overwritten,
        "skipped": skipped,
        "ignored": ignored,
        "errors": errors,
        "indexed": index_result,
    }


@app.post("/api/upload/archive")
@app.post("/api/upload/zip")
async def api_upload_archive(
    file: UploadFile = File(...),
    category: str = Form(default=""),
    conflict: str = Form(default="skip"),
    preserveFolder: bool = Form(default=True),
    keepArchive: bool = Form(default=True),
    deferIndex: bool = Form(default=False),
    _admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """
    接收无密码压缩包（.zip / .rar / .7z / .tar / .tar.gz / .tgz / .tar.bz2 / .tar.xz）：
    - keepArchive=true（默认）：原样存入 books/<分类>/ 并直接定向建索引；
    - keepArchive=false：安全解压内部全部 .txt 到 books/<分类>/。
    """
    if conflict not in ("skip", "overwrite", "rename"):
        raise HTTPException(status_code=400, detail="不支持的重名处理策略")

    orig_name = file.filename or "archive.zip"
    suffix = get_archive_suffix(orig_name)
    if not suffix:
        await file.close()
        raise HTTPException(
            status_code=400,
            detail="仅支持 .zip、.rar、.7z、.tar、.tar.gz、.tgz、.tar.bz2、.tar.xz 格式的压缩包",
        )

    tmp_path: Path | None = None
    try:
        ensure_dirs()
        with tempfile.NamedTemporaryFile(suffix=suffix, dir=str(TMP_DIR), delete=False) as tmp:
            tmp_path = Path(tmp.name)
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                tmp.write(chunk)
        await file.close()

        try:
            if keepArchive:
                result = save_archive_as_file(
                    tmp_path,
                    raw_name=orig_name,
                    category=category,
                    conflict=conflict,
                )
            else:
                result = extract_archive_to_txt(
                    tmp_path,
                    category=category,
                    conflict=conflict,
                    preserve_folder=preserveFolder,
                )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        if tmp_path and tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass

    index_result = None
    if not deferIndex and result["savedPaths"]:
        index_result = index_specific_files(result["savedPaths"])

    result["indexed"] = index_result
    return result


@app.post("/api/upload/commit")
def api_upload_commit(
    payload: CommitUploadRequest,
    _admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    if not payload.paths:
        return {"indexed": 0, "added": 0, "updated": 0, "deleted": 0, "errors": 0, "durationSec": 0.0}
    return index_specific_files(payload.paths)


# ==========================================================================
# 静态前端托管
# ==========================================================================

app.mount("/css", StaticFiles(directory=str(BASE_DIR / "css")), name="css")
app.mount("/js", StaticFiles(directory=str(BASE_DIR / "js")), name="js")


@app.get("/", include_in_schema=False)
def serve_index() -> FileResponse:
    return FileResponse(
        str(BASE_DIR / "index.html"),
        headers={"Cache-Control": "no-cache"},
    )


@app.middleware("http")
async def _no_stale_static_cache(request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path == "/" or path.startswith("/js/") or path.startswith("/css/"):
        response.headers["Cache-Control"] = "no-cache"
    return response
