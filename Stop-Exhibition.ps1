$ErrorActionPreference = 'Stop'
foreach ($name in @('cookcook-exhibition-tunnel', 'cookcook-exhibition-api')) {
    $found = & docker ps -a --filter "name=^/$name$" --format '{{.Names}}'
    if ($LASTEXITCODE -ne 0) { throw 'Docker 상태를 확인할 수 없습니다.' }
    if (-not $found) { continue }
    $raw = & docker inspect $name
    $item = ($raw | ConvertFrom-Json)[0]
    if ($item.Config.Labels.'com.cookcook.exhibition' -ne 'true') { throw "다른 컨테이너를 종료하지 않았습니다: $name" }
    & docker rm -f $name
    if ($LASTEXITCODE -ne 0) { throw "종료 실패: $name" }
}
$state = Join-Path $PSScriptRoot 'dist/exhibition-server.json'
if (Test-Path -LiteralPath $state) { Remove-Item -LiteralPath $state }
Write-Host '전시 서버를 종료했습니다. 기존 외부 주소는 더 이상 사용할 수 없습니다.'
