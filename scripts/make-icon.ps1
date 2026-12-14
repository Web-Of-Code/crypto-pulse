# Builds assets/icon.ico from crypto-pulse-app.png, trimming the dark background
# around the logo's rounded square so its corners are transparent.
Add-Type -AssemblyName System.Drawing

$root = Split-Path $PSScriptRoot -Parent
$source = [System.Drawing.Image]::FromFile((Join-Path $root 'crypto-pulse-app.png'))
$logoArea = New-Object System.Drawing.Rectangle 58, 58, 1138, 1138
$sizes = 16, 24, 32, 48, 64, 128, 256
$pngs = @()

foreach ($size in $sizes) {
  $bitmap = New-Object System.Drawing.Bitmap $size, $size
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.InterpolationMode = 'HighQualityBicubic'
  $graphics.SmoothingMode = 'AntiAlias'
  $graphics.PixelOffsetMode = 'HighQuality'

  $radius = $size * 0.15
  $diameter = $radius * 2
  $far = $size - $diameter
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc(0, 0, $diameter, $diameter, 180, 90)
  $path.AddArc($far, 0, $diameter, $diameter, 270, 90)
  $path.AddArc($far, $far, $diameter, $diameter, 0, 90)
  $path.AddArc(0, $far, $diameter, $diameter, 90, 90)
  $path.CloseFigure()

  $scaled = New-Object System.Drawing.Bitmap $size, $size
  $scaledGraphics = [System.Drawing.Graphics]::FromImage($scaled)
  $scaledGraphics.InterpolationMode = 'HighQualityBicubic'
  $scaledGraphics.PixelOffsetMode = 'HighQuality'
  $scaledGraphics.DrawImage($source, (New-Object System.Drawing.Rectangle 0, 0, $size, $size), $logoArea, [System.Drawing.GraphicsUnit]::Pixel)

  $brush = New-Object System.Drawing.TextureBrush $scaled
  $graphics.FillPath($brush, $path)

  $stream = New-Object System.IO.MemoryStream
  $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
  $pngs += , $stream.ToArray()

  $brush.Dispose(); $scaledGraphics.Dispose(); $scaled.Dispose()
  $path.Dispose(); $graphics.Dispose(); $bitmap.Dispose(); $stream.Dispose()
}
$source.Dispose()

$output = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter $output
$writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $dimension = if ($sizes[$i] -eq 256) { 0 } else { $sizes[$i] }
  $writer.Write([byte]$dimension); $writer.Write([byte]$dimension)
  $writer.Write([byte]0); $writer.Write([byte]0)
  $writer.Write([uint16]1); $writer.Write([uint16]32)
  $writer.Write([uint32]$pngs[$i].Length); $writer.Write([uint32]$offset)
  $offset += $pngs[$i].Length
}
foreach ($png in $pngs) { $writer.Write([byte[]]$png) }
$writer.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $root 'assets\icon.ico'), $output.ToArray())
$writer.Dispose(); $output.Dispose()
