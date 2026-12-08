param([switch]$Purge)

$ErrorActionPreference = 'Stop'
$Options = @()
if ($Purge) { $Options += '--purge' }
& py -3 (Join-Path $PSScriptRoot 'positronic-native-portable.py') uninstall @Options
exit $LASTEXITCODE
