# 桌宠怎样感知电脑

右键打开面板，在齿轮中点「开机自启与电脑状态」。基础感知默认开启，前台分类和开机自启默认关闭。浏览器预览只演示控件，不产生虚构的电脑读数。

[应用提醒](activity.md)有独立的来源开关。下面的五秒采样、隐藏时暂停和清空读数规则仅适用于基础感知与前台分类。

## 读取范围

| 信号 | Windows | macOS | 使用边界 |
| --- | --- | --- | --- |
| 无操作秒数 | [GetLastInputInfo](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getlastinputinfo) 与 GetTickCount | [CGEventSourceSecondsSinceLastEventType](https://developer.apple.com/documentation/coregraphics/cgeventsource/secondssincelasteventtype%28_%3Aeventtype%3A%29)，使用当前会话与任意输入类型 | 仅上次输入距今多久。看视频或看书时也可能没有操作 |
| 前台分类，需开启 | [GetForegroundWindow](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getforegroundwindow) → 进程 ID → [可执行文件名](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-queryfullprocessimagenamew) | [NSWorkspace.frontmostApplication](https://developer.apple.com/documentation/appkit/nsworkspace/frontmostapplication) → bundle ID | 只将固定类别传进窗口。无法识别的网站、会议内容、正在编辑的文档均不做推断 |
| 全屏估计，需开启 | 前台窗口和所在显示器矩形比较，排除桌面 | [CGWindowListCopyWindowInfo](https://developer.apple.com/documentation/coregraphics/cgwindowlistcopywindowinfo%28_%3A_%3A%29) 过滤前台进程的普通窗口，比较显示器边界 | 无边框最大化、遮挡、多屏跨屏和切换空间会影响判断。无需录屏或辅助功能授权 |
| 系统提示限制 | [SHQueryUserNotificationState](https://learn.microsoft.com/en-us/windows/win32/api/shellapi/nf-shellapi-shqueryusernotificationstate) | 不读取专注模式配置 | Windows 使用系统返回的忙碌、演示、独占全屏等提示。与某个通讯软件在前台分开处理 |
| 电源和电量 | [GetSystemPowerStatus](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-getsystempowerstatus) | IOKit 的 IOPSCopyPowerSourcesInfo、IOPSGetProvidingPowerSourceType，仅计算内置电池的容量比例 | 没有电池和未知值显示为缺省，不作低电量判断 |
| CPU 占用 | [GetSystemTimes](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getsystemtimes) 的内核与用户计数之和包含空闲时间 | host_statistics 的 HOST_CPU_LOAD_INFO | 连续两次的差值。首次、休眠后第一帧和计数回绕时无读数 |
| 资源压力 | [GlobalMemoryStatusEx](https://learn.microsoft.com/en-us/windows/win32/api/sysinfoapi/nf-sysinfoapi-globalmemorystatusex) 与省电标志 | [低电量模式](https://developer.apple.com/documentation/foundation/processinfo/islowpowermodeenabled) 与 [热状态](https://developer.apple.com/documentation/foundation/processinfo/thermalstate-swift.property) | Windows 内存使用率与 Mac 热状态各自独立，缺失项不填零 |
| 休眠后返回 | GetTickCount64 减去 [QueryUnbiasedInterruptTime](https://learn.microsoft.com/en-us/windows/win32/api/realtimeapiset/nf-realtimeapiset-queryunbiasedinterrupttime) | [mach_continuous_time](https://developer.apple.com/documentation/kernel/1646199-mach_continuous_time) 减去 mach_absolute_time | 累计睡眠时间增加至少 2 秒才视为唤醒。显示器关闭或仅锁屏不一定休眠 |
| 显示器 | SM_CMONITORS | CGGetActiveDisplayList | 当前活动屏数量，镜像模式的计数取决于系统 |
| 网络提示 | 两端都采用 WebView 的 [navigator.onLine](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/onLine) | 同左 | 不发探测请求，不能据此断言某网站可用 |

每 5 秒采样一次。隐藏桌宠或关闭感知会停止采样、清空前端读数，并废弃尚未返回的采样。开启应用识别后，桌宠自己获得焦点时最多显示 30 秒的上一个类别，注明「刚才」。原生层只在本次调用内处理前台标识，前端不接收进程名、应用路径或窗口列表。电脑状态不写入本地存储，不发送到服务器。

## 如何影响行为

- 每次采样距上次输入不足 5 秒，累计约 45 秒后减少自由活动。15 秒没有操作或采样中断会重置累计时间。只使用时间差，无法判断具体按键、输入速度或工作内容。
- 上一轮仍在连续操作，这一轮刚停了 15 到 30 秒时，会给「小纸条」一次出场机会。它先探头再敲电脑。你重新忙起来、开始专注或进入免打扰时，未写完的纸条不会被记作写好。没有开启状态感知时，仍能从小剧场点「陪我打电脑」。
- 同一类前台应用持续 10 秒才改变陪伴状态。编程、设计和文档减少自由活动，视频、演示和通讯应用抑制日常剧本。通讯应用在前台不代表正在开会。
- 全屏或系统要求安静时，暂缓提醒气泡和铃声，截止时间照常计算。用户主动打开计时页仍能看到当前状态。
- 鼠标移动、拖动和播放动作时，正常目标为每秒 60 帧。视线目标停稳约半秒后，待机降为每秒 14 帧，睡眠时为 8 帧。视线只用当前相对位置，不保留鼠标轨迹。
- CPU 达到 85% 或 Windows 内存使用率达到 90%，连续三次才判为高负载，连续两次恢复后解除。低电量且未接电、系统省电或 Mac 明显发热也会降帧。此时待机与睡眠目标为每秒 6 帧，动作与视线跟随目标为每秒 30 帧。
- 5 分钟无操作仅作为休息线索。时间不足以判断用户离开，计时器不会自动暂停。用户交互、环境变化、应用兴趣、日常活动和计时各自保留进度，过期事件自动丢弃。固定表情、拖动、暂停、手选动作和手动睡眠受到保护。
- 自启只在用户操作开关时更改。[Mac 登录项](https://developer.apple.com/documentation/servicemanagement/smappservice/mainapp) 使用已打包应用的 SMAppService，可能需要在系统设置中允许。[Windows 登录项](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys) 仅登记当前用户的应用路径。系统策略或任务管理器仍可阻止实际启动。

## 复验

1. 运行 `npm test` 和 `node test/clock-ui.mjs`。后者需要 Playwright Chromium。
2. 在有桌面会话的对应电脑上运行 `cargo test --release --locked --manifest-path src-tauri/Cargo.toml -- --include-ignored --nocapture`，核对系统读数。无桌面沙箱可能读不到显示器或 CPU。
3. 在 Mac 运行 `npm run test:native`，使用独立应用标识测试两个窗口、感知开关、计时和托盘。只查询登录项，不注册。运行 `DORA_TEST_REAL_TIMER=1 npm run test:native` 可额外实测一分钟倒计时，记录收起面板后提醒气泡在 WebView 内变为可见的时刻。
4. 在安装版检查前台识别时，先开启该项，再切到指定应用至少 10 秒。回到桌宠查看最近类别。切入全屏后等待一次采样，检查到点提醒是否推迟，退出全屏后只出现一次。关闭感知后读数应消失。
