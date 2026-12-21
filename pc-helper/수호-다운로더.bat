@echo off
chcp 65001 >nul
title Sooho YouTube Downloader
cd /d "%~dp0"

echo ============================================
echo   Sooho YouTube Downloader
echo   (first run installs yt-dlp / ffmpeg)
echo ============================================
echo.

winget install --silent --accept-source-agreements --accept-package-agreements -e --id yt-dlp.yt-dlp
winget install --silent --accept-source-agreements --accept-package-agreements -e --id Gyan.FFmpeg

echo.
echo Starting download helper... close this window to stop.
echo.

where python >nul 2>nul
if %errorlevel%==0 (
  python "%~dp0sooho-dl.py"
) else (
  py "%~dp0sooho-dl.py"
)
