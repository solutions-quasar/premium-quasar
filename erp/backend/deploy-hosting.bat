@echo off
rem Deploie uniquement l hebergement (interface ERP) - pas le serveur
cd /d "%~dp0..\.."
echo Deploiement Firebase Hosting (Premium-Quasar)...
call firebase deploy --only hosting
echo.
echo === Termine. Code de sortie : %ERRORLEVEL% ===
pause
