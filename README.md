# teaching-table

教师工作台：班级与学生管理、题库、双人 PK、每周排行榜、座位表及课件存储和演示。

| 目录 | 内容 |
|---|---|
| classspark-frontend | React + TypeScript 前端 |
| classspark-backend | Java 21 + Spring Boot 后端、PostgreSQL SQL 和测试 |
| deploy | Docker Compose、环境配置示例及服务器部署说明 |

## 本地开发

前端在 classspark-frontend 中执行 npm ci 和 npm run dev。后端在 classspark-backend 中配置数据库环境变量后执行 mvn -s maven-settings.xml spring-boot:run。

前端连接后端时，复制 .env.server.example 为 .env.local；未配置 API 时保留本地演示模式。

## 数据库与部署

- [服务器部署说明](deploy/README.md)
- [后端与接口说明](classspark-backend/README.md)
- [创建数据库](classspark-backend/sql/01_create_database.sql)
- [完整建表 SQL](classspark-backend/sql/02_schema.sql)

默认由 Flyway 自动建表，不重复手动导入。课件原文件保存在服务器文件卷，元数据与进度保存在 PostgreSQL。

## Gitee 与 CI/CD

本目录已初始化为一个 Git 仓库，前后端共同管理；还未添加远程地址或创建提交。

在 Gitee 创建仓库后，将仓库地址添加为 origin，再提交、推送 main 分支。真实 .env、密码、依赖目录和构建产物不纳入版本控制，只提交 .env 示例。

CI/CD 可从项目根目录分别执行：

```bash
cd classspark-frontend
npm ci
npm test
npm run build
```

```bash
cd classspark-backend
mvn -s maven-settings.xml verify
```

构建环境需要 Node.js 22.13+、Java 21 和 Maven。后端集成测试会启动隔离 PostgreSQL，执行用户应为非 root；测试不会连接生产数据库。

服务器部署使用 deploy/compose.yml；已有 PostgreSQL 则使用 deploy/compose.external.yml。环境变量在服务器配置，不放入 Git。当前未绑定 Gitee Go、Jenkins 或其他流水线平台。
