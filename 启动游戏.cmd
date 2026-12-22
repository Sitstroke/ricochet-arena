@echo off
setlocal
cd /d "%~dp0"
set "HOST=127.0.0.1"
set "PORT=4173"
set "PUBLIC_ORIGIN="
chcp 65001 >nul
where node >nul 2>nul || (echo 请先安装 Node.js 24.12 或更高版本。 & pause & exit /b 1)
if not exist "node_modules\ws\index.js" (call npm.cmd ci --no-audit --no-fund || (pause & exit /b 1))
if not exist "apps\web\dist\index.html" (call npm.cmd run build || (pause & exit /b 1))

node deploy/launch.mjs
if errorlevel 1 pause
