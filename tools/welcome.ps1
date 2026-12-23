# Create the installer sidebar at twice the wizard's native resolution.
param([Parameter(Mandatory)][string]$Destination)
Add-Type -AssemblyName System.Drawing
$bitmap=[Drawing.Bitmap]::new(328,628,[Drawing.Imaging.PixelFormat]::Format24bppRgb)
$canvas=[Drawing.Graphics]::FromImage($bitmap)
$canvas.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
function Set-SkyGradient([int]$y,[int]$height,[string]$top,[string]$bottom){
    $box=[Drawing.Rectangle]::new(0,$y,328,$height)
    $fill=[Drawing.Drawing2D.LinearGradientBrush]::new($box,[Drawing.ColorTranslator]::FromHtml($top),[Drawing.ColorTranslator]::FromHtml($bottom),90.0)
    $fill.WrapMode=[Drawing.Drawing2D.WrapMode]::TileFlipXY
    $canvas.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::None
    $canvas.FillRectangle($fill,$box)
    $canvas.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $fill.Dispose()
}
function Add-IslandSilhouette([string]$color,[int[]]$points){
    $shape=for($i=0;$i -lt $points.Count;$i+=2){[Drawing.Point]::new($points[$i],$points[$i+1])}
    $brush=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($color))
    $canvas.FillPolygon($brush,[Drawing.Point[]]$shape)
    $brush.Dispose()
}
Set-SkyGradient 0 245 '#1B416D' '#80BADC'
Set-SkyGradient 245 150 '#80BADC' '#FFD4A4'
$icon=[Drawing.Icon]::new((Join-Path $PSScriptRoot '..\app.ico'),128,128)
$canvas.DrawIcon($icon,[Drawing.Rectangle]::new(112,81,104,104))
$canvas.FillEllipse([Drawing.Brushes]::Cornsilk,195,302,56,56)
Add-IslandSilhouette '#8895B6' @(0,302,32,312,88,288,135,353,155,336,217,371,299,315,328,328,328,395,0,395)
Add-IslandSilhouette '#4B6B93' @(0,318,54,366,86,358,149,379,227,376,310,340,328,343,328,396,0,396)
Set-SkyGradient 393 236 '#A9D6DE' '#204D75'
$pen=[Drawing.Pen]::new([Drawing.Color]::FromArgb(125,255,238,194),2)
for($i=0;$i -lt 16;$i++){
    $width=20+$i*2+13*[Math]::Sin($i*4)
    $x=220-$width/2+7*[Math]::Sin($i*3)
    $canvas.DrawLine($pen,[float]$x,397+$i*5,[float]($x+$width),397+$i*5)
}
Add-IslandSilhouette '#274E78' @(0,364,48,382,114,399,169,419,35,422,0,429)
Add-IslandSilhouette '#183B5D' @(328,423,298,450,229,486,181,496,254,506,328,506)
Add-IslandSilhouette '#0E2E4F' @(0,444,31,474,66,492,153,542,262,560,328,540,328,628,0,628)
$bitmap.Save($Destination,[Drawing.Imaging.ImageFormat]::Bmp)
$pen.Dispose();$icon.Dispose();$canvas.Dispose();$bitmap.Dispose()
