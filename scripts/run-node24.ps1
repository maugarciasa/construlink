$node24Bin = "C:\Users\Mau\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin"
if (Test-Path "$node24Bin\node.exe") {
    $env:PATH = "$node24Bin;$env:PATH"
}
& node -v
if ($args.Count -gt 0) {
    Invoke-Expression ($args -join ' ')
}
