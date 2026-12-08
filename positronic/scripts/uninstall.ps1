param([switch]$Purge)

$ErrorActionPreference = 'Stop'
if (-not (Get-Command py.exe -ErrorAction SilentlyContinue)) {
    [Console]::Error.WriteLine('[Uninstall] [Preflight] ERROR Python 3.11 or newer and the Python launcher are required. Install them and rerun this script.')
    exit 127
}
$Options = @()
if ($Purge) { $Options += '--purge' }
& py -3 (Join-Path $PSScriptRoot 'positronic-native-portable.py') uninstall @Options
exit $LASTEXITCODE
