# 考古发掘登记台

记录田野考古发掘的探方、地层与出土器物，按发掘进度追踪各探方的登记完成情况。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 发掘单元 | `excav_unit` | 发掘单元 | 探方编号、发掘区域、发掘队长 |
| 地层登记 | `stratum_log` | 地层登记 | 地层编号、土色、包含物 |
| 器物登记 | `artifact_reg` | 器物登记 | 器物编号、出土位置、器物类型 |
| 遗迹记录 | `feature_log` | 遗迹记录 | 遗迹类型、分布范围、保存状况 |
| 拍照记录 | `photo_record` | 拍照记录 | 拍摄对象、拍摄角度、比例尺 |
| 绘图记录 | `drawing_log` | 绘图记录 | 图幅编号、绘图类型、比例尺 |
| 采样记录 | `sample_log` | 采样记录 | 样本编号、采样方法、样本用途 |
| 发掘日志 | `daily_log` | 发掘日志 | 记录日期、发掘进度、异常说明 |
| 测绘布方 | `grid_survey` | 测绘布方 | 方格编号、坐标基准、布设日期 |
| 文物保护 | `conservation` | 文物保护 | 器物编号、保护措施、处理日期 |
| 人员排班 | `staff_shift` | 人员排班 | 值班日期、在岗人员、岗位说明 |
| 工具核验 | `tool_check` | 工具核验 | 工具名称、完好程度、核验日期 |
| 墓葬登记 | `burial_log` | 墓葬登记 | 墓号、墓葬形制、开口层位 |
| 资料移交 | `export_log` | 资料移交 | 资料类型、接收单位、移交日期 |
| 回填记录 | `backfill_log` | 回填记录 | 探方编号、回填日期、回填方式 |
| 季度简报 | `season_summary` | 季度简报 | 报告季度、发掘成果、出土数量 |
| 研究札记 | `research_note` | 研究札记 | 主题、记录日期、关联探方 |
| 公众展示 | `public_plan` | 公众展示 | 展示主题、开放日期、参观路线 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `dig-recorder-webaq10076:entries` 这一项，或调用 `resetModule(模块)`。

## 现场交接

- 测绘布方里的剖面复测交接可以跳转到现场路线图册。选择剖面并登记复测，返回交接页接收对应复测记录后，方格进入已布设状态。
- 发掘日志封存后会在同一日期创建资料移交批次。登记移交后，可在发掘日志移交包页面下载该批次的封存副本。选择文件并核验签收后，资料移交中对应批次变为已签收。
