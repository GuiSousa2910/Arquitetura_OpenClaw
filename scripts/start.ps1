# Run on Windows. Keeps the Ubuntu distribution alive (WSL stops it when idle) and opens the panel.
$keepAlive = Get-CimInstance Win32_Process -Filter "Name='wsl.exe'" |
    Where-Object { $_.CommandLine -match 'sleep infinity' }
if (-not $keepAlive) {
    Start-Process wsl.exe -ArgumentList '-d', 'Ubuntu', '--', 'sleep', 'infinity' -WindowStyle Hidden
}
wsl.exe -d Ubuntu -- systemctl --user start openclaw-gateway.service openclaw-maestro.service
Start-Sleep -Seconds 8
Start-Process 'http://127.0.0.1:5180'
