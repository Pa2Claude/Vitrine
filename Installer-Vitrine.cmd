@echo off
title Vitrine
setlocal
rem Installe Vitrine pour toi seul, sans droits administrateur, puis l'ouvre.
rem Si Vitrine est deja la, ses fichiers sont remis a neuf et tes donnees restent.
rem Page du projet : https://github.com/Pa2Claude/Vitrine
set "DOSSIER=%USERPROFILE%\Vitrine"
set "OUTILS=%SystemRoot%\System32"
set "ZIP=%TEMP%\vitrine-%RANDOM%%RANDOM%.zip"
echo.
echo   VITRINE
echo.
if not exist "%OUTILS%\curl.exe" goto :ancien
if not exist "%OUTILS%\tar.exe" goto :ancien
echo   Je telecharge Vitrine dans "%DOSSIER%"
echo.
"%OUTILS%\curl.exe" -fL --retry 2 --progress-bar -o "%ZIP%" "https://codeload.github.com/Pa2Claude/Vitrine/zip/refs/heads/main" || goto :rate
if not exist "%DOSSIER%" mkdir "%DOSSIER%"
"%OUTILS%\tar.exe" -xf "%ZIP%" -C "%DOSSIER%" --strip-components=1 || goto :rate
del "%ZIP%"
cd /d "%DOSSIER%" || goto :rate
rem A la prochaine ouverture, Vitrine comparera tous ses fichiers avec ceux de GitHub, et retirera ceux qui ne servent plus.
if exist donnees\miseajour.json del donnees\miseajour.json
"%DOSSIER%\Ouvrir Vitrine.cmd" --neuf

:ancien
echo   Il faut Windows 10 ou 11, avec les mises a jour de Windows.
echo.
pause
exit /b 1

:rate
if exist "%ZIP%" del "%ZIP%"
echo.
echo   Le telechargement n'a pas marche. Verifie ta connexion Internet,
echo   puis double-clique de nouveau sur ce fichier.
echo.
pause
exit /b 1
