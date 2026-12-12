# 后端接入

配套实现已位于 `../../classspark-backend`，使用 Java 21、Spring Boot、PostgreSQL 和 Flyway。API 与数据边界以 [后端 README](../../classspark-backend/README.md) 为准，服务器操作见 [部署说明](../../deploy/README.md)。

前端通过 VITE_API_BASE_URL=/api 启用服务器模式。httpClient 负责 Cookie、CSRF 和错误；useWorkspace 负责加载服务器版本、序列保存、冲突提示和专用比赛命令。coursewareRepository 根据模式选择 IndexedDB 或服务器存储。未配置 API 时保留本地演示，不会把服务器失败写请求悄悄保存到本地。

首版采用工作区聚合保存到各业务表，保留当前页面模型；不是最初规划的逐资源 CRUD / 导入批次 API。Excel 解析仍由浏览器执行，提交后的教学数据由服务端重新校验。比赛记录不能随工作区备份导入；实际开赛和答题由后端可信结算。

课件原文件存服务器持久目录，元数据和进度存 PostgreSQL；浏览器负责真实 PPTX/PDF 渲染，封面缓存可保存在 IndexedDB，不作为文件唯一副本。
