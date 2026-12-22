param(
    [string]$ConnectionString,
    [switch]$NoBuild
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$project = Join-Path $PSScriptRoot 'BadmiBooking.Api.csproj'
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue) -or -not (dotnet --list-sdks)) {
    throw 'Cần .NET 8 SDK để build. Runtime riêng không đủ.'
}
# Only an explicit argument overrides configuration. Never write User Secrets or erase builds/data.
if ($ConnectionString) { $env:ConnectionStrings__BadmiBook = $ConnectionString }
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:DOTNET_ENVIRONMENT = 'Development'
if (-not $NoBuild) {
    dotnet restore $project
    if ($LASTEXITCODE -ne 0) { throw 'Khôi phục thư viện thất bại.' }
    dotnet build $project --no-restore
    if ($LASTEXITCODE -ne 0) { throw 'Build thất bại.' }
}
Write-Host 'API dùng cấu hình thực tế: biến môi trường > User Secrets (Development) > appsettings.Development.json > appsettings.json.'
Write-Host 'JWT key cần có trong User Secrets hoặc Jwt__SecretKey; không chia sẻ key.'
Write-Host 'Kiểm tra /api/health, /api/health/db và /api/health/ready sau khi API lắng nghe.'
dotnet run --no-build --project $project --launch-profile BadmiBooking.Api
if ($LASTEXITCODE -ne 0) { throw 'Backend dừng với lỗi; xem log phía trên.' }
