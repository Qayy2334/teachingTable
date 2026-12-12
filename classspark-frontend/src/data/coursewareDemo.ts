import { strToU8, zipSync } from 'fflate';

// Small, self-contained OOXML fixtures used by the in-app demo and renderer tests.
// The same real PPTX bytes can be downloaded and opened in presentation software.
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const emu = (px: number) => Math.round(px * 9525);
const group = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

function box(id: number, x: number, y: number, width: number, height: number, text: string, size: number, color: string, fill?: string, bold = false) {
  const paragraphs = text.split('\n').map(line => '<a:p><a:pPr><a:lnSpc><a:spcPct val="125000"/></a:lnSpc></a:pPr><a:r><a:rPr lang="zh-CN" sz="' + Math.round(size * 75) + '" b="' + (bold ? '1' : '0') + '"><a:solidFill><a:srgbClr val="' + color + '"/></a:solidFill><a:latin typeface="Arial"/><a:ea typeface="Microsoft YaHei"/></a:rPr><a:t>' + escape(line || ' ') + '</a:t></a:r></a:p>').join('');
  return '<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="Text ' + id + '"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="' + emu(x) + '" y="' + emu(y) + '"/><a:ext cx="' + emu(width) + '" cy="' + emu(height) + '"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom>' + (fill ? '<a:solidFill><a:srgbClr val="' + fill + '"/></a:solidFill>' : '<a:noFill/>') + '<a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="' + emu(fill ? 25 : 0) + '" tIns="' + emu(fill ? 20 : 0) + '" rIns="0" bIns="0"/><a:lstStyle/>' + paragraphs + '</p:txBody></p:sp>';
}

function picture() {
  return '<p:pic><p:nvPicPr><p:cNvPr id="90" name="课趣猫头鹰"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdMascot"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="' + emu(875) + '" y="' + emu(180) + '"/><a:ext cx="' + emu(260) + '" cy="' + emu(390) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>';
}

export function createDemoPptx(kind: 'idiom' | 'english', mascot?: Uint8Array): Uint8Array {
  const isChinese = kind === 'idiom';
  const pages = isChinese ? [
    { kicker: 'CHINESE · LITTLE WISDOM', title: '成语里的小智慧', subtitle: '听故事，想道理，把知识带进生活', body: '语文课堂 / 趣味成语', color: '9467CD', background: 'F6EFFC' },
    { kicker: 'TODAY WE WILL', title: '今天，一起发现', subtitle: '读懂故事里的想法，也表达自己的思考', body: '01  画蛇添足\n02  守株待兔\n03  亡羊补牢', color: '9467CD', background: 'FFFFFF' },
    { kicker: 'STORY ONE', title: '画蛇添足', subtitle: '已经画好的蛇，为什么又添上了脚？', body: '想一想：\n哪些多余的动作，反而会把事情弄糟？', color: '9467CD', background: 'F6EFFC' },
    { kicker: 'STORY TWO', title: '守株待兔', subtitle: '等待运气，能代替每天的努力吗？', body: '说一说：\n如果你是故事里的农夫，你会怎样做？', color: '5C9A80', background: 'F0F8F2' },
    { kicker: 'STORY THREE', title: '亡羊补牢', subtitle: '发现了问题，现在改正还来得及', body: '连一连：\n及时补救  /  积极行动  /  认真思考', color: 'B18C38', background: 'FFFAEB' },
    { kicker: 'YOUR LITTLE CHALLENGE', title: '来一场成语 PK 吧！', subtitle: '把刚才的收获，变成指尖的小小挑战', body: '认真读题，勇敢选择。\n每一次思考，都是进步。', color: '9467CD', background: 'F6EFFC' },
  ] : [
    { kicker: 'ENGLISH · WORDS AROUND US', title: 'Hello, little explorers!', subtitle: '今天，和身边的英语单词打个招呼', body: 'English classroom / Word adventure', color: '5C9A80', background: 'F0F8F2' },
    { kicker: 'WORDS IN THE FRUIT BASKET', title: 'A basket of new words', subtitle: 'Read it. Say it. Remember it.', body: 'apple    苹果\nbanana    香蕉\norange    橙子', color: 'C18462', background: 'FFF5EF' },
    { kicker: 'WORDS IN OUR CLASSROOM', title: 'Look around the room', subtitle: '你能在教室里找到它们吗？', body: 'book    书\npencil    铅笔\nwindow    窗户', color: '9467CD', background: 'F6EFFC' },
    { kicker: 'A LITTLE PRACTICE', title: 'What does apple mean?', subtitle: '一起读单词，再说说它的意思', body: 'A  苹果     B  香蕉\nC  橙子     D  葡萄', color: '5C9A80', background: 'F0F8F2' },
    { kicker: 'READY, LITTLE EXPLORERS?', title: 'Let’s play a word game!', subtitle: '准备好了吗？进入课堂 PK，试试你的新收获', body: 'Be curious. Be brave.\nKeep growing, little by little.', color: '9467CD', background: 'F6EFFC' },
  ];
  const entries: Record<string, Uint8Array> = {};
  const add = (path: string, xml: string) => { entries[path] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + xml); };
  const rel = (id: string, type: string, target: string) => '<Relationship Id="' + id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + type + '" Target="' + target + '"/>';
  const rels = (items: string) => '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + items + '</Relationships>';
  const override = (part: string, type: string) => '<Override PartName="/' + part + '" ContentType="application/vnd.openxmlformats-officedocument.presentationml.' + type + '+xml"/>';
  add('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>' + override('ppt/presentation.xml', 'presentation.main') + override('ppt/slideMasters/slideMaster1.xml', 'slideMaster') + override('ppt/slideLayouts/slideLayout1.xml', 'slideLayout') + '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' + pages.map((_, i) => override('ppt/slides/slide' + (i + 1) + '.xml', 'slide')).join('') + '</Types>');
  add('_rels/.rels', rels(rel('rId1', 'officeDocument', 'ppt/presentation.xml')));
  add('ppt/presentation.xml', '<p:presentation ' + NS + '><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst><p:sldIdLst>' + pages.map((_, i) => '<p:sldId id="' + (256 + i) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>');
  add('ppt/_rels/presentation.xml.rels', rels(pages.map((_, i) => rel('rId' + (i + 1), 'slide', 'slides/slide' + (i + 1) + '.xml')).join('') + rel('rIdMaster', 'slideMaster', 'slideMasters/slideMaster1.xml')));
  add('ppt/slideMasters/slideMaster1.xml', '<p:sldMaster ' + NS + '><p:cSld><p:spTree>' + group + '</p:spTree></p:cSld><p:clrMap accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" tx1="dk1" tx2="dk2"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rIdLayout"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>');
  add('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels(rel('rIdLayout', 'slideLayout', '../slideLayouts/slideLayout1.xml') + rel('rIdTheme', 'theme', '../theme/theme1.xml')));
  add('ppt/slideLayouts/slideLayout1.xml', '<p:sldLayout ' + NS + ' type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>' + group + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>');
  add('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels(rel('rIdMaster', 'slideMaster', '../slideMasters/slideMaster1.xml')));
  add('ppt/theme/theme1.xml', '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="ClassSpark"><a:themeElements><a:clrScheme name="ClassSpark"><a:dk1><a:srgbClr val="302A3C"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="5C4B6B"/></a:dk2><a:lt2><a:srgbClr val="F6EFFC"/></a:lt2>' + ['9467CD', '79B69D', 'EEC86B', '8EBAD1', 'C68FA9', '8B85B6'].map((color, i) => '<a:accent' + (i + 1) + '><a:srgbClr val="' + color + '"/></a:accent' + (i + 1) + '>').join('') + '<a:hlink><a:srgbClr val="9467CD"/></a:hlink><a:folHlink><a:srgbClr val="7347AA"/></a:folHlink></a:clrScheme><a:fontScheme name="ClassSpark"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface="Arial"/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface="Arial"/></a:minorFont></a:fontScheme><a:fmtScheme name="ClassSpark"><a:fillStyleLst/><a:lnStyleLst/><a:effectStyleLst/><a:bgFillStyleLst/></a:fmtScheme></a:themeElements></a:theme>');
  if (mascot) entries['ppt/media/mascot.png'] = mascot;
  pages.forEach((page, i) => {
    const body = box(2, 70, 45, 400, 30, 'ClassSpark  /  课趣课堂', 17, page.color, undefined, true) +
      box(3, 75, 138, 760, 35, page.kicker, 17, page.color) +
      box(4, 70, 195, 810, 105, page.title, i === 0 ? 61 : 56, '493957', undefined, true) +
      box(5, 75, 315, 790, 58, page.subtitle, 25, '8A749B') +
      box(6, 75, 410, 750, 195, page.body, i === 0 ? 24 : 30, page.color, i === 0 ? undefined : 'FFFFFF') +
      box(7, 75, 661, 900, 25, '每一次好奇，都是成长的开始。', 15, 'A99AB7') +
      box(8, 1175, 660, 60, 25, String(i + 1).padStart(2, '0'), 16, page.color, undefined, true) + (mascot ? picture() : '');
    add('ppt/slides/slide' + (i + 1) + '.xml', '<p:sld ' + NS + '><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="' + page.background + '"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>' + group + body + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>');
    add('ppt/slides/_rels/slide' + (i + 1) + '.xml.rels', rels(rel('rIdLayout', 'slideLayout', '../slideLayouts/slideLayout1.xml') + (mascot ? rel('rIdMascot', 'image', '../media/mascot.png') : '')));
  });
  return zipSync(entries, { level: 5 });
}
