@echo off
title Mainetti TLA Operations ERP
cd /d "%~dp0"

echo ============================================================================
echo   Mainetti TLA Operations ERP - Auto Setup, Migrate & Start
echo ============================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js is not installed. Please install Node.js v20+ from https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/3] Installing npm dependencies...
  call npm install
  if %errorlevel% neq 0 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
) else (
  echo [1/3] Dependencies folder found. Checking updates if needed...
  call npm install --no-audit --no-fund
)

echo.
echo [2/3] Starting ERP Server (SQL Server database & schema auto-update on boot)...
echo       Open http://localhost:3000 in your browser once ready.
echo.

call npm run dev
pause
