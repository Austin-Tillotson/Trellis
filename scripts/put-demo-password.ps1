# Generates the shared demo-user password and stores it as an SSM SecureString parameter,
# /trellis/prod/demo-password by default. Run once before the first deploy of step 1.9.
#
#   powershell -ExecutionPolicy Bypass -File scripts/put-demo-password.ps1
#
# Nobody ever needs to know the password: the seed sets it on the Cognito demo users and the
# demo-auth Lambda signs in with it, both reading it from SSM. So it's generated here and never
# shown. Running this again replaces it; run the "Reseed demo data" workflow afterwards so the
# Cognito users get the new one.
#
# The password goes to the AWS CLI through a temporary file in your own temp folder, never as a
# command-line argument, where other processes could read it while the command runs. The file is
# deleted as soon as the CLI has read it, even if the call fails.
param(
  [string]$Name = '/trellis/prod/demo-password',
  [string]$AwsProfile = 'trellis',
  [string]$Region = 'us-east-1',
  [int]$Length = 40
)
$ErrorActionPreference = 'Stop'

# Cognito's password policy wants upper case, lower case, a digit and a symbol. Symbols are limited
# to ones with no special meaning in shells or JSON (no quotes, spaces or backticks), so the value
# is easy to handle if anyone ever has to.
$classes = @('ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!#%*+,-.:=@^_~')

$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()

# A uniformly random index below $Count (< 256), from the cryptographic generator. Works in Windows
# PowerShell 5.1 too, which lacks RandomNumberGenerator.GetInt32. Bytes that would bias the result
# towards low indexes are thrown away.
function Get-RandomIndex([int]$Count) {
  $limit = 256 - (256 % $Count)
  $byte = [byte[]]::new(1)
  do { $rng.GetBytes($byte) } until ($byte[0] -lt $limit)
  return $byte[0] % $Count
}

function New-DemoPassword([int]$Length) {
  $all = -join $classes
  do {
    $password = -join (1..$Length | ForEach-Object { $all[(Get-RandomIndex $all.Length)] })
    $hasEveryClass = @($classes | Where-Object { $password.IndexOfAny($_.ToCharArray()) -ge 0 }).Count -eq $classes.Count
  } until ($hasEveryClass)
  return $password
}

# The temp folder is inside your user profile, which only you (and administrators) can read.
$valueFile = Join-Path ([System.IO.Path]::GetTempPath()) ([System.IO.Path]::GetRandomFileName())
try {
  # No trailing newline and no byte-order mark: the CLI stores the file's exact contents.
  [System.IO.File]::WriteAllText($valueFile, (New-DemoPassword $Length), [System.Text.UTF8Encoding]::new($false))
  aws ssm put-parameter --name $Name --type SecureString --value "file://$valueFile" --overwrite `
    --profile $AwsProfile --region $Region | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Storing $Name failed (see the AWS error above)." }
} finally {
  Remove-Item -LiteralPath $valueFile -Force -ErrorAction SilentlyContinue
}

Write-Host "Stored a new random password in $Name (not shown)."
