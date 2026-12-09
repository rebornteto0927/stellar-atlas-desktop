# 星屿桌面版 · Stellar Atlas Desktop

Windows 便携桌面版的可维护源码。

桌面版不是另一套前端：它复用 H5 的同一份 `app.js`、`style.css` 和 `index.html`，额外提供：

- 同目录 Node 本地服务，保存 `data/local-gallery.json`
- WebView2 窗口与本地相册持久化
- 无边框沉浸全屏，隐藏 Windows 标题栏和任务栏
- 重新打开应用后自动恢复本地星系

![星屿全景](web/preview.jpg)

## 演示

![星屿桌面版演示](media/desktop-demo.gif)

- [桌面版实机演示 MP4](media/desktop-demo.mp4)

## 目录

```text
web/                    前端与本地 Node 服务
  index.html            桌面版入口
  app.js                场景、星系、照片、持久化
  style.css
  server.js             本地 API 与静态服务
  FEATURES.md           完整功能说明

tools/
  immersive.cs          Windows 全屏辅助程序源码
  immersive.ps1         早期 PowerShell 版本，保留作参考
```

## 直接运行 Web 层

```bash
cd web
node server.js
```

打开 `http://127.0.0.1:8787/`。

`server.js` 默认数据目录是 `web/data/`，首次启动会创建 `local-gallery.json`、`db.json` 和 `media/`。这些运行数据不进入仓库。

## 桌面窗口

正式桌面壳 `星屿.exe` 是一个很薄的 WebView2 包装层，负责：

1. 启动同目录的 `node.exe server.js`；
2. 等待 `http://127.0.0.1:8787/` 就绪；
3. 在 WebView2 中加载页面；
4. 关闭窗口时结束本地服务。

本仓库提供 WebView2 窗口所加载的全部前端、本地 API、数据持久化代码，以及沉浸全屏辅助程序源码。预编译的 `星屿.exe`、`node.exe`、WebView2 Runtime DLL 属于发布产物，不放入源码仓库。

## 编译全屏辅助程序

在 Windows 上使用 .NET Framework 自带的 `csc.exe`：

```bat
csc /nologo /target:winexe /out:immersive.exe ^
  /r:System.Windows.Forms.dll /r:System.Drawing.dll ^
  tools\immersive.cs
```

把生成的 `immersive.exe` 放到应用目录，和 `星屿.exe` 同级。入口是顶栏「全屏」，退出按 `Esc`。

## 打包清单

```text
星屿.exe
node.exe
app.js
index.html
style.css
server.js
immersive.exe
Microsoft.Web.WebView2.Core.dll
Microsoft.Web.WebView2.WinForms.dll
WebView2Loader.dll
data/                运行后生成
```

要求 Windows 10/11 自带或安装 WebView2 Runtime。

## 数据

- 相册数据保存在 `data/local-gallery.json`
- 星云服务数据保存在 `data/db.json` 和 `data/media/`
- 源码仓库不包含任何用户相册、密钥、日志或 `data/` 目录
- 发布者令牌和密钥在服务端只保存 SHA-256 哈希

## 相关仓库

H5 与三端壳层：

https://github.com/rebornteto0927/stellar-atlas

## License

MIT。见 [LICENSE](LICENSE)。
