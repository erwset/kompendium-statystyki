@echo off
rem Buduje kompendium i udostepnia je telefonowi lub tabletowi w tej samej sieci Wi-Fi (port 5184).
rem Na telefonie otworz adres z wiersza "Network", np. http://192.168.1.20:5184
rem Uwaga: przez zwykle http w sieci domowej aplikacja dziala, ale nie instaluje sie offline
rem (service worker wymaga https albo localhost). Offline sprawdzimy po publikacji.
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
echo Buduje aplikacje...
call npm run build
if errorlevel 1 (
  echo Budowanie nie powiodlo sie.
  pause
  exit /b 1
)
echo.
echo Na telefonie lub tablecie otworz adres z wiersza "Network" ponizej.
echo Jesli Windows zapyta o zapore, zezwol na dostep w sieci prywatnej.
echo Zamkniecie tego okna wylacza serwer.
echo.
call npx vite preview --host --port 5184 --strictPort
pause
