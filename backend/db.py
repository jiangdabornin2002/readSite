from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import sqlite3
import string
import time
from contextlib import contextmanager
from typing import Any, Iterator

from .config import DB_PATH, SQLITE_CACHE_KB, ensure_dirs

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS articles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rel_path TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '默认',
    word_count INTEGER NOT NULL DEFAULT 0,
    file_size INTEGER NOT NULL DEFAULT 0,
    file_mtime REAL NOT NULL DEFAULT 0,
    published_ts INTEGER NOT NULL DEFAULT 0,
    published_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_articles_category ON articles(category);
CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(published_ts DESC);
CREATE INDEX IF NOT EXISTS idx_articles_word_count ON articles(word_count DESC);
CREATE INDEX IF NOT EXISTS idx_articles_title ON articles(title);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    invited_by_code TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS invite_codes (
    code TEXT PRIMARY KEY,
    note TEXT NOT NULL DEFAULT '',
    max_uses INTEGER NOT NULL DEFAULT 1,
    used_count INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER,
    created_at INTEGER NOT NULL,
    is_revoked INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS bookmarks (
    user_id INTEGER NOT NULL,
    article_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, article_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_user_created ON bookmarks(user_id, created_at DESC);
"""


def _connect() -> sqlite3.Connection:
    ensure_dirs()
    conn = sqlite3.connect(str(DB_PATH), timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    conn.execute(f"PRAGMA cache_size=-{SQLITE_CACHE_KB};")
    conn.execute("PRAGMA temp_store=FILE;")
    conn.execute("PRAGMA mmap_size=0;")
    return conn


@contextmanager
def get_db() -> Iterator[sqlite3.Connection]:
    conn = _connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with get_db() as conn:
        conn.executescript(SCHEMA_SQL)
        # 清理已移除的旧版标签表，并平滑升级旧版 users 表结构
        conn.execute("DROP TABLE IF EXISTS article_tags")
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
        if "role" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'member'")
        if "invited_by_code" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN invited_by_code TEXT NOT NULL DEFAULT ''")

    ensure_env_admin()


# ==========================================================================
# 密码哈希、管理员初始化、邀请码与会话管理
# ==========================================================================

def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"pbkdf2_sha256${salt}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, salt, expected_hex = stored.split("$", 2)
    except ValueError:
        return False
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return hmac.compare_digest(dk.hex(), expected_hex)


def has_any_admin() -> bool:
    with get_db() as conn:
        row = conn.execute("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1").fetchone()
        return row is not None


def ensure_env_admin() -> None:
    """若配置了 READSITE_ADMIN_USER 与 READSITE_ADMIN_PASS 且尚无管理员，则自动创建。"""
    admin_user = os.environ.get("READSITE_ADMIN_USER", "").strip()
    admin_pass = os.environ.get("READSITE_ADMIN_PASS", "")
    if not admin_user or len(admin_pass) < 4:
        return
    if has_any_admin():
        return
    now = int(time.time())
    pw_hash = hash_password(admin_pass)
    with get_db() as conn:
        existing = conn.execute("SELECT id FROM users WHERE username = ?", (admin_user,)).fetchone()
        if existing:
            conn.execute("UPDATE users SET role = 'admin' WHERE id = ?", (existing["id"],))
        else:
            conn.execute(
                "INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, 'admin', ?)",
                (admin_user, pw_hash, now),
            )


def register_account(username: str, password: str, invite_code: str = "") -> dict[str, Any]:
    """
    注册账号：
    - 若系统尚未存在管理员，则首位注册者自动成为唯一管理员（无需邀请码）；
    - 否则必须提供有效、未撤销且未用尽次数的邀请码，注册为普通成员。
    """
    now = int(time.time())
    pw_hash = hash_password(password)
    clean_code = (invite_code or "").strip().upper()

    with get_db() as conn:
        admin_exists = conn.execute("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1").fetchone() is not None

        if not admin_exists:
            role = "admin"
            used_code = ""
        else:
            if not clean_code:
                raise ValueError("本站采用邀请制注册，请填写管理员提供的邀请码")
            inv = conn.execute(
                """
                SELECT code, max_uses, used_count, is_revoked
                FROM invite_codes
                WHERE code = ?
                """,
                (clean_code,),
            ).fetchone()
            if not inv:
                raise ValueError("邀请码无效，请核对后重试")
            if int(inv["is_revoked"]) != 0:
                raise ValueError("该邀请码已被管理员撤销")
            max_uses = int(inv["max_uses"])
            used_count = int(inv["used_count"])
            if max_uses > 0 and used_count >= max_uses:
                raise ValueError("该邀请码已达到使用次数上限")

            cur_up = conn.execute(
                """
                UPDATE invite_codes
                SET used_count = used_count + 1
                WHERE code = ? AND is_revoked = 0 AND (max_uses = 0 OR used_count < max_uses)
                """,
                (clean_code,),
            )
            if cur_up.rowcount != 1:
                raise ValueError("邀请码已被使用或失效，请重试")
            role = "member"
            used_code = clean_code

        cur = conn.execute(
            """
            INSERT INTO users (username, password_hash, role, invited_by_code, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (username, pw_hash, role, used_code, now),
        )
        return {"id": int(cur.lastrowid), "username": username, "role": role}


def authenticate_user(username: str, password: str) -> dict[str, Any] | None:
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, username, password_hash, role FROM users WHERE username = ?",
            (username,),
        ).fetchone()
        if not row or not verify_password(password, row["password_hash"]):
            return None
        return {"id": int(row["id"]), "username": row["username"], "role": row["role"]}


def create_session(user_id: int, remember: bool = True) -> tuple[str, int]:
    token = secrets.token_urlsafe(32)
    ttl = 30 * 86400 if remember else 24 * 3600
    expires_at = int(time.time()) + ttl
    with get_db() as conn:
        conn.execute(
            "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
            (token, user_id, expires_at),
        )
    return token, ttl


def get_user_by_session(token: str | None) -> dict[str, Any] | None:
    if not token:
        return None
    now = int(time.time())
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT u.id, u.username, u.role, s.expires_at
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()
        if not row:
            return None
        if row["expires_at"] < now:
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
            return None
        return {"id": int(row["id"]), "username": row["username"], "role": row["role"]}


def delete_session(token: str | None) -> None:
    if not token:
        return
    with get_db() as conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))


# ==========================================================================
# 管理员专属：邀请码与成员管理
# ==========================================================================

_INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _generate_code_str() -> str:
    part1 = "".join(secrets.choice(_INVITE_ALPHABET) for _ in range(4))
    part2 = "".join(secrets.choice(_INVITE_ALPHABET) for _ in range(4))
    return f"{part1}-{part2}"


def create_invite_code(*, created_by: int, max_uses: int = 1, note: str = "") -> dict[str, Any]:
    now = int(time.time())
    safe_max = max(0, min(1000, int(max_uses)))  # 0 表示不限次数
    clean_note = (note or "").strip()[:80]
    with get_db() as conn:
        for _ in range(10):
            code = _generate_code_str()
            exists = conn.execute("SELECT 1 FROM invite_codes WHERE code = ?", (code,)).fetchone()
            if not exists:
                conn.execute(
                    """
                    INSERT INTO invite_codes (code, note, max_uses, used_count, created_by, created_at, is_revoked)
                    VALUES (?, ?, ?, 0, ?, ?, 0)
                    """,
                    (code, clean_note, safe_max, created_by, now),
                )
                return {
                    "code": code,
                    "note": clean_note,
                    "maxUses": safe_max,
                    "usedCount": 0,
                    "isRevoked": False,
                    "createdAt": now,
                }
    raise RuntimeError("生成邀请码失败，请重试")


def list_invite_codes() -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT code, note, max_uses, used_count, created_at, is_revoked
            FROM invite_codes
            ORDER BY created_at DESC
            """
        ).fetchall()
    return [
        {
            "code": r["code"],
            "note": r["note"],
            "maxUses": int(r["max_uses"]),
            "usedCount": int(r["used_count"]),
            "createdAt": int(r["created_at"]),
            "isRevoked": bool(r["is_revoked"]),
        }
        for r in rows
    ]


def delete_invite_code(code: str) -> bool:
    clean = code.strip().upper()
    with get_db() as conn:
        cur = conn.execute("DELETE FROM invite_codes WHERE code = ?", (clean,))
        return cur.rowcount > 0


def list_users() -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT id, username, role, invited_by_code, created_at
            FROM users
            ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, created_at DESC
            """
        ).fetchall()
    return [
        {
            "id": int(r["id"]),
            "username": r["username"],
            "role": r["role"],
            "invitedByCode": r["invited_by_code"],
            "createdAt": int(r["created_at"]),
        }
        for r in rows
    ]


def delete_member_user(user_id: int) -> bool:
    """删除普通成员（不允许删除管理员账号）。"""
    with get_db() as conn:
        cur = conn.execute(
            "DELETE FROM users WHERE id = ? AND role != 'admin'",
            (user_id,),
        )
        return cur.rowcount > 0


# ==========================================================================
# 文章元数据 & 分类 / 收藏查询（已移除标签）
# ==========================================================================

def _display_file_name(rel_path: str) -> str:
    if "::" in rel_path:
        arc_rel, inner = rel_path.split("::", 1)
        arc_name = arc_rel.rsplit("/", 1)[-1]
        inner_name = inner.rsplit("/", 1)[-1]
        return f"{arc_name} / {inner_name}"
    return rel_path.rsplit("/", 1)[-1]


def get_article_count() -> int:
    with get_db() as conn:
        row = conn.execute("SELECT COUNT(*) AS cnt FROM articles").fetchone()
        return int(row["cnt"]) if row else 0


def get_categories_with_counts() -> list[dict[str, Any]]:
    with get_db() as conn:
        total_row = conn.execute("SELECT COUNT(*) AS cnt FROM articles").fetchone()
        total = int(total_row["cnt"]) if total_row else 0
        rows = conn.execute(
            """
            SELECT category, COUNT(*) AS cnt
            FROM articles
            GROUP BY category
            ORDER BY cnt DESC, category ASC
            """
        ).fetchall()
    result = [{"slug": "all", "name": "全部", "count": total}]
    for r in rows:
        result.append({"slug": r["category"], "name": r["category"], "count": int(r["cnt"])})
    return result


def get_articles_by_ids(article_ids: list[int]) -> dict[int, dict[str, Any]]:
    if not article_ids:
        return {}
    placeholders = ",".join("?" for _ in article_ids)
    with get_db() as conn:
        rows = conn.execute(
            f"""
            SELECT id, rel_path, title, category, word_count, file_size, published_ts, published_at
            FROM articles
            WHERE id IN ({placeholders})
            """,
            article_ids,
        ).fetchall()

    out: dict[int, dict[str, Any]] = {}
    for r in rows:
        aid = int(r["id"])
        out[aid] = {
            "id": str(aid),
            "relPath": r["rel_path"],
            "fileName": _display_file_name(r["rel_path"]),
            "title": r["title"],
            "category": r["category"],
            "wordCount": int(r["word_count"]),
            "fileSize": int(r["file_size"]),
            "publishedTs": int(r["published_ts"]),
            "publishedAt": r["published_at"],
        }
    return out


def list_articles_sql(
    *,
    category: str = "all",
    sort_by: str = "publishedAt",
    sort_order: str = "desc",
    page: int = 1,
    page_size: int = 20,
    user_bookmarks_id: int | None = None,
) -> dict[str, Any]:
    joins: list[str] = []
    wheres: list[str] = []
    params: list[Any] = []

    if user_bookmarks_id is not None:
        joins.append("JOIN bookmarks b ON b.article_id = a.id")
        wheres.append("b.user_id = ?")
        params.append(user_bookmarks_id)

    if category and category != "all":
        wheres.append("a.category = ?")
        params.append(category)

    join_sql = " ".join(joins)
    where_sql = f"WHERE {' AND '.join(wheres)}" if wheres else ""

    order_dir = "ASC" if sort_order == "asc" else "DESC"
    if user_bookmarks_id is not None and sort_by == "publishedAt":
        order_col = f"b.created_at {order_dir}, a.id DESC"
    elif sort_by == "wordCount":
        order_col = f"a.word_count {order_dir}, a.id DESC"
    elif sort_by == "title":
        order_col = f"a.title {order_dir}, a.id DESC"
    else:
        order_col = f"a.published_ts {order_dir}, a.id DESC"

    with get_db() as conn:
        total = int(
            conn.execute(
                f"SELECT COUNT(*) AS cnt FROM articles a {join_sql} {where_sql}",
                params,
            ).fetchone()["cnt"]
        )
        total_pages = max(1, (total + page_size - 1) // page_size)
        safe_page = min(max(1, page), total_pages)
        offset = (safe_page - 1) * page_size

        rows = conn.execute(
            f"""
            SELECT a.id, a.rel_path, a.title, a.category, a.word_count, a.file_size, a.published_at
            FROM articles a
            {join_sql}
            {where_sql}
            ORDER BY {order_col}
            LIMIT ? OFFSET ?
            """,
            [*params, page_size, offset],
        ).fetchall()

    items = [
        {
            "id": str(r["id"]),
            "fileName": _display_file_name(r["rel_path"]),
            "title": r["title"],
            "category": r["category"],
            "wordCount": int(r["word_count"]),
            "publishedAt": r["published_at"],
        }
        for r in rows
    ]
    return {
        "items": items,
        "total": total,
        "page": safe_page,
        "totalPages": total_pages,
    }


def get_adjacent_articles(article_id: int, category: str | None = None) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    with get_db() as conn:
        cur = conn.execute(
            "SELECT id, published_ts, category FROM articles WHERE id = ?",
            (article_id,),
        ).fetchone()
        if not cur:
            return None, None

        ts = int(cur["published_ts"])
        cat_filter = ""
        cat_params: list[Any] = []
        if category and category != "all":
            cat_filter = "AND category = ?"
            cat_params = [category]

        prev_row = conn.execute(
            f"""
            SELECT id, title FROM articles
            WHERE (published_ts > ? OR (published_ts = ? AND id > ?)) {cat_filter}
            ORDER BY published_ts ASC, id ASC
            LIMIT 1
            """,
            [ts, ts, article_id, *cat_params],
        ).fetchone()

        next_row = conn.execute(
            f"""
            SELECT id, title FROM articles
            WHERE (published_ts < ? OR (published_ts = ? AND id < ?)) {cat_filter}
            ORDER BY published_ts DESC, id DESC
            LIMIT 1
            """,
            [ts, ts, article_id, *cat_params],
        ).fetchone()

    prev_obj = {"id": str(prev_row["id"]), "title": prev_row["title"]} if prev_row else None
    next_obj = {"id": str(next_row["id"]), "title": next_row["title"]} if next_row else None
    return prev_obj, next_obj


def pick_random_article_id(category: str = "all") -> int | None:
    wheres: list[str] = []
    params: list[Any] = []
    if category and category != "all":
        wheres.append("category = ?")
        params.append(category)
    where_sql = f"WHERE {' AND '.join(wheres)}" if wheres else ""
    with get_db() as conn:
        row = conn.execute(
            f"SELECT id FROM articles {where_sql} ORDER BY RANDOM() LIMIT 1",
            params,
        ).fetchone()
        return int(row["id"]) if row else None


def get_user_bookmark_ids(user_id: int) -> list[str]:
    with get_db() as conn:
        rows = conn.execute(
            "SELECT article_id FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC",
            (user_id,),
        ).fetchall()
    return [str(r["article_id"]) for r in rows]


def add_user_bookmark(user_id: int, article_id: int) -> None:
    with get_db() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO bookmarks (user_id, article_id, created_at) VALUES (?, ?, ?)",
            (user_id, article_id, int(time.time())),
        )


def remove_user_bookmark(user_id: int, article_id: int) -> None:
    with get_db() as conn:
        conn.execute(
            "DELETE FROM bookmarks WHERE user_id = ? AND article_id = ?",
            (user_id, article_id),
        )
