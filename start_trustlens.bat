@echo off
echo ======================================================
echo   Starting TrustLens AI (FastAPI + BERT + SHAP + React)
echo ======================================================
cd /d "%~dp0\backend"
start "TrustLens AI Server" cmd /k ".venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000"
timeout /t 4 >nul
start "" http://localhost:8000
echo TrustLens AI is opening at http://localhost:8000
