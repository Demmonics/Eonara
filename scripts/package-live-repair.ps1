param(
  [Parameter(Mandatory=$true)][string]$SourceCommit,
  [string]$TargetDir = 'src-tauri/target/eonara-staging'
)
$ErrorActionPreference = 'Stop'
$revision = (git rev-parse "$SourceCommit^{commit}").Trim()
if ($LASTEXITCODE -ne 0) { throw 'Unknown source revision' }
$short = $revision.Substring(0,7)
$build = @(Get-ChildItem (Join-Path $TargetDir 'release/build/eonara-*/output') | Where-Object {
  $text = Get-Content $_.FullName -Raw
  $text.Contains("cargo:rustc-env=EONARA_SOURCE_COMMIT=$revision") -and
  $text.Contains('cargo:rustc-env=EONARA_SOURCE_DIRTY=false')
})
if ($build.Count -ne 1) { throw 'Exactly one matching clean Cargo provenance is required' }
$folder = Join-Path $PWD "artifacts/live-repair/release-$short"
if (Test-Path $folder) { throw 'Release directory already exists; preserve it' }
$downloads = Join-Path $env:USERPROFILE 'Downloads'
$files = @(
  @{ source=(Join-Path $TargetDir 'release/eonara.exe'); name="Eonara-live-engine-$short.exe" },
  @{ source=(Join-Path $TargetDir 'release/bundle/nsis/Eonara_0.3.0_x64-setup.exe'); name="Eonara_0.3.0_x64-live-engine-$short-setup.exe" }
)
foreach ($file in $files) {
  if (!(Test-Path $file.source)) { throw "Missing build: $($file.source)" }
  if (Test-Path (Join-Path $downloads $file.name)) { throw "Downloads file already exists: $($file.name)" }
}
New-Item -ItemType Directory $folder | Out-Null
$entries = @($files | ForEach-Object {
  $destination = Join-Path $folder $_.name
  Copy-Item $_.source $destination
  $hash = (Get-FileHash $destination -Algorithm SHA256).Hash.ToLowerInvariant()
  Copy-Item $destination (Join-Path $downloads $_.name)
  if ((Get-FileHash (Join-Path $downloads $_.name) -Algorithm SHA256).Hash.ToLowerInvariant() -ne $hash) {
    throw 'Copied hash mismatch'
  }
  [ordered]@{file=$_.name; bytes=(Get-Item $destination).Length; sha256=$hash}
})
$manifest = [ordered]@{
  schema='eonara.live-repair.v1'; sourceRevision=$revision; sourceDirty=$false
  branch='integration/eonara-windows-final'; cargoJobs=2; cache=$TargetDir
  identifier='app.lyricmotion.desktop'; signing='NotSigned'
  files=$entries
  frontend=@(Get-ChildItem dist/assets/index-*.js | ForEach-Object {
    @{file=$_.Name; sha256=(Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}
  })
  nativeQualification='See artifacts/live-repair/native-final/identity.json and checks.json; verify their source revision matches this manifest. Never infer Spotify success from local fixtures.'
  preservedPrevious='Eonara-cartography-e8fd12c.exe'
}
$manifest | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $folder 'provenance.json') -Encoding utf8
$entries | ForEach-Object { "$($_.sha256)  $($_.file)" } |
  Set-Content (Join-Path $folder 'SHA256SUMS.txt') -Encoding utf8
Copy-Item $build[0].FullName (Join-Path $folder 'cargo-build-provenance.txt')
Copy-Item (Join-Path $folder 'provenance.json') (Join-Path $downloads "Eonara-live-engine-$short-provenance.json")
Copy-Item (Join-Path $folder 'SHA256SUMS.txt') (Join-Path $downloads "Eonara-live-engine-$short-SHA256SUMS.txt")
$entries | ConvertTo-Json
