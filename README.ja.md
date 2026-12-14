https://github.com/user-attachments/assets/5ecaa1c1-579d-4eec-b2f2-d123de816bc2

[简体中文](README.md) · [English](README.en.md) · **日本語** · [한국어](README.ko.md)

# ドラえもん デスクトップペット

**完全無料**。32 種類の動きと 32 種類の表情、4 段階のサイズがすべて使えます。アプリ内課金や定期購入はありません。非公式のファン作品で、権利者との提携や公認はありません。オリジナルコードは [MIT ライセンス](LICENSE) の下で無保証で提供されます。キャラクター、モデル、商標に関する第三者の権利は含まれません。

![ドラえもんと操作パネル](preview.png)

[動き一覧](previews/动作总览.png) · [表情一覧](previews/表情总览.png) · [透明ウィンドウ](previews/透明窗口.png) · [特大サイズ](previews/超大设置.png)

## ダウンロードとインストール

[リリースページ](https://github.com/xue160709/doraemon-desktop-pet/releases/latest) からお使いの機種に合うファイルを 1 つと `SHA256SUMS.txt` をダウンロードします。アップデートの前にアプリを終了してください。Mac のチップは Apple メニュー → [この Mac について](https://support.apple.com/ja-jp/116943) で確認できます。

| 機種 | ファイル名の目印 | 形式 |
| --- | --- | --- |
| Mac · Apple シリコン（M シリーズ、arm64） | `macos-apple-silicon` | PKG または DMG |
| Mac · Intel プロセッサ（x86_64） | `macos-intel` | PKG または DMG |
| Windows x64 | `windows-x64-setup.exe` | EXE |

### macOS 13 以降

アプリはアドホック署名のみで、Developer ID による署名と Apple の公証はありません。PKG と DMG は未署名です。インストール時や初回起動時に macOS が警告を表示する場合があります。

1. ターミナルで `shasum -a 256` の後に半角スペースを入れ、ダウンロードしたファイルをドラッグして Return キーを押します。`SHA256SUMS.txt` にある同じファイル名の値と照合します。
2. 一致したら **PKG** をダブルクリックして案内に従います。**DMG** を選んだ場合は、開いて **哆啦 A 梦.app** を「アプリケーション」にドラッグし、ディスクイメージを取り出します。どちらか一方でインストールし、「アプリケーション」から起動します。
3. 開発元を確認できない、または悪質なソフトウェアの有無を確認できないという警告が出たら閉じます。入手元を信頼でき、ファイルを確認した場合に限り、**システム設定 → プライバシーとセキュリティ → セキュリティ** でこのアプリの **「このまま開く」** をクリックし、「開く」を選びます。必要に応じて認証します。
4. ボタンがなければ、もう一度アプリを開いてから設定を確認します。管理対象の Mac では管理者に相談してください。ハッシュが違う場合や、破損・マルウェアの警告が出た場合は中止し、ファイルを削除して入手元を確認してください。セキュリティ機能は無効にしないでください。[Apple サポート](https://support.apple.com/ja-jp/102445)

### Windows x64

末尾が `windows-x64-setup.exe` のファイルをダウンロードします。保存先で PowerShell を開き、バージョンに合わせて `Get-FileHash -Algorithm SHA256 .\Doraemon-1.0.0-windows-x64-setup.exe` を実行します。インストーラは未署名です。配布元を信頼でき、EXE のハッシュが一致した場合のみ実行し、画面に従ってください。

## 遊び方と設定

ドラえもんを右クリックするか、マウスを重ねて表示されるボタンを押します。歯車の **言語** から日本語、简体中文、English、한국어、システム設定を選べます。未対応の言語では英語になります。設定画面の「免責事項」の隣にある **GitHub ソース** をクリックすると、既定のブラウザでこのリポジトリが開きます。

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
- GitHub Actions の **Desktop release** を main で実行します。**publish** を選ぶと、Apple シリコン、Intel、Windows の各環境でインストールを検証した後、PKG と DMG を各 2 本、Windows 用 EXE とチェックサムを公開します。秘密鍵や認証情報を Git に保存しないでください。
