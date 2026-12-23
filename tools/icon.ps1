# Generate the application's multi-size Win32 icon from vector geometry.
Add-Type -AssemblyName System.Drawing
$dest = [IO.File]::Create((Join-Path $PSScriptRoot '..\app.ico'))
$writer = [IO.BinaryWriter]::new($dest)
$sizes = @(16,24,32,48,64,128,256)
$writer.Write([uint16]0)
$writer.Write([uint16]1)
$writer.Write([uint16]$sizes.Count)
$pos = 6 + 16*$sizes.Count
foreach($size in $sizes) {
  $b = [Drawing.Bitmap]::new($size,$size)
  $g = [Drawing.Graphics]::FromImage($b)
  $g.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.ScaleTransform($size/256.0,$size/256.0)
  $p = [Drawing.Drawing2D.GraphicsPath]::new()
  $p.AddArc(5,5,116,116,180,90)
  $p.AddArc(135,5,116,116,270,90)
  $p.AddArc(135,135,116,116,0,90)
  $p.AddArc(5,135,116,116,90,90)
  $p.CloseFigure()
  $grad = [Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Point]::new(70,8),[Drawing.Point]::new(158,246),[Drawing.Color]::FromArgb(120,202,246),[Drawing.Color]::FromArgb(39,66,150))
  $grad.WrapMode=[Drawing.Drawing2D.WrapMode]::TileFlipXY
  $g.FillPath($grad,$p)
  $sun = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,222,164))
  $g.FillEllipse($sun,146,50,48,48)
  $p.Reset()
  $p.AddBezier(30,171,66,146,80,81,108,81)
  $p.AddBezier(108,81,124,81,139,119,152,130)
  $p.AddBezier(152,130,139,140,130,153,121,166)
  $p.AddBezier(121,166,96,199,50,188,30,171)
  $g.FillPath([Drawing.Brushes]::White,$p)
  $p.Reset()
  $p.AddBezier(99,200,143,185,152,126,177,126)
  $p.AddBezier(177,126,196,126,208,160,229,178)
  $p.AddBezier(229,178,183,169,149,213,99,200)
  $g.FillPath([Drawing.Brushes]::White,$p)
  $buf = [IO.MemoryStream]::new()
  $b.Save($buf,[Drawing.Imaging.ImageFormat]::Png)
  $writer.Write([byte]($size%256))
  $writer.Write([byte]($size%256))
  $writer.Write([uint16]0)
  $writer.Write([uint16]1)
  $writer.Write([uint16]32)
  $writer.Write([int]$buf.Length)
  $writer.Write([int]$pos)
  $here = $dest.Position
  $dest.Position = $pos
  $writer.Write($buf.ToArray())
  $pos = $dest.Position
  $dest.Position = $here
  $buf.Dispose()
  $g.Dispose()
  $p.Dispose()
  $grad.Dispose()
  $sun.Dispose()
  $b.Dispose()
}
$writer.Dispose()
