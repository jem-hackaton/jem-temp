# 시연 영상 촬영용: 목데이터 백엔드(8000)와 프론트(3000)를 띄운다. 실제 DB와 Google 로그인은 쓰지 않는다.
# 실행: powershell -ExecutionPolicy Bypass -File demo.ps1   /   끄려면 새로 열린 두 창을 닫는다.
$root = $PSScriptRoot
$env:NEXT_PUBLIC_API_URL = "http://localhost:8000"
$env:NEXT_PUBLIC_SUPABASE_URL = "http://localhost:8000"
$env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "demo"
# 개발 모드는 화면에 배지가 보이고 처음 여는 화면이 느려서 빌드해서 띄운다
Push-Location "$root\frontend"
npm.cmd run build
$built = $LASTEXITCODE -eq 0
Pop-Location
if (-not $built) { Write-Host "프론트 빌드에 실패했어요."; exit 1 }
Start-Process "$root\backend\.venv\Scripts\python.exe" -ArgumentList "scripts\demo_server.py" -WorkingDirectory "$root\backend"
Start-Process "npm.cmd" -ArgumentList "run", "start" -WorkingDirectory "$root\frontend"
Write-Host "Chrome에서 http://localhost:3000 을 열고 '로그인'을 누르세요."
