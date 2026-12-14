https://github.com/user-attachments/assets/5ecaa1c1-579d-4eec-b2f2-d123de816bc2

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md) · **한국어**

# 도라에몽 데스크톱 펫

**완전 무료**입니다. 동작 32개, 표정 32개, 크기 4단계를 모두 무료로 이용할 수 있습니다. 앱 내 결제나 구독은 없습니다. 이 앱은 권리자와 관련이 없고 공식 승인을 받지 않은 팬 작품입니다. 자체 작성한 코드는 [MIT 라이선스](LICENSE)에 따라 보증 없이 제공됩니다. 캐릭터, 모델 및 상표에 관한 제3자의 권리는 이 라이선스에 포함되지 않습니다.

![도라에몽과 동작 패널](preview.png)

[동작 모음](previews/动作总览.png) · [표정 모음](previews/表情总览.png) · [투명 창](previews/透明窗口.png) · [특대 크기](previews/超大设置.png)

## 다운로드 및 설치

[릴리스 페이지](https://github.com/xue160709/doraemon-desktop-pet/releases/latest)에서 기기에 맞는 설치 파일 한 개와 `SHA256SUMS.txt`를 받으세요. 업데이트 전에는 앱을 종료하세요. Mac의 칩은 Apple 메뉴 → [이 Mac에 관하여](https://support.apple.com/ko-kr/116943)에서 확인할 수 있습니다.

| 기기 | 파일 이름에 포함된 문구 | 형식 |
| --- | --- | --- |
| Mac · Apple Silicon(M 시리즈, arm64) | `macos-apple-silicon` | PKG 또는 DMG |
| Mac · Intel 프로세서(x86_64) | `macos-intel` | PKG 또는 DMG |
| Windows x64 | `windows-x64-setup.exe` | EXE |

### macOS 13 이상

앱에는 임시 서명만 있으며 Developer ID 서명과 Apple 공증이 없습니다. PKG와 DMG는 서명되지 않았습니다. 설치하거나 처음 실행할 때 macOS에서 경고가 나타날 수 있습니다.

1. 터미널에서 `shasum -a 256` 뒤에 공백을 한 칸 넣고 다운로드한 파일을 터미널로 드래그한 뒤 Return 키를 누르세요. 결과를 `SHA256SUMS.txt`에 있는 같은 파일 이름의 값과 비교하세요.
2. 값이 일치하면 **PKG**를 더블 클릭한 뒤 설치 안내를 따르세요. **DMG**를 선택했다면 파일을 열고 **哆啦 A 梦.app**을 **응용 프로그램** 폴더로 옮긴 다음 디스크 이미지를 추출하세요. 두 방법 중 하나만 사용하면 됩니다. 응용 프로그램 폴더에서 앱을 실행하세요.
3. 개발자를 확인할 수 없거나 악성 소프트웨어 여부를 확인할 수 없다는 알림이 나오면 닫으세요. 출처를 신뢰하고 파일을 확인한 경우에만 **시스템 설정 → 개인정보 보호 및 보안 → 보안**에서 해당 앱 옆의 **그래도 열기**를 클릭한 다음 **열기**를 선택하세요. 요청이 있으면 인증하세요.
4. 버튼이 없으면 앱 실행을 다시 시도한 뒤 설정을 확인하세요. 관리되는 Mac은 관리자에게 문의하세요. 해시가 다르거나 파일 손상 또는 악성 소프트웨어 경고가 나오면 설치를 중단하고 파일을 삭제한 뒤 출처를 확인하세요. 시스템 보안 기능은 끄지 마세요. [Apple 지원](https://support.apple.com/ko-kr/102445)

### Windows x64

이름이 `windows-x64-setup.exe`로 끝나는 파일을 받으세요. 다운로드 폴더에서 PowerShell을 열고 버전에 맞춰 `Get-FileHash -Algorithm SHA256 .\Doraemon-1.0.0-windows-x64-setup.exe`를 실행하세요. 설치 파일은 서명되지 않았습니다. 출처를 신뢰하고 EXE 해시가 일치하는 경우에만 설치 파일을 실행하고 안내를 따르세요.

## 사용법과 설정

도라에몽을 우클릭하거나 마우스를 올리면 나타나는 버튼을 누르세요. 톱니바퀴 → **언어**에서 한국어, 简体中文, English, 日本語 또는 시스템 설정을 선택할 수 있습니다. 지원하지 않는 언어에서는 영어가 표시됩니다. 설정에서 면책 안내 옆의 **GitHub 소스**를 클릭하면 기본 브라우저에서 이 저장소가 열립니다.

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
- GitHub Actions에서 main 브랜치의 **Desktop release**를 실행하세요. **publish**를 선택하면 Apple Silicon, Intel, Windows에서 각각 설치를 검증한 후 PKG와 DMG 각 2개, Windows EXE와 체크섬을 배포합니다. 서명 키나 인증 정보를 Git에 저장하지 마세요.
