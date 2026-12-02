@echo off
rem Starts the TRAQS backend (port 8000) and frontend (port 5173), then opens the browser.
set "ROOT=%~dp0"

set "TRAQS_JWT_SECRET=secret"
set "TRAQS_ADMIN_USER=admin"
set "TRAQS_ADMIN_PASSWORD=12345"

start "TRAQS backend" /d "%ROOT%backend" cmd /k npm start
start "TRAQS frontend" /d "%ROOT%frontend" cmd /k npm run dev

timeout /t 6 /nobreak >nul
start "" http://localhost:5173
