@echo off
rem Uruchamia kompendium lokalnie i otwiera je w przegladarce (http://localhost:5183).
cd /d "%~dp0"
if not exist node_modules (
  echo Pierwsze uruchomienie: instaluje zaleznosci...
  call npm install
  if errorlevel 1 (
    echo Instalacja nie powiodla sie.
    pause
    exit /b 1
  )
)
call npm run dev -- --open
pause
