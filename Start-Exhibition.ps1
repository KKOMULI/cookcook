# Requires Windows PowerShell 5.1+ and Docker Desktop (Linux containers).
param([switch]$LocalOnly)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$dist = Join-Path $root 'dist'
$api = 'cookcook-exhibition-api'
$tunnel = 'cookcook-exhibition-tunnel'
$network = 'cookcook-exhibition'
$label = 'com.cookcook.exhibition'
$localUrl = 'http://127.0.0.1:18000'
New-Item -ItemType Directory -Path $dist -Force | Out-Null

function Docker-Checked {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw "Docker 명령에 실패했습니다: $($args[0])" }
}
function Owned-Container($name) {
    $found = & docker ps -a --filter "name=^/$name$" --format '{{.Names}}'
    if ($LASTEXITCODE -ne 0) { throw 'Docker 컨테이너를 조회할 수 없습니다.' }
    if (-not $found) { return $null }
    $raw = & docker inspect $name
    $item = ($raw | ConvertFrom-Json)[0]
    if ($item.Config.Labels.$label -ne 'true') { throw "같은 이름의 다른 컨테이너가 있습니다: $name" }
    return $item
}
function Wait-Health($url, $attempts) {
    for ($i = 0; $i -lt $attempts; $i++) {
        try { if ((Invoke-RestMethod "$url/health" -TimeoutSec 5).status -eq 'ok') { return } } catch {}
        Start-Sleep -Seconds 2
    }
    throw "서버에 연결할 수 없습니다: $url (Docker 로그와 전시장 인터넷을 확인해주세요.)"
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker Desktop을 설치하고 실행해주세요.' }
& docker info *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop을 실행하고 Engine 준비가 끝난 뒤 다시 실행해주세요.' }

$existingApi = Owned-Container $api
$existingTunnel = Owned-Container $tunnel
$statePath = Join-Path $dist 'exhibition-server.json'
if ($existingApi.State.Running -and $existingTunnel.State.Running -and (Test-Path -LiteralPath $statePath)) {
    $existing = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    if ($existing.url -notmatch '^https://[a-z0-9-]+\.trycloudflare\.com$') { throw '저장된 서버 주소를 확인할 수 없습니다.' }
    Wait-Health $existing.url 3
    Write-Host "이미 실행 중입니다. 관람객 안내 링크: $($existing.url)"
    return
}
foreach ($name in @($tunnel, $api)) {
    if (Owned-Container $name) { Docker-Checked rm -f $name | Out-Null }
}
$foundNetwork = & docker network ls --format '{{.Name}}' | Where-Object { $_ -eq $network }
if ($foundNetwork) {
    $net = & docker network inspect $network
    if (($net | ConvertFrom-Json)[0].Labels.$label -ne 'true') { throw '같은 이름의 다른 Docker 네트워크가 있습니다.' }
} else { Docker-Checked network create --label "$label=true" $network | Out-Null }

Write-Host '1/5 분석 서버 준비 중 (최초 실행은 다운로드로 시간이 걸립니다)...'
Docker-Checked build -t $api (Join-Path $root 'backend')
Docker-Checked run -d --name $api --label "$label=true" --network $network --memory=2g --memory-swap=2g -p 127.0.0.1:18000:8000 --mount "type=bind,source=$dist,target=/downloads,readonly" -e COOKCOOK_PACKAGE_PATH=/downloads/cookcook-extension.zip $api | Out-Null
Write-Host '2/5 모델과 분석 기능 준비 중...'
Wait-Health $localUrl 90
$warmup = [System.Text.Encoding]::UTF8.GetBytes('{"goal":"컴퓨터 공부"}')
$keywords = (Invoke-RestMethod "$localUrl/v1/goals/keywords" -Method Post -ContentType 'application/json' -Body $warmup -TimeoutSec 60).keywords
if (-not $keywords) { throw '키워드 분석 준비에 실패했습니다.' }

if ($LocalOnly) { Write-Host "로컬 검증 완료: $localUrl (외부 연결 없음)"; return }

Write-Host '3/5 무료 외부 연결 주소를 만드는 중...'
Docker-Checked run -d --name $tunnel --label "$label=true" --network $network cloudflare/cloudflared:latest tunnel --no-autoupdate --url "http://${api}:8000" | Out-Null
$publicUrl = $null
for ($i = 0; $i -lt 45; $i++) {
    $logs = (& { $ErrorActionPreference = 'Continue'; & docker logs $tunnel 2>&1 | Out-String })
    $match = [regex]::Match($logs, 'https://[a-z0-9-]+\.trycloudflare\.com')
    if ($match.Success) { $publicUrl = $match.Value; break }
    Start-Sleep -Seconds 2
}
if (-not $publicUrl) { throw 'Cloudflare 주소를 만들지 못했습니다. Docker 터널 로그와 전시장 인터넷을 확인해주세요.' }
Write-Host '4/5 관람객용 확장 프로그램 ZIP을 만드는 중...'
Docker-Checked run --rm --entrypoint python --mount "type=bind,source=$root,target=/workspace,readonly" --mount "type=bind,source=$dist,target=/workspace/dist" $api /workspace/scripts/package-extension.py --api-base $publicUrl
Write-Host '5/5 외부 연결을 확인하는 중...'
Wait-Health $publicUrl 30
$state = @{ url = $publicUrl; download = "$publicUrl/download"; createdAt = (Get-Date).ToString('o') }
$state | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8
$publicUrl | Set-Content -LiteralPath (Join-Path $dist '관람객-다운로드-링크.txt') -Encoding UTF8
Write-Host ''
Write-Host "준비 완료! 관람객 안내 링크: $publicUrl" -ForegroundColor Green
Write-Host "직접 ZIP 다운로드: $publicUrl/download"
Write-Host 'PC와 Docker를 켜두고 절전 모드를 꺼주세요. 이 창을 닫아도 서버는 계속 실행됩니다.'
Write-Host 'Stop-Exhibition.ps1로 종료할 수 있습니다. 종료 후 재실행하면 주소가 바뀝니다.'
