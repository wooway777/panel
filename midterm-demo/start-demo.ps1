$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$runtimeNode = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
$pathNode = Get-Command node -ErrorAction SilentlyContinue

if ($pathNode) {
  $node = $pathNode.Source
} elseif (Test-Path -LiteralPath $runtimeNode) {
  $node = $runtimeNode
} else {
  throw "Node.js was not found. Install Node.js or run this from Codex with the bundled runtime."
}

if (-not $env:PORT) {
  $env:PORT = "8787"
}

Push-Location $root
try {
  & $node server.js
} finally {
  Pop-Location
}
