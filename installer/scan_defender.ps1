# Windows Defender se EXE scan (v70). Pehle naye virus-signature laata hai, phir file scan.
# Koi khatra mila to fail. Istemal: scan_defender.ps1 path\to\file.exe [-NoFail]
param([Parameter(Mandatory)][string]$File, [switch]$NoFail)
$mp = Join-Path $env:ProgramFiles "Windows Defender\MpCmdRun.exe"
if (-not (Test-Path $mp)) { throw "Defender (MpCmdRun) nahi mila" }
try { Update-MpSignature -ErrorAction Stop; "signature update: ho gaya" } catch { "signature update nahi hua: $_" }
$s = Get-MpComputerStatus
"Defender signature: $($s.AntivirusSignatureVersion) ($($s.AntivirusSignatureLastUpdated))"
$full = (Resolve-Path $File).Path
& $mp -Scan -ScanType 3 -File $full -DisableRemediation | Out-String | Write-Output
$rc = $LASTEXITCODE
if ($rc -eq 0) { "PASS Defender: $File mein koi khatra nahi" }
else {
  "FAIL Defender (exit $rc): $File"
  Get-MpThreatDetection | Where-Object { $_.Resources -match [regex]::Escape((Split-Path $full -Leaf)) } | Format-List | Out-String | Write-Output
  if (-not $NoFail) { exit 1 }
}
exit 0
