@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang. Instal Node.js LTS lalu jalankan file ini lagi.
  pause
  exit /b 1
)
if not exist node_modules\playwright-core (
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo Instalasi belum berhasil. Periksa koneksi internet lalu coba lagi.
    pause
    exit /b 1
  )
)
echo.
echo AQL Marketplace Studio
echo Buka http://localhost:3001 di browser.
echo Biarkan jendela ini terbuka selama memakai studio.
echo Tekan Ctrl+C untuk menghentikan server.
echo.
call npm start
pause
