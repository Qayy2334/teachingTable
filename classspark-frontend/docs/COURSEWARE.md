# 当前状态

已实现配套 PostgreSQL 后端及前端服务器模式，见 [后端 README](../../classspark-backend/README.md) 和 [部署说明](../../deploy/README.md)。以下内容保留初版前端实现记录与架构设想；实际已实现 API 以后端 README 为准。

# 我的课件：前端与后端接入边界

## 已实现

- PPTX / PDF 上传、格式/大小/页数校验、真实解析后生成封面；保存前失败不会覆盖原文件。
- 名称、说明、科目、年级、单元、关联题库；列表搜索、筛选、收藏、最近打开。
- 原文件下载、替换文件、移入回收站、恢复及永久删除。
- 独立播放器：缩略图、页码、键盘翻页、比例适配、从头/当前页全屏演示。系统全屏被拒绝时仍可网页演示。
- 教师 + 班级 + 课件 + revision 的上课进度。替换文件生成新 revision，旧页码不会应用到新版。
- 课件传入 PK 准备页的班级/科目/题库；老师确认学生、题量与限制后开赛。课件上下文保存在 ActiveMatch 与结算记录，结果页刷新后仍能返回原页；取消比赛直接返回。
- 两份自制 OOXML 示例课件，走与上传文件相同的 PPTX 解析路径，可下载原始 PPTX。

## 实现位置

| 文件 | 职责 |
|---|---|
| `src/domain/courseware.ts` | 数据结构、文件校验、页码边界、PK 返回路径 |
| `src/services/coursewareRepository.ts` | IndexedDB 元数据、原文件、封面、分班进度，按 ownerId 隔离 |
| `src/services/coursewareRenderer.ts` | PPTX 静态 HTML / SVG 渲染、PDF worker/canvas、按需加载 |
| `src/components/courseware/SlideSurface.tsx` | 缩放、DOMPurify、无脚本 sandbox iframe 与 CSP |
| `src/pages/CoursewareLibrary.tsx` | 课件管理与上传流程 |
| `src/pages/CoursewareViewer.tsx` | 独立播放器、全屏、进度、PK 发起 |

课件存储使用独立的 `classspark-courseware` IndexedDB，不修改原 Workspace 版本，不把二进制文件放进 LocalStorage。元数据、原文件和封面在同一事务中提交。永久删除会清除该教师该课件所有版本的文件、封面与进度。替换后的旧版本保留在本地存储，直至永久删除该课件；当前 UI 不提供版本历史。

PPTX 是浏览器静态渲染，不是完整 PowerPoint 编辑器。HTML 在隔离 iframe 中展示，不允许运行课件脚本或发起外部请求；动画、视频、音频和外链交互不播放。特殊字体、复杂图表、公式或 SmartArt 需教师课前检查。PDF 按实际页比例显示，最多缓存 8 页渲染图；PPTX/PDF 引擎均独立分包。

## 后端阶段建议

将异步 repository 替换为 HTTP 适配器，并由服务端认证确定 teacherId；不信任前端传入 ownerId。

| 接口 | 用途 |
|---|---|
| `GET /courseware?subjectId=&query=&scope=` | 分页查课件 / 收藏 / 最近 / 回收站 |
| `POST /courseware/uploads` | 校验扩展名、真实 MIME、大小、配额，返回对象存储上传凭证 |
| `POST /courseware` | 原文件上传完成后创建课件，启动解析任务 |
| `GET /courseware/:id` | 元数据、revision、解析状态、页数与页面资源地址 |
| `PATCH /courseware/:id` | 修改信息、收藏、软删除/恢复 |
| `POST /courseware/:id/revisions` | 替换文件，成功解析后原子切换 revision |
| `GET /courseware/:id/download` | 授权后短时下载原文件 |
| `GET/PUT /courseware/:id/progress?classId=&revision=` | 分班读取/保存页码 |
| `DELETE /courseware/:id` | 永久删除，服务端清除原文件、渲染产物和进度 |

建议独立实体 Courseware、CoursewareRevision、CoursewareProgress、CoursewareFavorite；原文件与页面产物进入对象存储。解析状态至少包含 uploading/processing/ready/failed。老师上传后看到真实处理进度，教室电脑只需登录并加载页面资源。缓存资源可用于断网应急，但云端存储、跨设备同步、离线缓存及在线编辑均尚未实现。

服务端对原文件做病毒扫描和沙箱解析，生成页面图像/HTML 与缩略图；签名链接、文件配额、生命周期、可观测性与备份在后端实现。浏览器前端可以保留现播放器，替换 loadCourseware / repository 即可。生产榜单和比赛结果同样需要服务端授权及可信结算。

## 验证记录

- 自动化：真实中英文 PPTX 解析、坏文件拒绝、文件大小格式校验、页码边界、上下文传递、教师隔离、原文件与封面往返、回收/恢复保留进度、替换版本与班级进度隔离、永久清理隔离。
- 浏览器：上传真实 PPTX 与两页 PDF，封面和缩略图显示；PDF 翻页和方向键；示例 PPTX 文字与图片；班级切换恢复原进度；刷新保留页码；从第 4 页进入 PK，完成一题比赛并返回第 4 页；坏文件替换拒绝；回收站移入及恢复；5 页 PPTX 替换为 2 页 PDF 后从第 1 页开始。
- 内嵌预览浏览器拒绝原生系统全屏，已检查网页演示回退与 Esc 退出。真实 Windows 触控大屏上的系统全屏、双点触控和实际 Office 文件兼容性需目标设备验收。
