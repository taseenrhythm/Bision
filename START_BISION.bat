@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 24 or newer from https://nodejs.org/
  pause
  exit /b 1
)
node -e "if (Number(process.versions.node.split('.')[0]) < 24) process.exit(1)"
if errorlevel 1 (
  echo Bision requires Node.js 24 or newer. Please update Node.js.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:3000 in your browser after Bision is ready.
call npm start
pause
