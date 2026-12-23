; Build with tools/package.ps1. No elevation, startup entry or global settings.
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 32
!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!include "FileFunc.nsh"
!define APP "栖屿桌面"
!define AUTHOR "机智V博士"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\QiyuDesktop"
!define EDGEKEY "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
Name "${APP} ${VERSION}"
OutFile "${TARGET}"
InstallDir "$LOCALAPPDATA\Programs\QiyuDesktop"
BrandingText "${APP}   /   ${VERSION}   ·   ${AUTHOR}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=2052 "ProductName" "${APP}"
VIAddVersionKey /LANG=2052 "FileDescription" "${APP} 安装程序"
VIAddVersionKey /LANG=2052 "CompanyName" "${AUTHOR}"
VIAddVersionKey /LANG=2052 "LegalCopyright" "© 2026 ${AUTHOR}"
VIAddVersionKey /LANG=2052 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=2052 "FileVersion" "${VERSION}.0"
!define MUI_ICON "..\app.ico"
!define MUI_UNICON "..\app.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${STAGE}\welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${STAGE}\welcome.bmp"
!define MUI_WELCOMEPAGE_TITLE "欢迎安装栖屿桌面"
!define MUI_WELCOMEPAGE_TEXT "把常用应用、文件、时钟和日历放回顺手的位置。$\r$\n$\r$\n此版本安装到当前用户的个人目录，保留已有布局，不添加开机启动项。$\r$\n$\r$\n已包含 .NET 运行环境。若电脑缺少 Microsoft WebView2，安装程序会询问是否联网补装。$\r$\n$\r$\n作者　机智V博士"
!insertmacro MUI_PAGE_WELCOME
!define MUI_LICENSEPAGE_CHECKBOX
!define MUI_LICENSEPAGE_CHECKBOX_TEXT "我已阅读并同意许可协议，知悉商用须事先取得书面授权并署名。"
!define MUI_PAGE_HEADER_TEXT "软件使用许可"
!define MUI_PAGE_HEADER_SUBTEXT "非商用免费。商用请提前联系机智V博士，手机 13168875316。"
!insertmacro MUI_PAGE_LICENSE "${STAGE}\license-utf16.txt"
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "栖屿桌面已安装"
!define MUI_FINISHPAGE_TEXT "从开始菜单打开栖屿桌面。右击任务栏托盘中的山形图标，即可隐藏或退出。$\r$\n$\r$\n点击桌面左上角的栖屿标志，选择「关于与许可」可查看完整协议和作者联系方式。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP}.exe"
!define MUI_FINISHPAGE_RUN_TEXT "启动栖屿桌面"
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "将卸载栖屿桌面和开始菜单快捷方式。个人文件、壁纸原件及已保存的桌面布局将保留。"
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
  SetShellVarContext current
  ${IfNot} ${IsNativeAMD64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP|MB_OK "请在 Windows 10 或 11 的 x64 电脑上安装。" /SD IDOK
    SetErrorLevel 1633
    Abort
  ${EndIf}
  IfSilent 0 accepted
    ${GetParameters} $0
    ClearErrors
    ${GetOptions} $0 "/ACCEPTLICENSE" $1
    IfErrors 0 accepted
    SetErrorLevel 1602
    Abort
  accepted:
FunctionEnd

; Both supported registry views for the Evergreen runtime use the 32-bit view here.
Function CheckRuntime
  SetRegView 32
  ReadRegStr $0 HKLM "${EDGEKEY}" "pv"
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    ReadRegStr $0 HKCU "${EDGEKEY}" "pv"
  ${EndIf}
FunctionEnd

Function EnsureRuntime
  Call CheckRuntime
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    MessageBox MB_YESNO|MB_ICONQUESTION "栖屿桌面需要 Microsoft Edge WebView2。是否使用微软安装程序联网下载并安装该组件？" /SD IDNO IDYES getRuntime
    SetErrorLevel 1602
    Abort
    getRuntime:
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    File "${STAGE}\MicrosoftEdgeWebview2Setup.exe"
    ExecWait '"$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe" /silent /install' $1
    Call CheckRuntime
    ${If} $0 == ""
    ${OrIf} $0 == "0.0.0.0"
      MessageBox MB_ICONSTOP|MB_OK "未能安装 WebView2。请从微软官网下载并安装 WebView2 Evergreen 运行时后重试。" /SD IDOK
      SetErrorLevel 1603
      Abort
    ${EndIf}
  ${EndIf}
FunctionEnd

!macro CheckClosed
  IfFileExists "$INSTDIR\${APP}.exe" 0 ready
  retry:
  ClearErrors
  FileOpen $0 "$INSTDIR\${APP}.exe" a
  IfErrors inUse
  FileClose $0
  Goto ready
  inUse:
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "程序文件正在使用或无法写入。请在托盘退出栖屿桌面后重试。" /SD IDCANCEL IDRETRY retry
  SetErrorLevel 1618
  Abort
  ready:
!macroend

Section "栖屿桌面"
  !insertmacro CheckClosed
  Call EnsureRuntime
  SetOutPath "$INSTDIR"
  SetOverwrite on
  File "${STAGE}\app\${APP}.exe"
  File "${STAGE}\app\LICENSE.txt"
  File "${STAGE}\app\第三方许可.txt"
  File "${STAGE}\app\使用说明.txt"
  File "${STAGE}\app\极光潮汐.html"
  WriteUninstaller "$INSTDIR\卸载.exe"
  CreateShortcut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\${APP}.exe"
  SetRegView 64
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "${AUTHOR}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\${APP}.exe"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\卸载.exe"'
  WriteRegStr HKCU "${UNKEY}" "QuietUninstallString" '"$INSTDIR\卸载.exe" /S'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" ${SIZEKB}
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  ReadRegStr $1 HKCU "${UNKEY}" "InstallLocation"
  StrCmp $1 "$INSTDIR" +3
    SetErrorLevel 1605
    Abort
  !insertmacro CheckClosed
  Delete "$INSTDIR\${APP}.exe"
  Delete "$INSTDIR\LICENSE.txt"
  Delete "$INSTDIR\使用说明.txt"
  Delete "$INSTDIR\第三方许可.txt"
  Delete "$INSTDIR\极光潮汐.html"
  Delete "$SMPROGRAMS\${APP}.lnk"
  DeleteRegKey HKCU "${UNKEY}"
  Delete "$INSTDIR\卸载.exe"
  RMDir "$INSTDIR"
SectionEnd
