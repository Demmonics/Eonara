param(
  [Parameter(Mandatory=$true)][string]$SourceCommit,
  [string]$TargetDir = 'src-tauri/target/eonara-staging'
)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
  $revision = (git rev-parse "$SourceCommit^{commit}").Trim()
  if ($LASTEXITCODE -ne 0) { throw 'Unknown source commit' }
  $short = $revision.Substring(0,8)
  $exe = Join-Path $TargetDir 'release/eonara.exe'
  $setup = Join-Path $TargetDir 'release/bundle/nsis/Eonara_0.3.0_x64-setup.exe'
  if (!(Test-Path $exe) -or !(Test-Path $setup)) { throw 'Native release output missing' }
  $buildOutput = @(Get-ChildItem (Join-Path $TargetDir 'release/build/eonara-*/output') |
    Where-Object {
      $text = Get-Content $_.FullName -Raw
      $text.Contains("cargo:rustc-env=EONARA_SOURCE_COMMIT=$revision") -and
        $text.Contains('cargo:rustc-env=EONARA_SOURCE_DIRTY=false')
    })
  if ($buildOutput.Count -ne 1) { throw 'Expected exactly one clean build provenance output matching source commit' }
  $out = "artifacts/eonara-integrated/release-$short"
  if (Test-Path $out) { throw "Release already exists: $out (preserve it)" }
  New-Item -ItemType Directory -Path $out | Out-Null
  $installerName = "Eonara_0.3.0_x64-integrated-$short-setup.exe"
  Copy-Item $exe (Join-Path $out 'Eonara.exe')
  Copy-Item $setup (Join-Path $out $installerName)
  $files = @('Eonara.exe', $installerName)
  $entries = @($files | ForEach-Object {
    $p = Join-Path $out $_
    $item = Get-Item $p
    [ordered]@{ file=$_; bytes=$item.Length; sha256=(Get-FileHash $p -Algorithm SHA256).Hash.ToLowerInvariant() }
  })
  $entries | ForEach-Object { "$($_.sha256)  $($_.file)" } |
    Set-Content (Join-Path $out 'SHA256SUMS.txt') -Encoding utf8
  $bundles = @(Get-ChildItem dist/assets/index-*.js | ForEach-Object {
    [ordered]@{ file=$_.Name; bytes=$_.Length; sha256=(Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant() }
  })
  $version = (Get-Item $exe).VersionInfo
  $manifest = [ordered]@{
    schema='eonara.integrated-release.v1'
    builtSourceCommit=$revision
    sourceDirtyAtBuild=$false
    brandedBase='61f67ca'
    motionDonor='c8f135b'
    commonAncestor='4211a5d'
    branch='integration/eonara-windows-final'
    packagedAtUtc=[DateTime]::UtcNow.ToString('o')
    command='CARGO_BUILD_JOBS=2; CARGO_TARGET_DIR=src-tauri/target/eonara-staging; pwsh -NoProfile -File scripts/build-native.ps1 -Mode release'
    compilationJobs=2
    productName=$version.ProductName
    productVersion=$version.ProductVersion
    identifier='app.lyricmotion.desktop'
    authenticodeStatus=(Get-AuthenticodeSignature $exe).Status.ToString()
    node=(& node --version | Out-String).Trim()
    rustc=(& rustc --version | Out-String).Trim()
    files=$entries
    frontendBundles=$bundles
    limits=@('Headless verification only for this integrated build', 'Native app not launched or installed', 'Physical GSMTC/overlay/input/visibility qualification deferred', 'Unsigned local candidate; not publicly published')
  }
  $manifest | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $out 'provenance.json') -Encoding utf8
  Copy-Item $buildOutput[0].FullName (Join-Path $out 'cargo-build-provenance.txt')
  $downloads = Join-Path $env:USERPROFILE 'Downloads'
  $destination = Join-Path $downloads 'Eonara.exe'
  if (Test-Path $destination) {
    $oldHash = (Get-FileHash $destination -Algorithm SHA256).Hash.ToLowerInvariant()
    $backup = Join-Path $downloads "Eonara-preserved-$($oldHash.Substring(0,12)).exe"
    if (!(Test-Path $backup)) { Copy-Item $destination $backup }
  }
  $downloadInstaller = Join-Path $downloads $installerName
  if (Test-Path $downloadInstaller) { throw "Installer already exists: $downloadInstaller" }
  Copy-Item (Join-Path $out 'Eonara.exe') $destination -Force
  Copy-Item (Join-Path $out $installerName) $downloadInstaller
  Copy-Item (Join-Path $out 'provenance.json') (Join-Path $downloads "Eonara-integrated-$short-provenance.json")
  Copy-Item (Join-Path $out 'SHA256SUMS.txt') (Join-Path $downloads "Eonara-integrated-$short-SHA256SUMS.txt")
  foreach ($entry in $entries) {
    $copy = if ($entry.file -eq 'Eonara.exe') { $destination } else { $downloadInstaller }
    if ((Get-FileHash $copy -Algorithm SHA256).Hash.ToLowerInvariant() -ne $entry.sha256) {
      throw "Copied file hash differs: $copy"
    }
  }
  Write-Output "Release directory: $((Resolve-Path $out).Path)"
  Write-Output "Executable: $destination"
  Write-Output "Installer: $downloadInstaller"
  $entries | ConvertTo-Json
} finally { Pop-Location }
