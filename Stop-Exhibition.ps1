$ErrorActionPreference = 'Stop'
$name = 'cookcook-exhibition-api'
$found = & docker ps -a --filter "name=^/$name$" --format '{{.Names}}'
if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop 실행 상태를 확인해주세요.' }
if ($found) {
    $item = ((& docker inspect $name) | ConvertFrom-Json)[0]
    if ($item.Config.Labels.'com.cookcook.exhibition' -ne 'true') { throw "다른 컨테이너를 종료하지 않았습니다: $name" }
    & docker stop $name
    if ($LASTEXITCODE -ne 0) { throw '전시 서버 종료 실패' }
}
Write-Host '전시 서버를 종료했습니다. 다시 체험하려면 Start-Exhibition.cmd를 실행해주세요.'
