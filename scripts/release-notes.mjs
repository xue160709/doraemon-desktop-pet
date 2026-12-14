const [version, repo] = process.argv.slice(2)
if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
  throw new Error('Usage: node scripts/release-notes.mjs VERSION OWNER/REPO')
}
const base = 'https://github.com/' + repo
const files = base + '/releases/download/v' + version + '/'
const docs = base + '/blob/main/README'
const prefix = files + 'Doraemon-' + version + '-'
const mac = chip => ['pkg', 'dmg'].map(ext =>
  '[' + ext.toUpperCase() + '](' + prefix + 'macos-' + chip + '.' + ext + ')'
).join(' · ')

console.log(`**完全免费 · 100% free · 完全無料 · 완전 무료**

[简体中文](${docs}.md) · [English](${docs}.en.md) · [日本語](${docs}.ja.md) · [한국어](${docs}.ko.md)

## 下载 · Downloads

| 平台 · Platform | 安装包 · Installer |
| --- | --- |
| macOS 13+ · Apple 芯片 / Apple silicon (M series, arm64) | ${mac('apple-silicon')} |
| macOS 13+ · Intel (x86_64) | ${mac('intel')} |
| Windows x64 | [EXE](${prefix}windows-x64-setup.exe) |

在  → 关于本机 查看芯片型号，同一平台只需下载一种格式。**PKG** 双击后按向导安装。**DMG** 打开后把「哆啦 A 梦.app」拖到「应用程序」。更新前请先退出桌宠。

Check **Apple menu → About This Mac**. Choose one file for your Mac. Run the **PKG** installer or open the **DMG** and drag the app to Applications.

[SHA-256 校验文件 · Checksums](${files}SHA256SUMS.txt)

Mac App 使用临时签名，安装包未签名，未经 Apple 公证。Windows 安装程序未签名。首次打开受阻时，请先核对来源与校验值，再查看上方安装指南。若提示已损坏或包含恶意软件，请停止安装。

The Mac app is ad hoc signed and not notarized. Installers are unsigned. Verify your download and follow the guides above.

32 段动作、32 种表情和四档大小。右键角色 → 设置，可切换语言或点击 **GitHub 源码** 打开[开源仓库](${base})。非官方爱好者作品，无内购、无订阅。原创代码采用 MIT 许可，按现状提供，不作担保。角色及第三方素材的权利归各自权利人所有。`)
