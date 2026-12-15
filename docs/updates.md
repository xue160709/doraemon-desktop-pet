# 桌宠更新与发布

## 用户如何升级

v1.0.0 没有内置更新器。请先退出桌宠，按芯片和系统选择安装包，手动覆盖安装一次。Mac 版请先从 DMG 拖到「应用程序」或使用 PKG 安装。系统可能要求授权。

自 v1.1.0 起，默认由应用在启动约 10 秒后检查更新，持续运行时每隔 24 小时检查一次。设置窗口隐藏时，原生定时任务仍能运行。发现新版后自动下载，后台检查、下载、签名校验和保存失败时不弹窗，也不标记为「已是最新版本」。下个周期会再试。可在右键桌宠 → 齿轮 →「关于与更新」→「检查更新」关闭自动检查和下载。手动检查和下载仍然可用，窗口会显示结果、进度和错误，并提供重试及发布页入口。

下载完成并验证签名和版本后，桌宠显示「立即重启」和「稍后再说」。专注计时、到点提醒、睡眠和勿扰期间会延后提示。手动下载成功时可以直接在设置窗口选择。选择「稍后再说」后继续运行当前版本，设置页的「关于与更新」内保留「重启更新」。同一版本不会重复下载或反复提醒。缓存保存在应用缓存目录的 `pending-update` 中，重开桌宠会重新验证。若系统已清空缓存，需要重新下载。

只有确认重启后才安装。安装前会再次验证实际文件。Mac 使用完整的应用包替换，Windows 使用当前用户的 NSIS 安装程序。应用标识、偏好和计时数据的存储位置不变。

## 发布约定

版本号在 `package.json`、`package-lock.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock` 和 `scripts/release-info.json` 中保持一致。每次发布修改四语更新内容，运行 `node scripts/release.mjs version` 检查。GitHub Release 标签为 `v` 加版本号。清单通过 [最新正式版的 latest.json](https://github.com/xue160709/doraemon-desktop-pet/releases/latest/download/latest.json) 读取，文件地址固定到该版本的标签。

| 清单目标 | 更新文件后缀 | 用户手动下载 |
| --- | --- | --- |
| darwin-aarch64 | macos-apple-silicon.app.tar.gz | 同架构的 PKG 或 DMG |
| darwin-x86_64 | macos-intel.app.tar.gz | 同架构的 PKG 或 DMG |
| windows-x86_64 | windows-x64-setup.exe | 同一个 EXE |

所有文件以 `Doraemon-版本号-` 开头。Mac 在创建 DMG 的快捷方式之前单独压缩完整应用，解压后核验架构、可执行文件和临时签名。两种 Mac 压缩包和一个 Windows EXE 使用 Tauri CLI 单独签名并绑定版本。发布脚本对三个文件逐个验证签名、签名中的文件名、版本及公钥。通过后生成 `latest.json`，其中包含版本、四语说明、日期、三个下载地址和签名全文。包缺失或签名不匹配会终止准备。

## GitHub Actions

在 **Desktop release** 中选择 main。默认构建三个平台并测试安装，用一次性密钥演练签名和清单生成，演练的清单和签名不会上传。三个原始构建产物在工作流中保留两天，可供本机签名。

如果仓库已配置专用 Actions Secret `DORA_UPDATER_SIGNING_KEY`，勾选 **publish** 后，准备任务会在签名步骤使用它。仅最后的发布任务具备写入 Release 的权限。发布任务核对 SHA-256 后，一次上传五个手动安装包、两个 Mac 更新包、三个签名文件、`latest.json` 和 `SHA256SUMS.txt`。签名私钥不能放进仓库、安装包、普通构建产物或日志。

应用内置公钥位于 `src-tauri/tauri.conf.json`。保留与它匹配的专用私钥并妥善备份。丢失私钥将无法给已安装版本签署新包。更换密钥前，先用旧密钥发布一版包含新公钥的过渡版本。Tauri 更新签名与 Apple Developer ID、公证、Windows Authenticode 各自独立。

## 本机准备发布文件

把同一构建版本的七个原始文件放在一个目录。仅对可信构建执行签名。以下命令在本机生成并复核发布文件，不会创建标签或上传文件。

```sh
out=src-tauri/target/installers
TAURI_SIGNING_PRIVATE_KEY_PATH="$HOME/.tauri/doraemon-desktop-pet.key" npm run release:prepare -- "$out"
(cd "$out" && shasum -a 256 -c SHA256SUMS.txt)
node scripts/release.mjs files
```

上传时只使用最后一条命令列出的文件。若重新构建任何一个包，需要重新生成清单、签名和校验值，避免混用不同构建。请勿把演练文件用作正式更新。

### 从 Mac 交叉编译 Windows 时的补充检查

正式工作流在 Windows 上使用 MSVC，静态链接 WebView2 加载器。若在 Mac 上用 LLVM-MinGW 和 NSIS 交叉构建，`x86_64-pc-windows-gnullvm` 版本需要动态加载器。检查 EXE 的导入表。若列出 `libunwind.dll`，还需把同一工具链的 x64 运行库和 LLVM 许可一起放入安装包。以下示例中 `LLVM_MINGW` 指向工具链根目录，适用于同时依赖两个动态库的构建。

```sh
win=src-tauri/target/x86_64-pc-windows-gnullvm/release
x86_64-w64-mingw32-objdump -p "$win/dora-pet.exe" | grep 'DLL Name'
cp "$LLVM_MINGW/x86_64-w64-mingw32/bin/libunwind.dll" "$win/"
cp "$LLVM_MINGW/LICENSE.TXT" "$win/LLVM-LICENSE.txt"
npm run tauri -- bundle --target x86_64-pc-windows-gnullvm --config '{"bundle":{"resources":{"target/x86_64-pc-windows-gnullvm/release/WebView2Loader.dll":"WebView2Loader.dll","target/x86_64-pc-windows-gnullvm/release/libunwind.dll":"libunwind.dll","target/x86_64-pc-windows-gnullvm/release/LLVM-LICENSE.txt":"LLVM-LICENSE.txt"}}}'
```

解出安装包，核对 EXE、运行库和许可文件。Tauri 会把可执行文件中的 `__TAURI_BUNDLE_TYPE_VAR_UNK` 改成 `__TAURI_BUNDLE_TYPE_VAR_NSS`，应确认其余字节与构建产物一致。交叉打包不能代替 Windows 安装测试。

## 验证

- `npm test` 跑版本一致性、三平台清单、签名与篡改测试，并运行原有逻辑测试。
- `npm run test:updates` 检查四语设置页、自动更新开关、重试、进度、桌宠重启提示和计时提醒的优先级。设置页测试使用模拟的原生接口。
- 在 Mac 上先执行 `npm run tauri -- build --bundles app -- --locked`，再执行 `npm run test:upgrade:mac`。测试程序使用临时目录、独立应用标识、一次性密钥和回环服务器。首次检查保留 10 秒延迟，后续周期缩短为 2 秒。演练包含后台检查失败、下载失败、签名错误、稍后安装、跨进程恢复、篡改缓存、手动重试，以及从设置页和桌宠分别确认重启。升级后核对偏好、版本、签名和可执行文件。测试不会替换「应用程序」里的桌宠。
