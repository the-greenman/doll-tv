param([string]$Drive, [string]$Port)
# Copy badge/ onto a TiLDA Mk3, make sure it is really saved to the badge's flash,
# check every file, then reset the badge so it boots into Doll TV.
#
# With one badge plugged in, its drive and serial port are found automatically.
# With several, plug them in one at a time or pass -Drive and -Port.
#
# Both Windows and the badge cache writes to the drive. If the badge is reset before
# both caches are written out, files end up truncated or full of junk. So we flush
# Windows, wait, ask the badge to pyb.sync(), and only then reset.
$ErrorActionPreference = "Stop"
$src = Join-Path $PSScriptRoot "badge"
if (-not $Port) {
    $ports = @(Get-CimInstance Win32_SerialPort | Where-Object { $_.PNPDeviceID -match 'VID_F055&PID_9800' })
    if ($ports.Count -ne 1) { throw "Found $($ports.Count) badge serial ports; plug in exactly one badge or pass -Port" }
    $Port = $ports[0].DeviceID
}
if (-not $Drive) {
    $vols = @(Get-Volume | Where-Object { $_.FileSystemLabel -eq 'PYBFLASH' -and $_.DriveLetter })
    if ($vols.Count -ne 1) { throw "Found $($vols.Count) badge drives; plug in exactly one badge or pass -Drive" }
    $Drive = "$($vols[0].DriveLetter):"
}
if (-not (Test-Path "$Drive\boot.py")) { throw "No badge found at $Drive" }
Write-Host "Badge: drive $Drive, port $Port"

function Open-Badge {
    $p = New-Object System.IO.Ports.SerialPort $Port, 115200
    $p.DtrEnable = $true; $p.ReadTimeout = 3000; $p.Open()
    $p.Write([char]3); Start-Sleep -m 300; $p.Write([char]3); Start-Sleep -m 300
    $null = $p.ReadExisting()
    return $p
}
function Invoke-Badge($p, $line, $waitMs = 1500) {
    $p.Write("$line`r"); Start-Sleep -m $waitMs
    return $p.ReadExisting()
}

Copy-Item -Path "$src\*" -Destination "$Drive\" -Recurse -Force
Write-VolumeCache -DriveLetter $Drive.TrimEnd(':')
Start-Sleep -s 3
$p = Open-Badge
Write-Host "Copied to $Drive"

$null = Invoke-Badge $p "pyb.sync()"
Start-Sleep -s 1
$p.Write("pyb.hard_reset()`r"); Start-Sleep -m 300
try { $p.Close() } catch {}
Write-Host "Badge reset"
Start-Sleep -s 6

# After the reset the badge reads its flash fresh: verify each file by SHA-256.
# Hash in small pieces: the badge has little RAM, and reading whole files can fail.
$files = Get-ChildItem $src -Recurse -File | ForEach-Object { $_.FullName.Substring($src.Length + 1).Replace('\', '/') }
$list = ($files | ForEach-Object { "'$_'" }) -join ','
$script = "import uhashlib, ubinascii, gc`rfor n in [$list]:`r    gc.collect(); h = uhashlib.sha256(); f = open(n, 'rb')`r    while True:`r        d = f.read(512)`r        if not d: break`r        h.update(d)`r    f.close(); print('H', n, ubinascii.hexlify(h.digest()).decode())`rprint('DONE')`r"
$p = Open-Badge
$p.Write([char]5); Start-Sleep -m 200
for ($i = 0; $i -lt $script.Length; $i += 64) { $p.Write($script.Substring($i, [Math]::Min(64, $script.Length - $i))); Start-Sleep -m 15 }
$p.Write([char]4)
$out = ""; $t = 0
while ($out -notmatch "DONE\r?\n" -and $out -notmatch "Error" -and $t -lt 60) { Start-Sleep -m 500; $out += $p.ReadExisting(); $t++ }
try { $p.Close() } catch {}
$got = @{}; foreach ($m in [regex]::Matches($out, 'H (\S+) ([0-9a-f]{64})')) { $got[$m.Groups[1].Value] = $m.Groups[2].Value }
$bad = 0
Get-ChildItem $src -Recurse -File | ForEach-Object {
    $rel = $_.FullName.Substring($src.Length + 1).Replace('\', '/')
    $want = (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower()
    if ($got[$rel] -eq $want) { Write-Host "ok $rel" } else { Write-Host "MISMATCH $rel"; $bad++ }
}
if ($bad) { throw "$bad file(s) did not verify; run deploy again" }

# Reset once more so the badge boots into the TV
$p = Open-Badge
$p.Write("import pyb; pyb.hard_reset()`r"); Start-Sleep -m 300
try { $p.Close() } catch {}
Write-Host "Done: badge is booting into Doll TV"
