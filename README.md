# QuadPads

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Obsidian 工作台积木：按「紧急 / 重要」排任务的四象限看板，以及随手记便签本。零外部依赖，两个模块可独立安装，也能嵌进笔记正文。

任务分类方法即艾森豪威尔矩阵（Eisenhower Matrix，也叫紧急—重要矩阵）。

> **这是源码总仓** `daniel0128/obsidian-quadpads`，不用于安装。用户安装请选下面对应的分发仓库（BRAT 填 `daniel0128/<仓库名>`）。

## 三个分发包

| 包 | 仓库 / 插件 id | 显示名 | 适用 |
| --- | --- | --- | --- |
| 全量包 | `obsidian-quadpads-full` / `quadpads-full` | **QuadPads Full** | 两个模块都要，且想用开关单独启停 |
| 四象限包 | `obsidian-quadpads-quadrant` / `quadpads-quadrant` | **QuadPads Quadrant** | 只要四象限 |
| 随手记包 | `obsidian-quadpads-pad` / `quadpads-pad` | **QuadPads Pad** | 只要随手记 |

三包共用同一套数据约定与正文代码块，可在同一个库里组合安装单模块包；全量包与单模块包不要同时启用。仅支持桌面端。

## 安装

### BRAT（推荐用于测试版）

设置 → 第三方插件 → BRAT → Add beta plugin → 填 `daniel0128/obsidian-quadpads-full`（或 `-quadrant` / `-pad`）。

### 从社区插件目录

设置 → 第三方插件 → 浏览 → 搜 `QuadPads Full` / `QuadPads Quadrant` / `QuadPads Pad` → 安装并启用。

### 手动安装

1. 从对应分发仓库的 [Releases](https://github.com/daniel0128/obsidian-quadpads-full/releases) 下载 `main.js`、`manifest.json`、`styles.css`。
2. 放到库的 `.obsidian/plugins/<插件 id>/` 目录。
3. 设置 → 第三方插件 → 启用对应插件。

### 试用示例库

```bash
npm install
npm run vault
```

生成 `dist/QuadPads-Vault/`，用 Obsidian「打开其他库」选中它即可，里面带 4 条示例项目与全量包。

## 四象限（`QuadPads Full` / `QuadPads Quadrant`）

左侧栏的网格图标，或命令面板搜「打开四象限」。也可以在笔记正文里写 `quadpads-quadrant` 代码块。

| 操作 | 方式 |
| --- | --- |
| 换象限 | 按住卡片拖到另一格，松手即改写 `quadrant` 字段 |
| 打开笔记 | 点卡片标题 |
| 删除 | 点右上角 `×` → 变「确认删除？」→ 再点一次。走回收站 |
| 移出象限 | 拖到底部「未分类」区，清空 `quadrant` 字段 |
| 新增 | 视图底部表单。标题回车添加，描述 `Ctrl+Enter` 添加，`Esc` 清空 |

看板只读取设置里指定的文件夹（默认 `20-项目`）。笔记缺 `quadrant` 字段或取值不在四个象限里，会掉到「未分类」区。

## 随手记（`QuadPads Full` / `QuadPads Pad`）

左侧栏的笔记本图标，或命令面板搜「打开随手记」。也可以在笔记正文里写 `quadpads-pad` 代码块。

| 操作 | 方式 |
| --- | --- |
| 记一条 | 点「+」展开表单。题目回车记录，详情 `Ctrl+Enter` 记录，`Esc` 取消 |
| 草稿 | 填了不点「记录」不会产生任何文件。嵌在正文时草稿存在那篇笔记里，切走、关标签页、重启都不丢；侧栏里的草稿只在内存，关掉就没了 |
| 展开详情 | 详情超过 4 行会折叠，点一下展开，再点收起 |
| 修改 | 鼠标移到卡片上，点内容右侧的 `✎` → 就地编辑 → 「保存修改」。只改标题和正文，其余 frontmatter 保留，文件名不动。没有详情的卡片，图标在标题行 |
| 存为笔记 | 点「保存为笔记」→ 选类别 → 「确认保存」。原卡片进回收站 |
| 删除 | 两步确认，走回收站。确认期间编辑图标和「保存为笔记」会收起来 |

点「记录」之后才会在随手记文件夹（默认 `05-随手记`）里创建文件，每条一个。「保存为笔记」只按选定类别归档，不额外写象限或项目字段。

## 嵌进笔记正文

两个模块都能直接写进任何笔记的正文，不必占侧栏：

````markdown
```quadpads-quadrant
```

```quadpads-pad
```
````

四象限代码块的内容留空即可。随手记代码块的内容由插件接管，用来存没记完的草稿，别手写。实时预览和阅读视图都能渲染，一个笔记里可以放多个。单模块包只注册自己那个代码块。

侧栏和正文是同一份数据：任何一边新增、拖拽、删除，另一边立刻刷新。

## 全量包的模块开关

只有 `QuadPads Full` 有这两个开关：设置 → 第三方插件 → **QuadPads Full** → **模块**。

| 开关 | 关掉后 |
| --- | --- |
| 启用四象限 | 左侧栏网格图标消失，已打开的四象限视图自动关闭 |
| 启用随手记 | 左侧栏笔记本图标消失，已打开的随手记视图自动关闭 |

开关即时生效，不用重启 Obsidian。命令面板里的「打开四象限」「打开随手记」仍然存在，模块停用时执行会提示「已停用，可在设置里开启」。关掉某个模块**不会动任何数据**。

单模块包不需要开关：装哪个就只有哪个，设置页也只显示对应项。

## 设置

设置 → 第三方插件 → 对应插件名。单模块包只显示与本模块相关的项。

| 项 | 默认 | 说明 |
| --- | --- | --- |
| 启用四象限 / 启用随手记 | 开 | 仅全量包，见上一节 |
| 四象限读取的文件夹 | `20-项目` | 留空读整个库 |
| 随手记卡片文件夹 | `05-随手记` | |
| 默认类别 | `10-收件箱` | 保存为笔记时下拉框的默认值 |
| 排除的文件夹 | `00-工作台, 90-模板, 99-附件` | 类别下拉里不显示 |
| 象限取值 | `重要且紧急, 重要不紧急, 紧急不重要, 不重要不紧急` | 顺序固定：左上、右上、左下、右下 |
| 默认象限 | `重要不紧急` | |
| 标题 / 描述 / 象限 / 状态 / 截止字段 | `title` / `desc` / `quadrant` / `status` / `due` | frontmatter 字段名 |

象限取值支持改成英文，比如 `Do First, Schedule, Delegate, Eliminate`——只要和笔记里的字段值一字不差。

## 数据约定

四象限卡片读取的 frontmatter：

```yaml
---
title: "周五前交季度复盘"
desc: "已经拖了两周"
quadrant: "重要且紧急"
status: 待启动
due: 2026-12-26
---
```

随手记卡片文件：

```yaml
---
title: "改进设计"
created: "2026-12-22 02:33"
---

详情正文
```

## 开发

```bash
npm install
npm run dev            # 监听构建（全量包）
npm run build          # 类型检查 + 三套产物构建
npm run test           # 单元测试
npm run release        # 发布检查
npm run vault          # 打包成可打开的示例库
```

三套发布产物在 `dist/variants/quadpads-{full,quadrant,pad}/`，变体定义在 `variants.json`，发布流水线在 `.github/workflows/release.yml`。

调试时把对应变体的 `main.js`、`manifest.json`、`styles.css` 拷到库的 `.obsidian/plugins/<插件 id>/`，或在库里建软链。

## 隐私

插件不联网，不收集任何数据。所有文件操作都在本地库内完成。删除一律走 Obsidian 回收站，可恢复。

## License

MIT
