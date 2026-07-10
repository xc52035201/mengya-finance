#!/bin/bash
set -e

# Railway 启动脚本
# 进入 backend 目录后启动 uvicorn

cd backend

# 如果 DATABASE_URL 设置了 volume 路径,确保目录存在
if [ -n "$DATABASE_URL" ]; then
  DB_DIR=$(dirname "${DATABASE_URL#sqlite:///}")
  if [ "$DB_DIR" != "." ] && [ ! -d "$DB_DIR" ]; then
    mkdir -p "$DB_DIR"
  fi
fi

PORT=${PORT:-8000}
exec uvicorn main:app --host 0.0.0.0 --port "$PORT"
