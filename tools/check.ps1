param([switch]$Attached)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $root
try {
  dotnet publish -c Debug -o out\checker
  if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
  $params = @('--check')
  if ($Attached) { $params += '--attached' }
  else {
    $encoder = Get-Command 'ffmpeg.exe' -ErrorAction SilentlyContinue
    if ($encoder) { $ffmpeg = $encoder.Source }
    elseif (Get-Command 'python.exe' -ErrorAction SilentlyContinue) {
      $ffmpeg = python -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())" 2>$null
    }
    if ($ffmpeg) {
      & $ffmpeg -loglevel error -f lavfi -i 'testsrc2=size=1280x720:duration=5:rate=24' -c:v libx264 -preset ultrafast -crf 20 -pix_fmt yuv420p -y out\sample.mp4
      if ($LASTEXITCODE -ne 0) {throw 'Unable to create the video fixture'}
      Set-Content -LiteralPath out\test.html -Value '<!doctype html><body style="background:#403793"><script src="test.js"></script>' -Encoding utf8
      Set-Content -LiteralPath out\test.js -Value 'document.body.style.background="#229b66";' -Encoding utf8
    } else { Write-Warning 'Media tests require FFmpeg or imageio_ffmpeg' }
  }
  $program = Get-ChildItem -LiteralPath out\checker -Filter '*.exe' | Select-Object -First 1
  $p = Start-Process -FilePath $program.FullName -ArgumentList $params -WindowStyle Hidden -WorkingDirectory $root -PassThru
  if (-not $p.WaitForExit(100000)) {throw 'Timed out'}
  $log = Get-Content -LiteralPath out\checks.log -Encoding utf8
  $log
  if ($p.ExitCode -ne 0 -or $log[-1] -notin 'Passed','hidden') {throw 'Check failed'}
}
finally { Pop-Location }
