# 全屏辅助程序

`immersive.cs` 是桌面版无边框全屏的 Win32 辅助程序。

它做三件事：

1. 找到标题包含 `Stellar Atlas` 的主窗口；
2. 把窗口样式改成无边框 popup，并铺满主屏幕；
3. 隐藏 Windows 任务栏，并在程序退出时恢复。

状态文件写到应用目录的 `data/.immersive-state.txt`，不写入用户临时目录，避免受限环境下 `%TEMP%` 不可写。

编译：

```bat
csc /nologo /target:winexe /out:immersive.exe ^
  /r:System.Windows.Forms.dll /r:System.Drawing.dll ^
  immersive.cs
```

`immersive.ps1` 是早期 PowerShell 版本，依赖 `Add-Type` 在临时目录编译代码；在受限环境中可能失败，因此正式版本使用编译后的 `immersive.exe`。
