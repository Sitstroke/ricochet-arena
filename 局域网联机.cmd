@echo off
setlocal
cd /d "%~dp0"
set "HOST=0.0.0.0"
set "PORT=4174"
set "PUBLIC_ORIGIN="
chcp 65001 >nul
where node >nul 2>nul || (echo 请先安装 Node.js 24.12 或更高版本。 & pause & exit /b 1)
if not exist "node_modules\ws\index.js" (call npm.cmd ci --no-audit --no-fund || (pause & exit /b 1))
if not exist "apps\web\dist\index.html" (call npm.cmd run build || (pause & exit /b 1))
echo 局域网模式会监听本机所有网络接口。请只在可信家庭网络中使用，不要设置公网端口转发。
node deploy/launch.mjs
if errorlevel 1 pause
