param(
  [Parameter(Mandatory=$true)][string]$Revision,
  [Parameter(Mandatory=$true)][string]$BuildLog
)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
  $headRevision = (git rev-parse HEAD).Trim()
  if ($headRevision -ne $Revision) { throw 'Package revision must match HEAD' }
  if (git status --porcelain) { throw 'Packaging requires clean source' }
  $short = $Revision.Substring(0,7)
  $prefix = "Eonara-cinematic-unified-$short"
  $release = Join-Path $PWD "artifacts/unified/release-$short"
  if (Test-Path $release) { throw "Preserve existing release: $release" }
  $exeName = "$prefix.exe"
  $installerName = "Eonara_0.3.0_x64-cinematic-unified-$short-setup.exe"
  $downloads = Join-Path $env:USERPROFILE 'Downloads'
  $names = @($exeName,$installerName,"$prefix-provenance.json","$prefix-SHA256SUMS.txt","$prefix-build.log")
  foreach ($name in $names) {
    if (Test-Path (Join-Path $downloads $name)) { throw "Preserve existing Downloads file: $name" }
  }
  $target = Join-Path $PWD 'src-tauri/target/eonara-staging/release'
  $exe = Join-Path $target 'eonara.exe'
  $installer = Join-Path $target 'bundle/nsis/Eonara_0.3.0_x64-setup.exe'
  foreach ($path in @($exe,$installer,$BuildLog)) {
    if (-not (Test-Path $path)) { throw "Missing build artifact: $path" }
  }
  New-Item -ItemType Directory $release | Out-Null
  Copy-Item $exe (Join-Path $release $exeName)
  Copy-Item $installer (Join-Path $release $installerName)
  Copy-Item $BuildLog (Join-Path $release "$prefix-build.log")
  $files = @($exeName,$installerName) | ForEach-Object {
    $file = Get-Item (Join-Path $release $_)
    @{ file=$_.ToString(); bytes=$file.Length; sha256=(Get-FileHash $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant() }
  }
  $provenance = [ordered]@{
    schema='eonara.cinematic-unified.v1'; sourceRevision=$Revision; sourceDirty=$false
    branch=(git branch --show-current).Trim(); parents=@('d6d6927','913048a'); baseline='a34030b'
    cargoJobs=2; cache='src-tauri/target/eonara-staging'; identifier='app.lyricmotion.desktop'
    signing=(Get-AuthenticodeSignature $exe).Status.ToString()
    files=@($files)
    frontend=@(Get-ChildItem dist/assets/index-*.js | ForEach-Object {
      @{ file=$_.Name; sha256=(Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant() }
    })
    qualification='See docs/UNIFIED_RELEASE_HANDOFF.md and artifacts/unified. No Spotify, audio-latency, physical-input or native-FPS claim.'
  }
  $provenance | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $release "$prefix-provenance.json") -Encoding utf8
  $files | ForEach-Object { "$($_.sha256)  $($_.file)" } |
    Set-Content (Join-Path $release "$prefix-SHA256SUMS.txt") -Encoding ascii
  foreach ($name in $names) {
    $source = Join-Path $release $name
    $destination = Join-Path $downloads $name
    Copy-Item $source $destination
    if ((Get-FileHash $source).Hash -ne (Get-FileHash $destination).Hash) { throw "Copy hash mismatch: $name" }
  }
  Get-Content (Join-Path $release "$prefix-SHA256SUMS.txt")
} finally { Pop-Location }
