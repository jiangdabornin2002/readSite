# 墨读 · ReadSite

极简、支持日间 / 夜间双主题与多配色的私有化文章阅读网站，面向 **数万～十万级 `.txt` 文档及常见无密码压缩包** 场景设计，内置 **严格登录墙**、**毫秒级标题/全文多词检索**、**单管理员 + 邀请码注册** 以及 **GitHub Actions → GHCR 自动镜像构建推送** 体系。

---

## 核心特性

1. **严格登录墙（私密部署）**
   - 未登录状态下无法获取任何文章列表、分类、搜索结果或正文（所有内容 API 统一返回 `401`，`/api/health` 仅返回 `{"ok": true}`，不泄露任何数量或路径）。
   - 前端未登录时自动隐藏主导航与搜索框，强制进入登录 / 管理员初始化页面，登录后自动跳回目标地址。
2. **极速检索与大库直读**
   - **存储**：普通本地目录 `books/<分类名>/` + SQLite WAL 元数据 + Rust Tantivy 嵌入式倒排索引（`stored=False`，正文不重复存储）。
   - **格式**：支持 `.txt`（UTF-8 / GB18030 / GBK / UTF-16 自动检测）以及 `.zip`、`.rar`（v4/RAR5）、`.7z`、`.tar`、`.tar.gz`（`.tgz`）、`.tar.bz2`（`.tbz2`）、`.tar.xz`（`.txz`）无密码压缩包，可直接放入 `books/<分类>/` 像 `.txt` 一样自动扫描建索引与在线阅读。
3. **管理员与邀请制成员体系**
   - 首个注册的账号（或通过环境变量 `READSITE_ADMIN_USER` / `READSITE_ADMIN_PASS` 预设）成为管理员。
   - 后续普通成员必须凭管理员签发的邀请码注册（支持 `#/register?code=XXXX` 一键邀请链接）。
   - 网页批量上传（`#/upload`）、书库扫描与邀请码/成员管理（`#/admin`）仅管理员可访问。

---

## 一、上游发布到 GitHub 并自动推送 Docker 更新

仓库已内置 [.github/workflows/docker-publish.yml](.github/workflows/docker-publish.yml)，推送代码后会自动构建 **`linux/amd64` + `linux/arm64` 多架构镜像** 并发布到 **GitHub Container Registry (GHCR)**，无需额外配置密钥（自动使用 `GITHUB_TOKEN`）。

### 1. 首次推送代码到 GitHub

> `.gitignore` 已自动排除 `books/*`、`data/` 与 `.env`，不会把你的私密文本或数据库提交到 GitHub。

```bash
git init
git branch -M main
git add .
git commit -m "init readsite"
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

### 2. 触发上游镜像更新的两种方式

- **日常滚动更新（`latest`）**：每次向 `main` 分支 `git push`，GitHub Actions 会自动构建并推送：
  - `ghcr.io/<你的用户名>/<仓库名>:latest`
  - `ghcr.io/<你的用户名>/<仓库名>:sha-<短哈希>`
- **正式版本发布（推荐，方便下游按版本选择更新）**：打语义化版本标签并推送：
  ```bash
  git tag v1.0.0
  git push origin v1.0.0
  ```
  Actions 会自动推送 `:v1.0.0`、`:1.0`、`:1` 与 `:latest`。

> **提示**：如果 GitHub 仓库是公开的，首次推送后请在 GitHub 仓库右侧 **Packages → 包设置（Package settings）** 中将镜像可见性改为 `Public`，下游即可免登录直接 `docker pull`；如果镜像保持 `Private`，下游先执行一次 `docker login ghcr.io`（使用带 `read:packages` 权限的 PAT）即可拉取。

---

## 二、下游部署与选择性更新

下游服务器**无需拉取完整源码或自行编译**，只需要 `docker-compose.yml`、`.env`（以及可选的 `update.sh`）即可运行：

### 1. 首次部署

```bash
cp .env.example .env
# 编辑 .env，将 READSITE_IMAGE 改为 ghcr.io/<你的用户名>/<仓库名>（全小写）
# 可按需设置 READSITE_TAG=latest 或锁定某个版本如 READSITE_TAG=v1.0.0

docker compose up -d
```

启动后访问 `http://<服务器IP>:8765`，首次访问会自动进入 **初始化管理员** 页面创建第一个管理员账号（或提前在 `.env` 中配置 `READSITE_ADMIN_USER` / `READSITE_ADMIN_PASS`）。

### 2. 下游如何「选择更新」

数据全部保存在宿主机挂载目录（`./books` 与 `./data`）中，更换或升级镜像**不会丢失任何文章、索引、账号与收藏**：

- **方式 A：手动检查并更新到当前配置的标签（默认推荐，完全自主决定何时更新）**
  ```bash
  ./update.sh
  # 等价于：docker compose pull readsite && docker compose up -d readsite
  ```
- **方式 B：指定升级或回滚到某个具体版本**
  ```bash
  ./update.sh v1.2.0   # 升级到 v1.2.0
  ./update.sh v1.1.0   # 如需回滚到旧版 v1.1.0
  ./update.sh latest   # 切回最新滚动版
  ```
- **方式 C（可选）：某台下游服务器想全自动跟随上游更新**
  ```bash
  docker compose --profile auto-update up -d
  ```
  默认不启用 Watchtower，避免下游在不知情时被动升级。

### 3. 本地源码直接构建测试（开发调试）

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

---

## 三、512MB～1GB 小内存服务器防 OOM 说明

项目默认已按 **512MB RAM 安全档位** 调优（`Tantivy 24MB 单线程写入` + `4MB/80篇双阈值刷盘` + `32KB 重叠分块分词` + `大文件 64KB 流式摘要截取` + `压缩包 8MB 字节封顶缓存` + `磁盘 .tmp 临时目录防 tmpfs 爆内存` + `MALLOC_ARENA_MAX=2`）。

在 512MB–1GB VPS 上建议再开启 1GB Swap 作为解压大 `.7z`/`.rar` 压缩包的兜底：

```bash
sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

如果后续迁移到 4GB+ 大内存服务器，只需在 `.env` 中调大 `READSITE_INDEX_HEAP=134217728`、`READSITE_INDEX_THREADS=2`、`READSITE_SCAN_BATCH_BYTES=16777216` 即可进一步加快十万篇全量重建速度。

---

## 四、非 Docker 本地直接运行

```bash
pip install -r requirements.txt
uvicorn backend.main:app --host 0.0.0.0 --port 8765
```

批量离线扫描（适合一次性拷入数万篇文本后全速建索引）：

```bash
python3 scan.py           # 增量扫描（跳过未变动文件）
python3 scan.py --rebuild # 全量重建索引
```
