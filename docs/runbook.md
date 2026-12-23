# QuadPads 测试执行 Runbook

面向执行者（含 Agent）的操作流程。路径用占位符表示，实际值在执行环境提供；测试结论写在各测试库内的 `测试检查清单.md`，不进开源仓库。

## 前置

1. 三个空库已建立并注册到 Obsidian（各只有一篇「欢迎」）：
   - `<PAD_VAULT>`：随手记库
   - `<QUADRANT_VAULT>`：四象限库
   - `<COMBO_VAULT>`：组合测试库
2. `gh` 已登录，三个卫星仓 `daniel0128/obsidian-quadpads-{full,quadrant,pad}` 存在且已有同版本 release。
3. Obsidian 桌面端可用（桌面端专用，`isDesktopOnly: true`）。

## 分支与发布门禁

- 开发只在 `dev` 进行；远端 `main` 受保护（禁直接 push，须经 PR + `verify` 检查通过，含管理员）。
- 合并 `dev → main`：PR + Squash and merge，使 `main` 每个版本一个线性提交。
- 门禁分两层：**CI 门禁**（`npm test` + `npm run release` + 三变体构建）与**人工门禁**（三库 `测试检查清单.md` 全部通过）；后者记在库内，CI 无法读取。决策见 `docs/adr/0001-branching-and-release.md`。
- 发布：在 `main` 的合并提交上打与 `manifest.json` 一致的无 `v` 前缀 tag（如 `0.2.0`）并推送。`release.yml` 只由 tag 触发，校验版本号一致且 tag 指向的 commit 在 `main` 历史中，随后投递三卫星仓并建 release；禁止 `workflow_dispatch` 手动发版。

## 流程

### 1. 安装（BRAT）

| 库 | BRAT 填写 |
| --- | --- |
| `<PAD_VAULT>` | `daniel0128/obsidian-quadpads-pad` |
| `<QUADRANT_VAULT>` | `daniel0128/obsidian-quadpads-quadrant` |
| `<COMBO_VAULT>` | 阶段 A：`daniel0128/obsidian-quadpads-quadrant` + `daniel0128/obsidian-quadpads-pad`；阶段 B：`daniel0128/obsidian-quadpads-full`（先卸载 A 的两个包） |

每装完一个库，确认插件已启用、无控制台报错。

### 2. 阶段 0：空白基线

逐库执行 `docs/test-plan.md` 的 S0-1 ~ S0-5。重点确认**启用插件后库里仍只有「欢迎」一篇**，以及单模块包的设置页和命令面板干净。

### 3. 阶段 1：灌入固定数据

```bash
node scripts/seed-test-data.mjs "<PAD_VAULT>" --profile pad
node scripts/seed-test-data.mjs "<QUADRANT_VAULT>" --profile quadrant
node scripts/seed-test-data.mjs "<COMBO_VAULT>" --profile combo
```

脚本幂等；重复执行不会制造重复文件。

### 4. 执行用例

按 `docs/test-plan.md` 逐条执行 P / Q / C / X / U 组，在测试库内 `测试检查清单.md` 记录每条的「通过 / 失败 / 阻塞」与现象。

强度要求：完成 200 张随手记卡片与 100 个象限条目的渲染与新增操作，以及 280 px 窄侧栏检查。

### 5. 缺陷循环

1. 记录缺陷（库、用例编号、复现步骤、期望 / 实际、截图描述）。
2. 在 `dev` 分支修复源码 → 升 patch 版本 → `npm run release` → 提交并推送 `dev`（CI 自动跑）→ 按人工门禁重测受影响用例 + U-3 升级路径。
3. 全部通过后开 `dev → main` PR（Squash and merge），在 `main` 上打同号 tag 触发 `release.yml` 同步三仓。
4. BRAT 更新 → 复核 U-3 与受影响用例。

## 结果记录模板（写入各测试库）

```markdown
# 测试检查清单

- 版本：0.1.0
- 日期：YYYY-MM-DD
- 安装包：quadpads-pad / quadpads-quadrant / quadpads-quadrant+quadpads-pad / quadpads-full

| 编号 | 结果 | 备注 |
| --- | --- | --- |
| S0-1 | 通过 | 启用后无新文件 |
| P-1 | 失败 | 现象… |
```
