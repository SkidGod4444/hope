# Opens the packaged app the way a tester does. Made-up values only: nobody can sign in here.
param([string]$App)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$data = Join-Path $env:APPDATA 'Hope'
$log = Join-Path $data 'logs\main.log'
$start = Join-Path $App 'Start Hope (test).cmd'
$script:failed = 0
New-Item -ItemType Directory -Force pictures | Out-Null
function Ok($cond, $what) { if ($cond) { Write-Host "PASS $what" } else { Write-Host "FAIL $what"; $script:failed++ } }
function Running($name) { @(Get-Process $name -ErrorAction SilentlyContinue).Count -gt 0 }
function Fresh {
  Get-Process Hope, hope-core, codemax -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep 2
  if (Test-Path $data) { Remove-Item -Recurse -Force $data }
}
function Said($text, $seconds) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) {
    if ((Test-Path $log) -and (Select-String -Path $log -SimpleMatch $text -Quiet)) { return $true }
    Start-Sleep -Milliseconds 500
  }
  return $false
}
function Picture($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($i)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $i.Save((Join-Path (Get-Location) "pictures\$name.png"))
}

# 1. The start file as it comes: it says what's missing and starts nothing.
Fresh
$said = ('' | cmd /c "`"$start`"" 2>&1 | Out-String)
Start-Sleep 3
Ok ($said -match 'paste the two test values first') 'left blank, the start file says what is missing'
Ok (-not (Running 'Hope')) 'and Hope does not start'

# 2. The two values pasted in, as a tester does.
$key = 'pk_test_' + [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes('made-up-slug-12.clerk.accounts.dev$'))
$filled = Join-Path $App 'filled.cmd'
(Get-Content $start) -replace '^set "HOPE_CLERK_PUBLISHABLE_KEY="$', "set `"HOPE_CLERK_PUBLISHABLE_KEY=$key`"" -replace '^set "HOPE_SERVER_URL="$', 'set "HOPE_SERVER_URL=https://hope-server.example"' | Set-Content -Encoding ascii $filled
Fresh
Start-Process cmd -ArgumentList '/c', "`"`"$filled`"`""
Ok (Said 'sign-in: on (made-up-slug-12.clerk.accounts.dev, email code + Google)' 60) 'the packaged app takes the sign-in key from the start file'
Ok (Said 'hope-server: on (hope-server.example)' 5) 'and the server address'
Ok (Said 'sign-in: window opened (packaged)' 60) 'and opens the sign-in window first'
Start-Sleep 6
$titles = @(Get-Process Hope -ErrorAction SilentlyContinue | ForEach-Object MainWindowTitle | Where-Object { $_ })
Ok ($titles -contains 'Hope account') "the window on the screen is the sign-in ($($titles -join ', '))"
Ok (-not (Running 'hope-core')) 'nothing else of Hope runs before someone signs in'
Picture 'sign-in'
Write-Host '--- its log'; Get-Content $log | Select-Object -First 25
Remove-Item $filled

# 3. Hope.exe by itself: no values anywhere in the build, so no sign-in.
Fresh
Start-Process (Join-Path $App 'Hope.exe')
$end = (Get-Date).AddSeconds(60)
while ((Get-Date) -lt $end -and -not (Running 'hope-core')) { Start-Sleep -Milliseconds 500 }
Start-Sleep 6
Ok (Running 'hope-core') 'started by itself, Hope runs'
Ok (-not (Select-String -Path $log -SimpleMatch 'sign-in: on' -Quiet)) 'with no sign-in: the build carries no key'
Picture 'by-itself'
Fresh
if ($script:failed) { Write-Host "$($script:failed) failed"; exit 1 }
Write-Host 'ALL PASS'
exit 0 # not the blank start file's own 1, which GitHub would read as this step's
