$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$environment = Join-Path $project '.build-venv'
$build = Join-Path $project 'build'
$distribution = Join-Path $project 'dist'
New-Item -ItemType Directory -Force $build | Out-Null
if (-not (Test-Path (Join-Path $environment 'Scripts/python.exe'))) {
    py -3 -m venv $environment
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the build environment.' }
}
$python = Join-Path $environment 'Scripts/python.exe'
& $python -m pip install -r (Join-Path $project 'requirements-desktop.txt')
if ($LASTEXITCODE -ne 0) { throw 'Could not install desktop dependencies.' }
& $python -m PyInstaller --noconfirm --clean --onefile --noconsole --name StockroomDesktop `
    --collect-all webview --collect-all pythonnet --collect-all clr_loader --hidden-import clr `
    --icon (Join-Path $project 'assets/stockroom.ico') `
    --add-data "$project/assets/stockroom.ico;assets" `
    --add-data "$project/static;static" --distpath $distribution --workpath $build `
    --specpath $build (Join-Path $project 'desktop.py')
if ($LASTEXITCODE -ne 0) { throw 'Desktop build failed.' }
Write-Host "Desktop application created in $distribution/StockroomDesktop.exe"
