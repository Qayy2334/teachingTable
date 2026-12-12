# 视觉素材与来源

- `public/mascot.png`：使用内置 **imagegen** 为本项目生成的透明背景猫头鹰插画。用于首页、座位表之外的鼓励卡片、登录页和等待状态。生成后已复制到项目，运行不引用临时路径。
- 字体：Manrope，通过 `@fontsource/manrope` 打包到构建产物，许可证随 npm 包提供。中文使用系统中文字体。
- 界面图标：`lucide-react`，许可证随 npm 包提供。
- 学生头像：系统 Emoji 字形，配合项目自有圆形底色。
- `public/favicon.svg`：项目自有星光标识。
- 视觉参考：用户提供的 PhiLearn Figma 文件。沿用配色、圆角卡片和游戏化表达，未复制该文件中的专有插画资源。

## 插画生成提示词

Built-in imagegen；`transparent_background: true`。

> Use case: stylized-concept. Asset type: transparent mascot illustration for a pastel purple teacher classroom dashboard. Create one delightful high-end soft clay 3D little lavender owl, round plump body, cream face and belly, glossy small dark eyes, little orange beak and feet. It is holding an open mint-green book, wearing a tiny violet graduation cap, sitting on a small stack of two pastel schoolbooks. A small golden four-point sparkle floats beside it. Front three-quarter view. Sophisticated playful educational SaaS illustration, soft studio lighting, tactile matte vinyl, subtle ambient shadows. Full subject centered, generous transparent padding all around. Isolated on genuinely transparent background. No text, no lettering, no logos, no watermark. Main palette lavender #9467cd, pale mint #d9f0de, butter yellow #f9d575, white.

## 课件与渲染资源

- 内置中英文示例课件由 `src/data/coursewareDemo.ts` 生成真实 OOXML PPTX，内容为项目自制，复用本项目猫头鹰插画。
- PPTX 渲染：`@meshesha/pptxjs` 2.0.0（MIT）；HTML 清理：`dompurify` 3.5.1；ZIP：`fflate` 0.8.4。许可证随依赖提供。
- PDF 渲染：`pdfjs-dist` 6.5.438（Apache-2.0）。`scripts/prepare-pdf.mjs` 从依赖复制字体、CMap、ICC 与 WASM 所需资源，保留各资源目录中的许可证。Worker 由 Vite 打包。
