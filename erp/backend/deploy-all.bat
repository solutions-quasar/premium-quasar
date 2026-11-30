@echo off
rem Deploie le serveur (fonctions), l interface (hosting), les regles et les index Firestore
cd /d "%~dp0..\.."
echo Deploiement complet Firebase (Premium-Quasar)...
call firebase deploy --only functions,hosting,firestore:rules,firestore:indexes
echo.
echo === Termine. Code de sortie : %ERRORLEVEL% ===
pause
