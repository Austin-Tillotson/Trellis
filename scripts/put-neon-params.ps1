# Stores the two Neon connection strings as SSM Parameter Store SecureString parameters.
# Run once after creating the Neon project, and again if you ever reset the Neon password.
#
#   powershell -ExecutionPolicy Bypass -File scripts/put-neon-params.ps1
#
# The values are typed at hidden prompts, so they never appear on screen, in this file, or in
# your PowerShell history. Existing parameters are overwritten.
param(
  [string]$AwsProfile = 'trellis',
  [string]$Region = 'us-east-1'
)
$ErrorActionPreference = 'Stop'

function Read-ConnectionString([string]$Prompt, [bool]$Pooled) {
  $secure = Read-Host -Prompt $Prompt -AsSecureString
  $plain = [System.Net.NetworkCredential]::new('', $secure).Password.Trim()
  if ($plain -notmatch '^postgres(ql)?://') {
    throw "That doesn't look like a postgres:// connection string. Nothing was stored."
  }
  $hasPooler = $plain -match '-pooler\.'
  if ($Pooled -and -not $hasPooler) {
    throw "The pooled string's host should contain '-pooler'. Turn on 'Connection pooling' in Neon's Connect dialog."
  }
  if (-not $Pooled -and $hasPooler) {
    throw "The direct string's host should NOT contain '-pooler'. Turn off 'Connection pooling' in Neon's Connect dialog."
  }
  return (ConvertTo-NodePostgresUrl $plain)
}

# Neon's strings are written for libpq (psql). The app uses node-postgres (pg), which:
# - treats sslmode=require as verify-full (full certificate check) and logs a security warning
#   about it on every cold start, so we ask for verify-full explicitly: same behaviour, no warning;
# - ignores channel_binding, a libpq-only option, so it's dropped to avoid confusion.
function ConvertTo-NodePostgresUrl([string]$Url) {
  $base, $query = $Url -split '\?', 2
  $options = @($query -split '&' | Where-Object { $_ -and $_ -notmatch '^(sslmode|channel_binding)=' })
  return "${base}?" + (@('sslmode=verify-full') + $options -join '&')
}

$parameters = @(
  @{ Name = '/trellis/prod/database-url'; Pooled = $true; Prompt = 'Neon POOLED connection string (host contains -pooler)' },
  @{ Name = '/trellis/prod/database-url-direct'; Pooled = $false; Prompt = 'Neon DIRECT connection string (no -pooler)' }
)

foreach ($parameter in $parameters) {
  $value = Read-ConnectionString $parameter.Prompt $parameter.Pooled
  aws ssm put-parameter --name $parameter.Name --type SecureString --value $value --overwrite `
    --profile $AwsProfile --region $Region | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Storing $($parameter.Name) failed (see the AWS error above)." }
  Write-Host "Stored $($parameter.Name)"
}

Write-Host 'Done. Check with: aws ssm describe-parameters --profile trellis --parameter-filters Key=Name,Option=BeginsWith,Values=/trellis/'
