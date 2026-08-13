#!/bin/bash
# Prompt Library — macOS 啟動腳本
# 第一次使用前請在終端機執行： chmod +x start.command

cd "$(dirname "$0")" || exit 1

echo "============================================"
echo "  Prompt Library - 本機啟動"
echo "============================================"
echo

if ! command -v node >/dev/null 2>&1; then
  # Homebrew 常見安裝路徑，雙擊執行時 PATH 可能不完整
  for candidate in /opt/homebrew/bin /usr/local/bin; do
    [ -x "$candidate/node" ] && export PATH="$candidate:$PATH"
  done
fi

if ! command -v node >/dev/null 2>&1; then
  echo "[錯誤] 找不到 Node.js。"
  echo "請先到 https://nodejs.org 安裝 LTS 版本後再執行本檔案。"
  echo
  read -r -p "按 Enter 關閉..."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "第一次啟動，正在安裝相依套件，請稍候..."
  echo "這一步需要網路連線，之後就可以完全離線使用。"
  echo
  if ! npm install; then
    echo
    echo "[錯誤] npm install 失敗，請檢查網路連線後重試。"
    read -r -p "按 Enter 關閉..."
    exit 1
  fi
fi

echo
echo "啟動中，瀏覽器會自動開啟。按 Ctrl + C 或關閉本視窗即停止服務。"
echo

npm run dev
