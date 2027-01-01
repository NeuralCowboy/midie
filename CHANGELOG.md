# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循语义化版本。

## [0.2.1] - 2026-12-28

### 新增

- **演示模式大脑（`demo-brain.ts`）**：意图路由与解析全部收拢为纯函数（有单测锁行为）——城市识别扫全部 gazetteer 城市而非硬编码 5 城；不命中就追问，**绝不静默给错答案**（旧版问成都给北京行程、问湖北博物院给上博卡片，已废除）；工具返回的总结改用真实数据编排（行程逐日、博物馆看点/镇馆文物、车次数量）
- **Git 钩子**：`.githooks/` pre-commit（typecheck+单测）/ pre-push（+lint），`npm install` 自动配置，零依赖
- gazetteer 补广州

### 修复

- **CI/demo 模式冒烟红 4 项的根因**：`coverage()` 只数 DB 动态节点、不算代码内静态图谱，导致西安这类已覆盖城市被误判为「未覆盖」——白白联网检索（最长 6s）并注入检索摘要短路 demo 工具调用；现在静态+动态合并计数，已覆盖城市零检索直达
- demo 意图路由重排：联网检索摘要兜底排到行程/博物馆/记忆意图之后，明确意图优先走工具
- demo 知识库未命中不再回「已经为你安排好啦」这类无卡套话，改为诚实兜底+能力说明
- `npm ci` 在非 git 环境（Docker 构建、tarball）会因 prepare 里的 `git config` 失败而崩——改走 `scripts/setup-hooks.mjs`，非 git 环境静默跳过
- `next start` 与 `output:"standalone"` 不兼容（警告且不读 standalone 产物）；`npm run start/serve` 统一走 `scripts/serve.mjs`（build → 拷入静态资源 → 起 standalone server）
- 对话再加两道服务端兜底：明确要求「记住 X」而模型没调 remember 工具时自动落库并出卡（回复里说「记下了」才有事实支撑，冒烟实测模型会口头答应却漏调工具）；明确跨城交通意图且解析出两城、模型却没调 query_transport 时自动查 12306 出车次卡

### 变更

- **对话页渲染性能**：SSE delta 用 rAF 合并渲染（高频事件不再逐条 setState）；`MdText` 解析结果 useMemo 缓存；历史消息行 `React.memo` 化——流式期间历史消息零重渲染
- git 钩子自带 node 发现（PATH → node-portable 回退），node 不在系统 PATH 的机器上钩子也能真正生效
- 单元测试增至 44 例；`_hooks.mjs` 解析钩子加候选链（.ts/.tsx/index.ts）与指向性报错

## [0.2.0] - 2026-12-28

质量与性能大修：感知延迟、质量地基、健壮性、工程收尾四条线。

### 新增

- **SSE 流式响应**：`/api/chat` 改为流式（meta/status/delta/card/done/error 事件协议），回复文字实时上屏，工具状态即时提示，卡片产出即时下发——首字时间从「全量等完」（实测 30–40s）降到亚秒级
- **生产模式一键起**：`npm run serve`（build + start），消除 dev 模式按需编译的首请求等待
- **单元测试**：`npm test` 跑 36 个用例（Node 原生类型剥离直跑 TS 源码，零额外工具链），覆盖 12306 位置字段解析、票价解析、日期守卫、照片主体提取、Markdown 净化、图谱实体发现、SSE 解析、HTML 实体解码
- **CI**：GitHub Actions 每次 push 跑 typecheck + lint + 单测 + 生产构建 + 端到端冒烟
- **结构化日志 + `/api/health`**：工具耗时、检索成败、12306 异常全部可见（JSON 行 + 内存环形缓冲），健康接口暴露 uptime/内存/检索源健康度/最近事件
- **检索降级链**：网页检索 Bing 失败自动降级百度；各源健康度可观测
- **12306 限速保护**：请求随机抖动；连续失败触发 60s 冷却，防封 IP
- **富化缓存**：未覆盖城市的联网检索结果缓存 30 分钟，重复提问不再打检索源
- **流式降级兜底**：模型流式通道异常时自动退回缓冲请求，前端体验一致
- **ESLint 9 + Prettier**：`npm run lint` / `npm run format`，0 error
- **Docker 部署**：多阶段构建（standalone 产物），`docker build -t midie . && docker run -p 3300:3300 midie`
- **服务端博物馆卡兜底**：消息点名馆藏博物馆但模型未调工具时自动补卡（与照片兜底同理）

### 变更

- 纯逻辑从路由/组件抽为可测模块：`date-guard.ts`、`photo-subject.ts`、`md.ts`、`log.ts`；transport 解析函数全部导出
- SYSTEM 提示词新增规则 8：禁止输出内心独白/推理过程
- 照片兜底实体提取修复：复合后缀优先（「湖南博物院」不再被截成「湖」）、前导虚词剥除（「有黄鹤楼」→「黄鹤楼」）
- 测试脚本拆分：`npm test`（单元）/ `npm run test:smoke`（端到端）/ `npm run verify`（全量）

### 已知问题

- 12306 `queryTicketPrice` 接口 2026-12 实测对多数车次返回空数据（上游退化）；票价卡片优雅降级为仅余票，接口恢复后无需改代码

## [0.1.0] - 2026-12-23

首个公开版本：对话行程规划、六大博物馆深读、真实地图知识图谱与自动生长、隐式做梦自进化、12306 实时车次、联网检索与照片卡片、青花瓷界面与城市主题。