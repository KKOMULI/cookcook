# Windows PowerShell 5.1+, Docker Desktop Linux containers, desktop Chrome.
param([switch]$NoOpen, [switch]$Rebuild)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$dist = Join-Path $root 'dist'
$extension = Join-Path $dist 'extension'
$name = 'cookcook-exhibition-api'
$image = 'cookcook-exhibition-api:0.7.3-local'
$label = 'com.cookcook.exhibition'
$localUrl = 'http://127.0.0.1:18000'
New-Item -ItemType Directory -Path $dist -Force | Out-Null

function Docker-Checked {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw "Docker 명령 실패: $($args[0])" }
}
function Owned-Container {
    $found = & docker ps -a --filter "name=^/$name$" --format '{{.Names}}'
    if ($LASTEXITCODE -ne 0) { throw 'Docker 상태 조회 실패' }
    if (-not $found) { return $null }
    $item = ((& docker inspect $name) | ConvertFrom-Json)[0]
    if ($item.Config.Labels.$label -ne 'true') { throw "같은 이름의 다른 컨테이너가 있습니다: $name" }
    return $item
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw '먼저 Docker Desktop을 설치해주세요.' }
& docker info *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop을 실행하고 Engine 준비가 끝난 뒤 다시 실행해주세요.' }

Write-Host '1/4 분석 서버 준비 중...'
$available = & docker image ls --format '{{.Repository}}:{{.Tag}}' | Where-Object { $_ -eq $image }
if ($Rebuild -or -not $available) {
    if (Test-Path -LiteralPath (Join-Path $root 'cookcook-server-image.tar')) {
        if ($Rebuild) { Docker-Checked build -t $image (Join-Path $root 'backend') }
        else { Docker-Checked load -i (Join-Path $root 'cookcook-server-image.tar') }
    } else { Docker-Checked build -t $image (Join-Path $root 'backend') }
}
$imageId = (& docker image inspect $image --format '{{.Id}}')
if ($LASTEXITCODE -ne 0) { throw '전시 서버 이미지를 준비하지 못했습니다.' }
$existing = Owned-Container
if ($existing) {
    $downloadMount = @($existing.Mounts | Where-Object { $_.Destination -eq '/downloads' })
    if ($existing.Image -ne $imageId -or $downloadMount.Count -ne 1 -or $downloadMount[0].Source -ne $dist) {
        Docker-Checked rm -f $name | Out-Null
        $existing = $null
    }
}
if (-not $existing) {
    Docker-Checked run -d --name $name --label "$label=true" --memory=2g --memory-swap=2g --restart unless-stopped -p 127.0.0.1:18000:8000 --mount "type=bind,source=$dist,target=/downloads,readonly" -e COOKCOOK_PACKAGE_PATH=/downloads/cookcook-extension.zip $image | Out-Null
} elseif (-not $existing.State.Running) { Docker-Checked start $name | Out-Null }
$binding = @((Owned-Container).HostConfig.PortBindings.'8000/tcp')
if ($binding.Count -ne 1 -or $binding[0].HostIp -ne '127.0.0.1' -or $binding[0].HostPort -ne '18000') {
    throw '서버의 로컬 포트 설정이 올바르지 않습니다. Stop-Exhibition.cmd 실행 후 다시 시작해주세요.'
}

Write-Host '2/4 모델을 준비하는 중...'
$ready = $false
for ($i = 0; $i -lt 90; $i++) {
    try { if ((Invoke-RestMethod "$localUrl/health" -TimeoutSec 3).status -eq 'ok') { $ready = $true; break } } catch {}
    Start-Sleep -Seconds 2
}
if (-not $ready) { throw '서버 시작 실패. Docker Desktop의 컨테이너 로그를 확인해주세요.' }
$warmup = [System.Text.Encoding]::UTF8.GetBytes('{"goal":"컴퓨터 공부"}')
if (-not (Invoke-RestMethod "$localUrl/v1/goals/keywords" -Method Post -ContentType 'application/json' -Body $warmup -TimeoutSec 60).keywords) { throw '분석 기능을 준비하지 못했습니다.' }

Write-Host '3/4 이 PC용 확장 프로그램을 준비하는 중...'
Docker-Checked run --rm --entrypoint python --mount "type=bind,source=$root,target=/workspace,readonly" --mount "type=bind,source=$dist,target=/workspace/dist" $image /workspace/scripts/package-extension.py
Expand-Archive -LiteralPath (Join-Path $dist 'cookcook-extension.zip') -DestinationPath $extension -Force
Write-Host '4/4 준비 완료!' -ForegroundColor Green
Write-Host "처음 한 번: Chrome의 chrome://extensions 에서 개발자 모드를 켜고 아래 폴더를 로드해주세요."
Write-Host $extension -ForegroundColor Cyan
Write-Host '이미 설치했다면 확장 프로그램 새로고침 버튼과 체험 웹페이지 새로고침을 눌러주세요.'
Write-Host "설치 후 일반 웹페이지에서 cookcook 아이콘을 누르면 체험할 수 있습니다. 서버 주소: $localUrl"
Write-Host '창을 닫아도 서버는 계속 실행됩니다. 전시 중 PC와 Docker를 켜두고 절전 모드를 꺼주세요.'
Write-Host '종료할 때는 Stop-Exhibition.cmd를 실행해주세요.'
if (-not $NoOpen) {
    $chromePaths = @(
        (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
        (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
    )
    $chrome = $chromePaths | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if ($chrome) { Start-Process -FilePath $chrome -ArgumentList @('chrome://extensions/', "$localUrl/") }
    else { Write-Host 'Chrome을 설치한 뒤 위 순서로 확장 프로그램을 불러와주세요.' }
}
