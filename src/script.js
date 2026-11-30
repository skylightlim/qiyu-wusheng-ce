// 全部文案集中于此。**…** 为朱砂高亮。改字后运行 npm run fonts 会重新裁剪字体（不裁也能跑，缺字退回系统字体）。
export const META = { series: '器语无声', subtitle: '开封府隔空鉴案台', caseNo: '第一案', caseName: '裂盏', motto: ['人言有伪，器语无声；', '器语无声，却见人心。'] };

export const CAST = { bao: '包公', gongsun: '公孙策', liu: '柳姨娘', chuntao: '春桃' };

export const TITLE = { nocam: ['按空格或点此', '升堂问案'], stand: ['站到地贴线上', '举起手掌挥一挥'], seen: ['看见你的手了', '挥一挥，开堂！'] };
export const SHOUT = { big: '大喊「升堂！威武！」', sub: '和同伴一起喊，喊满一圈即开府门', nomic: '双手用力挥动，击鼓开堂', nothing: '连点鼓面，击鼓开堂', more: '再大声些！', done: '开堂！' };

export const TESTIMONY = [
  { v: 't1', who: 'gongsun', text: '赵员外饮茶中剧毒身亡，堂上仅存此盏！' },
  { v: 't2', who: 'liu', text: '茶是从**大茶壶倒出**的，毒必下在壶中！' },
  { v: 't3', who: 'chuntao', text: '奴婢只煮了茶，**从未碰过这茶盏**！' },
  { v: 't4', who: 'liu', text: '这是**府中公用旧盏**，且**完好无瑕**，定是你下毒！' },
  { v: 't5', who: 'bao', text: '人言有伪，器语无声！本府亲自隔空勘验！' },
];

// 拍手才换下一句（不计时）。人声在 voice/，由 tools/voice.py 生成；改了台词要重配。
export const CLAP_UI = { go: '拍手，听下一句', last: '拍手，上前鉴器', soon: '听罢请拍手', none: '按空格，听下一句' };

// prop：只有查这一证时，这件器具才拿得起来。steps：flip 翻底 / take 拿起 / use 使用 / drop 放下
export const EVIDENCE = [
  { id: 'paste', prop: 'candle', seal: '盏沿毒膏', label: '盏沿毒膏', proof: '毒膏高悬水线之上——**毒抹盏沿，不在茶壶！**',
    steps: { take: '握拳，抓起左边的**烛台**', use: '举烛照向**盏口右后侧**', drop: '张开手，**放下烛台**' }, stepsM: { take: '按住左边的**烛台**，拖起来', use: '拖烛照向**盏口右后侧**', drop: '松开，**放下烛台**' },
    hints: { take: '大人，先拿烛台。手移过去，握住它。', use: '大人，黑釉藏白。烛火移到盏口右后侧，停一停。', up: '盏口朝下，先回正再照。' } },
  { id: 'liu', prop: 'cloth', seal: '柳字底款', label: '「柳」字底款', proof: '底足藏私刻“柳”字——**非公用盏，乃姨娘私物！**',
    steps: { flip: '捏指往上拖，**翻看盏底**', take: '握拳，抓起右边的**湿帛**', use: '握着湿帛，**来回擦盏底**', drop: '张开手，**放下湿帛**' }, stepsM: { flip: '往上拖动茶盏，**翻看盏底**', take: '按住右边的**湿帛**，拖起来', use: '拖着湿帛，**来回擦盏底**', drop: '松开，**放下湿帛**' },
    hints: { flip: '大人，盏底有古怪。捏住空处往上拖，翻过来。', take: '大人，盏底糊着黑灰。拿右边的湿帛来擦。', use: '大人，按着黑灰处来回擦。' } },
  { id: 'crack', prop: 'mallet', seal: '暗裂渗毒', label: '暗裂渗毒', proof: '盏壁新裂沁满毒脂——**下毒心慌磕损，绝非完好！**',
    steps: { take: '握拳，抓起右边的**玉槌**', use: '用槌头**轻叩盏壁四周**', drop: '张开手，**放下玉槌**' }, stepsM: { take: '按住右边的**玉槌**，拖起来', use: '拖着玉槌，**碰一碰盏壁四周**', drop: '松开，**放下玉槌**' },
    hints: { take: '大人，右边有玉槌。握住它，去叩盏壁。', use: '大人，右侧盏壁有蹊跷，用槌头叩一叩。', up: '盏口朝下，先回正再叩。' } },
];
export const PROPS = { candle: '烛台', cloth: '湿帛', mallet: '玉槌' };
export const INSPECT = { all: '三证俱全，回堂定谳！', flip: '翻底', unflip: '回正', hint: '风铃', clear: '声清 · 完好', dull: '声哑 · 暗裂渗毒！', used: '此证已得，不必再取', later: '还没轮到', take: '握住', modes: { candle: '持烛台', cloth: '持湿帛', mallet: '持玉槌', grab: '捏指 · 转盏', aim: '握拳取器，捏指转盏' }, modesM: { candle: '持烛台', cloth: '持湿帛', mallet: '持玉槌', grab: '转盏', aim: '拖器具取用，拖空处转盏' } };

export const VERDICT = [
  { claim: '茶从大壶里倒的，**毒定在茶壶中**！', answer: 'paste', v: 'c1', sv: 's1', shout: '壶中无毒，毒在盏沿！', wrong: '此证驳不倒“毒在壶中”。' },
  { claim: '这是**府中公用盏**，谁都能提前抹毒！', answer: 'liu', v: 'c2', sv: 's2', shout: '抹灰掩私款，此乃尔嫁妆！', wrong: '且想此盏究竟归谁所有？' },
  { claim: '这盏**完好无损**多年，定是春桃偷抹的！', answer: 'crack', v: 'c3', sv: 's3', shout: '新裂沁新毒，分明尔心慌磕损！', wrong: '这盏当真完好么？' },
];
export const PRESENT = '伸手悬停证签，呈堂！';
export const CLIMAX = { slap: '狠拍桌上惊堂木', chop: '或凌空劈下定罪！', nomic: '抬手，凌空劈下定罪！', nocam: '狠拍桌上惊堂木定罪！', none: '点击屏幕，拍案定罪！', line: ['真相大白', '柳氏收押！'] };
export const EPILOGUE = { by: '柳姨娘低叹', v: 'e1', confession: '谨小慎微十年，只求这一盏茶，换我后半生安稳……', verse: ['一念贪嗔起，毒涂黑釉间。', '纵使炭灰覆底款，裂瓷犹替故人言。'], seal: '开封府印', next: '欢迎拍照打卡', again: '挥手再开一局', auto: '秒后迎下一位' };
export const SNAP = { title: '开封府特聘鉴器师', rank: '特聘鉴器师', deed: '破《裂盏》案', verse: ['一念贪嗔起，毒涂黑釉间。', '纵使炭灰覆底款，裂瓷犹替故人言。'], seal: '开封府印' };
export const UI = {
  acts: ['升堂', '鉴器', '定谳', '余音'], idle: '秒后复位，动一动继续', noGL: '此设备无法开启三维画面，请换用 Chrome 或 Edge。',
  launch: '点击启动', launchSub: '将申请摄像头与麦克风权限；拒绝也能用鼠标键盘玩', launching: '正在准备……', skipBoot: '先用键鼠进入', st: { cam: '摄像头', mic: '麦克风', model: '手势识别', noise: '现场底噪' }, ok: '就绪', wait: '等待中', no: '未启用', quiet: '请安静片刻', file: '请用 serve.py 启动（双击文件打不开摄像头）',
  toast: { c: '正在校准底噪，请安静 1.5 秒', c2: '底噪已校准', cx: '麦克风未启用', m1: '体感模式', m0: '纯键鼠模式', k1: '公堂抓拍：开', k0: '公堂抓拍：关', z: '镜头变焦', lost: '摄像头断开，已转键鼠' },
};
// 念词：谁念、念什么（去掉标记）。tools/voice.py 按此配音
export const VOICES = () => [...TESTIMONY.map((l) => [l.v, l.who, l.text]), ...VERDICT.flatMap((r) => [[r.v, 'liu', r.claim], [r.sv, 'bao', r.shout]]), [EPILOGUE.v, 'liu', EPILOGUE.confession]].map(([id, who, t]) => ({ id, who, text: t.replace(/\*\*/g, '') }));
// 仅供贴图使用的字（保证被打进字体子集）
export const GLYPHS = '明镜高悬肃静回避公正廉明赵柳茶開封府惊堂器语无声自动';
