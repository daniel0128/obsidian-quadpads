# QuadPads 测试执行 Runbook

面向执行者（含 Agent）的操作流程。路径用占位符表示，实际值在执行环境提供；测试结论写在各测试库内的 `测试检查清单.md`，不进开源仓库。

## 前置

1. 三个空库已建立并注册到 Obsidian（各只有一篇「欢迎」）：
   - `<PAD_VAULT>`：随手记库
   - `<QUADRANT_VAULT>`：四象限库
   - `<COMBO_VAULT>`：组合测试库
2. `gh` 已登录，三个卫星仓 `daniel0128/obsidian-quadpads-{full,quadrant,pad}` 存在且已有同版本 release。
3. Obsidian 桌面端可用（桌面端专用，`isDesktopOnly: true`）。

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
2. 修复源码 → 升 patch 版本 → `npm run release` → 推送 tag `0.1.x` 触发 `release.yml` 同步三仓。
3. BRAT 更新 → 只重测受影响用例 + U-3 升级路径。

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
