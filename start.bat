@echo off
setlocal
chcp 65001 >nul
title Prompt Library

cd /d "%~dp0"

echo ============================================
echo   Prompt Library - 本機啟動
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [錯誤] 找不到 Node.js。
  echo 請先到 https://nodejs.org 安裝 LTS 版本後再執行本檔案。
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo 第一次啟動，正在安裝相依套件，請稍候...
  echo 這一步需要網路連線，之後就可以完全離線使用。
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo [錯誤] npm install 失敗，請檢查網路連線後重試。
    pause
    exit /b 1
  )
)

echo.
echo 啟動中，瀏覽器會自動開啟。關閉本視窗即停止服務。
echo.
call npm run dev

pause
