import {
  commitUploadedPaths,
  createInvite,
  deleteAdminUser,
  deleteInvite,
  fetchAdminUsers,
  fetchArticleDetail,
  fetchArticles,
  fetchAuthState,
  fetchCategories,
  fetchInvites,
  fetchRandomArticleId,
  fetchScanStatus,
  getLocalBookmarkIds,
  importLocalTxtFiles,
  isArchiveName,
  loginUser,
  logoutUser,
  registerUser,
  splitKeywords,
  toggleLocalBookmarkId,
  toggleServerBookmark,
  triggerLibraryScan,
  uploadArchiveFile,
  uploadTxtBatch,
} from "./api.js?v=20261205-3";

/* ==========================================================================
   调色板 & 8 款阅读纸张主题定义
   ========================================================================== */

const PALETTES = {
  neutral: { label: "Neutral", light: "oklch(0.205 0 0)", lightLabel: "oklch(0.985 0 0)", dark: "oklch(0.922 0 0)", darkLabel: "oklch(0.205 0 0)" },
  amber: { label: "Amber", light: "oklch(0.555 0.163 48.998)", lightLabel: "oklch(0.987 0.022 95.277)", dark: "oklch(0.769 0.188 70.08)", darkLabel: "oklch(0.18 0.03 55)" },
  blue: { label: "Blue", light: "oklch(0.488 0.243 264.376)", lightLabel: "oklch(0.97 0.014 254.604)", dark: "oklch(0.623 0.214 259.815)", darkLabel: "oklch(0.98 0.01 255)" },
  cyan: { label: "Cyan", light: "oklch(0.52 0.105 223.128)", lightLabel: "oklch(0.984 0.019 200.873)", dark: "oklch(0.715 0.143 215.221)", darkLabel: "oklch(0.16 0.03 215)" },
  emerald: { label: "Emerald", light: "oklch(0.508 0.118 165.612)", lightLabel: "oklch(0.979 0.021 166.113)", dark: "oklch(0.696 0.17 162.48)", darkLabel: "oklch(0.15 0.03 162)" },
  fuchsia: { label: "Fuchsia", light: "oklch(0.518 0.253 323.949)", lightLabel: "oklch(0.977 0.017 320.058)", dark: "oklch(0.667 0.295 322.15)", darkLabel: "oklch(0.98 0.01 320)" },
  green: { label: "Green", light: "oklch(0.527 0.154 150.069)", lightLabel: "oklch(0.982 0.018 155.826)", dark: "oklch(0.723 0.219 149.579)", darkLabel: "oklch(0.15 0.03 150)" },
  indigo: { label: "Indigo", light: "oklch(0.457 0.24 277.023)", lightLabel: "oklch(0.962 0.018 272.314)", dark: "oklch(0.585 0.233 277.117)", darkLabel: "oklch(0.98 0.01 275)" },
  lime: { label: "Lime", light: "oklch(0.453 0.124 130.933)", lightLabel: "oklch(0.98 0.02 130)", dark: "oklch(0.768 0.233 130.85)", darkLabel: "oklch(0.18 0.04 130)" },
  orange: { label: "Orange", light: "oklch(0.553 0.195 38.402)", lightLabel: "oklch(0.98 0.016 73.684)", dark: "oklch(0.705 0.213 47.604)", darkLabel: "oklch(0.16 0.03 45)" },
  pink: { label: "Pink", light: "oklch(0.525 0.223 3.958)", lightLabel: "oklch(0.971 0.014 343.198)", dark: "oklch(0.656 0.241 354.308)", darkLabel: "oklch(0.98 0.01 350)" },
  purple: { label: "Purple", light: "oklch(0.496 0.265 301.924)", lightLabel: "oklch(0.977 0.014 308.299)", dark: "oklch(0.627 0.265 303.9)", darkLabel: "oklch(0.98 0.01 305)" },
  red: { label: "Red", light: "oklch(0.505 0.213 27.518)", lightLabel: "oklch(0.971 0.013 17.38)", dark: "oklch(0.637 0.237 25.331)", darkLabel: "oklch(0.98 0.01 20)" },
  rose: { label: "Rose", light: "oklch(0.514 0.222 16.935)", lightLabel: "oklch(0.969 0.015 12.422)", dark: "oklch(0.645 0.246 16.439)", darkLabel: "oklch(0.98 0.01 16)" },
  sky: { label: "Sky", light: "oklch(0.5 0.134 242.749)", lightLabel: "oklch(0.977 0.013 236.62)", dark: "oklch(0.685 0.169 237.323)", darkLabel: "oklch(0.15 0.03 240)" },
  teal: { label: "Teal", light: "oklch(0.511 0.096 186.391)", lightLabel: "oklch(0.984 0.014 180.72)", dark: "oklch(0.704 0.14 182.503)", darkLabel: "oklch(0.15 0.03 185)" },
  violet: { label: "Violet", light: "oklch(0.491 0.27 292.581)", lightLabel: "oklch(0.969 0.016 293.756)", dark: "oklch(0.606 0.25 292.717)", darkLabel: "oklch(0.98 0.01 292)" },
  yellow: { label: "Yellow", light: "oklch(0.476 0.114 61.907)", lightLabel: "oklch(0.98 0.02 90)", dark: "oklch(0.795 0.184 86.047)", darkLabel: "oklch(0.18 0.04 80)" },
};

const READER_THEMES = [
  { id: "gray", name: "素白", tone: "light", swatch: "#f5f5f5" },
  { id: "warm", name: "暖纸", tone: "light", swatch: "#f5f1e8" },
  { id: "sepia", name: "羊皮", tone: "light", swatch: "#efe2c0" },
  { id: "green", name: "护眼绿", tone: "light", swatch: "#e0eee1" },
  { id: "blue", name: "淡青", tone: "light", swatch: "#dcebef" },
  { id: "plum", name: "暖粉", tone: "light", swatch: "#ffe4e1" },
  { id: "kraft", name: "牛皮纸", tone: "light", swatch: "#d8c6a3" },
  { id: "night", name: "夜间黑", tone: "dark", swatch: "#141414" },
];

const WIDTH_OPTIONS = [
  { val: "auto", label: "自动" },
  { val: "640", label: "640" },
  { val: "800", label: "800" },
  { val: "900", label: "900" },
  { val: "1000", label: "1000" },
  { val: "1280", label: "1280" },
];

/* ==========================================================================
   工具函数
   ========================================================================== */

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function highlightText(text, query) {
  const raw = String(text || "");
  const terms = splitKeywords(query);
  if (terms.length === 0) return escapeHtml(raw);
  const pattern = terms
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join("|");
  const re = new RegExp(`(${pattern})`, "gi");
  return raw
    .split(re)
    .map((part, idx) =>
      idx % 2 === 1
        ? `<mark class="searchHighlight">${escapeHtml(part)}</mark>`
        : escapeHtml(part)
    )
    .join("");
}

function formatWordCount(count) {
  if (!Number.isFinite(count)) return "0字";
  if (count >= 10000) {
    const val = (count / 10000).toFixed(1).replace(/\.0$/, "");
    return `${val}万字`;
  }
  return `${count}字`;
}

function formatRelativeTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHour = Math.floor(diffMs / 3600000);

  if (diffMin < 1) return "刚刚";
  if (diffMin < 60) return `${diffMin}分钟前`;
  if (diffHour < 24) return `${diffHour}小时前`;

  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const nowYear = new Date().getFullYear();
  if (date.getFullYear() !== nowYear) {
    return `${date.getFullYear()}-${m}-${d}`;
  }
  return `${m}-${d}`;
}

function formatFullDate(isoOrUnix) {
  const d = typeof isoOrUnix === "number" ? new Date(isoOrUnix * 1000) : new Date(isoOrUnix);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString("zh-Hans");
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function isMobileViewport() {
  return window.matchMedia("(max-width: 820px)").matches;
}

function isAdmin() {
  return Boolean(state.user && state.user.role === "admin");
}

/* ==========================================================================
   本地外观与排版偏好
   ========================================================================== */

function getPrefs() {
  const read = (k, fallback) => {
    try {
      const v = localStorage.getItem(k);
      return v === null ? fallback : v;
    } catch {
      return fallback;
    }
  };
  const mobile = isMobileViewport();
  return {
    theme: read("readsite-theme", "dark"),
    palette: read("readsite-palette", "emerald"),
    readerPaper: read(
      "readsite-reader-paper",
      document.documentElement.dataset.theme === "dark" ? "night" : "gray"
    ),
    readerFont: read("readsite-reader-font", "sans"),
    fontSize: Number(read("readsite-font-size", mobile ? "17" : "18")) || (mobile ? 17 : 18),
    lineHeight: Number(read("readsite-line-height", mobile ? "1.75" : "1.8")) || 1.8,
    paragraphSpacing: (() => {
      const v = read("readsite-paragraph-spacing", "0.8");
      const n = Number(v);
      return Number.isFinite(n) ? n : 0.8;
    })(),
    readerJustify: read("readsite-reader-justify", "off") === "on",
    readerWidth: read("readsite-reader-width", "auto"),
    pageTurn: read("readsite-page-turn", "scroll"),
    catalogSearchExpanded: read("readsite-catalog-search", "expanded") !== "collapsed",
    searchMode: read("readsite-search-mode", "content") === "title" ? "title" : "content",
  };
}

function savePref(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {}
}

function applyThemePreference(pref) {
  const root = document.documentElement;
  const isDark =
    pref === "dark" ||
    (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

  root.dataset.theme = isDark ? "dark" : "light";
  root.dataset.themePreference = pref;
  savePref("readsite-theme", pref);

  const currentPaper = root.dataset.readerPaper || "night";
  const paperObj = READER_THEMES.find((t) => t.id === currentPaper);
  if (isDark) {
    root.dataset.readerPaper = "night";
  } else if (!paperObj || paperObj.tone !== "light") {
    const lastLight = localStorage.getItem("readsite-last-light-paper") || "gray";
    root.dataset.readerPaper = lastLight;
    savePref("readsite-reader-paper", lastLight);
  }

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", isDark ? "#0a0a0a" : "#ffffff");
  }
}

function applyReaderThemeCircle(themeId) {
  const themeObj = READER_THEMES.find((t) => t.id === themeId);
  if (!themeObj) return;
  if (themeObj.tone === "dark") {
    applyThemePreference("dark");
    document.documentElement.dataset.readerPaper = "night";
    savePref("readsite-reader-paper", "night");
  } else {
    applyThemePreference("light");
    document.documentElement.dataset.readerPaper = themeObj.id;
    savePref("readsite-reader-paper", themeObj.id);
    savePref("readsite-last-light-paper", themeObj.id);
  }
}

function applyPalette(name) {
  const key = Object.prototype.hasOwnProperty.call(PALETTES, name) ? name : "emerald";
  const p = PALETTES[key];
  const root = document.documentElement;
  root.dataset.palette = key;
  root.style.setProperty("--palette-light", p.light);
  root.style.setProperty("--palette-light-label", p.lightLabel);
  root.style.setProperty("--palette-dark", p.dark);
  root.style.setProperty("--palette-dark-label", p.darkLabel);
  savePref("readsite-palette", key);
}

function applyTypography({ fontSize, lineHeight, paragraphSpacing, font, justify, width }) {
  const root = document.documentElement;
  if (fontSize != null) {
    const clamped = Math.min(28, Math.max(12, Math.round(fontSize)));
    root.style.setProperty("--reader-font-size", `${clamped}px`);
    savePref("readsite-font-size", clamped);
  }
  if (lineHeight != null) {
    const clamped = Math.min(2.5, Math.max(1.2, Math.round(lineHeight * 20) / 20));
    root.style.setProperty("--reader-line-height", String(clamped));
    savePref("readsite-line-height", clamped);
  }
  if (paragraphSpacing != null) {
    const clamped = Math.min(1.6, Math.max(0, Math.round(paragraphSpacing * 10) / 10));
    root.style.setProperty("--reader-paragraph-spacing", `${clamped}em`);
    savePref("readsite-paragraph-spacing", clamped);
  }
  if (font != null) {
    root.dataset.readerFont = font;
    savePref("readsite-reader-font", font);
  }
  if (justify != null) {
    root.dataset.readerJustify = justify ? "on" : "off";
    savePref("readsite-reader-justify", justify ? "on" : "off");
  }
  if (width != null) {
    root.dataset.readerWidth = String(width);
    savePref("readsite-reader-width", width);
    root.style.setProperty("--reader-paper-width", width === "auto" ? "820px" : `${width}px`);
  }
}

/* ==========================================================================
   应用状态
   ========================================================================== */

const PAGE_SIZE = 20;

const state = {
  route: "catalog", // "catalog" | "bookmarks" | "article" | "settings" | "login" | "register" | "upload" | "admin"
  articleId: null,
  articleSegment: 0,
  registerInviteCode: "",
  query: "",
  searchMode: getPrefs().searchMode,
  readerSearchMode: "page", // 阅读页搜索模式："page" | "title" | "content"
  inPageQuery: "",
  inPageMatchIndex: -1,
  category: "all",
  sortBy: "publishedAt",
  sortOrder: "desc",
  page: 1,
  openPopover: null,
  readerPanel: null,
  mobileChromeHidden: false,
  lastCatalogHash: "#/",
  // 服务端实时数据
  authReady: false,
  postLoginHash: "#/",
  user: null,
  needsAdminSetup: false,
  categories: [{ slug: "all", name: "全部", count: 0 }],
  lastCatalogData: null,
  currentArticle: null,
  // 批量上传队列状态（仅管理员）
  uploadFiles: [],
  uploadCategory: "",
  uploadConflict: "skip",
  uploadPreserveFolder: true,
  uploadKeepArchive: true,
  uploadBusy: false,
  uploadProgress: 0,
  uploadStatusText: "",
  uploadSummary: null,
  // 管理后台数据（仅管理员）
  adminInvites: [],
  adminUsers: [],
  renderSeq: 0,
};

function parseHash() {
  const rawHash = window.location.hash || "#/";
  const hash = rawHash.startsWith("#") ? rawHash.slice(1) : rawHash;
  const [pathPart, queryPart] = hash.split("?");
  const path = pathPart || "/";
  const params = new URLSearchParams(queryPart || "");

  if (path.startsWith("/article/")) {
    const nextId = decodeURIComponent(path.slice("/article/".length));
    const nextSeg = Math.max(0, Number(params.get("seg") || 0));
    if (nextId !== state.articleId) {
      state.inPageQuery = params.get("q") || "";
      state.inPageMatchIndex = -1;
      state.readerSearchMode = "page";
      state.readerPanel = null;
      state.mobileChromeHidden = false;
      state.currentArticle = null;
    }
    state.route = "article";
    state.articleId = nextId;
    state.articleSegment = nextSeg;
    return;
  }

  state.articleId = null;
  state.articleSegment = 0;
  state.currentArticle = null;
  state.readerPanel = null;
  state.mobileChromeHidden = false;

  if (path === "/login") {
    state.route = "login";
    return;
  }
  if (path === "/register") {
    state.route = "register";
    state.registerInviteCode = params.get("code") || "";
    return;
  }
  if (path === "/settings") {
    state.route = "settings";
    return;
  }
  if (path === "/upload") {
    state.route = "upload";
    return;
  }
  if (path === "/admin") {
    state.route = "admin";
    return;
  }
  if (path === "/bookmarks") {
    state.route = "bookmarks";
    state.page = Math.max(1, Number(params.get("page") || 1));
    return;
  }

  state.route = "catalog";
  state.query = params.get("q") || "";
  const urlMode = params.get("mode");
  if (urlMode === "title" || urlMode === "content") {
    state.searchMode = urlMode;
  }
  state.category = params.get("cat") || "all";
  state.sortBy = params.get("sort") || "publishedAt";
  state.sortOrder = params.get("order") || "desc";
  state.page = Math.max(1, Number(params.get("page") || 1));
  state.lastCatalogHash = rawHash;
}

function buildCatalogHash(overrides = {}) {
  const next = {
    query: state.query,
    searchMode: state.searchMode,
    category: state.category,
    sortBy: state.sortBy,
    sortOrder: state.sortOrder,
    page: state.page,
    ...overrides,
  };
  const params = new URLSearchParams();
  if (next.query.trim()) {
    params.set("q", next.query.trim());
    params.set("mode", next.searchMode === "title" ? "title" : "content");
  }
  if (next.category && next.category !== "all") params.set("cat", next.category);
  if (next.sortBy && next.sortBy !== "publishedAt") params.set("sort", next.sortBy);
  if (next.sortOrder && next.sortOrder !== "desc") params.set("order", next.sortOrder);
  if (next.page && next.page > 1) params.set("page", String(next.page));

  const qs = params.toString();
  return qs ? `#/?${qs}` : "#/";
}

function navigate(hash) {
  if (window.location.hash === hash) {
    render();
  } else {
    window.location.hash = hash;
  }
}

/* ==========================================================================
   Toast 轻提示
   ========================================================================== */

let toastTimer = null;

function showToast(message) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2400);
}

/* ==========================================================================
   头部状态、搜索模式浮条与角色菜单
   ========================================================================== */

const appShell = document.getElementById("appShell");
const viewRoot = document.getElementById("viewRoot");
const searchForm = document.getElementById("searchForm");
const searchInput = document.getElementById("searchInput");
const searchClearBtn = document.getElementById("searchClearBtn");
const searchExpandToggle = document.getElementById("searchExpandToggle");
const searchModePopover = document.getElementById("searchModePopover");
const searchModeBadge = document.getElementById("searchModeBadge");
const searchModePageBtn = document.getElementById("searchModePageBtn");
const inPageMatchBadge = document.getElementById("inPageMatchBadge");
const currentFindControls = document.getElementById("currentFindControls");
const currentFindOutput = document.getElementById("currentFindOutput");
const currentFindPrev = document.getElementById("currentFindPrev");
const currentFindNext = document.getElementById("currentFindNext");
const mobileBackLink = document.getElementById("mobileBackLink");
const readingProgressEl = document.getElementById("readingProgress");
const mainMenuBtn = document.getElementById("mainMenuBtn");
const mainMenuPanel = document.getElementById("mainMenuPanel");
const txtFileInput = document.getElementById("txtFileInput");

function handleUnauthorized(message = "请先登录后访问") {
  state.user = null;
  state.lastCatalogData = null;
  state.currentArticle = null;
  state.categories = [{ slug: "all", name: "全部", count: 0 }];
  state.adminInvites = [];
  state.adminUsers = [];
  if (message) showToast(message);
  const target = state.needsAdminSetup ? "#/register" : "#/login";
  navigate(target);
}

function renderMainMenuContent() {
  const user = state.user;
  const admin = isAdmin();

  if (!user) {
    mainMenuPanel.innerHTML = `
      <a class="uiMenuItem" role="menuitem" href="#/login">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"></path><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"></circle></svg>
        <span>登录</span>
      </a>
      <a class="uiMenuItem" role="menuitem" href="#/register">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><line x1="19" x2="19" y1="8" y2="14"></line><line x1="22" x2="16" y1="11" y2="11"></line></svg>
        <span>${state.needsAdminSetup ? "初始化管理员" : "邀请注册"}</span>
      </a>
    `;
    return;
  }

  const authItems = `
      <div class="menuUserBadge">
        <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"></circle><path d="M20 21a8 8 0 0 0-16 0"></path></svg>
        <strong>${escapeHtml(user.username)}</strong>
        ${admin ? `<span class="roleBadge">管理员</span>` : ""}
      </div>
      <button class="uiMenuItem" type="button" role="menuitem" data-menu-action="logout">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" x2="9" y1="12" y2="12"></line></svg>
        <span>退出登录</span>
      </button>
    `;

  const adminItems = admin
    ? `
      <div class="uiMenuDivider" role="separator"></div>
      <a class="uiMenuItem" role="menuitem" href="#/upload">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" x2="12" y1="3" y2="15"></line></svg>
        <span>批量上传文本</span>
      </a>
      <a class="uiMenuItem" role="menuitem" href="#/admin">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
        <span>邀请码与成员</span>
      </a>
      <button class="uiMenuItem" type="button" role="menuitem" data-menu-action="scan-library">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path></svg>
        <span>扫描更新书库</span>
      </button>
    `
    : "";

  mainMenuPanel.innerHTML = `
    ${authItems}
    <a class="uiMenuItem" role="menuitem" href="#/settings">
      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"></path><circle cx="12" cy="12" r="3"></circle></svg>
      <span>设置</span>
    </a>
    ${adminItems}
    <div class="uiMenuDivider" role="separator"></div>
    <button class="uiMenuItem" type="button" role="menuitem" data-menu-action="import-txt">
      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"></path><path d="M14 2v4a2 2 0 0 0 2 2h4"></path><path d="M12 18v-6"></path><path d="m9 15 3-3 3 3"></path></svg>
      <span>打开本地 .txt</span>
    </button>
  `;
}

const SEARCH_MODE_LABELS = {
  title: "标题",
  content: "内容",
  page: "页面",
};

function getActiveSearchMode() {
  return state.route === "article" ? state.readerSearchMode : state.searchMode;
}

function getSearchPlaceholder(mode) {
  if (mode === "page") return "在当前页面查找";
  if (mode === "title") return "搜索文章标题";
  return "多个关键词用空格分开";
}

function syncSearchModeButtons() {
  const isReader = state.route === "article";
  const activeMode = getActiveSearchMode();

  if (searchModePageBtn) {
    searchModePageBtn.hidden = !isReader;
  }

  searchModePopover.querySelectorAll("button[data-search-mode]").forEach((btn) => {
    const active = btn.dataset.searchMode === activeMode;
    btn.classList.toggle("isActive", active);
    btn.setAttribute("aria-checked", String(active));
  });

  if (searchModeBadge) {
    const label = SEARCH_MODE_LABELS[activeMode] || "内容";
    searchModeBadge.textContent = label;
    searchModeBadge.classList.toggle("isAccent", activeMode === "title" || activeMode === "page");
    searchModeBadge.setAttribute("aria-label", `当前搜索范围：${label}，点击切换`);
  }

  const placeholder = getSearchPlaceholder(activeMode);
  searchInput.placeholder = placeholder;
  searchInput.setAttribute("aria-label", placeholder);
}

function updateHeaderState() {
  const prefs = getPrefs();
  const loggedIn = Boolean(state.user);
  const isReader = loggedIn && state.route === "article";
  appShell.classList.toggle("isLoggedOut", !loggedIn);
  appShell.classList.toggle("isReaderRoute", isReader);
  appShell.classList.toggle("isChromeHidden", isReader && state.mobileChromeHidden);
  mobileBackLink.hidden = !isReader;
  mobileBackLink.href = state.lastCatalogHash;

  const brandLink = document.getElementById("brandLink");
  if (brandLink) {
    brandLink.href = loggedIn ? "#/" : state.needsAdminSetup ? "#/register" : "#/login";
  }

  const navLinks = document.querySelectorAll("#primaryNav a[data-nav]");
  navLinks.forEach((link) => {
    const target = link.dataset.nav;
    const active =
      ((state.route === "catalog" || state.route === "article") && target === "catalog") ||
      (state.route === "bookmarks" && target === "bookmarks");
    if (active) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });

  const shouldCollapse =
    state.route === "catalog"
      ? !prefs.catalogSearchExpanded && !state.query.trim()
      : true;

  searchForm.classList.toggle("isCollapsed", shouldCollapse);

  syncSearchModeButtons();

  if (isReader) {
    if (document.activeElement !== searchInput) {
      searchInput.value = state.readerSearchMode === "page" ? state.inPageQuery : "";
    }
    if (state.inPageQuery.trim()) {
      searchForm.classList.add("isExpanded");
    } else if (document.activeElement !== searchInput) {
      searchForm.classList.remove("isExpanded");
    }
    if (state.readerSearchMode !== "page") {
      inPageMatchBadge.hidden = true;
      if (currentFindControls) currentFindControls.hidden = true;
    }
  } else {
    inPageMatchBadge.hidden = true;
    if (currentFindControls) currentFindControls.hidden = true;
    if (document.activeElement !== searchInput) {
      searchInput.value = state.route === "catalog" ? state.query : "";
    }
    if (!shouldCollapse || state.query.trim()) {
      if (!isMobileViewport()) {
        searchForm.classList.remove("isExpanded");
      }
    }
  }

  searchClearBtn.hidden = !searchInput.value;
  searchExpandToggle.setAttribute(
    "aria-expanded",
    String(!shouldCollapse || searchForm.classList.contains("isExpanded"))
  );

  if (!isReader) {
    readingProgressEl.classList.remove("isVisible");
    readingProgressEl.style.width = "0%";
  }

  renderMainMenuContent();
}

/* ==========================================================================
   视图 1：文章目录 & 标题/内容多词搜索列表
   ========================================================================== */

function paintCatalogView(result) {
  const categories = state.categories;
  const hasQuery = splitKeywords(state.query).length > 0;
  const isContentSnippetMode = hasQuery && state.searchMode === "content";
  const activeCatObj = categories.find((c) => c.slug === state.category) || {
    slug: state.category,
    name: state.category === "all" ? "全部" : state.category,
  };

  const sortOptions = [
    { key: "publishedAt:desc", label: "发布时间 · 最新优先", sortBy: "publishedAt", sortOrder: "desc" },
    { key: "publishedAt:asc", label: "发布时间 · 最早优先", sortBy: "publishedAt", sortOrder: "asc" },
    { key: "wordCount:desc", label: "文章字数 · 从多到少", sortBy: "wordCount", sortOrder: "desc" },
    { key: "wordCount:asc", label: "文章字数 · 从少到多", sortBy: "wordCount", sortOrder: "asc" },
    { key: "relevance:desc", label: "相关度 · 默认匹配", sortBy: "relevance", sortOrder: "desc" },
  ];
  const currentSortKey = `${state.sortBy}:${state.sortOrder}`;

  const filterPills = [];
  if (hasQuery) {
    const modeName = state.searchMode === "title" ? "标题" : "内容";
    filterPills.push(`
      <span class="activeFilterPill">
        <span>${modeName}搜索：${escapeHtml(state.query.trim())}</span>
        <button type="button" data-action="clear-search" aria-label="清除搜索">×</button>
      </span>
    `);
  }
  if (state.category !== "all") {
    filterPills.push(`
      <span class="activeFilterPill">
        <span>分类：${escapeHtml(activeCatObj.name)}</span>
        <button type="button" data-action="clear-category" aria-label="清除分类筛选">×</button>
      </span>
    `);
  }

  const checkIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"></path></svg>`;

  const filterMenuItems = categories
    .map((cat) => {
      const isActive = cat.slug === state.category;
      return `
        <button
          type="button"
          class="uiMenuItem ${isActive ? "isActive" : ""}"
          role="menuitemradio"
          aria-checked="${isActive}"
          data-action="select-category"
          data-category="${escapeHtml(cat.slug)}"
        >
          <span class="uiMenuMarker">${isActive ? checkIcon : ""}</span>
          <span>${escapeHtml(cat.name)}</span>
          <small>${formatNumber(cat.count)}</small>
        </button>
      `;
    })
    .join("");

  const sortMenuItems = sortOptions
    .filter((opt) => hasQuery || opt.sortBy !== "relevance")
    .map((opt) => {
      const isActive = opt.key === currentSortKey;
      return `
        <button
          type="button"
          class="uiMenuItem ${isActive ? "isActive" : ""}"
          role="menuitemradio"
          aria-checked="${isActive}"
          data-action="select-sort"
          data-sort-by="${opt.sortBy}"
          data-sort-order="${opt.sortOrder}"
        >
          <span class="uiMenuMarker">${isActive ? checkIcon : ""}</span>
          <span>${opt.label}</span>
        </button>
      `;
    })
    .join("");

  let listMarkup = "";
  if (!result.items || result.items.length === 0) {
    listMarkup = `
      <div class="emptyState">
        <h2>没有找到匹配的文章</h2>
        <p>${
          hasQuery && state.searchMode === "title"
            ? "当前为「标题」搜索，可以切换为「内容」搜索正文，或更换关键词。"
            : "尝试更换关键词，或清除当前的分类筛选。"
        }</p>
        <button type="button" class="primaryBtn" data-action="reset-all">查看全部文章</button>
      </div>
    `;
  } else if (isContentSnippetMode) {
    const rows = result.items
      .map((article) => {
        const href = `#/article/${encodeURIComponent(article.id)}?q=${encodeURIComponent(
          state.query.trim()
        )}`;
        return `
          <a class="searchResultCard" href="${href}">
            <div class="searchResultTitle">${highlightText(article.title, state.query)}</div>
            <p class="searchSnippet">${highlightText(article.snippet || "", state.query)}</p>
            <div class="searchResultMeta">
              <span>${formatWordCount(article.wordCount)}</span>
              <span>发布于 <time datetime="${article.publishedAt}" title="${formatFullDate(
          article.publishedAt
        )}">${formatRelativeTime(article.publishedAt)}</time></span>
            </div>
          </a>
        `;
      })
      .join("");
    listMarkup = `<section class="searchResultList" aria-label="搜索结果">${rows}</section>`;
  } else {
    const cards = result.items
      .map((article) => {
        const href = hasQuery
          ? `#/article/${encodeURIComponent(article.id)}?q=${encodeURIComponent(state.query.trim())}`
          : `#/article/${encodeURIComponent(article.id)}`;
        const titleHtml = hasQuery
          ? highlightText(article.title, state.query)
          : escapeHtml(article.title);
        return `
          <a class="bookCard" href="${href}">
            <span class="bookCardBody">
              <span class="bookTitle" title="${escapeHtml(article.title)}">${titleHtml}</span>
              <span class="bookCardSubline">
                <span>${formatWordCount(article.wordCount)}</span>
                <span>发布于 <time datetime="${article.publishedAt}" title="${formatFullDate(
          article.publishedAt
        )}">${formatRelativeTime(article.publishedAt)}</time></span>
              </span>
            </span>
          </a>
        `;
      })
      .join("");
    listMarkup = `<section class="bookGrid" aria-label="文章列表">${cards}</section>`;
  }

  const tookBadge =
    hasQuery && Number.isFinite(result.tookMs)
      ? `<span class="searchTookHint">${result.tookMs}ms</span>`
      : "";

  viewRoot.innerHTML = `
    <div class="catalogContainer">
      <div class="pageContextBar">
        <div class="srOnly"><h1>文章列表</h1></div>
        <div class="pageContextLeading">${filterPills.join("")}</div>

        <div class="pageContextActions">
          <div class="menuControl">
            <button
              class="contextIconBtn ${state.category !== "all" ? "hasFilter" : ""} ${
                state.openPopover === "filter" ? "isActive" : ""
              }"
              type="button"
              data-action="toggle-popover"
              data-popover="filter"
              aria-label="筛选分类：${escapeHtml(activeCatObj.name)}"
              aria-expanded="${state.openPopover === "filter"}"
              aria-haspopup="menu"
              title="筛选：${escapeHtml(activeCatObj.name)}"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>
              </svg>
            </button>
            <div class="uiMenuPanel" role="menu" aria-label="按分类筛选" ${
              state.openPopover === "filter" ? "" : "hidden"
            }>
              <div class="uiMenuGroupTitle">文库分类</div>
              ${filterMenuItems}
            </div>
          </div>

          <div class="menuControl">
            <button
              class="contextIconBtn ${state.openPopover === "sort" ? "isActive" : ""}"
              type="button"
              data-action="toggle-popover"
              data-popover="sort"
              aria-label="排序方式"
              aria-expanded="${state.openPopover === "sort"}"
              aria-haspopup="menu"
              title="排序"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m21 16-4 4-4-4"></path>
                <path d="M17 20V4"></path>
                <path d="m3 8 4-4 4 4"></path>
                <path d="M7 4v16"></path>
              </svg>
            </button>
            <div class="uiMenuPanel" role="menu" aria-label="排序方式" ${
              state.openPopover === "sort" ? "" : "hidden"
            }>
              <div class="uiMenuGroupTitle">排序方式</div>
              ${sortMenuItems}
            </div>
          </div>

          <button
            class="contextIconBtn"
            type="button"
            data-action="random-article"
            aria-label="随便看看"
            title="随便看看"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect width="12" height="12" x="2" y="10" rx="2" ry="2"></rect>
              <path d="m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6"></path>
              <path d="M6 18h.01"></path>
              <path d="M10 14h.01"></path>
              <path d="M15 6h.01"></path>
              <path d="M18 9h.01"></path>
            </svg>
          </button>

          <span class="resultCount">
            <span>共</span>
            <strong>${formatNumber(result.total)}</strong>
            <span>篇</span>
            ${tookBadge}
          </span>
        </div>
      </div>

      ${listMarkup}
      ${renderPagination(result.page, result.totalPages)}
    </div>
  `;

  document.title = hasQuery ? `搜索：${state.query} - 墨读` : "墨读 - 极简文章阅读";
}

async function renderCatalogView(seq) {
  try {
    const [result, cats] = await Promise.all([
      fetchArticles({
        query: state.query,
        searchMode: state.searchMode,
        category: state.category,
        sortBy: state.sortBy,
        sortOrder: state.sortOrder,
        page: state.page,
        pageSize: PAGE_SIZE,
      }),
      state.categories.length <= 1 ? fetchCategories() : Promise.resolve(state.categories),
    ]);
    if (seq !== state.renderSeq) return;
    state.categories = cats;
    state.lastCatalogData = result;
    paintCatalogView(result);
  } catch (err) {
    if (err.name === "AbortError" || seq !== state.renderSeq) return;
    if (err.status === 401) {
      handleUnauthorized("登录已失效，请重新登录");
      return;
    }
    viewRoot.innerHTML = `
      <div class="catalogContainer">
        <div class="emptyState">
          <h2>无法连接后端服务</h2>
          <p>${escapeHtml(err.message || "请确认后端服务已启动（uvicorn backend.main:app）")}</p>
        </div>
      </div>
    `;
  }
}

function renderPagination(currentPage, totalPages) {
  if (totalPages <= 1) return "";

  const pages = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (currentPage > 3) pages.push("...");
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    if (currentPage < totalPages - 2) pages.push("...");
    pages.push(totalPages);
  }

  const pageItems = pages
    .map((p, idx) => {
      if (p === "...") {
        const isJumpOpen = state.openPopover === `pageJump-${idx}`;
        return `
          <span class="pageJump">
            <button
              class="pageEllipsis"
              type="button"
              data-action="toggle-popover"
              data-popover="pageJump-${idx}"
              aria-label="输入页码跳转"
            >...</button>
            <form class="pageJumpPopover" data-action="page-jump-form" data-max="${totalPages}" ${
              isJumpOpen ? "" : "hidden"
            }>
              <input type="number" min="1" max="${totalPages}" value="${currentPage}" aria-label="跳转页码" />
              <button type="submit">跳转</button>
            </form>
          </span>
        `;
      }
      if (p === currentPage) {
        return `<span class="pageNumber isActive" aria-current="page">${p}</span>`;
      }
      const href =
        state.route === "bookmarks"
          ? `#/bookmarks?page=${p}`
          : buildCatalogHash({ page: p });
      return `<a class="pageNumber" href="${href}" aria-label="第 ${p} 页">${p}</a>`;
    })
    .join("");

  const prevHref =
    currentPage > 1
      ? state.route === "bookmarks"
        ? `#/bookmarks?page=${currentPage - 1}`
        : buildCatalogHash({ page: currentPage - 1 })
      : null;

  const nextHref =
    currentPage < totalPages
      ? state.route === "bookmarks"
        ? `#/bookmarks?page=${currentPage + 1}`
        : buildCatalogHash({ page: currentPage + 1 })
      : null;

  const prevBtn = prevHref
    ? `<a class="pageButton" href="${prevHref}" aria-label="上一页"><svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"></path></svg></a>`
    : `<span class="pageButton isDisabled" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"></path></svg></span>`;

  const nextBtn = nextHref
    ? `<a class="pageButton" href="${nextHref}" aria-label="下一页"><svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"></path></svg></a>`
    : `<span class="pageButton isDisabled" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"></path></svg></span>`;

  return `
    <nav class="pagination" aria-label="分页导航" data-current="${currentPage}" data-total="${totalPages}">
      ${prevBtn}
      <div class="pageList" aria-label="第 ${currentPage} 页，共 ${totalPages} 页">
        ${pageItems}
      </div>
      ${nextBtn}
    </nav>
  `;
}

/* ==========================================================================
   视图 2：阅读页面（居中纸张 + 长文分段 + 右侧工具栏 + 8 主题设置浮层）
   ========================================================================== */

function parseTxtParagraphs(rawText) {
  const normalized = (rawText || "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  return normalized
    .split(/\n{2,}/)
    .flatMap((block) => block.split("\n"))
    .map((line) => line.trim())
    .filter(Boolean);
}

function renderTxtParagraphsHtml(paragraphs, highlightQuery) {
  if (paragraphs.length === 0) return '<p class="readerParagraph">（文章暂无内容）</p>';
  const chapterRe = /^(第[零一二三四五六七八九十百千万\d]+[章节回节卷]|Chapter\s+\d+)/i;
  return paragraphs
    .map((line) => {
      const rendered = highlightQuery ? highlightText(line, highlightQuery) : escapeHtml(line);
      if (chapterRe.test(line) && line.length <= 42) {
        return `<h2 class="readerChapterHeading">${rendered}</h2>`;
      }
      return `<p class="readerParagraph">${rendered}</p>`;
    })
    .join("");
}

function getActiveReaderThemeId() {
  const isDark = document.documentElement.dataset.theme === "dark";
  if (isDark) return "night";
  const current = document.documentElement.dataset.readerPaper || "gray";
  const found = READER_THEMES.find((t) => t.id === current && t.tone === "light");
  return found ? found.id : "gray";
}

function renderAllThemeCirclesHtml() {
  const activeId = getActiveReaderThemeId();
  return READER_THEMES.map(
    (item) => `
      <button
        type="button"
        class="themeCircleBtn ${item.id === activeId ? "isActive" : ""}"
        style="background-color: ${item.swatch}"
        data-action="select-reader-theme"
        data-theme-id="${item.id}"
        title="${item.name}"
        aria-label="阅读主题：${item.name}"
      ></button>
    `
  ).join("");
}

function renderReaderSidePanel(article, paragraphs) {
  if (!state.readerPanel) return "";

  const closeBtn = `
    <button type="button" class="readerPanelClose" data-action="close-reader-panel" aria-label="关闭面板">
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>
    </button>
  `;
  const backdrop = `<div class="readerPanelBackdrop" data-action="close-reader-panel" aria-hidden="true"></div>`;

  if (state.readerPanel === "info") {
    return `
      ${backdrop}
      <div class="readerToolPanel isCompactPanel" role="dialog" aria-label="文章详情">
        <div class="readerPanelHeader">
          <h3>文章详情</h3>
          ${closeBtn}
        </div>
        <div class="detailList">
          <div class="detailRow"><span>标题</span><span>${escapeHtml(article.title)}</span></div>
          <div class="detailRow"><span>分类</span><span>${escapeHtml(article.category || "默认")}</span></div>
          <div class="detailRow"><span>字数</span><span>${formatNumber(article.wordCount)} 字</span></div>
          <div class="detailRow"><span>发布时间</span><span>${formatFullDate(article.publishedAt)}</span></div>
          ${article.fileName ? `<div class="detailRow"><span>源文件</span><span>${escapeHtml(article.fileName)}</span></div>` : ""}
          ${article.totalSegments > 1 ? `<div class="detailRow"><span>长文分段</span><span>第 ${article.segment} / ${article.totalSegments} 节</span></div>` : ""}
        </div>
      </div>
    `;
  }

  if (state.readerPanel === "stats") {
    const docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = Math.min(100, Math.max(0, Math.round((window.scrollY / docHeight) * 100)));
    const readMinutes = Math.max(1, Math.round((article.wordCount || 500) / 450));
    return `
      ${backdrop}
      <div class="readerToolPanel isCompactPanel" role="dialog" aria-label="阅读统计">
        <div class="readerPanelHeader">
          <h3>阅读统计</h3>
          ${closeBtn}
        </div>
        <div class="statGrid">
          <div class="statCard"><small>总字数</small><strong>${formatWordCount(article.wordCount)}</strong></div>
          <div class="statCard"><small>预计阅读</small><strong>约 ${readMinutes} 分钟</strong></div>
          <div class="statCard"><small>本节进度</small><strong id="statProgressVal">${progress}%</strong></div>
          <div class="statCard"><small>本节段数</small><strong>${paragraphs.length} 段</strong></div>
        </div>
      </div>
    `;
  }

  if (state.readerPanel === "settings") {
    const prefs = getPrefs();
    return `
      ${backdrop}
      <div class="readerToolPanel" role="dialog" aria-label="阅读设置">
        <div class="readerPanelHeader">
          <h3>设置</h3>
          ${closeBtn}
        </div>
        <div class="quickSettingStack">
          <div class="readerSettingRow">
            <span>主题</span>
            <div class="themeCirclesRow">${renderAllThemeCirclesHtml()}</div>
          </div>

          <div class="readerSettingRow">
            <span>字体</span>
            <div class="segmentedControl" role="radiogroup" aria-label="字体">
              <button type="button" class="${prefs.readerFont === "sans" ? "isActive" : ""}" data-action="set-font" data-value="sans">黑体</button>
              <button type="button" class="${prefs.readerFont === "serif" ? "isActive" : ""}" data-action="set-font" data-value="serif">宋体</button>
              <button type="button" class="${prefs.readerFont === "kai" ? "isActive" : ""}" data-action="set-font" data-value="kai">楷体</button>
            </div>
          </div>

          <div class="readerSettingRow">
            <span>字号</span>
            <div class="fontSizeStepper" role="group" aria-label="字号">
              <button type="button" data-action="step-fontsize" data-delta="-1" ${prefs.fontSize <= 12 ? "disabled" : ""} aria-label="减小字号">−</button>
              <output>${prefs.fontSize}</output>
              <button type="button" data-action="step-fontsize" data-delta="1" ${prefs.fontSize >= 28 ? "disabled" : ""} aria-label="增大字号">+</button>
            </div>
          </div>

          <div class="readerSettingRow">
            <span>行距</span>
            <div class="fontSizeStepper" role="group" aria-label="行距">
              <button type="button" data-action="step-lineheight" data-delta="-0.05" ${prefs.lineHeight <= 1.2 ? "disabled" : ""} aria-label="减小行距">−</button>
              <output>${prefs.lineHeight.toFixed(2)}</output>
              <button type="button" data-action="step-lineheight" data-delta="0.05" ${prefs.lineHeight >= 2.5 ? "disabled" : ""} aria-label="增大行距">+</button>
            </div>
          </div>

          <div class="readerSettingRow">
            <span>段距</span>
            <div class="fontSizeStepper" role="group" aria-label="段距">
              <button type="button" data-action="step-paraspacing" data-delta="-0.1" ${prefs.paragraphSpacing <= 0 ? "disabled" : ""} aria-label="减小段距">−</button>
              <output>${prefs.paragraphSpacing.toFixed(1)}</output>
              <button type="button" data-action="step-paraspacing" data-delta="0.1" ${prefs.paragraphSpacing >= 1.6 ? "disabled" : ""} aria-label="增大段距">+</button>
            </div>
          </div>

          <div class="readerSettingRow">
            <span>两端对齐</span>
            <label class="settingToggle">
              <input type="checkbox" role="switch" aria-label="两端对齐" data-action="toggle-justify" ${prefs.readerJustify ? "checked" : ""} />
              <span class="settingToggleTrack"><span></span></span>
            </label>
          </div>

          <div class="readerSettingRow hideOnMobile">
            <span>页面宽度</span>
            <div class="segmentedControl widthSegmented" role="radiogroup" aria-label="页面宽度">
              ${WIDTH_OPTIONS.map(
                (w) =>
                  `<button type="button" class="${
                    prefs.readerWidth === w.val ? "isActive" : ""
                  }" data-action="set-width" data-value="${w.val}">${w.label}</button>`
              ).join("")}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  return "";
}

function paintArticleView(article, { preserveScroll = false } = {}) {
  const isBookmarked = state.user
    ? Boolean(article.bookmarked)
    : getLocalBookmarkIds().has(String(article.id));
  const paragraphs = parseTxtParagraphs(article.content);

  let segmentBarHtml = "";
  if (article.totalSegments > 1) {
    const prevSeg = article.segment > 1 ? article.segment - 1 : null;
    const nextSeg = article.segment < article.totalSegments ? article.segment + 1 : null;
    const qParam = state.inPageQuery.trim()
      ? `&q=${encodeURIComponent(state.inPageQuery.trim())}`
      : "";
    segmentBarHtml = `
      <div class="readerSegmentBar" aria-label="长文分段导航">
        <a class="readerSegmentBtn ${prevSeg ? "" : "isDisabled"}" href="${
      prevSeg ? `#/article/${encodeURIComponent(article.id)}?seg=${prevSeg}${qParam}` : "#"
    }">上一节</a>
        <span class="readerSegmentInfo">第 ${article.segment} / ${article.totalSegments} 节</span>
        <a class="readerSegmentBtn ${nextSeg ? "" : "isDisabled"}" href="${
      nextSeg ? `#/article/${encodeURIComponent(article.id)}?seg=${nextSeg}${qParam}` : "#"
    }">下一节</a>
      </div>
    `;
  }

  const prevArticle = article.prev;
  const nextArticle = article.next;

  const prevLinkHtml = prevArticle
    ? `<a class="readerNovelLink readerNovelPrevious" href="#/article/${encodeURIComponent(
        prevArticle.id
      )}" title="上一篇：${escapeHtml(prevArticle.title)}">
        <span class="readerNovelArrow"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"></path></svg></span>
        <span class="readerNovelTitle"><strong>${escapeHtml(prevArticle.title)}</strong></span>
      </a>`
    : `<span></span>`;

  const nextLinkHtml = nextArticle
    ? `<a class="readerNovelLink readerNovelNext" href="#/article/${encodeURIComponent(
        nextArticle.id
      )}" title="下一篇：${escapeHtml(nextArticle.title)}">
        <span class="readerNovelTitle"><strong>${escapeHtml(nextArticle.title)}</strong></span>
        <span class="readerNovelArrow"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"></path></svg></span>
      </a>`
    : `<span></span>`;

  const mobilePrevHtml = prevArticle
    ? `<a class="readerToolItem isMobileChapter" href="#/article/${encodeURIComponent(prevArticle.id)}" title="上一篇">
        <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"></path></svg>
        <span>上一篇</span>
      </a>`
    : "";

  const mobileNextHtml = nextArticle
    ? `<a class="readerToolItem isMobileChapter" href="#/article/${encodeURIComponent(nextArticle.id)}" title="下一篇">
        <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"></path></svg>
        <span>下一篇</span>
      </a>`
    : "";

  const activeQuery = state.inPageQuery.trim();

  viewRoot.innerHTML = `
    <div class="readerViewport">
      <div class="readerStage">
        <article class="readerPage" id="reader-content">
          <header class="readerTitle">
            <h1>${highlightText(article.title, activeQuery)}</h1>
          </header>
          <div class="readerText" id="readerTextArea">
            ${renderTxtParagraphsHtml(paragraphs, activeQuery)}
          </div>
          <div class="readerEndNavigation">
            ${segmentBarHtml}
            <nav class="readerNovelNavigation" aria-label="篇目导航">
              ${prevLinkHtml}
              ${nextLinkHtml}
            </nav>
          </div>
        </article>
      </div>

      <aside class="readerToolRail" aria-label="阅读工具">
        ${mobilePrevHtml}
        ${mobileNextHtml}
        <button class="readerToolItem ${state.readerPanel === "info" ? "isActive" : ""}" type="button" data-action="toggle-reader-panel" data-panel="info" title="文章详情">
          <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path></svg>
          <span>详情</span>
        </button>

        <button class="readerToolItem ${state.readerPanel === "stats" ? "isActive" : ""}" type="button" data-action="toggle-reader-panel" data-panel="stats" title="阅读统计">
          <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v16a2 2 0 0 0 2 2h16"></path><path d="M18 17V9"></path><path d="M13 17V5"></path><path d="M8 17v-3"></path></svg>
          <span>统计</span>
        </button>

        <button class="readerToolItem ${isBookmarked ? "isFavorited" : ""}" type="button" data-action="toggle-bookmark" data-article-id="${escapeHtml(article.id)}" title="${isBookmarked ? "取消收藏" : "加入收藏"}">
          <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="${isBookmarked ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"></path></svg>
          <span>${isBookmarked ? "已藏" : "收藏"}</span>
        </button>

        <button class="readerToolItem ${state.readerPanel === "settings" ? "isActive" : ""}" type="button" data-action="toggle-reader-panel" data-panel="settings" title="阅读设置">
          <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7h-9"></path><path d="M14 17H5"></path><circle cx="17" cy="17" r="3"></circle><circle cx="7" cy="7" r="3"></circle></svg>
          <span>设置</span>
        </button>

        <button class="readerToolItem" type="button" data-action="scroll-top" title="回到顶部">
          <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 7-7 7 7"></path><path d="M12 19V5"></path></svg>
          <span>回顶</span>
        </button>
      </aside>

      ${renderReaderSidePanel(article, paragraphs)}
    </div>
  `;

  document.title = `${article.title} - 墨读`;

  if (activeQuery && state.readerSearchMode === "page") {
    const marks = Array.from(viewRoot.querySelectorAll("mark.searchHighlight"));
    if (marks.length > 0) {
      if (state.inPageMatchIndex < 0 || state.inPageMatchIndex >= marks.length) {
        state.inPageMatchIndex = 0;
      }
      marks[state.inPageMatchIndex].classList.add("isCurrentMatch");
      if (currentFindControls && currentFindOutput) {
        currentFindOutput.textContent = `${state.inPageMatchIndex + 1} / ${marks.length}`;
        currentFindControls.hidden = false;
        inPageMatchBadge.hidden = true;
      } else {
        inPageMatchBadge.textContent = `${marks.length} 处`;
        inPageMatchBadge.hidden = false;
      }
    } else {
      state.inPageMatchIndex = -1;
      if (currentFindControls) currentFindControls.hidden = true;
      inPageMatchBadge.textContent = "0 处";
      inPageMatchBadge.hidden = false;
    }
  } else {
    if (currentFindControls) currentFindControls.hidden = true;
    inPageMatchBadge.hidden = true;
  }

  if (!preserveScroll) {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  updateReadingProgress();
}

async function renderArticleView(seq, { preserveScroll = false } = {}) {
  if (
    state.currentArticle &&
    String(state.currentArticle.id) === String(state.articleId) &&
    (state.articleSegment === 0 || state.currentArticle.segment === state.articleSegment)
  ) {
    paintArticleView(state.currentArticle, { preserveScroll });
    return;
  }

  try {
    const article = await fetchArticleDetail(state.articleId, {
      segment: state.articleSegment,
      query: state.inPageQuery,
    });
    if (seq !== state.renderSeq) return;
    state.currentArticle = article;
    paintArticleView(article, { preserveScroll });
  } catch (err) {
    if (seq !== state.renderSeq) return;
    if (err.status === 401) {
      handleUnauthorized("登录已失效，请重新登录");
      return;
    }
    viewRoot.innerHTML = `
      <div class="catalogContainer">
        <div class="emptyState">
          <h2>无法打开文章</h2>
          <p>${escapeHtml(err.message || "文章不存在或源文件已被移除。")}</p>
          <a class="primaryBtn" href="#/">返回首页</a>
        </div>
      </div>
    `;
    document.title = "未找到文章 - 墨读";
  }
}

/* ==========================================================================
   视图 3：登录 & 邀请制注册界面
   ========================================================================== */

function renderAuthView(mode = "login", errorMsg = "") {
  const isRegister = mode === "register";
  const isAdminInit = isRegister && state.needsAdminSetup;
  const title = isAdminInit ? "初始化管理员" : isRegister ? "邀请注册" : "登录";

  viewRoot.innerHTML = `
    <section class="authPage">
      <div class="authCard">
        <h1 class="authTitle">${title}</h1>
        <form class="authForm" data-action="${isRegister ? "register-form" : "login-form"}" novalidate>
          ${errorMsg ? `<p class="authError" role="alert">${escapeHtml(errorMsg)}</p>` : ""}
          ${
            isAdminInit
              ? `<p class="authInfoNotice">站点尚未设置管理员，注册的第一个账号将自动成为管理员（无需邀请码）。后续普通成员需凭邀请码注册。</p>`
              : ""
          }

          <div class="authField">
            <label for="authUsername">用户名</label>
            <input id="authUsername" name="username" type="text" autocomplete="username" required />
          </div>

          <div class="authField">
            <label for="authPassword">密码</label>
            <input
              id="authPassword"
              name="password"
              type="password"
              autocomplete="${isRegister ? "new-password" : "current-password"}"
              required
            />
          </div>

          ${
            isRegister
              ? `
            <div class="authField">
              <label for="authConfirm">确认密码</label>
              <input id="authConfirm" name="confirm" type="password" autocomplete="new-password" required />
            </div>
            ${
              !isAdminInit
                ? `
              <div class="authField">
                <label for="authInviteCode">邀请码</label>
                <input
                  id="authInviteCode"
                  name="inviteCode"
                  type="text"
                  placeholder="请输入管理员提供的邀请码"
                  value="${escapeHtml(state.registerInviteCode)}"
                  autocomplete="off"
                  required
                />
              </div>
            `
                : ""
            }
          `
              : `
            <label class="authRememberRow">
              <input type="checkbox" name="remember" checked />
              <span>保持登录状态</span>
            </label>
          `
          }

          <button class="authSubmitBtn" type="submit">${title}</button>
        </form>

        <div class="authFooter">
          ${
            isRegister
              ? `已有账号？<a href="#/login">去登录</a>`
              : `还没有账号？<a href="#/register">${state.needsAdminSetup ? "初始化管理员" : "去注册"}</a>`
          }
        </div>
      </div>
    </section>
  `;

  document.title = `${title} - 墨读`;
}

/* ==========================================================================
   视图 4：独立设置页面 (#/settings)
   ========================================================================== */

function renderSettingsView() {
  const prefs = getPrefs();
  const currentPalette = PALETTES[prefs.palette] || PALETTES.emerald;
  const isPaletteOpen = state.openPopover === "palette";

  const paletteOptionsHtml = Object.entries(PALETTES)
    .map(([key, item]) => {
      const isDark = document.documentElement.dataset.theme === "dark";
      const dotColor = isDark ? item.dark : item.light;
      return `
        <button
          type="button"
          class="paletteOption ${key === prefs.palette ? "isActive" : ""}"
          data-action="select-palette"
          data-palette="${key}"
        >
          <span class="paletteOptionDot" style="background-color: ${dotColor}"></span>
          <span>${item.label}</span>
        </button>
      `;
    })
    .join("");

  viewRoot.innerHTML = `
    <section class="guestSettingsPage">
      <header class="workspacePageHeader">
        <h1 class="workspacePageTitle">设置</h1>
      </header>

      <section class="settingsPanel" aria-label="设置">
        <div class="settingsGrid">
          <section class="settingBlock">
            <div class="settingBlockHeader"><h2>外观</h2></div>
            <div class="settingRows">
              <div class="settingRow">
                <div class="settingRowTitle">明暗</div>
                <div class="segmentedControl" role="radiogroup" aria-label="明暗">
                  <button type="button" role="radio" class="${prefs.theme === "system" ? "isActive" : ""}" data-action="set-theme" data-value="system">系统</button>
                  <button type="button" role="radio" class="${prefs.theme === "light" ? "isActive" : ""}" data-action="set-theme" data-value="light">浅色</button>
                  <button type="button" role="radio" class="${prefs.theme === "dark" ? "isActive" : ""}" data-action="set-theme" data-value="dark">暗色</button>
                </div>
              </div>

              <div class="settingRow">
                <div class="settingRowTitle">配色</div>
                <div class="palettePicker menuControl">
                  <button
                    type="button"
                    class="palettePickerTrigger"
                    data-action="toggle-popover"
                    data-popover="palette"
                    aria-expanded="${isPaletteOpen}"
                    aria-haspopup="dialog"
                  >
                    <span class="paletteDualDots" aria-hidden="true">
                      <span style="background-color:${currentPalette.light}"></span>
                      <span style="background-color:${currentPalette.dark}"></span>
                    </span>
                    <span>${currentPalette.label}</span>
                  </button>
                  <button
                    type="button"
                    class="palettePickerRandom"
                    data-action="random-palette"
                    aria-label="随机选择配色风格"
                    title="随机配色"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect width="12" height="12" x="2" y="10" rx="2" ry="2"></rect>
                      <path d="m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6"></path>
                      <path d="M6 18h.01"></path>
                      <path d="M10 14h.01"></path>
                      <path d="M15 6h.01"></path>
                      <path d="M18 9h.01"></path>
                    </svg>
                  </button>
                  <div class="palettePopover" ${isPaletteOpen ? "" : "hidden"}>
                    ${paletteOptionsHtml}
                  </div>
                </div>
              </div>

              <div class="settingRow">
                <div class="settingRowTitle">阅读主题</div>
                <div class="themeCirclesRow">${renderAllThemeCirclesHtml()}</div>
              </div>
            </div>
          </section>

          <section class="settingBlock">
            <div class="settingBlockHeader"><h2>阅读</h2></div>
            <div class="settingRows">
              <div class="settingRow">
                <div class="settingRowTitle">字体</div>
                <div class="segmentedControl" role="radiogroup" aria-label="字体">
                  <button type="button" role="radio" class="${prefs.readerFont === "sans" ? "isActive" : ""}" data-action="set-font" data-value="sans">黑体</button>
                  <button type="button" role="radio" class="${prefs.readerFont === "serif" ? "isActive" : ""}" data-action="set-font" data-value="serif">宋体</button>
                  <button type="button" role="radio" class="${prefs.readerFont === "kai" ? "isActive" : ""}" data-action="set-font" data-value="kai">楷体</button>
                </div>
              </div>

              <div class="settingRow">
                <div class="settingRowTitle">字号</div>
                <div class="fontSizeStepper" role="group" aria-label="正文字号">
                  <button type="button" data-action="step-fontsize" data-delta="-1" ${prefs.fontSize <= 12 ? "disabled" : ""} aria-label="减小字号">−</button>
                  <output aria-live="polite">${prefs.fontSize}</output>
                  <button type="button" data-action="step-fontsize" data-delta="1" ${prefs.fontSize >= 28 ? "disabled" : ""} aria-label="增大字号">+</button>
                </div>
              </div>

              <div class="settingRow">
                <div class="settingRowTitle">行距</div>
                <div class="fontSizeStepper" role="group" aria-label="正文行距">
                  <button type="button" data-action="step-lineheight" data-delta="-0.05" ${prefs.lineHeight <= 1.2 ? "disabled" : ""} aria-label="减小行距">−</button>
                  <output aria-live="polite">${prefs.lineHeight.toFixed(2)}</output>
                  <button type="button" data-action="step-lineheight" data-delta="0.05" ${prefs.lineHeight >= 2.5 ? "disabled" : ""} aria-label="增大行距">+</button>
                </div>
              </div>

              <div class="settingRow">
                <div class="settingRowTitle">段距</div>
                <div class="fontSizeStepper" role="group" aria-label="段落间距">
                  <button type="button" data-action="step-paraspacing" data-delta="-0.1" ${prefs.paragraphSpacing <= 0 ? "disabled" : ""} aria-label="减小段距">−</button>
                  <output aria-live="polite">${prefs.paragraphSpacing.toFixed(1)}</output>
                  <button type="button" data-action="step-paraspacing" data-delta="0.1" ${prefs.paragraphSpacing >= 1.6 ? "disabled" : ""} aria-label="增大段距">+</button>
                </div>
              </div>

              <div class="settingRow hideOnMobile">
                <div class="settingRowTitle">页面宽度</div>
                <div class="segmentedControl widthSegmented" role="radiogroup" aria-label="页面宽度">
                  ${WIDTH_OPTIONS.map(
                    (w) =>
                      `<button type="button" role="radio" class="${
                        prefs.readerWidth === w.val ? "isActive" : ""
                      }" data-action="set-width" data-value="${w.val}">${w.label}</button>`
                  ).join("")}
                </div>
              </div>

              <div class="settingRow">
                <div class="settingRowTitle">两端对齐</div>
                <label class="settingToggle">
                  <input type="checkbox" role="switch" aria-label="两端对齐" data-action="toggle-justify" ${
                    prefs.readerJustify ? "checked" : ""
                  } />
                  <span class="settingToggleTrack" aria-hidden="true"><span></span></span>
                </label>
              </div>

              <div class="settingRow">
                <div class="settingRowTitle">翻页方式</div>
                <div class="segmentedControl" role="radiogroup" aria-label="翻页方式">
                  <button type="button" role="radio" class="${prefs.pageTurn === "scroll" ? "isActive" : ""}" data-action="set-pageturn" data-value="scroll">滚动</button>
                  <button type="button" role="radio" class="${prefs.pageTurn === "instant" ? "isActive" : ""}" data-action="set-pageturn" data-value="instant">无动画</button>
                </div>
              </div>
            </div>
          </section>

          <section class="settingBlock">
            <div class="settingBlockHeader"><h2>布局</h2></div>
            <div class="settingRows">
              <div class="settingRow">
                <div class="settingRowTitle">文章搜索</div>
                <div class="segmentedControl" role="radiogroup" aria-label="首页搜索框默认状态">
                  <button type="button" role="radio" class="${prefs.catalogSearchExpanded ? "isActive" : ""}" data-action="set-catalog-search" data-value="expanded">展开</button>
                  <button type="button" role="radio" class="${!prefs.catalogSearchExpanded ? "isActive" : ""}" data-action="set-catalog-search" data-value="collapsed">收起</button>
                </div>
              </div>
            </div>
          </section>
        </div>
      </section>
    </section>
  `;

  document.title = "设置 - 墨读";
}

/* ==========================================================================
   视图 5：收藏页 (#/bookmarks)
   ========================================================================== */

async function renderBookmarksView(seq) {
  try {
    let result;
    if (state.user) {
      result = await fetchArticles({
        bookmarksOnly: true,
        page: state.page,
        pageSize: PAGE_SIZE,
      });
    } else {
      const ids = Array.from(getLocalBookmarkIds());
      const total = ids.length;
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const safePage = Math.min(Math.max(1, state.page), totalPages);
      const slice = ids.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
      const items = (
        await Promise.all(
          slice.map((id) => fetchArticleDetail(id, { segment: 1 }).catch(() => null))
        )
      ).filter(Boolean);
      result = { items, total, page: safePage, totalPages };
    }

    if (seq !== state.renderSeq) return;

    let bodyMarkup = "";
    if (result.items.length === 0) {
      bodyMarkup = `
        <div class="emptyState">
          <h2>还没有收藏的文章</h2>
          <p>${
            state.user
              ? "在阅读页面点击「收藏」按钮即可保存到你的账号书架。"
              : "在阅读页面点击「收藏」按钮即可暂存在本机，登录后可永久保存。"
          }</p>
          <a class="primaryBtn" href="#/">去浏览文章</a>
        </div>
      `;
    } else {
      const cards = result.items
        .map(
          (article) => `
          <a class="bookCard" href="#/article/${encodeURIComponent(article.id)}">
            <span class="bookCardBody">
              <span class="bookTitle" title="${escapeHtml(article.title)}">${escapeHtml(
            article.title
          )}</span>
              <span class="bookCardSubline">
                <span>${formatWordCount(article.wordCount)}</span>
                <span>发布于 ${formatRelativeTime(article.publishedAt)}</span>
              </span>
            </span>
          </a>
        `
        )
        .join("");
      bodyMarkup = `<section class="bookGrid">${cards}</section>${renderPagination(
        result.page,
        result.totalPages
      )}`;
    }

    viewRoot.innerHTML = `
      <div class="catalogContainer">
        <div class="sectionHeader">
          <h1>我的收藏</h1>
          <span class="sectionHeaderSub">共 ${formatNumber(result.total)} 篇</span>
        </div>
        ${bodyMarkup}
      </div>
    `;
    document.title = "收藏 - 墨读";
  } catch (err) {
    if (seq !== state.renderSeq) return;
    if (err.status === 401) {
      handleUnauthorized("登录已失效，请重新登录");
      return;
    }
    showToast(err.message || "加载收藏失败");
  }
}

/* ==========================================================================
   视图 6：管理员专属 — 批量上传文本 (#/upload)
   支持 .txt 及 .zip / .rar / .7z / .tar / .tar.gz / .tgz / .tar.bz2 / .tar.xz
   ========================================================================== */

function renderAdminGuard(title) {
  const loginHint = state.needsAdminSetup
    ? `<a class="primaryBtn" href="#/register">初始化管理员账号</a>`
    : `<a class="primaryBtn" href="#/login">登录管理员账号</a>`;

  viewRoot.innerHTML = `
    <div class="catalogContainer">
      <div class="emptyState">
        <h2>仅管理员可访问「${escapeHtml(title)}」</h2>
        <p>${
          state.user
            ? "当前账号为普通成员，没有管理与上传权限。"
            : "请先使用管理员账号登录后再执行上传或成员管理。"
        }</p>
        ${state.user ? `<a class="primaryBtn" href="#/">返回首页</a>` : loginHint}
      </div>
    </div>
  `;
  document.title = `${title} - 墨读`;
}

function addUploadFiles(fileList) {
  const incoming = Array.from(fileList || []).filter((f) => {
    const low = (f.name || "").toLowerCase();
    return low.endsWith(".txt") || isArchiveName(low);
  });
  if (incoming.length === 0) {
    showToast("仅支持 .txt 或 .zip/.rar/.7z/.tar/.tar.gz/.tgz/.tar.bz2/.tar.xz 压缩包");
    return;
  }
  const existingKeys = new Set(
    state.uploadFiles.map((f) => `${f.webkitRelativePath || f.name}::${f.size}`)
  );
  let addedCount = 0;
  for (const f of incoming) {
    const key = `${f.webkitRelativePath || f.name}::${f.size}`;
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      state.uploadFiles.push(f);
      addedCount += 1;
    }
  }
  state.uploadSummary = null;
  if (addedCount > 0) {
    showToast(`已添加 ${addedCount} 个文件到上传队列`);
  }
  if (state.route === "upload") renderUploadView();
}

function splitFilesIntoBatches(txtFiles, maxCount = 50, maxBytes = 20 * 1024 * 1024) {
  const batches = [];
  let cur = [];
  let curBytes = 0;
  for (const f of txtFiles) {
    if (cur.length > 0 && (cur.length >= maxCount || curBytes + f.size > maxBytes)) {
      batches.push(cur);
      cur = [];
      curBytes = 0;
    }
    cur.push(f);
    curBytes += f.size || 0;
  }
  if (cur.length > 0) batches.push(cur);
  return batches;
}

async function runBatchUpload() {
  if (!isAdmin() || state.uploadBusy || state.uploadFiles.length === 0) return;

  const txtFiles = state.uploadFiles.filter((f) => f.name.toLowerCase().endsWith(".txt"));
  const arcFiles = state.uploadFiles.filter((f) => isArchiveName(f.name));
  const txtBatches = splitFilesIntoBatches(txtFiles, 40, 8 * 1024 * 1024);
  const totalSteps = txtBatches.length + arcFiles.length + 1;

  state.uploadBusy = true;
  state.uploadProgress = 2;
  state.uploadSummary = null;
  state.uploadStatusText = "准备分批上传…";
  renderUploadView();

  const allSavedPaths = [];
  let totalAdded = 0;
  let totalOverwritten = 0;
  let totalSkipped = 0;
  let totalErrors = 0;
  let doneSteps = 0;

  try {
    for (let i = 0; i < txtBatches.length; i += 1) {
      const batch = txtBatches[i];
      state.uploadStatusText = `正在上传 .txt 第 ${i + 1} / ${txtBatches.length} 批（本批 ${batch.length} 个）…`;
      renderUploadView();

      const res = await uploadTxtBatch(batch, {
        category: state.uploadCategory.trim(),
        conflict: state.uploadConflict,
        preserveFolder: state.uploadPreserveFolder,
        deferIndex: true,
      });

      allSavedPaths.push(...(res.savedPaths || []));
      totalAdded += res.added || 0;
      totalOverwritten += res.overwritten || 0;
      totalSkipped += res.skipped || 0;
      totalErrors += res.errors || 0;
      doneSteps += 1;
      state.uploadProgress = Math.round((doneSteps / totalSteps) * 90);
    }

    for (let i = 0; i < arcFiles.length; i += 1) {
      const af = arcFiles[i];
      state.uploadStatusText = state.uploadKeepArchive
        ? `正在保存压缩包 ${i + 1} / ${arcFiles.length} 到书库：${af.name}…`
        : `正在上传并解压压缩包 ${i + 1} / ${arcFiles.length}：${af.name}…`;
      renderUploadView();

      const res = await uploadArchiveFile(af, {
        category: state.uploadCategory.trim(),
        conflict: state.uploadConflict,
        preserveFolder: state.uploadPreserveFolder,
        keepArchive: state.uploadKeepArchive,
        deferIndex: true,
      });

      allSavedPaths.push(...(res.savedPaths || []));
      totalAdded += res.added || 0;
      totalOverwritten += res.overwritten || 0;
      totalSkipped += res.skipped || 0;
      totalErrors += res.errors || 0;
      doneSteps += 1;
      state.uploadProgress = Math.round((doneSteps / totalSteps) * 90);
    }

    let indexDuration = 0;
    if (allSavedPaths.length > 0) {
      const totalNewArticles = totalAdded + totalOverwritten;
      state.uploadStatusText = `正在为 ${formatNumber(totalNewArticles || allSavedPaths.length)} 篇新文章写入 Tantivy 全文索引…`;
      state.uploadProgress = 94;
      renderUploadView();

      const idxRes = await commitUploadedPaths(allSavedPaths);
      indexDuration = idxRes.durationSec || 0;
    }

    state.uploadProgress = 100;
    state.uploadFiles = [];
    state.uploadSummary = {
      added: totalAdded,
      overwritten: totalOverwritten,
      skipped: totalSkipped,
      errors: totalErrors,
      indexDuration,
    };
    state.uploadStatusText = `上传并建索引完成：新增 ${totalAdded} 篇，覆盖 ${totalOverwritten} 篇，跳过 ${totalSkipped} 篇${
      totalErrors > 0 ? `，失败 ${totalErrors} 个` : ""
    }（索引耗时 ${indexDuration}s）`;

    state.categories = await fetchCategories().catch(() => state.categories);
    showToast(`已成功入库 ${totalAdded + totalOverwritten} 篇文章`);
  } catch (err) {
    state.uploadStatusText = `上传中断：${err.message || "网络或服务器错误"}`;
    showToast(err.message || "上传失败");
  } finally {
    state.uploadBusy = false;
    if (state.route === "upload") renderUploadView();
  }
}

function renderUploadView() {
  if (!isAdmin()) {
    renderAdminGuard("批量上传文本");
    return;
  }

  const txtCount = state.uploadFiles.filter((f) => f.name.toLowerCase().endsWith(".txt")).length;
  const arcCount = state.uploadFiles.filter((f) => isArchiveName(f.name)).length;
  const totalBytes = state.uploadFiles.reduce((acc, f) => acc + (f.size || 0), 0);
  const previewChips = state.uploadFiles
    .slice(0, 8)
    .map((f) => `<span class="uploadFileChip" title="${escapeHtml(f.webkitRelativePath || f.name)}">${escapeHtml(f.webkitRelativePath || f.name)}</span>`)
    .join("");
  const moreChip =
    state.uploadFiles.length > 8
      ? `<span class="uploadFileChip">… 等共 ${formatNumber(state.uploadFiles.length)} 个文件</span>`
      : "";

  const categoryOptions = state.categories
    .filter((c) => c.slug !== "all")
    .map((c) => `<option value="${escapeHtml(c.name)}"></option>`)
    .join("");

  viewRoot.innerHTML = `
    <section class="guestSettingsPage">
      <header class="workspacePageHeader">
        <h1 class="workspacePageTitle">批量上传文本</h1>
        <p class="uploadSubtitle">支持多选 .txt、文件夹或无密码压缩包（.zip / .rar / .7z / .tar / .tar.gz / .tgz / .tar.bz2 / .tar.xz）；自动分批传输并在末尾统一写入全文索引。</p>
      </header>

      <div class="settingsGrid">
        <div class="uploadDropzone" id="uploadDropzone">
          <div class="uploadDropIcon" aria-hidden="true">
            <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" x2="12" y1="3" y2="15"></line></svg>
          </div>
          <div class="uploadDropTitle">拖拽 .txt 或压缩包到此处</div>
          <div class="uploadDropHint">支持 .zip、.rar、.7z、.tar、.tar.gz、.tgz、.tar.bz2、.tar.xz（无密码）</div>
          <div class="uploadPickerActions">
            <button type="button" class="secondaryBtn" data-action="pick-txt-files" ${state.uploadBusy ? "disabled" : ""}>选择 .txt 文件</button>
            <button type="button" class="secondaryBtn hideOnMobile" data-action="pick-txt-folder" ${state.uploadBusy ? "disabled" : ""}>选择文件夹</button>
            <button type="button" class="secondaryBtn" data-action="pick-archive-files" ${state.uploadBusy ? "disabled" : ""}>选择压缩包</button>
          </div>
          <input type="file" id="uploadTxtPicker" accept=".txt,text/plain" multiple hidden />
          <input type="file" id="uploadFolderPicker" webkitdirectory directory multiple hidden />
          <input type="file" id="uploadArchivePicker" accept=".zip,.rar,.7z,.tar,.gz,.tgz,.bz2,.tbz2,.xz,.txz" multiple hidden />
        </div>

        <section class="settingBlock">
          <div class="settingBlockHeader"><h2>入库选项</h2></div>
          <div class="settingRows">
            <div class="settingRow">
              <div class="settingRowTitle">目标分类</div>
              <input
                type="text"
                class="uploadCategoryInput"
                list="uploadCategoryList"
                placeholder="留空则按目录名或归入默认"
                value="${escapeHtml(state.uploadCategory)}"
                data-action="upload-category-input"
                ${state.uploadBusy ? "disabled" : ""}
              />
              <datalist id="uploadCategoryList">${categoryOptions}</datalist>
            </div>

            <div class="settingRow">
              <div class="settingRowTitle">保留文件夹目录分类</div>
              <label class="settingToggle">
                <input type="checkbox" role="switch" data-action="toggle-upload-preserve" ${state.uploadPreserveFolder ? "checked" : ""} ${state.uploadBusy ? "disabled" : ""} />
                <span class="settingToggleTrack"><span></span></span>
              </label>
            </div>

            <div class="settingRow">
              <div>
                <div class="settingRowTitle">压缩包处理</div>
                <div class="uploadQueueHint">.zip 支持毫秒直读；大 .7z/.rar/.tar* 在小内存机器上建议选「解压为 .txt」</div>
              </div>
              <div class="segmentedControl" role="radiogroup" aria-label="压缩包处理">
                <button type="button" class="${state.uploadKeepArchive ? "isActive" : ""}" data-action="set-upload-zip-mode" data-value="keep" ${state.uploadBusy ? "disabled" : ""}>保留压缩包存放</button>
                <button type="button" class="${!state.uploadKeepArchive ? "isActive" : ""}" data-action="set-upload-zip-mode" data-value="extract" ${state.uploadBusy ? "disabled" : ""}>解压为 .txt</button>
              </div>
            </div>

            <div class="settingRow">
              <div class="settingRowTitle">重名文件处理</div>
              <div class="segmentedControl" role="radiogroup" aria-label="重名处理">
                <button type="button" class="${state.uploadConflict === "skip" ? "isActive" : ""}" data-action="set-upload-conflict" data-value="skip" ${state.uploadBusy ? "disabled" : ""}>跳过</button>
                <button type="button" class="${state.uploadConflict === "overwrite" ? "isActive" : ""}" data-action="set-upload-conflict" data-value="overwrite" ${state.uploadBusy ? "disabled" : ""}>覆盖</button>
                <button type="button" class="${state.uploadConflict === "rename" ? "isActive" : ""}" data-action="set-upload-conflict" data-value="rename" ${state.uploadBusy ? "disabled" : ""}>重命名</button>
              </div>
            </div>
          </div>
        </section>

        ${
          state.uploadFiles.length > 0 || state.uploadBusy || state.uploadStatusText
            ? `
          <div class="uploadQueueBox">
            ${
              state.uploadFiles.length > 0
                ? `
              <div class="uploadQueueSummary">
                <span>已就绪：<strong>${formatNumber(txtCount)}</strong> 个 .txt${
                    arcCount > 0 ? `，<strong>${formatNumber(arcCount)}</strong> 个压缩包` : ""
                  }</span>
                <span class="sectionHeaderSub">总计 ${formatFileSize(totalBytes)}</span>
              </div>
              <div class="uploadQueuePreview">${previewChips}${moreChip}</div>
            `
                : ""
            }

            ${
              state.uploadBusy || state.uploadProgress > 0
                ? `
              <div class="uploadProgressTrack" role="progressbar" aria-valuenow="${state.uploadProgress}" aria-valuemin="0" aria-valuemax="100">
                <div class="uploadProgressBar" style="width:${state.uploadProgress}%"></div>
              </div>
            `
                : ""
            }

            ${state.uploadStatusText ? `<div class="uploadProgressText">${escapeHtml(state.uploadStatusText)}</div>` : ""}

            <div class="uploadActionRow">
              ${
                state.uploadFiles.length > 0
                  ? `
                <button type="button" class="primaryBtn" data-action="start-batch-upload" ${state.uploadBusy ? "disabled" : ""}>
                  ${state.uploadBusy ? "上传中…" : "开始分批上传并建索引"}
                </button>
                <button type="button" class="secondaryBtn" data-action="clear-upload-queue" ${state.uploadBusy ? "disabled" : ""}>清空列表</button>
              `
                  : ""
              }
              ${state.uploadSummary ? `<a class="primaryBtn" href="#/">前往首页查看与搜索</a>` : ""}
            </div>
          </div>
        `
            : ""
        }
      </div>
    </section>
  `;

  document.title = "批量上传 - 墨读";
}

/* ==========================================================================
   视图 7：管理员专属 — 邀请码与成员管理 (#/admin)
   ========================================================================== */

function paintAdminView() {
  const inviteRows =
    state.adminInvites.length === 0
      ? `<div class="adminRowItem"><span class="adminRowMeta">暂无邀请码，点击上方按钮生成一个发送给成员。</span></div>`
      : state.adminInvites
          .map((inv) => {
            const limitLabel = inv.maxUses === 0 ? "不限" : `${inv.maxUses} 次`;
            const exhausted = inv.maxUses > 0 && inv.usedCount >= inv.maxUses;
            return `
              <div class="adminRowItem">
                <div class="adminRowMain">
                  <span class="inviteCodeText">${escapeHtml(inv.code)}</span>
                  <div class="adminRowMeta">
                    <span>已用 ${inv.usedCount} / ${limitLabel}${exhausted ? "（已用完）" : ""}</span>
                    ${inv.note ? `<span>备注：${escapeHtml(inv.note)}</span>` : ""}
                    <span>创建于 ${formatFullDate(inv.createdAt)}</span>
                  </div>
                </div>
                <div class="adminRowActions">
                  <button type="button" class="miniBtn" data-action="copy-invite-link" data-code="${escapeHtml(inv.code)}">复制邀请链接</button>
                  <button type="button" class="miniBtn isDanger" data-action="delete-invite" data-code="${escapeHtml(inv.code)}">删除</button>
                </div>
              </div>
            `;
          })
          .join("");

  const userRows = state.adminUsers
    .map((u) => {
      const isAdm = u.role === "admin";
      return `
        <div class="adminRowItem">
          <div class="adminRowMain">
            <div style="display:flex;align-items:center;gap:8px">
              <strong>${escapeHtml(u.username)}</strong>
              <span class="roleBadge ${isAdm ? "" : "isMember"}">${isAdm ? "管理员" : "成员"}</span>
            </div>
            <div class="adminRowMeta">
              <span>注册于 ${formatFullDate(u.createdAt)}</span>
              ${u.invitedByCode ? `<span>邀请码：${escapeHtml(u.invitedByCode)}</span>` : ""}
            </div>
          </div>
          <div class="adminRowActions">
            ${
              !isAdm
                ? `<button type="button" class="miniBtn isDanger" data-action="delete-member" data-user-id="${u.id}" data-username="${escapeHtml(u.username)}">移除</button>`
                : ""
            }
          </div>
        </div>
      `;
    })
    .join("");

  viewRoot.innerHTML = `
    <section class="guestSettingsPage">
      <header class="workspacePageHeader">
        <h1 class="workspacePageTitle">邀请码与成员管理</h1>
        <p class="uploadSubtitle">普通成员必须凭邀请码注册；仅管理员可上传文本、扫描书库与管理成员。</p>
      </header>

      <div class="settingsGrid">
        <!-- 邀请码管理 -->
        <section class="settingBlock">
          <div class="settingBlockHeader"><h2>邀请码管理</h2></div>
          <form class="inviteCreateBar" data-action="create-invite-form">
            <input type="text" name="note" placeholder="备注（如：发给朋友）" maxlength="80" />
            <select name="maxUses" aria-label="可用次数">
              <option value="1" selected>可用 1 次</option>
              <option value="5">可用 5 次</option>
              <option value="10">可用 10 次</option>
              <option value="0">不限次数</option>
            </select>
            <button type="submit" class="primaryBtn">生成邀请码</button>
          </form>
          <div class="settingRows">${inviteRows}</div>
        </section>

        <!-- 成员列表 -->
        <section class="settingBlock">
          <div class="settingBlockHeader"><h2>已注册成员（${state.adminUsers.length}）</h2></div>
          <div class="settingRows">${userRows}</div>
        </section>

        <!-- 书库维护 -->
        <section class="settingBlock">
          <div class="settingBlockHeader"><h2>书库操作</h2></div>
          <div class="settingRows">
            <div class="settingRow">
              <div class="settingRowTitle">分批上传 .txt 或压缩包</div>
              <a class="secondaryBtn" href="#/upload">前往上传页</a>
            </div>
            <div class="settingRow">
              <div class="settingRowTitle">同步 books/ 目录变动</div>
              <div class="adminRowActions">
                <button type="button" class="secondaryBtn" data-action="admin-scan" data-rebuild="false">增量扫描</button>
                <button type="button" class="miniBtn" data-action="admin-scan" data-rebuild="true">全量重建索引</button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </section>
  `;

  document.title = "邀请码与成员管理 - 墨读";
}

async function renderAdminView(seq) {
  if (!isAdmin()) {
    renderAdminGuard("邀请码与成员管理");
    return;
  }
  try {
    const [invites, users] = await Promise.all([fetchInvites(), fetchAdminUsers()]);
    if (seq !== state.renderSeq) return;
    state.adminInvites = invites;
    state.adminUsers = users;
    paintAdminView();
  } catch (err) {
    if (seq !== state.renderSeq) return;
    showToast(err.message || "加载管理数据失败");
  }
}

/* ==========================================================================
   主渲染分发 & 增量扫描
   ========================================================================== */

function updateReadingProgress() {
  if (state.route !== "article") {
    readingProgressEl.classList.remove("isVisible");
    return;
  }
  const scrollTop = window.scrollY;
  const docHeight = document.documentElement.scrollHeight - window.innerHeight;
  const pct = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
  readingProgressEl.style.width = `${pct}%`;
  readingProgressEl.classList.toggle("isVisible", scrollTop > 20);

  const statEl = document.getElementById("statProgressVal");
  if (statEl) {
    statEl.textContent = `${Math.round(pct)}%`;
  }
}

async function render(options = {}) {
  if (!state.authReady) return;
  const seq = ++state.renderSeq;
  parseHash();

  // 严格登录墙：未登录时拦截一切内容页与设置页，仅允许登录或初始化/邀请注册
  if (!state.user && state.route !== "login" && state.route !== "register") {
    const rawHash = window.location.hash || "#/";
    if (rawHash && !rawHash.startsWith("#/login") && !rawHash.startsWith("#/register")) {
      state.postLoginHash = rawHash;
    }
    const target = state.needsAdminSetup ? "#/register" : "#/login";
    if (window.location.hash !== target) {
      window.location.replace(target);
      return;
    }
    state.route = state.needsAdminSetup ? "register" : "login";
  }

  // 已登录用户访问登录/注册页直接进入首页
  if (state.user && (state.route === "login" || state.route === "register")) {
    window.location.replace("#/");
    return;
  }

  updateHeaderState();

  if (state.route === "article") {
    await renderArticleView(seq, options);
  } else if (state.route === "login") {
    renderAuthView("login");
  } else if (state.route === "register") {
    renderAuthView("register");
  } else if (state.route === "settings") {
    renderSettingsView();
  } else if (state.route === "upload") {
    renderUploadView();
  } else if (state.route === "admin") {
    await renderAdminView(seq);
  } else if (state.route === "bookmarks") {
    await renderBookmarksView(seq);
  } else {
    await renderCatalogView(seq);
  }
}

async function startLibraryScan(rebuild = false) {
  if (!isAdmin()) {
    showToast("仅管理员可扫描书库");
    return;
  }
  try {
    showToast(rebuild ? "正在全量重建书库索引…" : "正在扫描 books/ 目录更新索引…");
    await triggerLibraryScan(rebuild);
    const poll = async () => {
      const st = await fetchScanStatus();
      if (st.running) {
        setTimeout(poll, 500);
        return;
      }
      state.categories = await fetchCategories();
      showToast(
        `扫描完成：新增 ${st.added}，更新 ${st.updated}，跳过 ${st.skipped}（${st.durationSec}s）`
      );
      if (state.route === "catalog") render();
    };
    setTimeout(poll, 350);
  } catch (err) {
    showToast(err.message || "扫描触发失败");
  }
}

/* ==========================================================================
   头部交互、搜索与事件委托
   ========================================================================== */

function closeMainMenu() {
  mainMenuPanel.hidden = true;
  mainMenuBtn.setAttribute("aria-expanded", "false");
}

function hideSearchModePopover() {
  searchModePopover.hidden = true;
}

function showSearchModePopoverIfApplicable() {
  if (!state.user) return;
  syncSearchModeButtons();
  searchModePopover.hidden = false;
}

function closeAllPopovers({ keepSearchMode = false } = {}) {
  closeMainMenu();
  if (!keepSearchMode) {
    hideSearchModePopover();
  }
  let changed = false;
  if (state.openPopover) {
    state.openPopover = null;
    changed = true;
  }
  if (state.readerPanel) {
    state.readerPanel = null;
    changed = true;
  }
  if (changed) {
    if (state.route === "article" && state.currentArticle) {
      paintArticleView(state.currentArticle, { preserveScroll: true });
    } else if (state.route === "settings") {
      renderSettingsView();
    } else if (state.route === "catalog" && state.lastCatalogData) {
      paintCatalogView(state.lastCatalogData);
    }
  }
}

document.getElementById("themeToggle").addEventListener("click", () => {
  const isDark = document.documentElement.dataset.theme === "dark";
  applyThemePreference(isDark ? "light" : "dark");
  if (state.route === "settings") renderSettingsView();
  else if (state.route === "article" && state.currentArticle && state.readerPanel === "settings") {
    paintArticleView(state.currentArticle, { preserveScroll: true });
  }
});

window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (document.documentElement.dataset.themePreference === "system") {
    applyThemePreference("system");
    if (state.route === "settings") renderSettingsView();
  }
});

mainMenuBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const willOpen = mainMenuPanel.hidden;
  closeAllPopovers();
  if (willOpen) renderMainMenuContent();
  mainMenuPanel.hidden = !willOpen;
  mainMenuBtn.setAttribute("aria-expanded", String(willOpen));
});

mainMenuPanel.addEventListener("click", async (e) => {
  const link = e.target.closest("a.uiMenuItem");
  if (link) {
    closeMainMenu();
    return;
  }
  const btn = e.target.closest("[data-menu-action]");
  if (!btn) return;
  const action = btn.dataset.menuAction;
  closeMainMenu();

  if (action === "import-txt") {
    txtFileInput.value = "";
    txtFileInput.click();
  } else if (action === "scan-library") {
    await startLibraryScan(false);
  } else if (action === "logout") {
    try {
      await logoutUser();
    } catch {}
    state.postLoginHash = "#/";
    handleUnauthorized("已退出登录");
  }
});

txtFileInput.addEventListener("change", async (e) => {
  const files = e.target.files;
  if (!files || files.length === 0) return;
  const added = await importLocalTxtFiles(files);
  showToast(`已载入 ${added.length} 个本地 .txt 试读`);
  if (added.length >= 1) {
    navigate(`#/article/${encodeURIComponent(added[0].id)}`);
  }
});

let searchTimer = null;

function commitCatalogSearch(value) {
  state.openPopover = null;
  navigate(buildCatalogHash({ query: value, searchMode: state.searchMode, page: 1 }));
}

function jumpInPageMatch(delta) {
  const marks = Array.from(viewRoot.querySelectorAll("mark.searchHighlight"));
  if (marks.length === 0) return;
  marks.forEach((m) => m.classList.remove("isCurrentMatch"));
  if (state.inPageMatchIndex < 0) {
    state.inPageMatchIndex = delta >= 0 ? 0 : marks.length - 1;
  } else {
    state.inPageMatchIndex = (state.inPageMatchIndex + delta + marks.length) % marks.length;
  }
  const active = marks[state.inPageMatchIndex];
  active.classList.add("isCurrentMatch");
  if (currentFindOutput) {
    currentFindOutput.textContent = `${state.inPageMatchIndex + 1} / ${marks.length}`;
  }
  active.scrollIntoView({ behavior: "smooth", block: "center" });
}

function commitInPageSearch(value, jumpDelta = 0) {
  const prevQuery = state.inPageQuery;
  state.inPageQuery = value;
  if (value !== prevQuery) {
    state.inPageMatchIndex = 0;
  }
  if (state.currentArticle) {
    paintArticleView(state.currentArticle, { preserveScroll: true });
  }
  if (jumpDelta !== 0 && value.trim()) {
    jumpInPageMatch(jumpDelta);
  } else if (value.trim()) {
    const first = viewRoot.querySelector("mark.searchHighlight.isCurrentMatch");
    if (first) {
      const rect = first.getBoundingClientRect();
      if (rect.top < 60 || rect.bottom > window.innerHeight - 40) {
        first.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }
}

// 复刻原站：以 searchForm 焦点生命周期（focusin / focusout）稳定控制浮条开关，彻底避免 click 冒泡误关
searchForm.addEventListener("focusout", (e) => {
  const next = e.relatedTarget;
  if (next && searchForm.contains(next)) return;
  window.requestAnimationFrame(() => {
    if (!searchForm.contains(document.activeElement)) {
      hideSearchModePopover();
    }
  });
});

searchInput.addEventListener("focus", () => {
  showSearchModePopoverIfApplicable();
});

searchInput.addEventListener("click", (e) => {
  e.stopPropagation();
  showSearchModePopoverIfApplicable();
});

searchInput.addEventListener("keydown", (e) => {
  if (e.isComposing) return;
  if (e.key === "Enter" && state.route === "article" && state.readerSearchMode === "page") {
    e.preventDefault();
    if (searchInput.value !== state.inPageQuery) {
      commitInPageSearch(searchInput.value, 0);
    } else {
      jumpInPageMatch(e.shiftKey ? -1 : 1);
    }
  }
});

if (currentFindPrev && currentFindNext) {
  currentFindPrev.addEventListener("mousedown", (e) => e.preventDefault());
  currentFindNext.addEventListener("mousedown", (e) => e.preventDefault());
  currentFindPrev.addEventListener("click", (e) => {
    e.stopPropagation();
    jumpInPageMatch(-1);
  });
  currentFindNext.addEventListener("click", (e) => {
    e.stopPropagation();
    jumpInPageMatch(1);
  });
}

if (searchModeBadge) {
  searchModeBadge.addEventListener("mousedown", (e) => {
    e.preventDefault();
  });
  searchModeBadge.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = searchModePopover.hidden;
    if (willOpen) {
      showSearchModePopoverIfApplicable();
      searchInput.focus();
    } else {
      hideSearchModePopover();
    }
  });
}

searchModePopover.addEventListener("mousedown", (e) => {
  e.preventDefault();
});

searchModePopover.addEventListener("click", (e) => {
  e.stopPropagation();
  const btn = e.target.closest("button[data-search-mode]");
  if (!btn) return;
  const nextMode = btn.dataset.searchMode;

  if (state.route === "article") {
    if (nextMode === state.readerSearchMode) return;
    state.readerSearchMode = nextMode;
    if (nextMode === "title" || nextMode === "content") {
      state.searchMode = nextMode;
      savePref("readsite-search-mode", nextMode);
    }
    syncSearchModeButtons();
    const val = searchInput.value.trim();
    if (nextMode === "page") {
      commitInPageSearch(searchInput.value, 0);
    } else {
      if (currentFindControls) currentFindControls.hidden = true;
      inPageMatchBadge.hidden = true;
      if (val) {
        hideSearchModePopover();
        searchInput.blur();
        commitCatalogSearch(val);
      }
    }
    return;
  }

  if (nextMode !== "title" && nextMode !== "content") return;
  if (nextMode === state.searchMode) return;
  state.searchMode = nextMode;
  savePref("readsite-search-mode", nextMode);
  syncSearchModeButtons();
  if (searchInput.value.trim()) {
    commitCatalogSearch(searchInput.value);
  }
});

searchExpandToggle.addEventListener("click", (e) => {
  e.stopPropagation();
  closeMainMenu();
  searchForm.classList.add("isExpanded");
  searchExpandToggle.setAttribute("aria-expanded", "true");
  searchInput.focus();
  searchInput.select();
  showSearchModePopoverIfApplicable();
});

document.getElementById("searchFieldToggle").addEventListener("click", () => {
  if (state.route === "catalog" && !state.query.trim() && !isMobileViewport()) {
    const nextExpanded = searchForm.classList.contains("isCollapsed");
    savePref("readsite-catalog-search", nextExpanded ? "expanded" : "collapsed");
    hideSearchModePopover();
    updateHeaderState();
  } else {
    searchForm.classList.remove("isExpanded");
    searchExpandToggle.setAttribute("aria-expanded", "false");
    hideSearchModePopover();
  }
});

document.getElementById("headerSearchCancel").addEventListener("click", () => {
  searchForm.classList.remove("isExpanded");
  searchExpandToggle.setAttribute("aria-expanded", "false");
  hideSearchModePopover();
  searchInput.blur();
  if (state.route === "article" && state.inPageQuery) {
    searchInput.value = "";
    searchClearBtn.hidden = true;
    commitInPageSearch("");
  }
});

searchInput.addEventListener("input", () => {
  searchClearBtn.hidden = !searchInput.value;
  clearTimeout(searchTimer);
  if (state.route === "article") {
    if (state.readerSearchMode === "page") {
      searchTimer = setTimeout(() => {
        commitInPageSearch(searchInput.value, 0);
      }, 100);
    }
  } else {
    searchTimer = setTimeout(() => {
      commitCatalogSearch(searchInput.value);
    }, 120);
  }
});

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  clearTimeout(searchTimer);
  if (state.route === "article" && state.readerSearchMode === "page") {
    if (searchInput.value !== state.inPageQuery) {
      commitInPageSearch(searchInput.value, 0);
    } else {
      jumpInPageMatch(1);
    }
  } else {
    hideSearchModePopover();
    searchInput.blur();
    commitCatalogSearch(searchInput.value);
    if (isMobileViewport()) {
      searchForm.classList.remove("isExpanded");
    }
  }
});

searchClearBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  searchInput.value = "";
  searchClearBtn.hidden = true;
  clearTimeout(searchTimer);
  if (state.route === "article" && state.readerSearchMode === "page") {
    commitInPageSearch("", 0);
  } else if (state.route !== "article") {
    commitCatalogSearch("");
  }
  searchInput.focus();
});

document.getElementById("brandLink").addEventListener("click", () => {
  searchInput.value = "";
  searchClearBtn.hidden = true;
  hideSearchModePopover();
  state.openPopover = null;
  state.readerPanel = null;
});

/* ==========================================================================
   动态视图内统一事件委托
   ========================================================================== */

function rerenderActivePrefsView() {
  if (state.route === "settings") renderSettingsView();
  else if (state.route === "article" && state.currentArticle) {
    paintArticleView(state.currentArticle, { preserveScroll: true });
  }
}

viewRoot.addEventListener("click", async (e) => {
  // 移动端阅读页轻点正文沉浸切换
  if (
    state.route === "article" &&
    isMobileViewport() &&
    !state.readerPanel &&
    e.target.closest("#readerTextArea") &&
    !e.target.closest("a, button")
  ) {
    const sel = window.getSelection();
    if (!sel || sel.toString().length === 0) {
      state.mobileChromeHidden = !state.mobileChromeHidden;
      appShell.classList.toggle("isChromeHidden", state.mobileChromeHidden);
    }
    return;
  }

  const target = e.target.closest("[data-action]");
  if (!target) return;

  const action = target.dataset.action;

  if (action === "toggle-popover") {
    e.stopPropagation();
    closeMainMenu();
    const name = target.dataset.popover;
    state.openPopover = state.openPopover === name ? null : name;
    if (state.route === "settings") {
      renderSettingsView();
    } else if (state.lastCatalogData) {
      paintCatalogView(state.lastCatalogData);
      if (state.openPopover && state.openPopover.startsWith("pageJump-")) {
        const input = viewRoot.querySelector(".pageJumpPopover:not([hidden]) input");
        if (input) {
          input.focus();
          input.select();
        }
      }
    }
    return;
  }

  if (action === "select-category") {
    state.openPopover = null;
    navigate(buildCatalogHash({ category: target.dataset.category, page: 1 }));
    return;
  }
  if (action === "select-sort") {
    state.openPopover = null;
    navigate(
      buildCatalogHash({
        sortBy: target.dataset.sortBy,
        sortOrder: target.dataset.sortOrder,
        page: 1,
      })
    );
    return;
  }
  if (action === "clear-search") {
    searchInput.value = "";
    searchClearBtn.hidden = true;
    navigate(buildCatalogHash({ query: "", page: 1 }));
    return;
  }
  if (action === "clear-category") {
    navigate(buildCatalogHash({ category: "all", page: 1 }));
    return;
  }
  if (action === "reset-all") {
    searchInput.value = "";
    searchClearBtn.hidden = true;
    navigate("#/");
    return;
  }
  if (action === "random-article") {
    try {
      const id = await fetchRandomArticleId({
        query: state.query,
        searchMode: state.searchMode,
        category: state.category,
      });
      navigate(`#/article/${encodeURIComponent(id)}`);
    } catch (err) {
      showToast(err.message || "当前筛选下没有可随机阅读的文章");
    }
    return;
  }

  // 阅读页工具栏
  if (action === "toggle-reader-panel") {
    e.stopPropagation();
    closeMainMenu();
    state.mobileChromeHidden = false;
    appShell.classList.remove("isChromeHidden");
    const panel = target.dataset.panel;
    state.readerPanel = state.readerPanel === panel ? null : panel;
    if (state.currentArticle) paintArticleView(state.currentArticle, { preserveScroll: true });
    return;
  }
  if (action === "close-reader-panel") {
    state.readerPanel = null;
    if (state.currentArticle) paintArticleView(state.currentArticle, { preserveScroll: true });
    return;
  }
  if (action === "toggle-bookmark") {
    const id = target.dataset.articleId;
    if (!state.currentArticle) return;
    if (state.user && !String(id).startsWith("local-")) {
      try {
        const nextVal = await toggleServerBookmark(id, Boolean(state.currentArticle.bookmarked));
        state.currentArticle.bookmarked = nextVal;
        showToast(nextVal ? "已加入账号收藏" : "已取消收藏");
        paintArticleView(state.currentArticle, { preserveScroll: true });
      } catch (err) {
        showToast(err.message || "收藏操作失败");
      }
    } else {
      const added = toggleLocalBookmarkId(id);
      showToast(added ? "已加入本地收藏" : "已取消收藏");
      paintArticleView(state.currentArticle, { preserveScroll: true });
    }
    return;
  }
  if (action === "scroll-top") {
    const behavior = getPrefs().pageTurn === "instant" ? "instant" : "smooth";
    window.scrollTo({ top: 0, behavior });
    return;
  }

  // 设置项
  if (action === "select-reader-theme") {
    applyReaderThemeCircle(target.dataset.themeId);
    rerenderActivePrefsView();
    return;
  }
  if (action === "set-theme") {
    applyThemePreference(target.dataset.value);
    rerenderActivePrefsView();
    return;
  }
  if (action === "select-palette") {
    applyPalette(target.dataset.palette);
    state.openPopover = null;
    rerenderActivePrefsView();
    return;
  }
  if (action === "random-palette") {
    const keys = Object.keys(PALETTES);
    const current = getPrefs().palette;
    const candidates = keys.filter((k) => k !== current);
    const next = candidates[Math.floor(Math.random() * candidates.length)];
    applyPalette(next);
    showToast(`已切换配色：${PALETTES[next].label}`);
    rerenderActivePrefsView();
    return;
  }
  if (action === "set-font") {
    applyTypography({ font: target.dataset.value });
    rerenderActivePrefsView();
    return;
  }
  if (action === "step-fontsize") {
    const prefs = getPrefs();
    applyTypography({ fontSize: prefs.fontSize + Number(target.dataset.delta) });
    rerenderActivePrefsView();
    return;
  }
  if (action === "step-lineheight") {
    const prefs = getPrefs();
    applyTypography({ lineHeight: prefs.lineHeight + Number(target.dataset.delta) });
    rerenderActivePrefsView();
    return;
  }
  if (action === "step-paraspacing") {
    const prefs = getPrefs();
    applyTypography({ paragraphSpacing: prefs.paragraphSpacing + Number(target.dataset.delta) });
    rerenderActivePrefsView();
    return;
  }
  if (action === "set-width") {
    applyTypography({ width: target.dataset.value });
    rerenderActivePrefsView();
    return;
  }
  if (action === "set-pageturn") {
    savePref("readsite-page-turn", target.dataset.value);
    rerenderActivePrefsView();
    return;
  }
  if (action === "set-catalog-search") {
    savePref("readsite-catalog-search", target.dataset.value);
    rerenderActivePrefsView();
    return;
  }

  // 批量上传交互
  if (action === "pick-txt-files") {
    const el = document.getElementById("uploadTxtPicker");
    if (el) {
      el.value = "";
      el.click();
    }
    return;
  }
  if (action === "pick-txt-folder") {
    const el = document.getElementById("uploadFolderPicker");
    if (el) {
      el.value = "";
      el.click();
    }
    return;
  }
  if (action === "pick-archive-files") {
    const el = document.getElementById("uploadArchivePicker");
    if (el) {
      el.value = "";
      el.click();
    }
    return;
  }
  if (action === "set-upload-conflict") {
    state.uploadConflict = target.dataset.value;
    renderUploadView();
    return;
  }
  if (action === "set-upload-zip-mode") {
    state.uploadKeepArchive = target.dataset.value === "keep";
    renderUploadView();
    return;
  }
  if (action === "clear-upload-queue") {
    state.uploadFiles = [];
    state.uploadProgress = 0;
    state.uploadStatusText = "";
    state.uploadSummary = null;
    renderUploadView();
    return;
  }
  if (action === "start-batch-upload") {
    await runBatchUpload();
    return;
  }

  // 管理后台交互（邀请码与成员）
  if (action === "copy-invite-link") {
    const code = target.dataset.code;
    const url = `${window.location.origin}${window.location.pathname}#/register?code=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast(`已复制邀请链接（${code}）`);
    } catch {
      showToast(`邀请码：${code}`);
    }
    return;
  }
  if (action === "delete-invite") {
    const code = target.dataset.code;
    try {
      await deleteInvite(code);
      state.adminInvites = state.adminInvites.filter((i) => i.code !== code);
      paintAdminView();
      showToast("邀请码已删除");
    } catch (err) {
      showToast(err.message || "删除失败");
    }
    return;
  }
  if (action === "delete-member") {
    const uid = Number(target.dataset.userId);
    const uname = target.dataset.username || "";
    try {
      await deleteAdminUser(uid);
      state.adminUsers = state.adminUsers.filter((u) => u.id !== uid);
      paintAdminView();
      showToast(`已移除成员 ${uname}`);
    } catch (err) {
      showToast(err.message || "移除失败");
    }
    return;
  }
  if (action === "admin-scan") {
    await startLibraryScan(target.dataset.rebuild === "true");
  }
});

viewRoot.addEventListener("input", (e) => {
  const catInput = e.target.closest('input[data-action="upload-category-input"]');
  if (catInput) {
    state.uploadCategory = catInput.value;
  }
});

viewRoot.addEventListener("change", (e) => {
  const justifyInput = e.target.closest('input[data-action="toggle-justify"]');
  if (justifyInput) {
    applyTypography({ justify: justifyInput.checked });
    rerenderActivePrefsView();
    return;
  }

  const preserveInput = e.target.closest('input[data-action="toggle-upload-preserve"]');
  if (preserveInput) {
    state.uploadPreserveFolder = preserveInput.checked;
    return;
  }

  if (
    e.target.id === "uploadTxtPicker" ||
    e.target.id === "uploadFolderPicker" ||
    e.target.id === "uploadArchivePicker"
  ) {
    addUploadFiles(e.target.files);
  }
});

viewRoot.addEventListener("dragover", (e) => {
  const zone = e.target.closest("#uploadDropzone");
  if (!zone) return;
  e.preventDefault();
  zone.classList.add("isDragOver");
});

viewRoot.addEventListener("dragleave", (e) => {
  const zone = e.target.closest("#uploadDropzone");
  if (!zone) return;
  zone.classList.remove("isDragOver");
});

viewRoot.addEventListener("drop", (e) => {
  const zone = e.target.closest("#uploadDropzone");
  if (!zone) return;
  e.preventDefault();
  zone.classList.remove("isDragOver");
  if (e.dataTransfer && e.dataTransfer.files) {
    addUploadFiles(e.dataTransfer.files);
  }
});

viewRoot.addEventListener("submit", async (e) => {
  const pageForm = e.target.closest('form[data-action="page-jump-form"]');
  if (pageForm) {
    e.preventDefault();
    const input = pageForm.querySelector("input");
    const max = Number(pageForm.dataset.max || 1);
    const nextPage = Math.min(max, Math.max(1, Number(input.value) || 1));
    state.openPopover = null;
    if (state.route === "bookmarks") {
      navigate(`#/bookmarks?page=${nextPage}`);
    } else {
      navigate(buildCatalogHash({ page: nextPage }));
    }
    return;
  }

  const inviteForm = e.target.closest('form[data-action="create-invite-form"]');
  if (inviteForm) {
    e.preventDefault();
    const note = inviteForm.note.value.trim();
    const maxUses = Number(inviteForm.maxUses.value);
    try {
      const created = await createInvite({ maxUses, note });
      state.adminInvites = [created, ...state.adminInvites];
      paintAdminView();
      showToast(`已生成邀请码：${created.code}`);
    } catch (err) {
      showToast(err.message || "生成失败");
    }
    return;
  }

  const loginForm = e.target.closest('form[data-action="login-form"]');
  if (loginForm) {
    e.preventDefault();
    const username = loginForm.username.value.trim();
    const password = loginForm.password.value;
    const remember = Boolean(loginForm.remember && loginForm.remember.checked);
    if (!username || !password) {
      renderAuthView("login", "请输入用户名和密码。");
      return;
    }
    try {
      state.user = await loginUser({ username, password, remember });
      state.categories = await fetchCategories().catch(() => [
        { slug: "all", name: "全部", count: 0 },
      ]);
      renderMainMenuContent();
      showToast(`欢迎回来，${state.user.username}`);
      const nextHash = state.postLoginHash || "#/";
      state.postLoginHash = "#/";
      navigate(nextHash);
    } catch (err) {
      renderAuthView("login", err.message || "登录失败");
    }
    return;
  }

  const regForm = e.target.closest('form[data-action="register-form"]');
  if (regForm) {
    e.preventDefault();
    const username = regForm.username.value.trim();
    const password = regForm.password.value;
    const confirm = regForm.confirm.value;
    const inviteCode = regForm.inviteCode ? regForm.inviteCode.value.trim() : "";

    if (username.length < 2) {
      renderAuthView("register", "用户名长度请不少于 2 个字符。");
      return;
    }
    if (password.length < 4) {
      renderAuthView("register", "密码长度请不少于 4 个字符。");
      return;
    }
    if (password !== confirm) {
      renderAuthView("register", "两次输入的密码不一致。");
      return;
    }
    if (!state.needsAdminSetup && !inviteCode) {
      renderAuthView("register", "请输入管理员提供的邀请码。");
      return;
    }
    try {
      const res = await registerUser({ username, password, inviteCode });
      state.user = res.user;
      state.needsAdminSetup = false;
      state.categories = await fetchCategories().catch(() => [
        { slug: "all", name: "全部", count: 0 },
      ]);
      renderMainMenuContent();
      showToast(
        res.user.role === "admin"
          ? `管理员 ${res.user.username} 初始化成功`
          : `注册成功，欢迎 ${res.user.username}`
      );
      const nextHash = state.postLoginHash || "#/";
      state.postLoginHash = "#/";
      navigate(nextHash);
    } catch (err) {
      renderAuthView("register", err.message || "注册失败");
    }
  }
});

document.addEventListener("click", (e) => {
  const insideSearch = Boolean(e.target.closest(".searchForm"));
  if (!insideSearch) {
    hideSearchModePopover();
  }
  if (
    !e.target.closest(".menuControl") &&
    !e.target.closest(".pageJump") &&
    !e.target.closest(".readerToolRail") &&
    !e.target.closest(".readerToolPanel")
  ) {
    closeAllPopovers({ keepSearchMode: insideSearch });
  }
});

document.addEventListener("keydown", (e) => {
  const inInput =
    document.activeElement &&
    ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);

  if (e.key === "Escape") {
    if (searchForm.classList.contains("isExpanded")) {
      searchForm.classList.remove("isExpanded");
      searchExpandToggle.setAttribute("aria-expanded", "false");
    }
    closeAllPopovers();
    if (inInput) document.activeElement.blur();
    return;
  }

  if (e.key === "/" && !inInput && state.user) {
    e.preventDefault();
    searchForm.classList.add("isExpanded");
    searchExpandToggle.setAttribute("aria-expanded", "true");
    searchInput.focus();
    searchInput.select();
    showSearchModePopoverIfApplicable();
    return;
  }

  if (!inInput && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    const nav = viewRoot.querySelector(".pagination");
    if (!nav) return;
    const current = Number(nav.dataset.current);
    const total = Number(nav.dataset.total);
    if (e.key === "ArrowLeft" && current > 1) {
      navigate(
        state.route === "bookmarks"
          ? `#/bookmarks?page=${current - 1}`
          : buildCatalogHash({ page: current - 1 })
      );
    } else if (e.key === "ArrowRight" && current < total) {
      navigate(
        state.route === "bookmarks"
          ? `#/bookmarks?page=${current + 1}`
          : buildCatalogHash({ page: current + 1 })
      );
    }
  }
});

window.addEventListener("hashchange", () => {
  state.openPopover = null;
  if (!searchForm.contains(document.activeElement)) {
    hideSearchModePopover();
  }
  render();
});

window.addEventListener("scroll", updateReadingProgress, { passive: true });

// 启动初始化：先校验登录态，未登录绝不请求任何书库内容
(async function bootstrap() {
  const auth = await fetchAuthState();
  state.user = auth.user;
  state.needsAdminSetup = auth.needsAdminSetup;
  if (state.user) {
    state.categories = await fetchCategories().catch(() => [
      { slug: "all", name: "全部", count: 0 },
    ]);
  }
  state.authReady = true;
  renderMainMenuContent();
  render();
})();
