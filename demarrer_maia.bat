@echo off
cd /d "%~dp0"
title MAIA - Lancement local

echo ============================================
echo   MAIA - Multi-Agent Intelligent Assistant
echo ============================================
echo.

if not exist "package.json" goto no_package

where node >nul 2>&1
if errorlevel 1 goto no_node

where npm >nul 2>&1
if errorlevel 1 goto no_npm

if exist "node_modules" goto start_app

echo [1/2] Installation des dependances (premiere execution)...
call npm install
if errorlevel 1 goto install_error
echo.

:start_app
echo [2/2] Demarrage de MAIA sur http://localhost:3000 ...
echo Ouverture du navigateur dans quelques secondes...
echo (Appuyez sur Ctrl+C pour arreter MAIA)
echo.

start /min "" cmd /c "ping -n 4 127.0.0.1 >nul & start http://localhost:3000"
call npm run dev
echo.
echo Le serveur MAIA s'est arrete.
pause
exit /b 0

:no_package
echo [ERREUR] Fichier package.json introuvable dans : %CD%
echo Extrayez d'abord tout le dossier ZIP sur votre PC avant de lancer ce fichier.
echo.
pause
exit /b 1

:no_node
echo [ERREUR] Node.js n'est pas installe sur ce PC.
echo Telechargez et installez Node.js LTS depuis : https://nodejs.org
echo Redemarrez ensuite votre PC ou relancez ce fichier.
echo.
pause
exit /b 1

:no_npm
echo [ERREUR] npm est introuvable. Reinstallez Node.js depuis : https://nodejs.org
echo.
pause
exit /b 1

:install_error
echo.
echo [ERREUR] L'installation des dependances (npm install) a echoue.
echo Verifiez votre connexion Internet et reessayez.
echo.
pause
exit /b 1
