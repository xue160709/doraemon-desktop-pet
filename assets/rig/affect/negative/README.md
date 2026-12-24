# 八种情绪的角色资产

**已定版，可打包。** 本组含 8 段动作、8 张独立表情，共 40 秒。沿用现有模型的圆手、眼皮、瞳孔、泪珠和铃铛。8 个 GLB 共 1,093,004 字节。宿主只需打包对应 GLB 和目录数据，离线工具和审片文件留在开发目录。

[播放 40 秒无声预览](review/preview.mp4) · [表情对照](review/faces.png) · [前四段](review/first.png) · [后四段](review/second.png) · [接触特写](review/detail.png) · [侧面与转身](review/acting.png) · [桌宠大小](review/size.png) · [检查结果及文件摘要](review/checks.json)

入口 `../negative.js`。`negativeMotions` 各段均为单次播放，`view` 沿用正面视角，`pose(t)` 输入 0 到 1 的归一化时间，`duration` 和 `markers[].at` 的单位为秒。`negativeExpressions` 是同序的 `[label,face]` 数组。按 id 或标签关联，旧动作和表情的索引保持不变。增量 GLB 只包含原模型的动画轨道和绑定占位数据，无新外部道具。角色仍由 `Doraemon-Actions.glb` 提供。

| id | 动作与表情标签 | 秒 | 主要表演 |
| --- | --- | ---: | --- |
| Sadness | 悲伤 | 5.8 | 眼角蓄泪，忍住，低头擦掉 |
| Discouraged | 沮丧 | 4.6 | 泄气，肩膀沉下，双手耷拉 |
| Bored | 无聊 | 5.6 | 半睁眼，移开目光，轻踢脚打发时间 |
| Anxious | 焦虑 | 4.8 | 左右找寻，双手在胸前反复搓动 |
| Afraid | 恐惧 | 4.4 | 瞳孔缩小，后退，闭眼抱头发抖，壮胆睁眼 |
| Irritated | 烦躁 | 3.6 | 急促跺脚，向旁边看，忍住不耐烦 |
| Disappointed | 失望 | 4.8 | 笑着伸手，等待落空，笑容消失，手慢慢落下 |
| Lonely | 孤独 | 6.4 | 转身望远，低头，缓缓回望，自己恢复平静 |

宿主用 `lazySampler(model, clip)` 播放 `../baked/<id>.glb`，保持动作原有的表情轨。独立表情可单独预览，动作中无需再次覆盖眼皮或嘴型。事件标记只表达演出时序，资产不做触发或持久化。

## 接入与关键帧

原 32 段动作及 35 张表情保持原序。前一组互动继续占用互动动作 0–7、全局表情 35–40，本组使用互动动作 8–15、全局表情 41–48，均从 0 计数。下表时间从各自片段开头算起。左右按角色自身区分，正面镜头下角色左手在画面右侧。全部 38 个标记均保存在入口和各自 GLB 的 `animations[0].extras.markers`。

| 动作 | 标记时间（秒） | 画面与同步 |
| --- | --- | --- |
| 悲伤 | `sad.hold` 1.80，`sad.wipe` 3.10，`sad.dry` 3.70 | `Hand_L` 从泪珠向脸侧擦过，泪珠随之收起 |
| 沮丧 | `spirit.drop` 0.80，`arms.drop` 1.50，`breath.release` 2.90 | 眼神先垂下，手臂跟着下落 |
| 无聊 | `bored.swing` 1.90、3.40，`bored.plant` 4.20 | `Foot_L` 轻摆两次，第二次幅度较小，最后落地 |
| 焦虑 | `palms.meet` 1.20，`palms.rub` 1.50，`palms.release` 3.60 | 双手在铃铛下方搓动，过渡由手心轨道控制 |
| 恐惧 | `fear.retreat` 0.90，`fear.cover` 1.40，`fear.shiver` 1.60，`fear.peek` 2.90 | 根骨沿深度后退约 98 毫米，双手抱头，睁一只眼试探，最后回原位 |
| 烦躁 | `stamp` 1.10、1.60、2.00 | `Foot_R` 三次落地，音效按时间依次触发，同名标记不可去重 |
| 失望 | `hope.offer` 1.00，`hope.wait` 1.50，`hope.fade` 2.40，`hope.lower` 2.60 | `Hand_R` 保持向前，等到笑容消失后才垂下 |
| 孤独 | `alone.far` 1.60，`alone.lower` 3.90，`alone.breathe` 4.50，`alone.recover` 6.10 | 转向远处，静静等一会儿，调整呼吸，自己回正 |

## 验收与复现

按每秒 30 帧烘焙，每段都保留首尾采样，共 1,208 个姿势。视频以每段的左闭右开区间播放，共 1,200 帧。核验使用桌宠采样器和原模型。每个 GLB 均有 47 条同名同尺寸轨道，glTF 校验无错误和警告。前一组 8 个文件的 SHA-256 与其原审片记录相符。

每个烘焙姿势均重算蒙皮后的面法线、顶点方向和圆手到网格三角形的距离。圆手按刚性球体处理，排除与该手连在一起的本侧袖子。另以每秒 240 次采样检查两手间距和鞋底高度。未检出翻面、退化面或法线反向。搓手时两手最小净距约 0.12 毫米，抱头时两手离头侧不到 0.6 毫米。三次跺脚都在着地帧。帧间鞋底最大离地或下沉误差约 0.55 毫米，出现在后退换脚时。检查覆盖本组原生动作及表情，宿主主动混合其他动作时需按实际混合结果另行判断。

在 `desktop-pet` 下执行以下命令。生成器使用相邻的 `model-studio` 工程。`--negative` 选择本组，烘焙命令末尾可追加动作 id。检查命令带 id 或 `--quick` 时仅诊断，不覆盖完整记录。

```sh
node assets/rig/affect/bake.mjs --negative
node assets/rig/affect/negative/check.mjs
node assets/rig/affect/render.mjs --negative faces first second detail acting size
node assets/rig/affect/render.mjs --negative --movie
```
