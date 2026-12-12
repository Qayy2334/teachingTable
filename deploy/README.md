# 服务器部署（PostgreSQL）

工程包含 React 前端、Java 21 / Spring Boot 4.2.0 后端、PostgreSQL 建表 SQL 和 Docker Compose。数据库使用 PostgreSQL，未使用 MySQL。

## 1. 推荐：全新服务器用 Docker Compose

服务器安装 Docker Engine 和 Compose 插件。建议至少 2 核、2 GB 内存；大量课件需要预留磁盘空间。

解压 `classspark-fullstack.zip`，保持目录关系：

```text
classspark/
  classspark-frontend/
  classspark-backend/
  deploy/
```

进入部署目录：

```bash
cd classspark/deploy
cp .env.example .env
```

编辑 `.env`：

- `DB_PASSWORD`：数据库密码，换成长随机密码。
- `INITIAL_EMAIL`：第一个教师账号的邮箱。
- `INITIAL_PASSWORD`：该教师的登录密码，至少 8 位，UTF-8 编码不超过 72 字节。
- `ALLOW_REGISTRATION=false`：默认关闭公开注册。需要其他教师自行注册时改为 `true` 并重建 api 容器。
- `SECURE_COOKIE=true`：正式 HTTPS 部署保持 true。临时 HTTP 测试时才设置 false。

启动：

```bash
docker compose --env-file .env up -d --build
docker compose logs -f api
```

首次启动会自动执行 Flyway SQL 建表，并在空数据库中创建 `.env` 指定的教师账号。**不需要再手动执行建表 SQL。**首次账号创建后，修改 INITIAL_PASSWORD 不会改已有账号密码。

服务只把网页端口绑定到服务器本机 `127.0.0.1:8088`，数据库及 Java 服务不直接对公网开放。

- 正式使用：参考 `nginx-host.example.conf`，让你已有的 HTTPS Nginx 域名反向代理到 `http://127.0.0.1:8088`，把域名和证书路径替换成自己的。
- 临时测试：将 SECURE_COOKIE 设置 false，然后用 SSH 隧道访问：`ssh -L 8088:127.0.0.1:8088 用户@服务器IP`。电脑浏览器打开 `http://localhost:8088`。

登录后，班级、学生、题库、比赛、座位表和课件信息均保存到服务器。课件原文件保存于 `courseware_data` Docker 卷，数据库保存文件索引和班级进度；换电脑登录同一个账号即可读取。

## 2. 使用你已有的 PostgreSQL

推荐 PostgreSQL 16 或以上。在 PostgreSQL 管理账号下执行 `classspark-backend/sql/01_create_database.sql`，先修改其中的密码。已有数据库/账号则直接复用，不重复创建。

复制 `.env.external.example` 为 `.env` 并填写数据库 JDBC 地址、账号、密码及初始教师账号。启动：

```bash
docker compose -f compose.external.yml --env-file .env up -d --build
```

这里不会启动额外数据库。DB_URL 的主机名需要从 api 容器内部可达，不能把容器自己的 `localhost` 当成宿主机。若 PostgreSQL 在宿主机 Linux 上，配置可访问的内网地址及 PostgreSQL 的连接允许规则；若已有 PostgreSQL 容器，使用共享 Docker 网络和数据库容器名。远程数据库按实际证书配置 JDBC sslmode。

### SQL 文件

| 文件 | 用途 |
|---|---|
| `sql/01_create_database.sql` | 管理员创建应用角色与数据库；仅首次新安装执行 |
| `sql/02_schema.sql` | 完整表、约束和索引，与你要求的建表 SQL 对应 |
| `src/main/resources/db/migration/V1__initial_schema.sql` | 与 02_schema.sql 相同，由 Flyway 自动执行 |

推荐只创建数据库与账号，建表交给首次启动的 Flyway。

如果你已经**手动执行了 02_schema.sql**，首次接入本工程时在 `.env` 设置 `FLYWAY_BASELINE=true`，将当前已建好的结构标记为 V1；之后改回 false。不要对一个不属于本工程的已有数据库启用此开关。

## 3. 不用 Docker：直接运行 Java

```bash
cd classspark-backend
mvn -s maven-settings.xml clean package
```

配置环境变量 DB_URL、DB_USERNAME、DB_PASSWORD、STORAGE_ROOT、INITIAL_EMAIL、INITIAL_PASSWORD、SECURE_COOKIE 后运行：

```bash
java -jar target/classspark-backend-1.0.0.jar
```

变量示例见后端 `.env.example`。应用默认端口 8080；STORAGE_ROOT 必须是运行用户可写的持久目录。应用不会自动读取 `.env`，需要你的进程管理器或 systemd EnvironmentFile 注入变量。

前端在构建时设置 `VITE_API_BASE_URL=/api` 并运行 npm ci、npm run build，将完整 dist/ 放到 Nginx；网页和 /api 必须通过同一个域名访问。`nginx.server.conf` 的 api upstream 需按实际 Java 服务地址修改。

## 4. 本地演示数据迁移

本地演示与服务器账号分开，服务器不会自动导入浏览器数据。

1. 在原本地空间的“设置与数据”导出 JSON 备份。
2. 登录服务器账号，在“恢复备份”导入班级、学生、题库、科目、座位表和参赛规则。
3. 本地比赛结果不导入服务器排位记录，避免直接导入客户端总分；服务器重新开赛和计分。
4. 课件从原课件库下载原文件，再上传到服务器账号；JSON 备份不包含二进制课件。

## 5. 备份与更新

完整备份必须同时包含 PostgreSQL 数据和课件文件。设置页 JSON 仅用于教学资料导出，不能替代服务器备份。

新部署使用内置数据库时，在暂停写入期间执行：

```bash
docker compose stop web api
mkdir -p backup
docker compose exec -T db pg_dump -U classspark -d classspark -Fc > backup/classspark.dump
docker compose run --rm --no-deps --entrypoint tar api -C /data/courseware -czf - . > backup/courseware.tar.gz
docker compose up -d api web
```

请使用每次不同的备份目录保留历史，备份应另外复制到服务器之外。恢复数据库和课件需使用同一次备份；先在测试环境演练 pg_restore 与文件卷恢复，避免覆盖正在使用的数据。

更新前备份，再在新源码目录执行 `docker compose up -d --build`。`docker compose down` 保留数据卷；不要使用 `down -v`，它会删除数据卷。

## 6. 常见问题

- 登录后回到登录页：检查浏览器是否用 HTTPS，而 SECURE_COOKIE 是否配置正确；查看 api 日志和代理 /api 路径。
- 上传提示 413：检查最外层 Nginx `client_max_body_size 110m`，应用单文件上限仍为 100 MB。
- SQL 报表已存在：不要手动导入 SQL 后又让 Flyway 当成空库重建，按手动建表的 baseline 说明处理。
- 并发修改提示冲突：先导出当前资料，再刷新读取服务器版本；系统不会静默覆盖另一台电脑的修改。
- 数据保存失败：界面会显示未保存状态，可重试。不要在未保存时关闭网页。
- `/api/health` 返回 ok：说明 API 进程能响应；数据库结构在启动时由 Flyway 校验，完整连通性还需登录和读取工作区验证。
