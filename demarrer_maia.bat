@echo off
chcp 65001 >nul
cd /d "%~dp0"
title MAIA — Lancement local

echo ============================================
echo   MAIA - Multi-Agent Intelligent Assistant
echo ============================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo [ERREUR] Node.js n'est pas installe sur cet ordinateur.
    echo Telechargez et installez la version LTS depuis : https://nodejs.org
    echo.
    pause
    exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
    echo [ERREUR] npm est introuvable. Reinstallez Node.js depuis : https://nodejs.org
    echo.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [1/2] Installation des dependances (premiere execution)...
    call npm install
    if errorlevel 1 (
        echo.
        echo [ERREUR] L'installation des dependances a echoue.
        pause
        exit /b 1
    )
    echo.
) else (
    echo [1/2] Dependances deja installees.
)

echo [2/2] Demarrage de MAIA sur http://localhost:3000 ...
echo Le navigateur va s'ouvrir automatiquement dans quelques secondes.
echo (Pour arreter MAIA, fermez cette fenetre ou appuyez sur Ctrl+C)
echo.

start "" /b cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:3000"
call npm run dev

if errorlevel 1 (
    echo.
    echo [ERREUR] Le serveur s'est arrete avec une erreur.
    pause
)
