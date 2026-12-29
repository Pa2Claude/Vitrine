@echo off
rem Met Node.js dans le dossier "node" de Vitrine. Rien d'autre ne change sur le PC.
rem Il vient du site officiel, et son empreinte est comparee a celle que ce site publie.
setlocal
set "SITE=https://nodejs.org/dist/latest-v26.x"
set "OUTILS=%SystemRoot%\System32"
set "TYPE=win-x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "TYPE=win-arm64"
set "TEMPO=%TEMP%\vitrine-node-%RANDOM%%RANDOM%"
set "NOM="
echo.
echo   Premiere ouverture sur ce PC : je prepare Node.js, le programme qui fait
echo   marcher Vitrine. C'est a faire une seule fois.
echo.
mkdir "%TEMPO%" || exit /b 1
"%OUTILS%\curl.exe" -fsSL --retry 2 -o "%TEMPO%\liste.txt" "%SITE%/SHASUMS256.txt" || goto :rate
for /f "tokens=1,2" %%a in ('%OUTILS%\findstr.exe /c:"-%TYPE%.zip" "%TEMPO%\liste.txt"') do set "SOMME=%%a" & set "NOM=%%b"
if not defined NOM goto :rate
"%OUTILS%\curl.exe" -fL --retry 2 --progress-bar -o "%TEMPO%\node.zip" "%SITE%/%NOM%" || goto :rate
"%OUTILS%\certutil.exe" -hashfile "%TEMPO%\node.zip" SHA256 | "%OUTILS%\findstr.exe" /i /c:"%SOMME%" >nul || goto :rate
rem Vitrine n'a besoin que du programme lui-meme.
"%OUTILS%\tar.exe" -xf "%TEMPO%\node.zip" -C "%TEMPO%" "%NOM:~0,-4%/node.exe" "%NOM:~0,-4%/LICENSE" || goto :rate
if not exist node mkdir node
copy /y "%TEMPO%\%NOM:~0,-4%\LICENSE" node\LICENSE >nul
copy /y "%TEMPO%\%NOM:~0,-4%\node.exe" node\node.exe >nul || goto :rate
rmdir /s /q "%TEMPO%"
exit /b 0

:rate
rmdir /s /q "%TEMPO%"
exit /b 1
