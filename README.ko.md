[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md) · **한국어**

# 도라에몽 데스크톱 펫

**완전 무료**입니다. 동작 32개, 표정 32개, 크기 4단계를 모두 무료로 이용할 수 있습니다. 앱 내 결제나 구독은 없습니다. 이 앱은 권리자와 관련이 없고 공식 승인을 받지 않은 팬 작품입니다. 자체 작성한 코드는 [MIT 라이선스](LICENSE)에 따라 보증 없이 제공됩니다. 캐릭터, 모델 및 상표에 관한 제3자의 권리는 이 라이선스에 포함되지 않습니다.

**어린 시절을 다시 바탕화면에**

**[30초 데모 영상 다운로드](https://raw.githubusercontent.com/xue160709/doraemon-desktop-pet/main/videos/doraemon-desktop-pet.mp4)** · [MP4](videos/doraemon-desktop-pet.mp4) · 1080p · 60 fps · 31 MB

[![도라에몽과 동작 패널](preview.png)](https://raw.githubusercontent.com/xue160709/doraemon-desktop-pet/main/videos/doraemon-desktop-pet.mp4)

[동작 모음](previews/动作总览.png) · [표정 모음](previews/表情总览.png) · [투명 창](previews/透明窗口.png) · [특대 크기](previews/超大设置.png)

## 다운로드 및 설치

[릴리스 페이지](https://github.com/xue160709/doraemon-desktop-pet/releases/latest)에서 운영체제에 맞는 파일과 `SHA256SUMS.txt`를 받으세요. 비공개 저장소에 접근하려면 권한이 있는 계정으로 로그인해야 합니다. Source code는 개발자용입니다.

### macOS 13 이상 · Apple Silicon 및 Intel

이 앱에는 임시 서명만 있으며 Developer ID 서명과 Apple 공증이 없습니다. 처음 실행할 때 macOS에서 차단할 수 있습니다.

1. 이름이 `macos-universal.zip`으로 끝나는 파일을 받으세요. 터미널에서 `shasum -a 256` 뒤에 공백을 한 칸 넣고 ZIP 파일을 터미널로 드래그한 뒤 Return 키를 누르세요. 결과를 `SHA256SUMS.txt`의 ZIP 항목과 비교하세요.
2. 값이 일치하면 압축을 풀고 **哆啦 A 梦.app**을 **응용 프로그램** 폴더로 옮긴 다음 더블 클릭하세요.
3. 개발자를 확인할 수 없거나 악성 소프트웨어 여부를 확인할 수 없다는 알림이 나오면 닫으세요. 출처를 신뢰하고 파일을 확인한 경우에만 **시스템 설정 → 개인정보 보호 및 보안 → 보안**에서 해당 앱 옆의 **그래도 열기**를 클릭한 다음 **열기**를 선택하세요. 요청이 있으면 인증하세요.
4. 버튼이 없으면 앱 실행을 다시 시도한 뒤 설정을 확인하세요. 관리되는 Mac은 관리자에게 문의하세요. 해시가 다르거나 파일 손상 또는 악성 소프트웨어 경고가 나오면 설치를 중단하고 파일을 삭제한 뒤 출처를 확인하세요. 시스템 보안 기능은 끄지 마세요. [Apple 지원](https://support.apple.com/ko-kr/102445)

### Windows x64

이름이 `windows-x64-setup.exe`로 끝나는 파일을 받으세요. 다운로드 폴더에서 PowerShell을 열고 버전에 맞춰 `Get-FileHash -Algorithm SHA256 .\Doraemon-1.0.0-windows-x64-setup.exe`를 실행하세요. 설치 파일은 서명되지 않았습니다. 출처를 신뢰하고 EXE 해시가 일치하는 경우에만 설치 파일을 실행하고 안내를 따르세요.

## 사용법과 설정

도라에몽을 우클릭하거나 마우스를 올리면 나타나는 버튼을 누르세요. 톱니바퀴 → **언어**에서 한국어, 简体中文, English, 日本語 또는 시스템 설정을 선택할 수 있습니다. 지원하지 않는 언어에서는 영어가 표시됩니다. 설정에서 면책 안내도 확인할 수 있습니다.

| 조작 | 반응 |
| --- | --- |
| 마우스 이동 | 쉬는 동안 포인터를 바라봐요 |
| 머리, 코, 배 클릭 | 윙크, 재채기, 웃음 |
| 방울, 손, 발 클릭 | 방울 소리, 춤, 손 흔들기, 발차기 |
| 더블 클릭 또는 드래그 | 점프 또는 위치 이동 |
| 재우기를 선택한 후 클릭 | 잠들었다가 깨어나요 |

동작을 일시 정지하거나 건너뛰거나 멈출 수 있습니다. **모두 재생**은 동작 32개를 순서대로 보여 줍니다. 표정을 클릭해 고정하고, 다시 클릭하거나 **자동 표정**을 눌러 해제하세요. 트레이 메뉴에서 숨기기, 표시, 오른쪽 아래로 이동, 종료가 가능합니다.

크기는 소·중·대·특대 중에서 선택하세요. 특대는 기본적으로 대의 2배이며 화면에 맞게 1.5~3배 범위에서 조정할 수 있습니다. 자유 행동, 시선 따라가기, 방울 소리, 효과를 개별적으로 켜고 끌 수 있습니다. 설정은 기기에 저장됩니다.

## 빌드 및 테스트

Node.js 24와 Rust stable을 설치하세요. Mac에는 Xcode 명령줄 도구가, Windows에는 Visual Studio C++ 빌드 도구, Rust MSVC와 WebView2가 필요합니다.

```sh
npm ci
npm test
npm start
```

- macOS에서 `npm run bundle`을 실행하면 `哆啦 A 梦.app`이 생성됩니다.
- Windows에서 `npm run tauri -- build --bundles nsis`를 실행하면 `src-tauri/target/release/bundle/nsis/`에 설치 파일이 생성됩니다.
- `npx playwright-core install chromium`을 실행한 뒤 `npm run test:ui`와 `node test/languages.mjs`를 실행하세요. Mac에서는 `npm run test:native`로 앱 창을 테스트합니다.
- GitHub Actions에서 main 브랜치의 **Desktop release**를 실행하세요. **publish**를 선택하면 두 플랫폼 모두 검증을 통과한 뒤 설치 파일과 체크섬을 배포합니다. 서명 키나 인증 정보를 Git에 저장하지 마세요.
