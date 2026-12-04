#!/usr/bin/env bash
# 下游选择性更新脚本：
#   ./update.sh           -> 按 .env 中的 READSITE_TAG（默认 latest）拉取最新镜像并平滑重启
#   ./update.sh v1.2.0    -> 切换/升级到指定发布版本 v1.2.0
#   ./update.sh latest    -> 切回 main 最新版本
set -euo pipefail

cd "$(dirname "$0")"

TARGET_TAG="${1:-}"

if [ -n "$TARGET_TAG" ]; then
  if [ ! -f .env ]; then
    cp .env.example .env
  fi
  if grep -q '^READSITE_TAG=' .env; then
    sed -i.bak "s|^READSITE_TAG=.*|READSITE_TAG=${TARGET_TAG}|" .env && rm -f .env.bak
  else
    printf '\nREADSITE_TAG=%s\n' "$TARGET_TAG" >> .env
  fi
  echo "已将 .env 中的 READSITE_TAG 设为: ${TARGET_TAG}"
fi

echo "正在从上游拉取新镜像..."
docker compose pull readsite

echo "正在平滑重建容器（books/ 与 data/ 数据卷保持不变）..."
docker compose up -d readsite

echo "正在清理不再使用的旧镜像..."
docker image prune -f >/dev/null 2>&1 || true

echo "更新完成！当前运行状态："
docker compose ps readsite
