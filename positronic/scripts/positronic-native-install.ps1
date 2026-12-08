param(
    [Parameter(Mandatory = $true)][string]$Version,
    [Parameter(Mandatory = $true)][string]$Commit,
    [Parameter(Mandatory = $true)][string]$ArchiveSha256,
    [Parameter(Mandatory = $true)][string]$InventorySha256,
    [int]$Port = 4096,
    [switch]$Login,
    [switch]$DeferStart
)

$ErrorActionPreference = 'Stop'
if (-not (Get-Command py.exe -ErrorAction SilentlyContinue)) {
    [Console]::Error.WriteLine('[Install] [Preflight] ERROR Python 3.11 or newer and the Python launcher are required. Install them and rerun this script.')
    exit 127
}
$Options = @()
if ($Login) { $Options += '--login' }
if ($DeferStart) { $Options += '--defer-start' }
& py -3 (Join-Path $PSScriptRoot 'positronic-native-portable.py') install --release $PSScriptRoot --version $Version --commit $Commit --archive-sha256 $ArchiveSha256 --inventory-sha256 $InventorySha256 --port $Port @Options
exit $LASTEXITCODE
