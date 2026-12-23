#Requires -Version 7.0
param(
    [Parameter(Mandatory)][string]$MakeNSIS,
    [Parameter(Mandatory)][string]$Bootstrapper
)
$ErrorActionPreference='Stop'
$compiler=(Resolve-Path -LiteralPath $MakeNSIS).Path
$bootstrap=(Resolve-Path -LiteralPath $Bootstrapper).Path
$signature=Get-AuthenticodeSignature -LiteralPath $bootstrap
if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '^CN=Microsoft Corporation,' -or
    (Get-Item -LiteralPath $bootstrap).VersionInfo.OriginalFilename -ne 'MicrosoftEdgeUpdateSetup.exe'){
    throw 'Expected the signed Microsoft Evergreen WebView2 bootstrapper.'
}

function Write-QiyuZip([string]$Folder,[string]$Target){
    $stream=[IO.File]::Open($Target,[IO.FileMode]::Create)
    try{
        $zip=[IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create,$true,[Text.Encoding]::UTF8)
        try{
            $base=Split-Path -Parent $Folder
            foreach($file in Get-ChildItem -LiteralPath $Folder -Recurse -File -Force | Sort-Object FullName){
                $relative=[IO.Path]::GetRelativePath($base,$file.FullName).Replace('\','/')
                [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,$relative,[IO.Compression.CompressionLevel]::Optimal)
            }
        }finally{$zip.Dispose()}
    }finally{$stream.Dispose()}
}

Push-Location -LiteralPath (Join-Path $PSScriptRoot '..')
try{
    $root=(Get-Location).Path
    $project=([xml](Get-Content -LiteralPath Qiyu.csproj -Raw)).Project
    $version=$project.PropertyGroup.Version
    $name="QiyuDesktop-$version"
    $dest=Join-Path $root "dist\$version"
    $stage=Join-Path $root ("out\pack-"+[guid]::NewGuid().ToString('N').Substring(0,8))
    $app=Join-Path $stage 'app'
    $lite=Join-Path $stage "$name-win-x64-Lite"
    $source=Join-Path $stage "$name-Source"
    $setup=Join-Path $dest "$name-win-x64-Setup.exe"
    $portable=Join-Path $dest "$name-win-x64-Lite.zip"
    $repo=Join-Path $dest "$name-Source.zip"
    New-Item -Path $app,$lite,$source,$dest -ItemType Directory -Force | Out-Null
    Write-Output "Stage $stage"

    # Keep source distributions independent from all recordings, local state and build products.
    $files=@(
        '.gitignore','LICENSE','README.md','Qiyu.csproj','app.ico',
        'Catalog.cs','DesktopWindow.cs','Diagnostics.cs','DiskTree.cs','DockAlerts.cs','DockPreview.cs',
        'Program.cs','Resources.cs','RunningApps.cs','TrayMenu.cs','WidgetLayout.cs',
        'tools\check.ps1','tools\icon.ps1','tools\package.ps1','tools\welcome.ps1','tools\installer.nsi',
        'tools\使用说明.txt','示例壁纸\极光潮汐.html'
    )
    $files+=@('app.js','choices.js','clock.css','clock.js','controls.css','desk.css','desk.js','disks.js',
        'drag.js','icons.js','index.html','menus.js','motion.css','motion.js','responsive.js','scene.js',
        'shaders.js','style.css','walls.js','widgets.css','widgets.js','worlds.js') | ForEach-Object {"ui\$_"}
    $files+=@('按盘搜索','壁纸库','常用侧栏','尺寸设置','磁盘滚动条','磁盘浏览','底栏','底栏设置','分辨率自适应',
        '关于与许可','轮播间隔','排序','屏幕选择','缩放','新建分类窗口','星环漫游','圆形时钟','桌面菜单','组件管理') | ForEach-Object {"预览\$_.jpg"}
    foreach($file in $files){
        $target=Join-Path $source $file
        [void][IO.Directory]::CreateDirectory((Split-Path -Parent $target))
        Copy-Item -LiteralPath $file -Destination $target
    }
    Write-QiyuZip $source $repo

    dotnet publish Qiyu.csproj -c Release -r win-x64 --no-self-contained -o $lite
    if($LASTEXITCODE -ne 0){throw 'Lite publish failed'}
    dotnet publish Qiyu.csproj -c Release -r win-x64 --self-contained true -o $app
    if($LASTEXITCODE -ne 0){throw 'Self-contained publish failed'}
    $assets=Get-Content -LiteralPath obj\project.assets.json -Raw | ConvertFrom-Json -AsHashtable
    $packages=@($assets.packageFolders.Keys)[0]
    $wvVersion=($project.ItemGroup.PackageReference | Where-Object Include -eq 'Microsoft.Web.WebView2').Version
    $wv=Join-Path $packages "microsoft.web.webview2\$wvVersion"
    $runtime=Get-Content -Raw -LiteralPath 'bin\Release\net10.0-windows\win-x64\栖屿桌面.runtimeconfig.json' | ConvertFrom-Json
    $notices=@("Microsoft.Web.WebView2 $wvVersion",(Get-Content -LiteralPath "$wv\LICENSE.txt" -Raw),(Get-Content -LiteralPath "$wv\NOTICE.txt" -Raw))
    foreach($folder in @($lite,$app)){
        if((Get-Item -LiteralPath "$folder\栖屿桌面.exe").VersionInfo.FileVersion -ne "$version.0"){throw 'Unexpected app version'}
        Copy-Item -LiteralPath LICENSE -Destination "$folder\LICENSE.txt"
        Copy-Item -LiteralPath tools\使用说明.txt,示例壁纸\极光潮汐.html -Destination $folder
    }
    Set-Content -LiteralPath "$lite\第三方许可.txt" -Value ($notices -join "`r`n`r`n") -Encoding utf8BOM
    Write-QiyuZip $lite $portable
    if($runtime.runtimeOptions.includedFrameworks.Count -lt 2){throw 'Expected .NET desktop runtime'}
    foreach($fw in $runtime.runtimeOptions.includedFrameworks){
        $folder=Join-Path $packages ($fw.name.ToLowerInvariant()+'.runtime.win-x64\'+$fw.version)
        $notices+="$($fw.name) $($fw.version)"
        $licenseFiles=Get-ChildItem -LiteralPath $folder -File | Where-Object Name -Match '^(LICENSE(\.TXT)?|THIRD-PARTY-NOTICES\.TXT)$'
        if(!$licenseFiles){throw "Missing license in $folder"}
        foreach($file in $licenseFiles){$notices+=Get-Content -LiteralPath $file.FullName -Raw}
    }
    $nsisRoot=Split-Path -Parent $compiler
    if((Split-Path -Leaf $nsisRoot) -eq 'Bin'){$nsisRoot=Split-Path -Parent $nsisRoot}
    $notices+=@('NSIS',(Get-Content -LiteralPath "$nsisRoot\COPYING" -Raw))
    Set-Content -LiteralPath "$app\第三方许可.txt" -Value ($notices -join "`r`n`r`n") -Encoding utf8BOM
    $license=(Get-Content -LiteralPath LICENSE -Raw) -replace '\r?\n', "`r`n"
    Set-Content -LiteralPath "$stage\license-utf16.txt" -Value $license -Encoding unicode
    Copy-Item -LiteralPath $bootstrap -Destination "$stage\MicrosoftEdgeWebview2Setup.exe"
    & "$PSScriptRoot\welcome.ps1" -Destination "$stage\welcome.bmp"
    $size=[math]::Ceiling((Get-ChildItem -LiteralPath $app -File | Measure-Object -Property Length -Sum).Sum/1KB)+180
    & $compiler /INPUTCHARSET UTF8 /V2 "/DVERSION=$version" "/DSTAGE=$stage" "/DTARGET=$setup" "/DSIZEKB=$size" "$PSScriptRoot\installer.nsi"
    if($LASTEXITCODE -ne 0){throw 'NSIS build failed'}
    $hashes=foreach($path in @($setup,$portable,$repo)){
        $digest=(Get-FileHash -Algorithm SHA256 -LiteralPath $path).Hash.ToLowerInvariant()
        "$digest  $(Split-Path -Leaf $path)"
    }
    Set-Content -LiteralPath "$dest\SHA256SUMS.txt" -Value $hashes -Encoding ascii
    Get-ChildItem -LiteralPath $dest -File | Select-Object Name,Length
}finally{Pop-Location}
