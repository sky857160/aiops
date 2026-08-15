# AIOps 智能运维系统 - 技术架构文档

## 1. 架构设计

```mermaid
graph TD
    subgraph 前端层
        A["React SPA"]
        A1["登录页"]
        A2["主界面"]
        A3["左侧栏组件"]
        A4["对话面板组件"]
        A5["配置弹窗组件"]
    end

    subgraph 后端层
        B["Express.js API Server"]
        B1["认证模块"]
        B2["数据源管理模块"]
        B3["AI模型管理模块"]
        B4["对话代理模块"]
    end

    subgraph 数据层
        C["SQLite 数据库"]
        C1["用户表"]
        C2["数据源配置表"]
        C3["AI模型配置表"]
    end

    subgraph 外部服务
        D["Zabbix API"]
        E1["阿里云百炼 API"]
        E2["腾讯混元 API"]
        E3["OpenAI 兼容 API"]
    end

    A --> B
    B --> C
    B4 --> D
    B4 --> E1
    B4 --> E2
    B4 --> E3
```

## 2. 技术选型

- 前端：React@18 + TypeScript + Tailwind CSS@3 + Vite
- 初始化工具：vite-init（react-express-ts 模板）
- 后端：Express@4 + TypeScript
- 数据库：SQLite（better-sqlite3）
- 状态管理：Zustand
- 图标：Lucide React
- HTTP客户端：axios

## 3. 路由定义

| 路由 | 页面 | 说明 |
|------|------|------|
| /login | 登录页 | 用户登录认证 |
| / | 主界面 | 含左侧栏和AI对话面板 |

## 4. API定义

### 4.1 认证

```typescript
// POST /api/auth/login
interface LoginRequest {
  username: string;
  password: string;
}
interface LoginResponse {
  success: boolean;
  token: string;
  message?: string;
}
```

### 4.2 数据源管理

```typescript
// GET /api/datasources
interface DataSource {
  id: string;
  name: string;
  apiUrl: string;
  token: string;
  createdAt: string;
}

// POST /api/datasources
interface CreateDataSourceRequest {
  name: string;
  apiUrl: string;
  token: string;
}

// DELETE /api/datasources/:id
// POST /api/datasources/:id/test - 测试连接
```

### 4.3 AI模型管理

```typescript
// GET /api/ai-models
interface AIModel {
  id: string;
  name: string;
  provider: 'aliyun_bailian' | 'tencent_hunyuan' | 'openai_compatible';
  apiKey: string;
  apiUrl?: string; // OpenAI兼容时需要
  modelName?: string; // 模型名称
  createdAt: string;
}

// POST /api/ai-models
interface CreateAIModelRequest {
  name: string;
  provider: 'aliyun_bailian' | 'tencent_hunyuan' | 'openai_compatible';
  apiKey: string;
  apiUrl?: string;
  modelName?: string;
}

// DELETE /api/ai-models/:id
```

### 4.4 AI对话

```typescript
// POST /api/chat
interface ChatRequest {
  message: string;
  history: ChatMessage[];
}
interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}
// 响应为 SSE 流式返回
```

## 5. 服务端架构

```mermaid
graph TD
    subgraph 路由层
        R1["authRoutes.ts"]
        R2["datasourceRoutes.ts"]
        R3["aiModelRoutes.ts"]
        R4["chatRoutes.ts"]
    end

    subgraph 服务层
        S1["AuthService"]
        S2["DataSourceService"]
        S3["AIModelService"]
        S4["ChatService"]
        S5["ZabbixService"]
        S6["AIProviderService"]
    end

    subgraph 数据层
        DB["SQLite Database"]
        D1["users 表"]
        D2["datasources 表"]
        D3["ai_models 表"]
    end

    R1 --> S1
    R2 --> S2
    R3 --> S3
    R4 --> S4
    S1 --> DB
    S2 --> DB
    S3 --> DB
    S4 --> S5
    S4 --> S6
    S5 --> D["Zabbix API"]
    S6 --> E["AI APIs"]
```

## 6. 数据模型

### 6.1 ER图

```mermaid
erDiagram
    users {
        INTEGER id PK
        TEXT username
        TEXT password_hash
        TEXT created_at
    }
    datasources {
        TEXT id PK
        TEXT name
        TEXT api_url
        TEXT token
        TEXT created_at
    }
    ai_models {
        TEXT id PK
        TEXT name
        TEXT provider
        TEXT api_key
        TEXT api_url
        TEXT model_name
        TEXT created_at
    }
```

### 6.2 DDL

```sql
CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE datasources (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    api_url TEXT NOT NULL,
    token TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE ai_models (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    provider TEXT NOT NULL CHECK(provider IN ('aliyun_bailian','tencent_hunyuan','openai_compatible')),
    api_key TEXT NOT NULL,
    api_url TEXT,
    model_name TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);
```