https://github.com/user-attachments/assets/5ecaa1c1-579d-4eec-b2f2-d123de816bc2

**简体中文** · [English](README.en.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

# 哆啦 A 梦 · Doraemon Desktop Pet

**完全免费** · 无内购、无订阅。所有动作、表情和功能均免费。本应用是非官方的爱好者作品，与角色权利人无关联，未经其背书。右键角色 → 齿轮 → **GitHub 源码**，即可在默认浏览器打开本项目。旁边可查看免责声明。

一个用 Tauri 2 和 Three.js 做的 Windows 和 macOS 3D 桌宠。点一下红鼻子，它会打喷嚏。拖到屏幕边上，它会单脚站稳。忙起来时，可以让它闭眼睡一会儿。

![动作面板与挥手问好的哆啦 A 梦](preview.png)

[32 段动作](previews/动作总览.png) · [32 种表情](previews/表情总览.png) · [透明窗口实拍](previews/透明窗口.png) · [超大模式](previews/超大设置.png)

## 下载安装

打开 [GitHub Releases](https://github.com/xue160709/doraemon-desktop-pet/releases/latest)，从下载表中选择一个安装包，并下载 `SHA256SUMS.txt`。Mac 用户可在苹果菜单 → [关于本机](https://support.apple.com/zh-cn/116943) 查看芯片型号。

| 设备 | 文件名标识 | 选择一种格式 |
| --- | --- | --- |
| Mac · Apple 芯片（M 系列，arm64） | `macos-apple-silicon` | PKG 安装向导或 DMG 拖放安装 |
| Mac · Intel 处理器（x86_64） | `macos-intel` | PKG 安装向导或 DMG 拖放安装 |
| Windows x64 | `windows-x64-setup.exe` | EXE 安装向导 |

更新前请先退出正在运行的桌宠。右键角色 → 齿轮 →「语言」可选简体中文、English、日本語、한국어 或跟随系统。未支持的系统语言默认显示英语，选择会保存在本机。

### Windows x64

安装程序未签名。在下载目录打开 PowerShell，执行 `Get-FileHash -Algorithm SHA256 .\Doraemon-1.0.0-windows-x64-setup.exe`，版本号按实际文件替换。请在确认来源可信且校验值与 EXE 对应的一行一致后，再运行安装程序。

### macOS 13 及以上

应用只有临时签名，没有 Developer ID 签名，也未经 Apple 公证。PKG 和 DMG 均未签名。系统可能在打开安装包或首次启动时提示无法验证开发者。

1. 打开「终端」，输入 `shasum -a 256`，再敲一个空格，将下载的 PKG 或 DMG 拖进终端并回车。核对结果是否与 `SHA256SUMS.txt` 中同名文件的值一致。
2. 确认无误后，双击 **PKG** 并按向导安装到「应用程序」，或打开 **DMG** 将 **哆啦 A 梦.app** 拖到「应用程序」并推出磁盘映像。只需选择一种方式。最后从「应用程序」启动桌宠。
3. 如果提示「无法验证开发者」或「Apple 无法检查 App 是不是包含恶意软件」，先关闭提示。仅在信任下载来源并已核对文件后，进入 **系统设置 → 隐私与安全性**，向下滚动到「安全性」，找到这个应用旁的 **仍要打开**，再选「打开」，按提示完成身份验证。
4. 若没有这个按钮，重新尝试打开一次应用，再查看设置。受管理的 Mac 请联系管理员。如果校验值不同，或系统提示应用已损坏、含恶意软件或将损坏电脑，请停止安装，删除文件并核实来源。不要关闭系统安全保护。详见 [Apple 官方说明](https://support.apple.com/zh-cn/102445)。

## 本地构建（macOS）

已在 Apple 芯片 Mac 上验证。构建目标为 macOS 13 及以上。先安装 Node.js 22+、Rust 1.89+ 和 Xcode 命令行工具。仓库包含模型、缩略图和渲染源码，克隆后即可构建。

```sh
git clone https://github.com/xue160709/doraemon-desktop-pet.git
cd doraemon-desktop-pet
npm ci
npm run bundle
open "./哆啦 A 梦.app"
```

如需生成当前 Mac 架构的安装包，运行 `bash scripts/package-macos.sh "./哆啦 A 梦.app" src-tauri/target/installers`。脚本会校验安装位置、处理器架构、包内程序和应用签名。

首次构建需要联网下载依赖。构建完成后，双击项目根目录的 **哆啦 A 梦.app** 就能离线运行，也可以把它拖进「应用程序」。本地构建使用临时签名，未经 Apple 公证。

上图是浏览器预览。实际桌面只显示角色，透明区域允许点击下方窗口。**右键点角色**，或悬停后点击右下方的悬浮按钮，打开动作面板。菜单栏的铃铛可以隐藏、找回或退出桌宠。

## 和它玩

| 操作 | 反应 |
| --- | --- |
| 移动鼠标 | 空闲时眼睛和头轻轻跟随指针 |
| 点头部 | 轮换眨眼、害羞、飞吻和感动 |
| 点红鼻子 | 打喷嚏、吓一跳、赌气 |
| 点铃铛 | 轻响一声，轮换欢呼、跳舞、转圈和吹口哨 |
| 点肚子 | 大笑、摊手、得意、探头 |
| 点手或脚 | 手会打招呼、鞠躬等，脚会踏步、踢腿、单脚站或跑步 |
| 双击 | 原地跳跃 |
| 按住拖动再松开 | 跟着鼠标移动，放下后做个平衡动作 |
| 睡一会儿 | 闭眼休息，点一下叫醒 |

频繁戳它会生气跺脚。选好一段动作可以暂停、继续、切到下一段或停止。点「连播全部」会从第一段依次播放，共 108.8 秒的原始动作，播完回到待机。播放中可以直接点其他动作。「表情」页能固定一种表情，再点一次或点「跟随动作」就会恢复原来的神态。

## 调整大小

点面板右上角齿轮，选择 **小、中、大、[超大](previews/超大设置.png)**。超大默认是大档的 2 倍。拖动「相对大档」滑杆，松手应用新尺寸。可调范围是大档的 1.5 到 3 倍，上限会按当前屏幕的可用空间收窄，给菜单栏、Dock 和跳跃留出空间。切换到其他档位后再选超大，仍会使用上次调好的比例。

设置里还可以单独开关自由活动、视线跟随、铃声和互动特效。自由活动开启时，收起面板后每隔约 33 到 60 秒会做一个日常动作。跑步沿用工作室的原地循环，桌宠不会自己跑到别的窗口上。菜单栏铃铛里的「回到右下角」可将它带回主屏幕。

## 开发与检查

- `npm start` 启动 Tauri 开发模式。角色与面板各使用一个原生窗口。
- `npm run dev` 启动[浏览器预览](http://127.0.0.1:14723)，方便调试动画和面板。系统菜单栏、置顶与鼠标穿透需要在原生窗口中体验。
- `npm run build` 校验 [GLB 动画](assets/Doraemon-Actions.glb)与[动作目录](assets/rig/motions.js)的顺序和中文名称，再把前端打包到 `dist/`。

[交互逻辑](src/behavior.js)负责待机、睡眠和动作切换。[渲染器](src/stage.js)读取骨骼和形态键轨道，结合表情、视线与接触阴影绘制角色。[原生窗口](src-tauri/src/main.rs)处理菜单栏、鼠标穿透和多屏定位。

位置保存在 `~/Library/Application Support/com.chinesedora.desktoppet/position.json`，尺寸和互动偏好保存在 WebView 的本地存储中。

### 运行测试

```sh
npm test
cargo test --release --manifest-path src-tauri/Cargo.toml
npx playwright-core install chromium
npm run test:ui
node test/sizes.mjs
npm run test:native
```

- 逻辑测试覆盖单段结束、32 段连播顺序、暂停、睡眠、部位反应和偏好恢复。Rust 测试覆盖屏幕边界和面板左右换边。
- 浏览器测试加载真实 GLB，逐个点击动作及表情，采样代表帧检查裁切和重复图像，验证鼠标拖放、双击和唤醒。图册保存在 `/tmp/dora-pet-moves.png` 和 `/tmp/dora-pet-faces.png`。
- 原生测试会短暂打开单独的 Tauri 实例，在两个系统 WebView 内检查透明像素、面板开关、动作、暂停、表情、唤醒与窗口大小，然后退出。该检查只在启用 `native-check` 构建特性时编译。

## Windows 构建与自动发布

Windows x64 安装 Node.js 24、Rust stable MSVC、Visual Studio C++ 构建工具和 WebView2 后，运行 `npm ci` 和 `npm run tauri -- build --bundles nsis`。安装程序位于 `src-tauri/target/release/bundle/nsis/`。

在 GitHub Actions 的 **Desktop release** 中选择 main 并运行。默认只构建和验证。勾选 **publish** 后，Apple 芯片 Mac、Intel Mac 和 Windows x64 会分别编译并测试安装。三项都通过后，工作流发布两组 PKG 和 DMG、一个 Windows EXE 及 SHA-256 校验文件。发布新版本前同步更新 package.json、Tauri 配置、Cargo.toml 和锁文件中的版本号。工作流仅在发布任务中申请临时仓库写权限。请勿提交令牌、证书、私钥或本机配置。

`node test/languages.mjs` 检查四种语言的切换及卡片布局，需先构建前端并安装 Playwright Chromium。`node scripts/icons.mjs` 用内置 3D 模型生成应用头像，`node scripts/tray.mjs` 生成 macOS 菜单栏铃铛。

## 许可

项目原创代码采用 [MIT 许可证](LICENSE)。哆啦 A 梦的角色形象、商标及模型、预览图中涉及的第三方权利仍归各自权利人所有，MIT 许可不授予这些第三方权利。依赖库遵循各自的许可证。
