param([Parameter(Mandatory=$true)][string]$PgBin, [int]$Port = 55433)
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$resultsRoot = Join-Path $repoRoot ('output/qa03/regression-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force $resultsRoot | Out-Null
$dbName = 'metro_test_qa03_regression_' + [Guid]::NewGuid().ToString('N')
& (Join-Path $PgBin 'createdb.exe') -h 127.0.0.1 -p $Port -U metro_qa --encoding=UTF8 $dbName
if ($LASTEXITCODE -ne 0) { throw 'Cannot create fresh test DB' }
foreach ($script in @('infra/database/deploy.sql', 'infra/database/scripts/09_verify.sql')) {
    # Windows PowerShell treats native NOTICE output on stderr as an error record.
    $ErrorActionPreference = 'Continue'
    & (Join-Path $PgBin 'psql.exe') -h 127.0.0.1 -p $Port -U metro_qa -d $dbName -v ON_ERROR_STOP=1 -f (Join-Path $repoRoot $script) > (Join-Path $resultsRoot ([IO.Path]::GetFileName($script) + '.log')) 2>&1
    $ErrorActionPreference = 'Stop'
    if ($LASTEXITCODE -ne 0) { throw "SQL failed: $script" }
}
$env:METRO_TEST_POSTGRES_DATABASE = $dbName
$env:METRO_TEST_POSTGRES_CONNECTION_STRING = "Host=127.0.0.1;Port=$Port;Database=$dbName;Username=metro_qa"
$env:METRO_TEST_POSTGRES_REQUIRED = '1'
& (Join-Path $repoRoot 'backend/tests/Run-PostgresTests.ps1') -NoBuild -NoRestore -ResultsDirectory $resultsRoot -HangTimeout '90s' -VerboseConsole
