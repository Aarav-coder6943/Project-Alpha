# Project Alpha quick start — run backend + frontend
$root = $PSScriptRoot

Write-Host "Starting Project Alpha backend (http://localhost:8000) ..." -ForegroundColor Cyan
Start-Process -FilePath "$root\server\.venv\Scripts\python.exe" `
  -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" `
  -WorkingDirectory "$root\server" -WindowStyle Minimized

Write-Host "Starting Project Alpha frontend (http://localhost:3000) ..." -ForegroundColor Cyan
Start-Process -FilePath "cmd.exe" `
  -ArgumentList "/c", "npm run dev" `
  -WorkingDirectory "$root\web" -WindowStyle Minimized

Write-Host ""
Write-Host "Project Alpha is starting. Open http://localhost:3000" -ForegroundColor Green
Write-Host "(First run needs: pip install -r server\requirements.txt and npm install in web\)" -ForegroundColor Yellow
