param()
$ErrorActionPreference='Stop'
$worktree=Split-Path $PSScriptRoot -Parent
$project=Split-Path ((& git -C $worktree rev-parse --path-format=absolute --git-common-dir).Trim()) -Parent
$slug='Eonara-RC-20261204-3d833a7'
$portable=Join-Path $worktree 'src-tauri/target/release/eonara.exe'
$installer=Join-Path $worktree 'src-tauri/target/release/bundle/nsis/Eonara_0.3.0_x64-setup.exe'
$expectedPortable='c2d0d5c1148784a6b746593fbcfa698c2b9ba694e6fdb6c16b2651ca103777bc'
$expectedInstaller='ecf0a188c1a15aa5892a1c83e0855438dda7ced2a5100a8559c7a1fa1701576e'
if((Get-FileHash -LiteralPath $portable).Hash.ToLower() -ne $expectedPortable){throw 'Portable hash mismatch'}
if((Get-FileHash -LiteralPath $installer).Hash.ToLower() -ne $expectedInstaller){throw 'Installer hash mismatch'}
$destinations=@((Join-Path $worktree "artifacts/releases/$slug"),(Join-Path $project "Executables/$slug"),(Join-Path $env:USERPROFILE "Downloads/$slug"))
foreach($destination in $destinations){if(Test-Path -LiteralPath $destination){throw 'Refusing to overwrite an existing RC directory'}}
$manifest=@{sourceCommit='3d833a76ab989f36d087528d49f21b763d029ef5';sourceDirtyAtBuild=$false;portableSha256=$expectedPortable;installerSha256=$expectedInstaller;installerPayloadSha256='a638cb95c8aa744bfabaf070bfa418b0f50d2e06e956d155ecc91db0496fca76';portableBytes=(Get-Item -LiteralPath $portable).Length;installerBytes=(Get-Item -LiteralPath $installer).Length;signatureStatus=(Get-AuthenticodeSignature -LiteralPath $installer).Status.ToString();qualification='RC; 120-minute continuous soak outstanding. Installer lifecycle tested in isolated namespace using actual payload, not existing user-install namespace.'}
foreach($destination in $destinations){
 New-Item -ItemType Directory -Path $destination | Out-Null
 Copy-Item -LiteralPath $portable -Destination (Join-Path $destination "$slug-portable.exe")
 Copy-Item -LiteralPath $installer -Destination (Join-Path $destination "$slug-setup.exe")
 $manifest | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $destination 'PROVENANCE.json') -Encoding utf8
 "$expectedPortable  $slug-portable.exe`n$expectedInstaller  $slug-setup.exe" | Set-Content -LiteralPath (Join-Path $destination 'SHA256SUMS.txt') -Encoding ascii
 if((Get-FileHash -LiteralPath (Join-Path $destination "$slug-portable.exe")).Hash.ToLower() -ne $expectedPortable){throw 'Mirrored portable verification failed'}
 if((Get-FileHash -LiteralPath (Join-Path $destination "$slug-setup.exe")).Hash.ToLower() -ne $expectedInstaller){throw 'Mirrored installer verification failed'}
}
Write-Output 'RC copied to artifact, project Executables, and Downloads directories; all hashes verified.'
