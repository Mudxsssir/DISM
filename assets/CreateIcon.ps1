$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function Get-StockroomColor([string]$hex) {
    return [System.Drawing.ColorTranslator]::FromHtml($hex)
}
function New-StockroomPoints($coordinates) {
    $points = New-Object 'System.Drawing.PointF[]' ($coordinates.Count / 2)
    for ($i = 0; $i -lt $points.Length; $i++) {
        $points[$i] = [System.Drawing.PointF]::new($coordinates[$i * 2], $coordinates[$i * 2 + 1])
    }
    return ,$points
}
function Fill-StockroomPolygon($graphics, $color, $coordinates) {
    $brush = [System.Drawing.SolidBrush]::new((Get-StockroomColor $color))
    try { $graphics.FillPolygon($brush, (New-StockroomPoints $coordinates)) }
    finally { $brush.Dispose() }
}
function New-StockroomFrame([int]$size) {
    $bitmap = [System.Drawing.Bitmap]::new($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.ScaleTransform($size / 256.0, $size / 256.0)
    $shape = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $shape.AddArc(8, 8, 98, 98, 180, 90)
    $shape.AddArc(150, 8, 98, 98, 270, 90)
    $shape.AddArc(150, 150, 98, 98, 0, 90)
    $shape.AddArc(8, 150, 98, 98, 90, 90)
    $shape.CloseFigure()
    $gradient = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
        [System.Drawing.Rectangle]::new(8, 8, 240, 240),
        (Get-StockroomColor '#173c48'), (Get-StockroomColor '#102832'), 45)
    try {
        $graphics.FillPath($gradient, $shape)
        Fill-StockroomPolygon $graphics '#b4f3dc' @(48,91,97,65,146,91,97,119)
        Fill-StockroomPolygon $graphics '#28a993' @(48,91,97,119,97,171,48,144)
        Fill-StockroomPolygon $graphics '#078574' @(97,119,146,91,146,144,97,171)
        Fill-StockroomPolygon $graphics '#71d5b7' @(75,77,85,72,134,98,124,104)
        Fill-StockroomPolygon $graphics '#54c2a4' @(124,104,134,98,134,118,124,124)
        Fill-StockroomPolygon $graphics '#a2ebcf' @(157,151,170,151,170,174,157,174)
        Fill-StockroomPolygon $graphics '#a2ebcf' @(176,135,189,135,189,174,176,174)
        Fill-StockroomPolygon $graphics '#a2ebcf' @(195,113,208,113,208,174,195,174)
        $pen = [System.Drawing.Pen]::new((Get-StockroomColor '#64bca9'), 3)
        try { $graphics.DrawLine($pen, 154, 181, 212, 181) }
        finally { $pen.Dispose() }
        $stream = [System.IO.MemoryStream]::new()
        $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
        return ,$stream.ToArray()
    } finally {
        $gradient.Dispose()
        $shape.Dispose()
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$frames = @()
foreach ($size in $sizes) { $frames += ,(New-StockroomFrame $size) }
$file = [System.IO.File]::Create((Join-Path $PSScriptRoot 'stockroom.ico'))
$writer = [System.IO.BinaryWriter]::new($file)
try {
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]$sizes.Count)
    $offset = 6 + 16 * $sizes.Count
    for ($i = 0; $i -lt $sizes.Count; $i++) {
        $dimension = if ($sizes[$i] -eq 256) { 0 } else { $sizes[$i] }
        $writer.Write([byte]$dimension)
        $writer.Write([byte]$dimension)
        $writer.Write([byte]0)
        $writer.Write([byte]0)
        $writer.Write([uint16]1)
        $writer.Write([uint16]32)
        $writer.Write([uint32]$frames[$i].Length)
        $writer.Write([uint32]$offset)
        $offset += $frames[$i].Length
    }
    foreach ($frame in $frames) { $writer.Write([byte[]]$frame) }
} finally {
    $writer.Dispose()
    $file.Dispose()
}
