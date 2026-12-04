/**
 * 前端 API 适配层（对接 FastAPI + SQLite + Tantivy 后端）
 */

const LOCAL_TXT_KEY = "readsite-local-txt-articles";
const LOCAL_BOOKMARKS_KEY = "readsite-bookmarks";

let activeArticlesAbort = null;

export const ARCHIVE_SUFFIXES = [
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
];

export function isArchiveName(name) {
  const low = String(name || "").toLowerCase();
  return ARCHIVE_SUFFIXES.some((ext) => low.endsWith(ext));
}

export function splitKeywords(query) {
  return String(query || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const err = new Error((data && data.detail) || `请求失败 (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/* ==========================================================================
   本地 .txt 即时试读
   ========================================================================== */

function loadLocalImportedArticles() {
  try {
    const raw = sessionStorage.getItem(LOCAL_TXT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalImportedArticles(items) {
  try {
    sessionStorage.setItem(LOCAL_TXT_KEY, JSON.stringify(items));
  } catch {}
}

export async function importLocalTxtFiles(fileList) {
  const existing = loadLocalImportedArticles();
  const added = [];

  for (const file of Array.from(fileList)) {
    const text = await file.text();
    const cleanTitle = file.name.replace(/\.txt$/i, "") || "未命名文档";
    const wordCount = text.replace(/\s+/g, "").length;
    added.push({
      id: "local-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
      title: cleanTitle,
      category: "本地试读",
      wordCount,
      publishedAt: new Date().toISOString(),
      fileName: file.name,
      isLocal: true,
      content: text,
      segment: 1,
      totalSegments: 1,
      prev: null,
      next: null,
      bookmarked: false,
    });
  }

  saveLocalImportedArticles([...added, ...existing]);
  return added;
}

function getLocalArticleById(id) {
  return loadLocalImportedArticles().find((a) => a.id === String(id)) || null;
}

/* ==========================================================================
   文章目录、搜索、分类与正文读取
   ========================================================================== */

export async function fetchCategories() {
  const data = await apiRequest("/api/categories");
  return data.items || [{ slug: "all", name: "全部", count: 0 }];
}

export async function fetchArticles({
  query = "",
  searchMode = "content",
  category = "all",
  sortBy = "publishedAt",
  sortOrder = "desc",
  page = 1,
  pageSize = 20,
  bookmarksOnly = false,
} = {}) {
  if (activeArticlesAbort) {
    activeArticlesAbort.abort();
  }
  activeArticlesAbort = new AbortController();

  const params = new URLSearchParams();
  if (query.trim()) {
    params.set("q", query.trim());
    params.set("mode", searchMode);
  }
  if (category && category !== "all") params.set("category", category);
  params.set("sort", sortBy);
  params.set("order", sortOrder);
  params.set("page", String(page));
  params.set("pageSize", String(pageSize));
  if (bookmarksOnly) params.set("bookmarksOnly", "true");

  return apiRequest(`/api/articles?${params.toString()}`, {
    signal: activeArticlesAbort.signal,
  });
}

export async function fetchRandomArticleId({
  query = "",
  searchMode = "content",
  category = "all",
} = {}) {
  const params = new URLSearchParams();
  if (query.trim()) {
    params.set("q", query.trim());
    params.set("mode", searchMode);
  }
  if (category && category !== "all") params.set("category", category);

  const data = await apiRequest(`/api/articles/random?${params.toString()}`);
  return data.id;
}

export async function fetchArticleDetail(id, { segment = 0, query = "" } = {}) {
  if (String(id).startsWith("local-")) {
    const local = getLocalArticleById(id);
    if (!local) throw new Error("本地文章已过期，请重新打开 .txt 文件");
    return local;
  }
  const params = new URLSearchParams();
  if (segment > 0) params.set("segment", String(segment));
  if (query.trim()) params.set("q", query.trim());
  const qs = params.toString();
  return apiRequest(`/api/articles/${encodeURIComponent(id)}${qs ? "?" + qs : ""}`);
}

/* ==========================================================================
   认证、邀请制注册与收藏
   ========================================================================== */

export async function fetchAuthState() {
  try {
    const data = await apiRequest("/api/auth/me");
    return {
      user: data.user || null,
      needsAdminSetup: Boolean(data.needsAdminSetup),
    };
  } catch {
    return { user: null, needsAdminSetup: false };
  }
}

export async function loginUser({ username, password, remember = true }) {
  const data = await apiRequest("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password, remember }),
  });
  return data.user;
}

export async function registerUser({ username, password, inviteCode = "" }) {
  return apiRequest("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ username, password, inviteCode }),
  });
}

export async function logoutUser() {
  await apiRequest("/api/auth/logout", { method: "POST" });
}

export function getLocalBookmarkIds() {
  try {
    const raw = localStorage.getItem(LOCAL_BOOKMARKS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

export function toggleLocalBookmarkId(id) {
  const set = getLocalBookmarkIds();
  const key = String(id);
  let added = false;
  if (set.has(key)) {
    set.delete(key);
  } else {
    set.add(key);
    added = true;
  }
  try {
    localStorage.setItem(LOCAL_BOOKMARKS_KEY, JSON.stringify(Array.from(set)));
  } catch {}
  return added;
}

export async function toggleServerBookmark(articleId, currentlyBookmarked) {
  const method = currentlyBookmarked ? "DELETE" : "POST";
  const data = await apiRequest(`/api/bookmarks/${encodeURIComponent(articleId)}`, { method });
  return Boolean(data.bookmarked);
}

/* ==========================================================================
   管理员专属：邀请码、成员、书库扫描与分批上传
   ========================================================================== */

export async function fetchInvites() {
  const data = await apiRequest("/api/admin/invites");
  return data.items || [];
}

export async function createInvite({ maxUses = 1, note = "" } = {}) {
  const data = await apiRequest("/api/admin/invites", {
    method: "POST",
    body: JSON.stringify({ maxUses, note }),
  });
  return data.item;
}

export async function deleteInvite(code) {
  await apiRequest(`/api/admin/invites/${encodeURIComponent(code)}`, { method: "DELETE" });
}

export async function fetchAdminUsers() {
  const data = await apiRequest("/api/admin/users");
  return data.items || [];
}

export async function deleteAdminUser(userId) {
  await apiRequest(`/api/admin/users/${encodeURIComponent(userId)}`, { method: "DELETE" });
}

export async function triggerLibraryScan(rebuild = false) {
  return apiRequest("/api/admin/scan", {
    method: "POST",
    body: JSON.stringify({ rebuild }),
  });
}

export async function fetchScanStatus() {
  return apiRequest("/api/admin/scan/status");
}

export async function uploadTxtBatch(
  files,
  { category = "", conflict = "skip", preserveFolder = true, deferIndex = true } = {}
) {
  const form = new FormData();
  for (const file of files) {
    form.append("files", file, file.name);
    form.append("relativePaths", file.webkitRelativePath || file.name);
  }
  form.append("category", category);
  form.append("conflict", conflict);
  form.append("preserveFolder", preserveFolder ? "true" : "false");
  form.append("deferIndex", deferIndex ? "true" : "false");

  const res = await fetch("/api/upload/files", {
    method: "POST",
    credentials: "same-origin",
    body: form,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error((data && data.detail) || `上传失败 (${res.status})`);
  }
  return data;
}

export async function uploadArchiveFile(
  file,
  { category = "", conflict = "skip", preserveFolder = true, keepArchive = true, deferIndex = true } = {}
) {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("category", category);
  form.append("conflict", conflict);
  form.append("preserveFolder", preserveFolder ? "true" : "false");
  form.append("keepArchive", keepArchive ? "true" : "false");
  form.append("deferIndex", deferIndex ? "true" : "false");

  const res = await fetch("/api/upload/archive", {
    method: "POST",
    credentials: "same-origin",
    body: form,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error((data && data.detail) || `压缩包上传失败 (${res.status})`);
  }
  return data;
}

export async function commitUploadedPaths(paths) {
  return apiRequest("/api/upload/commit", {
    method: "POST",
    body: JSON.stringify({ paths }),
  });
}
