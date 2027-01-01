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
& $python -m pip install 'pyinstaller==6.22.3'
if ($LASTEXITCODE -ne 0) { throw 'Could not install PyInstaller.' }
& $python -m PyInstaller --noconfirm --clean --onefile --noconsole --name Stockroom `
    --add-data "$project/static;static" --distpath $distribution --workpath $build `
    --specpath $build (Join-Path $project 'app.py')
if ($LASTEXITCODE -ne 0) { throw 'Desktop build failed.' }
Write-Host "Desktop application created in $distribution"
