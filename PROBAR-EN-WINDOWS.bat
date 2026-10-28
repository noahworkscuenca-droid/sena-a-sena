@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Seña a Seña
echo Abriendo la app en el navegador. Para cerrarla, cerra esta ventana.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\servidor.ps1"
pause
