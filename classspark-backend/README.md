# ClassSpark 后端

Java 21、Spring Boot 4.2.0、Spring Security、Spring JDBC、Flyway、PostgreSQL。服务端不依赖 Redis，课件不需要第三方文档预览账号。

完整服务器操作步骤在 [../deploy/README.md](../deploy/README.md)。可直接使用同目录 `sql/01_create_database.sql` 与 `sql/02_schema.sql`；默认启动使用 Flyway 自动建表，二选一，勿重复执行。

## 已实现的模块

- 教师注册、登录、退出、首个账号初始化。BCrypt 密码哈希；随机会话令牌放 HttpOnly Cookie，数据库只保存 SHA-256 摘要，支持跨设备登录和服务重启后恢复。
- 每个请求从服务器会话确定教师 ID，不以客户端 ownerId 为授权依据。JSON 修改和文件上传均校验 CSRF。
- 班级、科目、学生、题库、题目、参赛规则和座位表按教师隔离持久化。学生学号按字符串保存，支持前导零；历史快照独立于原学生与题目。
- 比赛服务端抽题、双方独立乱序与选项重排；答对 +10，答错/未答 -5；同分比较服务器记录用时，再相同则平局。
- 排位胜 +10、负 -5、最低 0，平局不变。分班分科，UTC+8 每周一为周界线；撤销后由有效比赛重算。次数与失败限制在开赛事务中校验。
- 单个教师同时最多一场活跃比赛，数据库部分唯一索引与事务行锁共同约束。开赛 requestId、答案 questionId、结算与撤销均做重复请求处理。
- 服务器时间、题目快照、答案和结果为准，客户端提交的总分、胜者及历史比赛不写入服务器记录。
- PPTX / PDF 上传与实际内容检查、原文件下载、信息编辑、收藏、回收站、永久清理、版本隔离与分班进度。原文件进入文件卷，元数据进入 PostgreSQL；文件写入失败不切换版本，数据库回滚时清理新文件。

## 启动

```bash
mvn -s maven-settings.xml clean package
java -jar target/classspark-backend-1.0.0.jar
```

环境变量见 `.env.example`。`.env` 不会自动读取，使用 Docker Compose、systemd EnvironmentFile 或你的进程管理器注入。

默认关闭公开注册。首次空库设置 INITIAL_EMAIL / INITIAL_PASSWORD 即会创建第一个教师账号；之后更改该变量不会更改现有密码。课件目录需要应用运行用户可写。

## API

响应均直接返回 JSON，无额外 code/data 包装。教学接口返回：

```json
{"workspace": {}, "revision": 0, "serverTime": 1790000000000}
```

| 方法与路径 | 输入 / 作用 |
|---|---|
| `GET /api/health` | 进程存活 |
| `GET /api/auth/csrf` | 返回 `{token}` 并设置 XSRF-TOKEN Cookie |
| `POST /api/auth/register` | `{email,password,name}`，需开放注册 |
| `POST /api/auth/login` | `{email,password}` |
| `POST /api/auth/logout` | 清除当前数据库会话及 Cookie |
| `GET /api/me` | 当前教师资料 |
| `GET /api/workspace` | 教学数据与版本；超时比赛在读取时自动结算 |
| `PUT /api/workspace` | `{revision,workspace}`，保存班级、学生、科目、题库、座位和规则；比赛字段不接受客户端覆盖 |
| `POST /api/workspace/reset` | `{revision}`，明确重置教学资料和比赛；课件独立保留 |
| `POST /api/subjects/{id}/delete` | `{revision}`，删除当前教师的未使用科目及其参赛规则；至少保留一个科目，有题库、比赛或课件（含回收站）时拒绝删除 |
| `POST /api/students/delete` | `{revision,classId,studentIds:[...]}`，单个或批量删除学生并清理座位；全批次校验，参赛学生不能删除 |
| `POST /api/classes/{id}/delete` | `{revision}`，删除班级及其学生、座位、参赛规则和课件进度；历史比赛保留班级名称 |
| `POST /api/banks/{id}/delete` | `{revision}`，删除题库及题目，解除课件关联（含回收站）；课件原文件和历史快照保留 |
| `POST /api/banks/{id}/questions/delete` | `{revision,questionIds:[...]}`，单个或批量删除题目，当前比赛与历史快照不受影响 |
| `POST /api/matches` | `{requestId,revision,classId,subjectId,bankId,studentIds:[id1,id2],count,duration,quota,coursewareContext?}` |
| `POST /api/matches/{id}/answers` | `{side:0或1,questionId,choice:从0到该题选项数减1}`，服务器记录时间 |
| `POST /api/matches/{id}/finish` | 仅在双方完成或服务器截止后结算 |
| `POST /api/matches/{id}/cancel` | 取消活跃比赛，不计排位和名额 |
| `POST /api/matches/{id}/revoke` | `{reason}`，撤销已完成记录并重新计算榜单 |
| `GET /api/leaderboard/total` | 班级总分周榜，传 classId 和可选的 week（周一 YYYY-MM-DD）。points 为各科周积分之和，subjectPoints 按科目 ID 列出参赛科目积分，未参赛学生 rank 为 0。 |
| `GET /api/leaderboard` | 查询参数 classId、subjectId、week（周一 YYYY-MM-DD，可省略） |
| `GET /api/courseware` | 当前教师全部课件，含回收站状态 |
| `GET /api/courseware/{id}` | 单份课件信息，含 serverVersion |
| `PUT /api/courseware/{id}` | multipart：document 为 JSON 字符串；file 为可选原文件，新建/替换时必填 |
| `GET /api/courseware/{id}/file?revision=` | 授权下载指定版本原文件 |
| `GET /api/courseware/{id}/progress?revision=&classId=` | 班级进度，无记录时返回空响应 |
| `PUT /api/courseware/{id}/progress` | `{revision,classId,page}`，page 从 0 开始 |
| `DELETE /api/courseware/{id}` | 永久删除，要求先移入回收站 |

所有写请求先获取 CSRF token，并把它放在 `X-XSRF-TOKEN` 请求头中；Cookie 也必须随请求发送。登录/退出后重新获取 token。前端已封装此流程。客户端遇到服务器明确的 CSRF 校验拒绝会重新获取并重试一次，其余写请求错误不会自动重复。

删除操作需要当前 revision，并在一个事务内完成关联清理；选中记录部分失效、跨班或跨题库时整批拒绝。进行中比赛的班级、选手和题库不能删除；请先结束或取消比赛。元数据 PUT 同样执行这些保护。删除题库会递增关联课件的 serverVersion，避免旧页面重新绑定已删除的题库。无需修改数据库表结构或重新导入 SQL。

### 工作区写入

为兼容现有 React 前端，首版使用工作区聚合保存接口。后端会重新校验字段、每题 2～26 个选项及对应答案、班内学号、引用关系、学生班级和座位唯一性，再在一个 PostgreSQL 事务中保存到各业务表；不是将整个工作区作为单个 JSON blob 存储。各表的 payload 使用 JSONB 保留前端模型，常用的教师、班级、科目、学号和时间字段单独建索引。

revision 是工作区的乐观版本。不同设备并发修改时返回 409，不静默覆盖。前端会读取最新数据，合并互不重叠的修改后以最新 revision 重试；同题或同一资料的冲突保留本机草稿，由教师处理。课件使用独立 serverVersion。工作区保存时提交的 matches / activeMatch 不参与更新；比赛只能通过专用接口发生。

首版限额：200 个班级、10000 名学生、500 个题库、单库 5000 题、总计 20000 题、教学元数据 10 MB。比赛每人 1–100 题、10 秒–30 分钟。单个课件最多 100 MB / 200 页，PPTX 解压最多 256 MB / 20000 条目。

## 数据库

表前缀 `cs_`：teacher、session、workspace、class、subject、student、bank、question、quota、seat_plan、match、match_event、courseware、courseware_file、courseware_progress。

- 所有业务主键包含 teacher_id，关联查询也始终附带 teacher_id。
- cs_student 的 `(teacher_id,class_id,student_number)` 唯一。
- cs_match 对 status=active 建教师唯一索引，避免重复开赛。
- 业务写操作先锁定该教师的 cs_workspace 行，使开赛、答题、撤销和元数据修改按教师串行；不同教师互不阻塞。
- 学生、班级、题目可以被修改，比赛保留当时快照；所以历史比赛不通过班级/学生/题目外键级联删除。
- 数据库与课件文件需一起备份。

## 测试与当前范围

```bash
mvn -s maven-settings.xml test
```

包含计分、同题独立乱序、答案映射、超时、UTC+8 周界线、积分下限、撤销、名额和座位校验测试。集成测试会启动隔离 PostgreSQL 并执行真实 Flyway 迁移与 HTTP 请求，不连接你的服务器数据库；Mac ARM 使用 PostgreSQL 17 测试二进制，其他平台使用测试库提供的本机二进制。

此版本适用于教师课堂管理的首个服务端版本，尚未提供邮件验证、忘记密码、管理员控制台、服务器定时备份、课件在线编辑或服务端幻灯片转图。课件原件保存到服务器后由现有浏览器渲染器显示；特殊字体与复杂图表仍需课前检查。比赛截至时间在客户端请求/读取时结算，无需单独的周榜清零定时任务。

Docker Compose 配置需在你的服务器实际构建启动。本交付不会连接或修改你的服务器。
