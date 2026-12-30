# 迷蝶 MiDie 🦋

[旅行工作台的自动进化与六城测试](docs/自动进化.md) · 打开 /trips 查看换场策略、用时对照及历史决策。

> 会做梦的文旅智能伙伴 —— 行程规划 × 博物馆深度内容 × 真实地图知识图谱 × 自进化记忆

![stack](https://img.shields.io/badge/stack-Next.js%2015%20%2B%20TypeScript-000?style=flat&logo=next.js)
![license](https://img.shields.io/badge/license-MIT-green?style=flat)
![llm](https://img.shields.io/badge/LLM-OpenAI%20兼容%20%2F%20Anthropic%20%2F%20演示模式-violet?style=flat)
![key](https://img.shields.io/badge/API%20Key-零%20Key%20可用-blue?style=flat)

迷蝶是一个**开源、本地优先、真正可用**的文旅 AI 产品。青花瓷配色（瓷白 × 霁蓝），每座城市有自己的主题色与印章徽章。

## ✨ 功能

| 模块              | 说明                                                                                                                                               |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 💬 **对话**       | ChatGPT 式布局；说「三天两晚的西安」直接生成带时间轴的行程卡片，可随时让 AI 调整                                                                   |
| 🏛️ **博物馆深读** | 内置故宫、国博、陕历博、苏博、湘博、上博六大馆的文物故事、镇馆看点、参观路线与实用提示，配真实文物照片                                             |
| 🗺️ **地图图谱**   | 知识图谱画在真实经纬度投影上（城市按地理落点，纯节点无边界线）；75+ 节点 / 130+ 关系边                                                             |
| 🌱 **图谱生长**   | 你在聊天里提到的新博物馆/文物/去处，会自动被吸收进图谱——discover → enrich → locate → link → persist 五步 Workflow，LLM 富化、演示模式启发式兜底    |
| 🌙 **做梦自进化** | 每晚回放对话与记忆：纠错、合并、提升、补缺、归档；进化完全隐式（无 👍👎），由蝴蝶的振翅与光晕默默呈现                                              |
| 🌐 **联网检索**   | 问到未覆盖的城市 → 实时检索并自动并入知识库与图谱；要照片时联网检索实拍图（服务端兜底，卡片必达）                                                  |
| 🚄 **实时车次**   | 对接 12306 官网余票+票价接口，城市间车次/时刻/余票/各席别票价实时查询渲染成卡片；说出时间/预算约束，AI 挑最优车次并说明理由；飞机/汽车联网检索参考 |

## 🚀 快速开始

```bash
npm install
npm run dev        # 开发模式
# 或
npm run serve      # 生产模式（build + start，无编译等待）
# 打开 http://localhost:3300
```

**无需任何 API Key**：演示模式内置行程规划、博物馆讲解、做梦引擎与图谱启发式富化，开箱即全功能可用。

Docker 一键部署：

```bash
docker build -t midie .
docker run -d -p 3300:3300 -v midie-data:/app/data --name midie midie
```

### 连接真实大模型（可选）

进入「设置」页，选择服务商填入 Key 即可：

| 服务        | Base URL 示例                                       |
| ----------- | --------------------------------------------------- |
| DeepSeek    | `https://api.deepseek.com/v1`                       |
| OpenAI      | `https://api.openai.com/v1`                         |
| 通义千问    | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| 本地 Ollama | `http://localhost:11434/v1`                         |
| Anthropic   | 原生 Messages 接口                                  |

所有配置保存在本地 SQLite（`data/midie.db`），不上传任何地方。

## 🧠 架构

```
src/
├── app/
│   ├── api/
│   │   ├── chat/            # 对话主循环（回复后后台触发图谱生长）
│   │   ├── atlas/           # ingest / dynamic / workflow —— 图谱吸收与运行日志
│   │   ├── signal/          # 隐式信号（停留、追问、复制……无按钮）
│   │   ├── dream/  memory/  sessions/  settings/
│   ├── atlas/               # 地图图谱页（全国视图 / 城市子图）
│   ├── dream/               # 梦境日志
│   ├── memory/              # 记忆与技能
│   └── settings/            # 设置
├── lib/
│   ├── db.ts                # SQLite（node:sqlite，零原生依赖）
│   ├── llm.ts               # 统一 LLM 入口：demo / OpenAI 兼容 / Anthropic
│   ├── planner.ts           # 行程规划（LLM / 演示双路径）
│   ├── museum-data.ts       # 六大馆知识库
│   ├── atlas-data.ts        # 静态图谱（城市/博物馆/文物/主题/人物 + 关系边）
│   ├── atlas-map.ts         # 经纬度投影 + 城市 gazetteer
│   ├── atlas-store.ts       # 服务端图谱存储 + 节点成长 Workflow
│   ├── atlas-merge.ts       # 客户端纯函数合并（静态 + 动态）
│   ├── memory.ts            # 四层记忆 + 技能库 + 偏好画像
│   ├── dream.ts             # 做梦引擎（五种记忆动作 + 梦境报告）
│   └── scheduler.ts         # 夜间定时做梦（node-cron）
└── components/              # 蝴蝶 Logo / EvoButterfly / 卡片 / Toast
```

## 🌱 节点成长 Workflow

每次对话结束后，后台异步执行（不阻塞回复）：

1. **discover** —— 从对话文本发现候选实体（城市前缀 + 博物馆/文物/景点后缀）
2. **enrich** —— LLM 补全类型、一句话简介、城市落点、关系建议；演示模式或未配置时启发式兜底
3. **locate** —— 实体落到 gazetteer 真实城市坐标（动态城市节点 + located 边）
4. **link** —— 建关系边（LLM 建议 + 主题呼应 + 馆藏/出处推断）
5. **persist** —— 写入图谱并记录运行日志

手动触发：`POST /api/atlas/ingest { "text": "..." }`；查看历史：`GET /api/atlas/workflow`。

## 🌙 做梦机制

参考 [Anthropic agent-memory 工程实践](https://anthropic.com/engineering/components-of-agent-memory) 与
[claude-cookbooks dreaming 工作流](https://github.com/anthropics/claude-cookbooks/blob/main/managed_agents/CMA_dreaming_with_a_dynamic_workflow.ipynb)：

```
会话记录 → dream 提炼 → 记忆笔记 / 技能库 / 偏好画像
        → dream 合并 → 知识库 Wiki
        → dream 提升 → 启动上下文（每次会话预载注入）
```

1. **回放**：读取近期会话转录、隐式信号与全部记忆
2. **五种动作**：correct / merge / promote / add / archive
3. **梦境报告**：跨会话洞察 + 记忆变更清单 + 知识缺口，可在「梦境日志」审阅后应用
4. **输入不可变**：旧记忆归档而非删除，每场梦的变更可追溯、可版本回滚

进化过程完全隐式：界面没有任何打分按钮，只有蝴蝶的振翅、光晕与羽化暗示它正在成长。

## 🗺️ 图谱的地图观

地图图谱只渲染**节点与故事弧线**：城市按真实经纬度落点（等距圆柱近似投影）， optionally 极淡的经纬网格，不渲染任何陆地轮廓、岛屿与河流——地图只是坐标的容器，不是表达的载体。

## 🛠️ 技术栈

- [Next.js 15](https://nextjs.org)（App Router + Route Handlers + instrumentation cron）
- TypeScript；零运行时原生依赖（SQLite 用 Node 内置 `node:sqlite`）
- LLM 裸 `fetch` 接入（OpenAI 兼容 + Anthropic Messages + **SSE 流式**），无 SDK 锁定
- 纯手写 CSS：青花瓷配色、玻璃拟态、SVG 蝴蝶动效

## ⚡ 性能与质量

- **流式响应**：对话回复逐字上屏（SSE），工具执行阶段有状态提示，卡片产出即时渲染
- **缓存**：12306 票价 10 分钟缓存；未覆盖城市检索结果 30 分钟缓存；站名码表常驻
- **降级链**：模型流式异常自动退回缓冲请求；网页检索 Bing → 百度双源；12306 失败 60s 冷却保护
- **可观测**：`/api/health` 暴露运行状态、内存、检索源健康度与最近事件；工具耗时全量日志
- **测试**：`npm test` 36 个单元测试（直跑 TS 源码，零工具链）+ `npm run test:smoke` 端到端冒烟；CI 每次 push 全量拦截
- 详见 [CHANGELOG](CHANGELOG.md)

## 📚 文档

- [用户文档](docs/用户文档.md) —— 功能指南、LLM 配置、FAQ、例句收藏
- [开发手册](docs/开发手册.md) —— 架构与数据层、图谱 Workflow、12306 对接细节、API 参考、二次开发指南

## 📄 License

MIT
