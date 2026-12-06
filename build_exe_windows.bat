@echo off
cd /d "%~dp0"
title MAIA - Creation de l executable Windows (.exe)

echo ==================================================
echo   MAIA - Compilation en executable Windows (.exe)
echo ==================================================
echo.

if not exist "launch_native.py" goto no_files
if not exist "maia_desktop\app.py" goto no_files

where python >nul 2>&1
if errorlevel 1 goto no_python

python -c "import tkinter" >nul 2>&1
if errorlevel 1 goto no_tk

python -m PyInstaller --version >nul 2>&1
if not errorlevel 1 goto build_exe

echo Installation de PyInstaller...
python -m pip install --upgrade pyinstaller
if errorlevel 1 goto pip_error

:build_exe
echo.
echo Generation de dist\MAIA.exe en cours...
python -m PyInstaller --noconfirm --clean --onefile --windowed --name MAIA --hidden-import maia_core --hidden-import maia_desktop launch_native.py
if errorlevel 1 goto build_error

echo.
echo ==================================================
echo   TERMINE ! Executable cree : dist\MAIA.exe
echo ==================================================
echo Double-cliquez sur dist\MAIA.exe pour lancer MAIA
echo sans console ni navigateur.
echo.
pause
exit /b 0

:no_files
echo [ERREUR] Fichiers MAIA introuvables dans : %CD%
echo Extrayez d'abord tout le dossier ZIP avant de lancer ce script.
echo.
pause
exit /b 1

:no_python
echo [ERREUR] Python 3 n'est pas installe ou absent du PATH.
echo Telechargez Python 3.11+ depuis https://www.python.org/downloads/
echo.
pause
exit /b 1

:no_tk
echo [ERREUR] Le module Tkinter est absent de cette installation Python.
echo.
pause
exit /b 1

:pip_error
echo [ERREUR] Impossible d'installer PyInstaller. Verifiez votre connexion Internet.
echo.
pause
exit /b 1

:build_error
echo [ERREUR] Echec de la creation de MAIA.exe.
echo.
pause
exit /b 1
