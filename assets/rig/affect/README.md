# 互动动作和表情

**2026-12-17 已定版，可打独立 macOS 预览包。** 8 段 GLB 共 1,021,220 字节，每段对应原角色的 47 条轨道。已检查 1,148 个采样姿势（包含每段末帧）、6 个独立表情和原剧情中 51 个道具复位状态。各段哈希及测量值见 [验收结果](review/checks.json)。打包前如重新生成了动画，请针对新文件重跑验收。

入口在 `../affect.js`。全为增量，原目录索引保持原样。`affectMotions` 的 `pose(t)` 接受归一化进度 0 到 1，返回 `body, face, lift`。`duration`、`markers[].at` 以秒计。左右均指观众方向，骨骼名跟随角色自身。

| id | 秒 | 表演与衔接 |
| --- | ---: | --- |
| NuzzleL / NuzzleR | 2.4 | 靠向观众左 / 右，享受轻抚，再放松回正。可循环，松开时由宿主淡回站姿 |
| QuietCompany | 12 | 清醒的陪伴，轻呼吸、回看，首尾可接 |
| MakePeace | 4.6 | 背身回望，眉先松，半步试探，再靠近 |
| PointClue | 4.6 | 拿出地图，2.40 秒 `map.point` 碰红叉，抬眼求助，收图 |
| InviteSoft | 3.4 | 轻招一下，停下来等，自己收手 |
| Recognize | 3.8 | 眼神先变，身体前倾，收着挥手 |
| ReceiveGift | 4.8 | 1.60 秒 `gift.receive` 接稳小半块，护在胸前，抬眼致意 |

`affectExpressions` 为有序的 `[label, face]` 数组，依次是舒服、气消一半、专心听、认出你、小失落、思考。表情参数补全至现有 `neutral` 的全部字段。

## 道具约定

仅 `PointClue` 用 `Wrapper`，`ReceiveGift` 用 `Dorayaki` 的 `Small`。两者沿用已有 Spine 挂点，角色和道具按同一进度采样。`applyAffectProp(id,t,objects)` 接收归一化进度和现有舞台的 `[{id,object,players}]`，先按原舞台规则清场再调用。它不会写存档。接饼时只能显示同一份小半块，开始后不要叠加另一份拖动图，接稳也不代表吃完。结束时小半块仍捧在身前，交由宿主接下个镜头或淡出。

两段持物动作额外返回 `grip`，需要在肩肘修形后应用掌心目标。`MakePeace` 在烘焙时加入了落脚校正。桌宠应使用同目录下 `baked/<id>.glb`，以原 `lazySampler(model,clip)` 按秒播放身体和表情，再调用上面的道具函数。每段只含轨道和绑定用占位数据，角色、点心、地图均复用原文件。

| 事件 | 帧号，首帧为 0 | 宿主处理 |
| --- | ---: | --- |
| `map.open` | 33 | 地图摊平，使用原 `Wrapper` 的 `PaperMap` 画面与 `PageEast` 折页 |
| `map.point` | 72 | `Hand_L` 接触 `MapEast`，墨线位于纸张局部坐标 `[.096,.042,.002]` 米。此处只做求助表演，不推进地图主剧情 |
| `map.ask` | 93 | 目光回到观众，红叉重新露出 |
| `gift.receive` | 48 | 双手同时接稳，仅实际分饼分支可在跨过这个标记时结算一次 |
| `gift.hold` / `gift.look` / `gift.thanks` | 72 / 99 / 120 | 收到胸前、看向你、点头致谢，不重复结算 |

## 复查

从 `desktop-pet` 路径执行。离线工具复用相邻 `model-studio` 工程的原始角色、修形器与几何检查，运行时无需引入这些工具。仅打包 8 个 GLB 及入口所引用的运行时代码。审片文件、生成脚本和原始模型不随这批增量分发。

`node assets/rig/affect/bake.mjs` 生成动画，可在末尾追加动作 id。`node assets/rig/affect/check.mjs` 用桌宠的采样器绑定实际模型并逐帧检查。`node assets/rig/affect/render.mjs faces first second detail acting size` 渲染审片图，改用 `--movie` 生成 30 帧每秒的无声预览。

[完整动作预览](review/preview.mp4) · [六种表情](review/faces.png) · [轻抚、陪伴与和好](review/first.png) · [求助、邀请、认出与接饼](review/second.png) · [肩肘和道具侧面](review/detail.png) · [关键帧](review/acting.png) · [小尺寸陪伴和表情](review/size.png) · [逐帧检查结果](review/checks.json)
