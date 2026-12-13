# Naina_Setup.exe banane ka ek hi tareeka (v70) — build.yml aur jaanch dono yahi chalate hain.
# Antivirus "false positive" kam karne ke liye:
#   1) PyInstaller ka bootloader yahin source se banta hai (bana-banaya bootloader hazaaron
#      programs mein hota hai, isliye antivirus use jaldi shak karte hain).
#   2) UPX se file nahi dabate (--noupx) — dabi hui EXE antivirus ko sandigdh lagti hai.
#   3) Alag venv, taaki Reporter wale PyInstaller par asar na pade.
# -Stock: purane tareeke (bana-banaya bootloader) se, sirf jaanch mein tulna ke liye.
param([switch]$Stock, [string]$Name = "Naina_Setup")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$venv = if ($Stock) { ".venv-stock" } else { ".venv-setup" }
python -m venv $venv
$py = Join-Path $venv "Scripts\python.exe"
& $py -m pip install --upgrade pip
if ($LASTEXITCODE -ne 0) { throw "pip upgrade fail" }
if ($Stock) {
  & $py -m pip install "pyinstaller>=6.0,<7"
} else {
  $env:PYINSTALLER_COMPILE_BOOTLOADER = "1"
  & $py -m pip install --no-binary pyinstaller "pyinstaller>=6.0,<7"
}
if ($LASTEXITCODE -ne 0) { throw "PyInstaller install fail" }
& $py -m PyInstaller --noconfirm --clean --onefile --noconsole --noupx --name $Name --icon naina.ico --version-file version.txt --add-data "naina.ico;." naina_setup.py
if ($LASTEXITCODE -ne 0) { throw "EXE build fail" }
Get-Item "dist\$Name.exe" | Select-Object Name, Length
