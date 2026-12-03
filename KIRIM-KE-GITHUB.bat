@echo off
setlocal
cd /d "%~dp0"
echo ============================================
echo   Kirim GiziKalk lengkap ke GitHub
echo ============================================
echo.

where git >nul 2>nul
if errorlevel 1 (
  echo Git belum terpasang. Pasang dari https://git-scm.com/download/win lalu klik dua kali file ini lagi.
  goto :fail
)

if not exist "src\pages\AiScanner.tsx" (
  echo File kamera AI tidak ditemukan. Pastikan file ini dijalankan dari dalam folder gizikalk hasil ekstrak zip.
  goto :fail
)
if not exist "worker\src\index.ts" (
  echo Folder worker tidak ditemukan. Ekstrak ulang zip lalu coba lagi.
  goto :fail
)

git init -b main
if errorlevel 1 goto :fail
git remote remove origin >nul 2>nul
git remote add origin https://github.com/GiziKalk/GiziKalk.github.io.git
if errorlevel 1 goto :fail

git config user.name >nul 2>nul || git config user.name "GiziKalk"
git config user.email >nul 2>nul || git config user.email "gizikalk@users.noreply.github.com"

git add -A
if errorlevel 1 goto :fail
echo.
echo Jumlah file yang akan dikirim:
git ls-files | find /c /v ""
echo.

git commit -m "GiziKalk lengkap dengan kamera AI"
if errorlevel 1 goto :fail

echo.
echo Jendela login GitHub mungkin muncul. Masuk dengan akun pemilik repo GiziKalk.
git push -u origin main --force
if errorlevel 1 goto :fail

echo.
echo ============================================
echo   SELESAI. Langkah berikutnya:
echo   1. Buka https://github.com/GiziKalk/GiziKalk.github.io/actions
echo   2. Tunggu run terbaru berwarna hijau (2-3 menit)
echo   3. Buka https://gizikalk.github.io/ lalu tekan Ctrl+Shift+R
echo ============================================
pause
exit /b 0

:fail
echo.
echo ============================================
echo   GAGAL. Foto layar jendela ini dan kirim ke asisten.
echo ============================================
pause
exit /b 1
