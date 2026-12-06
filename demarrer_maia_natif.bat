@echo off
cd /d "%~dp0"
title MAIA - Application Native (Kaji & Kura)

echo ============================================
echo   MAIA - Lancement Application Native
echo ============================================
echo.

if not exist "launch_native.py" goto no_files
if not exist "maia_desktop\app.py" goto no_files

where python >nul 2>&1
if errorlevel 1 goto no_python

python -c "import tkinter" >nul 2>&1
if errorlevel 1 goto no_tk

echo Demarrage de la fenetre native MAIA (Mode Fenetre + Dock Ueli)...
python launch_native.py
if errorlevel 1 goto run_error

exit /b 0

:no_files
echo [ERREUR] Fichiers MAIA introuvables dans : %CD%
echo Extrayez d'abord tout le dossier ZIP avant de lancer ce fichier.
echo.
pause
exit /b 1

:no_python
echo [ERREUR] Python 3 n'est pas installe ou absent du PATH.
echo Telechargez Python 3.11+ depuis https://www.python.org/downloads/
echo (Cochez "Add Python to PATH" pendant l'installation)
echo.
pause
exit /b 1

:no_tk
echo [ERREUR] Le module Tkinter est absent de cette installation Python.
echo Reinstallez Python avec l'option tcl/tk activee.
echo.
pause
exit /b 1

:run_error
echo.
echo [ERREUR] L'application native s'est fermee avec une erreur.
pause
exit /b 1
