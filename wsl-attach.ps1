param([switch]$Detach)
# Hand the TiLDA badge's USB connection to WSL (it appears there as /dev/ttyACM0),
# or give it back to Windows with -Detach.
#
# While attached, the badge's COM port and drive disappear from Windows, so
# deploy.ps1 won't work; detach first. The WSL kernel has no USB storage driver,
# so only the serial REPL is available inside WSL.
#
# Keeps re-attaching after each badge reset until you press Ctrl+C.
# The first time on each USB port, Windows asks for admin rights to share it.
$ErrorActionPreference = "Stop"
$u = "C:\Program Files\usbipd-win\usbipd.exe"
if (-not (Test-Path $u)) { throw "usbipd-win is not installed: winget install dorssel.usbipd-win" }

$line = & $u list | Select-String "f055:9800" | Select-Object -First 1
if (-not $line) { throw "No badge (f055:9800) found. Is it plugged in?" }
$busid = ($line.ToString().Trim() -split '\s+')[0]
Write-Host "Badge on bus $busid"

if ($Detach) {
    & $u detach --busid $busid
    Write-Host "Badge returned to Windows"
    return
}
if ($line -match "Not shared") {
    Write-Host "Sharing bus $busid (needs admin, approve the prompt)"
    $p = Start-Process -FilePath $u -ArgumentList "bind", "--busid", $busid -Verb RunAs -Wait -PassThru
    if ($p.ExitCode) { throw "usbipd bind failed ($($p.ExitCode))" }
}
& $u attach --wsl --busid $busid --auto-attach
