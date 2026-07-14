# Model Deck

Model Deck 是一个面向 [Codex++](https://github.com/BigPizzaV3/CodexPlusPlus) 的单文件用户脚本，通过官方菜单提供模型矩阵、Fast 切换和全局预设。

将鼠标移到输入框下方显示当前模型和推理强度的按钮上，停留约 `300ms` 即可打开 Model Deck；直接点击该按钮仍会打开官方模型菜单。

默认收起 `5.5 及以下`，界面保持紧凑：

![Model Deck 默认折叠旧模型的模型矩阵](assets/model-deck-overview.png)

右键预设重命名以及删除：

![Model Deck 右键预设重命名以及删除](assets/model-deck-preset-actions.png)

## 功能范围

- 在官方模型按钮上悬停 `300ms` 打开面板；官方菜单打开时面板关闭，面板打开时不会与官方菜单同时占用交互。
- 模型矩阵只从与官方请求相关联的 `model/list` 响应构建。推理深度按每个模型的能力动态显示，不支持的组合保持禁用。
- `5.5`、`5.4` 和 `5.4 Mini` 默认在当前会话内折叠；Codex Auto Review 不包含在矩阵中。
- 闪电按钮通过官方菜单切换 Fast/Standard；目标模型不支持 Fast 时按官方能力回落到 Standard。
- `+` 保存官方菜单回读确认后的模型、推理深度和 Fast 状态。默认数字名称始终复用最小空缺正整数。
- 预设在同一应用来源下全局共享且不限数量：单击应用、拖动排序、悬停向上预览，右键或 macOS `Control + 单击`打开 Rename/Delete。
- 无效预设不会部分应用，也不会自动猜测替代配置；它仍可预览、重命名和删除。
- 所有配置变更都经由官方菜单执行并再次回读确认；脚本不修改 React 私有状态。

## 安装

原始下载地址：

`https://raw.githubusercontent.com/0xTotoroX/model-deck/main/model-deck.js`

### macOS / Linux

安装路径：`~/.config/Codex++/user_scripts/model-deck.js`

```bash
mkdir -p "$HOME/.config/Codex++/user_scripts"
curl -fL 'https://raw.githubusercontent.com/0xTotoroX/model-deck/main/model-deck.js' \
  -o "$HOME/.config/Codex++/user_scripts/model-deck.js"
```

### Windows

安装路径：`%APPDATA%\Codex++\user_scripts\model-deck.js`

```powershell
$target = "$env:APPDATA\Codex++\user_scripts\model-deck.js"
New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
Invoke-WebRequest "https://raw.githubusercontent.com/0xTotoroX/model-deck/main/model-deck.js" -OutFile $target
```

文件放好后，在 Codex++ 的“本地脚本”或“脚本市场”页面刷新本地清单，启用 `model-deck.js`，再执行“重新加载用户脚本”。

### 首次安装

官方 `model/list` 通常在启动期返回。首次热加载脚本后如果面板仍在等待模型数据，请正常退出 ChatGPT，再由 Codex++ 启动 ChatGPT；不要用伪造能力数据绕过这一步。

## 非目标

- 不接管或复制 Codex Auto Review。
- 不绕过官方菜单直接写入 React 状态，也不把界面文字当作模型能力来源。
- 不为无效预设猜测相近模型、推理深度或 Fast 状态。
- 不增加预设数量限制、分组、导入导出或独立管理页。

## 开发

```text
assets/                       README 截图
src/index.js                  唯一运行时源码
scripts/build.mjs             唯一构建入口
model-deck.js                 生成的根目录安装产物
tests/                        生命周期、官方桥接、交互与发布契约
docs/superpowers/specs/       已批准的交互设计
docs/superpowers/plans/       TDD 实施与发布记录
LICENSE                       MIT 许可证
```

```bash
npm ci
npm test
npm run build
npm run check
```

`npm run build` 从 `src/index.js` 生成根目录 `model-deck.js`；不要手工编辑生成产物。

## 许可证

[MIT](LICENSE) © 2026 0xTotoroX
