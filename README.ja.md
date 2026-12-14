[简体中文](README.md) · [English](README.en.md) · **日本語** · [한국어](README.ko.md)

# ドラえもん デスクトップペット

**完全無料**。32 種類の動きと 32 種類の表情、4 段階のサイズがすべて使えます。アプリ内課金や定期購入はありません。非公式のファン作品で、権利者との提携や公認はありません。オリジナルコードは [MIT ライセンス](LICENSE) の下で無保証で提供されます。キャラクター、モデル、商標に関する第三者の権利は含まれません。

**子どもの頃の思い出を、デスクトップに。**

**[30秒のデモ動画をダウンロード](https://raw.githubusercontent.com/xue160709/doraemon-desktop-pet/main/videos/doraemon-desktop-pet.mp4)** · [MP4](videos/doraemon-desktop-pet.mp4) · 1080p · 60 fps · 31 MB

[![ドラえもんと操作パネル](preview.png)](https://raw.githubusercontent.com/xue160709/doraemon-desktop-pet/main/videos/doraemon-desktop-pet.mp4)

[動き一覧](previews/动作总览.png) · [表情一覧](previews/表情总览.png) · [透明ウィンドウ](previews/透明窗口.png) · [特大サイズ](previews/超大设置.png)

## ダウンロードとインストール

[リリースページ](https://github.com/xue160709/doraemon-desktop-pet/releases/latest) から OS に合ったファイルと `SHA256SUMS.txt` をダウンロードします。非公開の間はアクセス権のあるアカウントでログインしてください。Source code は開発者向けです。

### macOS 13 以降 · Apple シリコンおよび Intel

このアプリはアドホック署名のみで、Developer ID による署名と Apple の公証はありません。初回起動時に macOS がアプリをブロックする場合があります。

1. ファイル名が `macos-universal.zip` で終わる ZIP をダウンロードします。ターミナルで `shasum -a 256` の後に半角スペースを入れ、ZIP をドラッグして Return キーを押します。`SHA256SUMS.txt` の ZIP の値と照合します。
2. 一致したら ZIP を展開し、**哆啦 A 梦.app** を「アプリケーション」にドラッグしてダブルクリックします。
3. 開発元を確認できない、または悪質なソフトウェアの有無を確認できないという警告が出たら閉じます。入手元を信頼でき、ファイルを確認した場合に限り、**システム設定 → プライバシーとセキュリティ → セキュリティ** でこのアプリの **「このまま開く」** をクリックし、「開く」を選びます。必要に応じて認証します。
4. ボタンがなければ、もう一度アプリを開いてから設定を確認します。管理対象の Mac では管理者に相談してください。ハッシュが違う場合や、破損・マルウェアの警告が出た場合は中止し、ファイルを削除して入手元を確認してください。セキュリティ機能は無効にしないでください。[Apple サポート](https://support.apple.com/ja-jp/102445)

### Windows x64

末尾が `windows-x64-setup.exe` のファイルをダウンロードします。保存先で PowerShell を開き、バージョンに合わせて `Get-FileHash -Algorithm SHA256 .\Doraemon-1.0.0-windows-x64-setup.exe` を実行します。インストーラは未署名です。配布元を信頼でき、EXE のハッシュが一致した場合のみ実行し、画面に従ってください。

## 遊び方と設定

ドラえもんを右クリックするか、マウスを重ねて表示されるボタンを押します。歯車の **言語** から日本語、简体中文、English、한국어、システム設定を選べます。未対応の言語では英語になります。免責事項も設定から確認できます。

| 操作 | 反応 |
| --- | --- |
| マウスを動かす | 待機中に目で追います |
| 頭・鼻・お腹をクリック | ウインク、くしゃみ、大笑い |
| 鈴・手・足をクリック | 鈴の音、ダンス、手振り、キック |
| ダブルクリック・ドラッグ | ジャンプ・移動 |
| 「おやすみ」を選び、もう一度クリック | 眠ってから目を覚まします |

動きは一時停止、スキップ、停止が可能です。「すべて再生」で 32 種類を順番に再生します。表情はクリックで固定し、もう一度クリックするか「自動」で解除します。トレイメニューから表示、非表示、右下への移動、終了ができます。

サイズは小・中・大・特大の 4 段階です。特大は標準で大の 2 倍。画面に収まる範囲で 1.5～3 倍に調整できます。自動アクション、視線追従、鈴の音、エフェクトは個別に設定でき、設定は端末に保存されます。

## ビルドとテスト

Node.js 24 と Rust stable を用意します。Mac では Xcode Command Line Tools、Windows では Visual Studio の C++ ビルドツール、Rust MSVC、WebView2 が必要です。

```sh
npm ci
npm test
npm start
```

- macOS では `npm run bundle` で `哆啦 A 梦.app` を作成します。
- Windows では `npm run tauri -- build --bundles nsis` で `src-tauri/target/release/bundle/nsis/` に出力します。
- `npx playwright-core install chromium` の後、`npm run test:ui` と `node test/languages.mjs` を実行します。Mac の実機テストは `npm run test:native` です。
- GitHub Actions の **Desktop release** を main で実行します。**publish** を選ぶと、両方の検証後にパッケージとチェックサムを公開します。秘密鍵や認証情報を Git に保存しないでください。
