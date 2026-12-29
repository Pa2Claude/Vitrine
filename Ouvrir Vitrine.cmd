@echo off
title Vitrine
pushd "%~dp0"
if not exist "serveur\serveur.js" goto :incomplet

rem Vitrine marche avec Node.js : celui du dossier "node" s'il existe, sinon celui du PC s'il est assez recent.
rem --use-system-ca : comme ton navigateur, il se fie aux certificats de Windows. Certains antivirus y mettent le leur.
set "NODE=node"
if exist "node\node.exe" set "NODE=node\node.exe"
"%NODE%" --use-system-ca -e "0" >nul 2>nul && goto :pret
call serveur\node.cmd
if errorlevel 1 goto :sans_node
set "NODE=node\node.exe"

:pret
if /i "%~1"=="--neuf" "%NODE%" -e "import('./serveur/lib/raccourci.js').then(r => r.creer()).catch(e => console.log('  ' + e.message))"
rem Tout tient sur une ligne : la mise a jour peut remplacer ce fichier pendant qu'il sert.
"%NODE%" --use-system-ca serveur\miseajour.js "%~1" & "%NODE%" --use-system-ca serveur\serveur.js --ouvrir || (del donnees\miseajour.json 2>nul & echo. & echo   Vitrine n'a pas pu s'ouvrir. Double-clique de nouveau sur l'icone : ses fichiers seront verifies. & echo. & pause) & exit /b

:incomplet
echo.
echo   Il manque des fichiers a Vitrine.
echo.
echo   Si tu viens de telecharger le fichier ZIP : fais un clic droit dessus,
echo   puis "Extraire tout", et ouvre Vitrine dans le nouveau dossier.
echo.
pause
exit /b 1

:sans_node
echo.
echo   Il manque Node.js, le programme qui fait marcher Vitrine.
echo.
echo   1. Va sur https://nodejs.org et installe la version LTS.
echo   2. Double-clique de nouveau sur l'icone "Vitrine".
echo.
pause
exit /b 1
