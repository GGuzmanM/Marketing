param($out)
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
Get-ChildItem "$out\*.svg" | ForEach-Object {
  $svg = Get-Content $_.FullName -Raw -Encoding UTF8
  if ($svg -match 'width="([\d.]+)" height="([\d.]+)"') { $W=[int][math]::Ceiling([double]$matches[1]); $H=[int][math]::Ceiling([double]$matches[2]) }
  $png = $_.FullName -replace '\.svg$','.png'
  $html = $_.FullName -replace '\.svg$','.html'
  [IO.File]::WriteAllText($html, "<!doctype html><html><head><meta charset='utf-8'></head><body style='margin:0;background:#fff'>$svg</body></html>", (New-Object Text.UTF8Encoding $false))
  if (Test-Path $png) { Remove-Item $png }
  & $edge --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=3 "--window-size=$W,$H" "--screenshot=$png" "file:///$($html -replace '\\','/')" 2>$null | Out-Null
  "$($_.Name) $W x $H -> $(Test-Path $png)"
}
