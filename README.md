# 迷蝶 MiDie 🦋

> 会做梦的文旅智能伙伴 —— 行程规划 × 博物馆深度内容 × 自进化记忆

![stack](https://img.shields.io/badge/stack-Next.js%2015%20%2B%20TypeScript-000?style=flat&logo=next.js)
![license](https://img.shields.io/badge/license-MIT-green?style=flat)
![llm](https://img.shields.io/badge/LLM-OpenAI%20兼容%20%2F%20Anthropic%20%2F%20演示模式-violet?style=flat)

迷蝶是一个开源、本地优先的文旅 AI 产品。它可以：

- 🗺️ **行程规划** —— 说出城市与天数，生成带时间轴、可反馈的结构化行程卡片
- 🏛️ **博物馆深度内容** —— 内置六座顶级博物馆的文物故事、看点、路线与实用提示
- 🌙 **做梦式记忆进化** —— 每晚回放对话与记忆：纠错、合并、提升、补缺，越用越懂你
- 🦋 **ChatGPT 式简洁界面** —— 深色梦境美学，精致的动效与卡片交互

## 快速开始

```bash
npm install
npm run dev
# 打开 http://localhost:3300
```

**无需任何 API Key** 即可体验全部功能（演示模式内置行程/博物馆/做梦逻辑）。

### 连接真实大模型（可选）

进入「设置」页面，支持：

| 服务 | Base URL 示例 |
|---|---|
| DeepSeek | `https://api.deepseek.com/v1` |
| OpenAI | `https://api.openai.com/v1` |
| 通义千问 | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| 本地 Ollama | `http://localhost:11434/v1` |
| Anthropic | 原生接口，直接选 Anthropic |

所有配置保存在本地 SQLite（`data/midie.db`），不上传任何地方。

## 架构

```
src/
├── app/                    # Next.js App Router
│   ├── api/                # chat / sessions / dream / memory / feedback / settings
│   ├── page.tsx            # 对话（ChatGPT 式布局）
│   ├── dream/              # 梦境日志
│   ├── memory/             # 记忆与技能
│   └── settings/           # 设置
├── lib/
│   ├── db.ts               # SQLite（node:sqlite，零原生依赖）
│   ├── llm.ts              # 统一 LLM 入口：demo / OpenAI 兼容 / Anthropic
│   ├── museum-data.ts      # 博物馆知识库（故宫/国博/陕历博/苏博/湘博/上博）
│   ├── memory.ts           # 四层记忆：note → wiki → context + 技能库 + 偏好画像
│   ├── planner.ts          # 行程规划（LLM / 演示双路径）
│   ├── dream.ts            # 做梦引擎（五种记忆动作 + 梦境报告）
│   └── scheduler.ts        # 夜间定时做梦（node-cron）
└── components/             # 蝴蝶 Logo / 卡片 / Toast / 应用壳
```

### 做梦机制（对齐 Anthropic agent-memory / dreaming 思路）

参考 [Anthropic 工程博客](https://anthropic.com/engineering/components-of-agent-memory) 与
[claude-cookbooks dreaming 工作流](https://github.com/anthropics/claude-cookbooks/blob/main/managed_agents/CMA_dreaming_with_a_dynamic_workflow.ipynb)：

1. **回放**：读取近期会话转录、用户反馈与全部记忆
2. **五种动作**：correct（纠错）/ merge（合并）/ promote（提升到启动上下文）/ add（新增洞见）/ archive（归档过时）
3. **产出梦境报告**：跨会话洞察 + 记忆变更清单 + 知识缺口，可在「梦境日志」审阅后手动应用（默认自动应用，可关闭）
4. **输入不可变**：旧记忆归档而非删除，每场梦的变更可追溯

### 记忆四层结构

```
会话记录（transcripts）
   ↓ dream 提炼
记忆笔记（notes）── 技能库（skills）── 偏好画像（taste）
   ↓ dream 合并
知识库 Wiki（wiki）
   ↓ dream 提升
启动上下文（context，每次会话预载注入）
```

## 技术栈

- [Next.js 15](https://nextjs.org)（App Router + Route Handlers + instrumentation cron）
- TypeScript，零运行时原生依赖（SQLite 用 Node 内置 `node:sqlite`）
- LLM 裸 `fetch` 接入，无 SDK 锁定
- 纯手写 CSS：深色玻璃拟态 + 渐变动效

## License

MIT
