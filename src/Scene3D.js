import * as THREE from 'three';
import { tex, cv, dripV, TEA_V, rng } from './TextureFactory.js';
import * as FIG from './figures.js';
import { Props } from './Props.js';

const EXPO = 1.25; // 规格：ACESFilmic + 1.25
// 雾色要先反算，过 ACES 后才等于设计色
function acesInverse(hex) {
  const t = new THREE.Color(hex), c = t.clone(), o = [0, 0, 0];
  const aces = (r, g, b) => { const e = EXPO / 0.6; r *= e; g *= e; b *= e; const R = 0.59719 * r + 0.35458 * g + 0.04823 * b, G = 0.076 * r + 0.90834 * g + 0.01566 * b, B = 0.0284 * r + 0.13383 * g + 0.83777 * b, f = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081), a = f(R), d = f(G), h = f(B); o[0] = 1.60475 * a - 0.53108 * d - 0.07367 * h; o[1] = -0.10208 * a + 1.10813 * d - 0.00605 * h; o[2] = -0.00327 * a - 0.07276 * d + 1.07602 * h; };
  for (let i = 0; i < 60; i++) { aces(c.r, c.g, c.b); c.r = Math.max(1e-4, c.r + (t.r - o[0]) * 0.5); c.g = Math.max(1e-4, c.g + (t.g - o[1]) * 0.5); c.b = Math.max(1e-4, c.b + (t.b - o[2]) * 0.5); }
  return c;
}
const TAU = Math.PI * 2,
  V3 = THREE.Vector3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
const D2R = Math.PI / 180;

/* ---- 案台比例：以盏口半径为 1，整体缩放 K ---- */
export const K = 0.32;
const KIT = new V3(0, 0, 0.2),
  TRAY_TOP = 0.09;
const BOWL_H = 1.06,
  MID = BOWL_H / 2;
const FOOT_R = 0.47,
  BASE_R = 0.385;
// 方位角 φ：0=右(+x)  90°=朝镜头(+z)  -90°=后
const PASTE = { c: -50 * D2R, half: 66 * D2R, v0: 0.79, v1: 0.955 };
const CRACK = { c: 22 * D2R, half: 27.5 * D2R };
const FLIP_PITCH = -124 * D2R;
const RIM = TRAY_TOP + BOWL_H;

// 盏剖面：[半径, 高]，外壁自足上至口，内壁自心上至口
const OUTER = [
  [0.47, 0.13],
  [0.53, 0.155],
  [0.63, 0.26],
  [0.735, 0.4],
  [0.825, 0.56],
  [0.89, 0.72],
  [0.925, 0.83],
  [0.932, 0.9],
  [0.945, 0.96],
  [0.985, 1.03],
  [1.0, 1.052],
];
const LIP = [
  [1.0, 1.052],
  [0.997, 1.06],
  [0.986, 1.063],
  [0.974, 1.056],
];
const INNER = [
  [0.0, 0.125],
  [0.14, 0.13],
  [0.3, 0.165],
  [0.46, 0.25],
  [0.6, 0.38],
  [0.71, 0.53],
  [0.79, 0.69],
  [0.845, 0.82],
  [0.868, 0.895],
  [0.888, 0.945],
  [0.942, 1.02],
  [0.974, 1.056],
];
const FOOT = [
  [0.47, 0.135],
  [0.462, 0.06],
  [0.47, 0.008],
  [0.46, 0.0],
  [0.405, 0.0],
  [0.395, 0.008],
  [0.388, 0.045],
  [0.385, 0.052],
];

function sampler(pts) {
  // 弧长参数化
  const c = new THREE.CatmullRomCurve3(
    pts.map(([r, y]) => new V3(r, y, 0)),
    false,
    'centripetal',
  );
  c.arcLengthDivisions = 400;
  return (v) => {
    const p = c.getPointAt(clamp(v, 0, 1));
    return [Math.max(0, p.x), p.y];
  };
}
// 回转面：prof(v)->[r,y]；disp(u,v) 沿法线位移；flip 控制朝向
function revolve(prof, { nu = 128, nv = 48, u0 = 0, u1 = TAU, v0 = 0, v1 = 1, flip = false, disp = null, offset = 0 } = {}) {
  const pos = [],
    uv = [],
    nor = [],
    idx = [],
    e = 1e-3;
  for (let j = 0; j <= nv; j++) {
    const v = lerp(v0, v1, j / nv),
      [r, y] = prof(v),
      [ra, ya] = prof(v - e),
      [rb, yb] = prof(v + e);
    let nr = yb - ya,
      ny = -(rb - ra);
    const l = Math.hypot(nr, ny) || 1;
    nr /= l;
    ny /= l;
    if (flip) {
      nr = -nr;
      ny = -ny;
    }
    for (let i = 0; i <= nu; i++) {
      const u = i / nu,
        ph = lerp(u0, u1, u),
        d = (disp ? disp(ph / TAU, v) : 0) + offset,
        R = r + nr * d,
        Y = y + ny * d;
      pos.push(Math.cos(ph) * R, Y, Math.sin(ph) * R);
      nor.push(Math.cos(ph) * nr, ny, Math.sin(ph) * nr);
      uv.push(u, (v - v0) / (v1 - v0));
    }
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i,
        b = a + 1,
        c = a + nu + 1,
        d = c + 1;
      flip ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  if (disp) {
    const n0 = g.attributes.normal.clone();
    g.computeVertexNormals(); // 修接缝
    const n = g.attributes.normal,
      a = new V3(),
      b = new V3();
    for (let j = 0; j <= nv; j++) {
      const p = j * (nu + 1),
        q = p + nu;
      a.fromBufferAttribute(n, p);
      b.fromBufferAttribute(n, q);
      a.add(b).normalize();
      n.setXYZ(p, a.x, a.y, a.z);
      n.setXYZ(q, a.x, a.y, a.z);
    }
    a.fromBufferAttribute(n, 5 * (nu + 1));
    b.fromBufferAttribute(n0, 5 * (nu + 1));
    if (a.dot(b) < 0) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  }
  return g;
}

/* ---- 机位（16:9 投影） ---- */
export const CAM = {
  title: { p: [0, 0.5, 9.6], t: [0, 0.96, 0], f: 36, sx: -0.2, sy: 0 },
  gate: { p: [0, 0.5, 14], t: [0, 0.74, 6.5], f: 36, sx: 0, sy: 0 },
  court: { p: [0, 1.5, 8.7], t: [0, 0.98, 0], f: 36, sx: 0, sy: 0.02 },
  inspect: { p: [0, 1.22, 1.64], t: [0, 0.2, 0.2], f: 36, sx: 0, sy: 0.015 },
  epilogue: { p: [0, 0.62, 2.6], t: [0, 0.42, 0.2], f: 36, sx: 0, sy: 0 },
};
// hemi 环境 / moon 冷侧光 / rim 青背光 rimG 金背光 / warm 堂上暖光 / candle 烛 / fill 正面补光 / fig 人物 / bg 布景 / back 背板
const LIGHT = {
  title: { hemi: 1.15, moon: 2.6, rim: 3.2, rimG: 2.2, warm: 3, candle: 0.0, fill: 1.0, fig: 0.5, bg: 0.5, env: 1.4, gate: 1, glow: 0, back: 0, bk: 1, fn: 9, ff: 24 },
  gate: { hemi: 2.3, moon: 3.2, rim: 2, rimG: 1, warm: 8, candle: 0.0, fill: 2.6, fig: 0.5, bg: 0.6, env: 1.3, gate: 1.25, glow: 0.2, back: 0, bk: 1, fn: 12, ff: 30 },
  court: { hemi: 1.9, moon: 1.2, rim: 1.6, rimG: 1.2, warm: 40, candle: 0.5, fill: 0.9, fig: 1, bg: 1.12, env: 1.25, gate: 1, glow: 1, back: 0, bk: 1, fn: 11, ff: 28 },
  inspect: { hemi: 1.15, moon: 1.6, rim: 3.4, rimG: 2.6, warm: 4, candle: 1.0, fill: 1.25, fig: 0, bg: 0.1, env: 1.35, gate: 0, glow: 0, back: 1, bk: 1.0, fn: 1.95, ff: 3.1 },
  epilogue: { hemi: 0.95, moon: 2.6, rim: 3.4, rimG: 2.6, warm: 1.6, candle: 0.5, fill: 1.0, fig: 0, bg: 0.1, env: 1.45, gate: 0, glow: 0, back: 1, bk: 0.8, fn: 2.4, ff: 3.9 },
};

export class Scene3D {
  constructor(canvas, tf, small = false) {
    this.tf = tf;
    this.canvas = canvas;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    this.pr = Math.min(window.devicePixelRatio || 1, 1.5, (1920 * 1.0) / Math.min(1920, window.innerWidth) * (window.devicePixelRatio || 1));
    r.setPixelRatio(this.pr);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = EXPO;
    // 不开实时阴影：点光阴影在核显 1080p 下每帧要 5ms，会挤掉手势识别；烛影用贴片代替（见 _kit / update）
    r.shadowMap.enabled = false;
    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color('#1c2d4a');
    s.fog = new THREE.Fog(acesInverse('#1c2d4a'), 9, 19);
    this.fogBase = s.fog.color.clone();
    this.camera = new THREE.PerspectiveCamera(36, 1.5, 0.05, 40);
    this.camNow = { p: new V3(...CAM.title.p), t: new V3(...CAM.title.t), f: 36, sx: 0, sy: 0 };
    this.camGoal = { p: new V3(...CAM.title.p), t: new V3(...CAM.title.t), f: 36, sx: 0, sy: 0, speed: 2.6 };
    this.camName = 'title';
    this.zoom = 1;
    this.zoomGoal = 1;
    this.autoZoom = 1;
    this.shake = 0;
    this.lightNow = { ...LIGHT.title };
    this.lightGoal = LIGHT.title;
    this.ray = new THREE.Raycaster();
    this.time = 0;
    this.tweens = new Set();
    this._env();
    this._lights();
    this._court();
    this._desk();
    this._kit();
    this._bowl();
    this._candle();
    this.MIDY = TRAY_TOP + MID;
    this.props = new Props(this, { K, KIT, RIM });
    this._gavel();
    this._chime();
    this._gate();
    this._sparks();
    this.resize();
  }

  /* ---------- 环境反射 ---------- */
  _env() {
    const pm = new THREE.PMREMGenerator(this.renderer),
      es = new THREE.Scene();
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(10, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          'varying vec3 p;void main(){float h=p.y;vec3 c=mix(vec3(.012,.012,.016),vec3(.05,.085,.16),smoothstep(-.5,.9,h));gl_FragColor=vec4(c,1.);}',
      }),
    );
    es.add(sky);
    const panel = (w, h, x, y, z, col, i) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(i), side: THREE.DoubleSide }),
      );
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      es.add(m);
    };
    panel(3.2, 1.5, -1, 7, 2, '#b9cdf0', 1.6);
    panel(0.8, 4.2, -6.5, 2.5, 2.5, '#9fbcf0', 1.5);
    panel(0.5, 4.2, -6, 2.5, -2.6, '#8fb0ea', 1.3);
    panel(1.4, 2.4, 6.2, 1.6, 2, '#ffbf70', 0.8);
    panel(5, 0.5, 0, 3.2, 7, '#6d86b8', 0.5);
    panel(0.6, 3, 4, 3, -5.4, '#86a6e0', 1.1);
    this.envMap = pm.fromScene(es, 0.015).texture;
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.8;
    pm.dispose();
  }
  _lights() {
    this.hemi = new THREE.HemisphereLight('#f0dfc2', '#223a5c', 0.9); // 暖米顶光 + 暗青底光
    this.scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight('#a9c4f5', 0.8);
    this.moon.position.set(-3.4, 4.2, -2.2);
    this.scene.add(this.moon);
    this.fill = new THREE.DirectionalLight('#c3d0ee', 0.4);
    this.fill.position.set(-1.2, 0.5, 4);
    this.fill.target.position.set(0, 0.2, 0.35);
    this.scene.add(this.fill, this.fill.target);
    // 青金背向轮廓光：投影上勾出黑釉盏的边
    this.rim = new THREE.DirectionalLight('#8fe4f2', 2);
    this.rim.position.set(3.2, 2.2, -3.4);
    this.rim.target.position.set(0, 0.2, 0.2);
    this.rimG = new THREE.DirectionalLight('#ffcf83', 1.5);
    this.rimG.position.set(-3.4, 1.4, -2.6);
    this.rimG.target.position.set(0, 0.2, 0.2);
    this.scene.add(this.rim, this.rim.target, this.rimG, this.rimG.target);
    this.warm = new THREE.SpotLight('#ffb765', 10, 14, 0.62, 0.8, 1.6);
    this.warm.position.set(0.4, 5.2, 3.4);
    this.warm.target.position.set(0, 0, 0.1);
    this.scene.add(this.warm, this.warm.target);
  }

  _wallTex() {
    const c = cv(16, 256),
      x = c.getContext('2d'),
      g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#1c2d4a');
    g.addColorStop(0.5, '#34507e');
    g.addColorStop(1, '#1c2d4a');
    x.fillStyle = g;
    x.fillRect(0, 0, 16, 256);
    return tex(c);
  }

  /* ---------- 公堂 ---------- */
  _court() {
    const g = (this.court = new THREE.Group());
    this.scene.add(g);
    const tf = this.tf;
    this.bgMats = [];
    const basic = (t, o = {}) => {
      const { k = 1, ...q } = o,
        m = new THREE.MeshBasicMaterial({ map: t, fog: false, toneMapped: false, ...q });
      this.bgMats.push([m, k]);
      return m;
    };
    const floorT = tf.floor();
    floorT.repeat.set(16, 16);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshLambertMaterial({ map: floorT, color: new THREE.Color(1.9, 2.0, 2.2) }));
    this.floor = fl;
    fl.rotation.x = -Math.PI / 2;
    fl.position.y = -2;
    g.add(fl);
    const plane = (w, h, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(26, 14), new THREE.MeshBasicMaterial({ map: this._wallTex(), fog: false, toneMapped: false }));
    wall.position.set(0, 2, -4.2);
    g.add(wall);
    plane(7.4, 4.62, basic(tf.screen()), 0, 0.55, -3.1);
    plane(3.15, 0.9, basic(tf.plaque('明镜高悬'), { k: 1.12 }), 0, 3.42, -2.85);
    // 公堂背光：在屏风前、人物后，勾出匾额与人物边缘
    this.backGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(11.5, 7),
      new THREE.MeshBasicMaterial({ map: tf.glow('rgba(255,206,132,.85)', 'rgba(255,170,84,.34)'), fog: false, toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.backGlow.position.set(0, 1.35, -2.6);
    this.backGlow.renderOrder = 0;
    g.add(this.backGlow);
    const pm = new THREE.MeshLambertMaterial({ color: '#8e3021' });
    [-4.35, 4.35].forEach((x) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.29, 9, 28), pm);
      p.position.set(x, 2, -2.5);
      g.add(p);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.34, 28), new THREE.MeshStandardMaterial({ color: '#34405c', roughness: 0.8 }));
      b.position.set(x, -1.83, -2.5);
      g.add(b);
    });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: '#4a2016', roughness: 0.6 }));
    beam.position.set(0, 4.4, -2.5);
    g.add(beam);

    // 人物
    this.noiseT = tf.noise();
    this.figs = {};
    const fig = (name, canvas, h, x, y0, z, { group = 'fig', flip = false } = {}) => {
      const w = (h * canvas.width) / canvas.height;
      const m = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          map: { value: tex(canvas, { aniso: 4 }) },
          nz: { value: this.noiseT },
          b: { value: 1 },
          sat: { value: 1 },
          a: { value: 1 },
          ds: { value: 0 },
          fl: { value: flip ? 1 : 0 },
        },
        vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `uniform sampler2D map,nz;uniform float b,a,ds,sat,fl;varying vec2 vU;
          void main(){vec2 u=vU; if(fl>.5)u.x=1.-u.x; float n=texture2D(nz,vU*vec2(1.2,1.6)).r*.75+texture2D(nz,vU*5.).r*.25;
          u+= (n-.5)*ds*.12*vec2(1.,-.6);
          vec4 c=texture2D(map,u); float na=min(min(texture2D(map,u+vec2(.009,.002)).a,texture2D(map,u+vec2(-.009,.002)).a),texture2D(map,u+vec2(0.,.009)).a); float rim=c.a*(1.-smoothstep(.1,.9,na)); float edge=smoothstep(ds*1.25-.22,ds*1.25,n+ (1.-vU.y)*.12); 
          vec3 col=c.rgb; float l=dot(col,vec3(.3,.59,.11)); vec3 night=vec3(l)*vec3(.62,.78,1.15); col=mix(night,col,sat)*b;
          col+=vec3(1.,.8,.48)*rim*(.35+.55*b);
          col=mix(col,vec3(.02,.03,.06),smoothstep(.0,.5,ds)*(1.-edge));
          gl_FragColor=vec4(col,c.a*a*mix(1.,edge,step(.001,ds)));
          #include <colorspace_fragment>
          }`,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      mesh.position.set(x, y0 + h / 2, z);
      g.add(mesh);
      const f = {
        name,
        mesh,
        m,
        base: mesh.position.clone(),
        h,
        group,
        focus: 0.75,
        focusGoal: 0.75,
        ds: 0,
        vis: 1,
        visGoal: 1,
        kick: 0,
        phase: Math.random() * 6,
      };
      this.figs[name] = f;
      return f;
    };
    const rn = FIG.runner();
    [
      [-3.55, -1.9],
      [3.55, -1.9],
      [-4.75, -0.7],
      [4.75, -0.7],
    ].forEach(([x, z], i) => fig('run' + i, rn, 4.0, x, -2, z, { group: 'run', flip: x > 0 }));
    fig('bao', FIG.bao(), 2.95, 0, -0.42, -1.35);
    fig('gongsun', FIG.gongsun(), 3.85, -2.5, -2, -0.55);
    fig('chuntao', FIG.chuntao(), 2.55, -2.06, -1.98, 1.4);
    fig('liu', FIG.liu(), 4.05, 2.12, -2, 1.4);
    const lf = fig('liuFall', FIG.liuFall(), 2.35, 2.1, -1.96, 1.45);
    lf.vis = lf.visGoal = 0;
    this.figs.bao.mesh.renderOrder = 1;
    this.figs.gongsun.mesh.renderOrder = 2;
    this.figs.chuntao.mesh.renderOrder = 5;
    this.figs.liu.mesh.renderOrder = 5;
    this.figs.liuFall.mesh.renderOrder = 5;

    // 鉴器幕背景：暗青渐隐屏，代替真实景深
    const bc = cv(512, 256),
      bx = bc.getContext('2d');
    bx.save();
    bx.scale(2, 1);
    const bg = bx.createRadialGradient(128, 168, 10, 128, 168, 190);
    bg.addColorStop(0, '#40629a');
    bg.addColorStop(0.28, '#2c446b');
    bg.addColorStop(1, '#1c2d4a');
    bx.fillStyle = bg;
    bx.fillRect(0, 0, 256, 256);
    bx.restore();
    bx.globalCompositeOperation = 'destination-out';
    const bf = bx.createLinearGradient(0, 214, 0, 256);
    bf.addColorStop(0, 'rgba(0,0,0,0)');
    bf.addColorStop(1, 'rgba(0,0,0,1)');
    bx.fillStyle = bf;
    bx.fillRect(0, 214, 512, 42);
    this.backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 5),
      new THREE.MeshBasicMaterial({ map: tex(bc), fog: false, toneMapped: false, transparent: true, depthWrite: false, opacity: 0 }),
    );
    this.backdrop.position.set(0, 2.44, -0.66);
    this.backdrop.renderOrder = 4;
    this.scene.add(this.backdrop);

    // 檐（题幕）
    const e = (this.eave = new THREE.Group());
    e.position.set(0, 0, 7.55);
    this.scene.add(e);
    const tm = new THREE.MeshStandardMaterial({ color: '#3a4a6c', roughness: 0.62, metalness: 0.1 }),
      ring = new THREE.MeshStandardMaterial({ color: '#4d6088', roughness: 0.6 });
    const tile = new THREE.CylinderGeometry(0.055, 0.055, 0.5, 16, 1),
      cap = new THREE.CylinderGeometry(0.062, 0.062, 0.03, 20),
      n = 61,
      it = new THREE.InstancedMesh(tile, tm, n),
      ic = new THREE.InstancedMesh(cap, ring, n),
      o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const x = (i - 30) * 0.15,
        sag = Math.pow(Math.abs(i - 30) / 30, 2) * 0.1;
      o.position.set(x, sag + 0.07, -0.2);
      o.rotation.set(Math.PI / 2 - 0.32, 0, 0);
      o.updateMatrix();
      it.setMatrixAt(i, o.matrix);
      o.position.set(x, sag, 0.05);
      o.updateMatrix();
      ic.setMatrixAt(i, o.matrix);
    }
    const bm = new THREE.Mesh(new THREE.BoxGeometry(9, 0.07, 0.1), new THREE.MeshStandardMaterial({ color: '#2a1712', roughness: 0.7 }));
    bm.position.set(0, -0.015, -0.2);
    const raf = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.05, 0.4), bm.material, 27);
    for (let i = 0; i < 27; i++) {
      o.position.set((i - 13) * 0.3, 0.02, -0.28);
      o.rotation.set(0, 0, 0);
      o.updateMatrix();
      raf.setMatrixAt(i, o.matrix);
    }
    e.add(it, ic, bm, raf);
    this.eaveY = 1.265;
    this.eaveGoal = 1.265;
  }

  /* ---------- 公案 ---------- */
  _desk() {
    const g = (this.desk = new THREE.Group());
    (this.scene.add(g), (g.name = 'desk'));
    const wt = this.tf.wood();
    wt.repeat.set(2, 1);
    const wood = new THREE.MeshLambertMaterial({ map: wt, color: new THREE.Color(1.75, 1.75, 1.8) });
    const top = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.12, 1.9), wood);
    top.position.y = -0.06;
    top.name = 'top';
    g.add(top);
    this.deskTop = top;
    const edge = new THREE.Mesh(new THREE.BoxGeometry(4.66, 0.05, 1.96), new THREE.MeshStandardMaterial({ color: '#241309', roughness: 0.5 }));
    edge.position.y = -0.135;
    g.add(edge);
    const dr = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 1.86, 60, 1),
      new THREE.MeshLambertMaterial({ map: this.tf.drape(), color: new THREE.Color(1.25, 1.2, 1.2), side: THREE.DoubleSide }),
    );
    const p = dr.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 9) * 0.035);
    dr.geometry.computeVertexNormals();
    dr.position.set(0, -1.08, 0.94);
    g.add(dr);
    [-2.2, 2.2].forEach((x) => {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.86, 1.7), wood);
      s.position.set(x, -1.08, 0);
      g.add(s);
    });
    // 签筒
    const brass = (this.brass = new THREE.MeshStandardMaterial({ color: '#b98d4a', roughness: 0.36, metalness: 0.85 }));
    const bz = (this.bronze = new THREE.MeshStandardMaterial({ color: '#8d6f3e', roughness: 0.42, metalness: 0.82 }));
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.14, 0.34, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: '#4d2114', roughness: 0.5, side: THREE.DoubleSide }),
    );
    tube.position.set(-1.35, 0.17, -0.1);
    g.add(tube);
    const st = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.52, 0.012), new THREE.MeshStandardMaterial({ color: '#b4713c', roughness: 0.7 }), 11),
      o = new THREE.Object3D(),
      R = rng(5);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * TAU,
        r = 0.05 + R() * 0.06;
      o.position.set(-1.35 + Math.cos(a) * r, 0.28 + R() * 0.05, -0.1 + Math.sin(a) * r);
      o.rotation.set(Math.sin(a) * 0.24, R() * 3, -Math.cos(a) * 0.24);
      o.updateMatrix();
      st.setMatrixAt(i, o.matrix);
    }
    g.add(st);
    // 印匣（黄绫）
    const bx = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.34), new THREE.MeshStandardMaterial({ color: '#b88a34', roughness: 0.75 }));
    bx.position.set(1.62, 0.15, -0.25);
    g.add(bx);
    const kn = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), bx.material);
    kn.scale.y = 0.7;
    kn.position.set(1.62, 0.33, -0.25);
    g.add(kn);
    // 砚
    const ink = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.26), new THREE.MeshStandardMaterial({ color: '#14161c', roughness: 0.35 }));
    ink.position.set(-0.95, 0.03, 0.45);
    g.add(ink);
    this.blobT = this.tf.blob();
    [
      [-1.35, -0.1, 0.5],
      [1.62, -0.25, 0.66],
      [-0.95, 0.45, 0.56],
    ].forEach(([x, z, s]) => g.add(this._blob(x, z, s, 0.8)));
  }
  _blob(x, z, s, op = 0.8) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(s, s),
      new THREE.MeshBasicMaterial({ map: this.blobT, transparent: true, depthWrite: false, opacity: op, fog: false }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.004, z);
    m.renderOrder = 1;
    return m;
  }

  _kit() {
    const g = (this.kit = new THREE.Group());
    g.position.copy(KIT);
    g.scale.setScalar(K);
    this.scene.add(g);
    const lac = new THREE.MeshStandardMaterial({ color: '#1c1514', roughness: 0.3, metalness: 0.0, envMapIntensity: 1.0 });
    const prof = [
      [0, 0.0],
      [1.5, 0.0],
      [1.6, 0.02],
      [1.66, 0.1],
      [1.69, 0.155],
      [1.66, 0.162],
      [1.62, 0.115],
      [1.56, TRAY_TOP],
      [0, TRAY_TOP],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const tray = new THREE.Mesh(new THREE.LatheGeometry(prof, 96), lac);
    tray.position.y = 0.01;
    g.add(tray);
    this.tray = tray;
    const gold = (r, y, t) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 120), this.brass);
      m.rotation.x = Math.PI / 2;
      m.position.y = y;
      g.add(m);
    };
    gold(1.675, 0.172, 0.013);
    gold(1.36, TRAY_TOP + 0.011, 0.006);
    const bl = this._blob(0, 0, 4.6, 0.75);
    bl.position.y = 0.012;
    g.add(bl);
    this.bowlBlob = this._blob(0, 0, 1.9, 0.9);
    this.bowlBlob.position.y = TRAY_TOP + 0.016;
    g.add(this.bowlBlob);
    // 烛影：随烛火方位转动、拉长的贴片
    const sc = cv(128, 256),
      sx = sc.getContext('2d');
    sx.save();
    sx.translate(64, 92);
    sx.scale(1, 1.55);
    const sg = sx.createRadialGradient(0, 0, 8, 0, 0, 60);
    sg.addColorStop(0, 'rgba(0,0,0,.85)');
    sg.addColorStop(0.55, 'rgba(0,0,0,.62)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    sx.fillStyle = sg;
    sx.fillRect(-64, -64, 128, 170);
    sx.restore();
    const sgm = new THREE.PlaneGeometry(1, 1);
    sgm.rotateX(-Math.PI / 2);
    sgm.translate(0, 0, 0.36); // 一端落在盏心
    this.cshadow = new THREE.Mesh(sgm, new THREE.MeshBasicMaterial({ map: tex(sc), transparent: true, depthWrite: false, opacity: 0, fog: false }));
    this.cshadow.position.y = TRAY_TOP + 0.02;
    this.cshadow.renderOrder = 2;
    g.add(this.cshadow);
  }

  /* ---------- 建盏 ---------- */
  _bowl() {
    const tf = this.tf,
      rig = (this.rig = new THREE.Group());
    rig.scale.setScalar(K);
    this.scene.add(rig); // 位置=盏心
    const b = (this.bowl = new THREE.Group());
    rig.add(b);
    const body = new THREE.Group();
    body.position.y = -MID;
    b.add(body);
    this.body = body;
    const sO = sampler(OUTER),
      sI = sampler(INNER),
      sL = sampler(LIP),
      sF = sampler(FOOT);
    const og = tf.glaze(false),
      ig = tf.glaze(true);
    const glaze = (t) =>
      new THREE.MeshStandardMaterial({
        map: t.map,
        roughnessMap: t.roughnessMap,
        roughness: 1,
        normalMap: t.normalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
        metalness: 0,
        envMapIntensity: 1.15,
      });
    const thick = (u, v) => {
      const d = dripV(u) + 0.012,
        e = v - d;
      return sstep(-0.004, 0.018, e) * (0.012 + 0.02 * Math.exp(-Math.max(0, e) * 26)) - 0.008;
    };
    this.outer = new THREE.Mesh(revolve(sO, { nu: 192, nv: 110, disp: thick }), glaze(og));
    this.outer.name = 'outer';
    this.inner = new THREE.Mesh(revolve(sI, { nu: 160, nv: 64, flip: true }), glaze(ig));
    this.inner.name = 'inner';
    const lm = new THREE.MeshStandardMaterial({ color: '#5a3318', roughness: 0.38, envMapIntensity: 1 });
    const lip = new THREE.Mesh(revolve(sL, { nu: 160, nv: 8 }), lm);
    lip.name = 'lip';
    const ct = tf.clay();
    ct.repeat.set(5, 1);
    const cm = new THREE.MeshStandardMaterial({ map: ct, roughness: 0.95, side: THREE.DoubleSide });
    const foot = new THREE.Mesh(revolve(sF, { nu: 96, nv: 20, flip: true }), cm);
    foot.name = 'foot';
    const bt = tf.base('柳');
    this.baseMat = new THREE.MeshStandardMaterial({
      map: bt.map,
      normalMap: bt.normalMap,
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughness: 0.92,
      emissive: '#ffb545',
      emissiveMap: bt.emissiveMap,
      emissiveIntensity: 0,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(BASE_R + 0.004, 64), this.baseMat);
    disc.rotation.x = Math.PI / 2;
    disc.position.y = 0.05;
    disc.name = 'base';
    // 污垢
    const mc = (this.maskC = cv(256, 256));
    this.maskX = mc.getContext('2d', { willReadFrequently: true });
    this.maskT = new THREE.CanvasTexture(mc);
    this.maskT.premultiplyAlpha = true;
    const gr = tf.grime();
    const dm = (this.dirtMat = new THREE.MeshStandardMaterial({
      map: gr.map,
      normalMap: gr.normalMap,
      normalScale: new THREE.Vector2(1, 1),
      roughness: 1,
      transparent: true,
      depthWrite: false,
      alphaMap: this.maskT,
    }));
    dm.userData.nz = { value: gr.noise };
    dm.onBeforeCompile = (s) => {
      s.uniforms.gnz = dm.userData.nz;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D gnz;')
        .replace(
          '#include <alphamap_fragment>',
          'float gm=texture2D(alphaMap,vAlphaMapUv).a; float gn=texture2D(gnz,vAlphaMapUv*2.).r; diffuseColor.a*=smoothstep(.30,.62,gm*(.72+.62*gn));',
        );
    };
    const dirt = (this.dirt = new THREE.Mesh(new THREE.CircleGeometry(BASE_R + 0.004, 64), dm));
    dirt.rotation.x = Math.PI / 2;
    dirt.position.y = 0.046;
    dirt.name = 'dirt';
    dirt.renderOrder = 2;
    // 毒膏
    const ps = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: { map: { value: tf.paste() }, uL: { value: new V3() }, uFound: { value: 0 }, uK: { value: K }, uGlow: { value: 0 }, uT: { value: 0 } },
      vertexShader:
        'varying vec2 vU;varying vec3 vP,vN;void main(){vU=uv;vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `uniform sampler2D map;uniform vec3 uL;uniform float uFound,uK,uGlow,uT;varying vec2 vU;varying vec3 vP,vN;
        void main(){vec2 t=texture2D(map,vU).rg;float th=smoothstep(.05,.42,t.r);if(th<.004)discard;
        float e=.004;float hx=texture2D(map,vU+vec2(e,0.)).g-texture2D(map,vU-vec2(e,0.)).g;float hy=texture2D(map,vU+vec2(0.,e*5.)).g-texture2D(map,vU-vec2(0.,e*5.)).g;
        vec3 N=normalize(vN);vec3 V=normalize(cameraPosition-vP);vec3 L=uL-vP;float d=length(L)/uK;L=normalize(L);
        vec3 T=normalize(cross(N,vec3(0.,1.,.001))),B=cross(N,T);vec3 Np=normalize(N+(T*hx+B*hy)*1.5);
        float ndl=dot(N,L);
        float gz=smoothstep(-.24,-.02,ndl)*(1.-smoothstep(.3,.56,ndl));float px=1.-smoothstep(1.35,2.3,d);
        float rv=clamp(gz*px*1.25,0.,1.);
        vec3 H=normalize(L+V);float sp=pow(max(dot(Np,H),0.),22.);float sheen=pow(max(dot(Np,H),0.),5.);
        float k=max(rv,uFound);
        vec3 col=vec3(.80,.82,.72)*(.42+.6*sheen)*(.72+.6*t.g)+vec3(1.,.96,.84)*sp*1.7;
        col+=vec3(1.,.72,.34)*uGlow*(.35+.25*sin(uT*5.+vU.x*9.));
        float a=th*mix(.03,.86,k)*(.62+.55*smoothstep(.1,.75,t.r));
        gl_FragColor=vec4(col*mix(.5,1.15,k),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    });
    this.pasteMat = ps;
    const paste = new THREE.Mesh(
      revolve(sI, { nu: 90, nv: 18, u0: PASTE.c - PASTE.half, u1: PASTE.c + PASTE.half, v0: PASTE.v0, v1: PASTE.v1, flip: true, offset: 0.006 }),
      ps,
    );
    paste.renderOrder = 3;
    this.pastePts = [];
    for (let i = 0; i <= 10; i++) {
      const ph = PASTE.c + ((i / 10) * 2 - 1) * PASTE.half * 0.86,
        v = (PASTE.v0 + PASTE.v1) / 2,
        [r, y] = sI(v),
        [ra, ya] = sI(v - 0.01),
        [rb, yb] = sI(v + 0.01);
      let nr = -(yb - ya),
        ny = rb - ra;
      const l = Math.hypot(nr, ny);
      nr /= l;
      ny /= l;
      this.pastePts.push({ p: new V3(Math.cos(ph) * r, y, Math.sin(ph) * r), n: new V3(Math.cos(ph) * nr, ny, Math.sin(ph) * nr) });
    }
    // 冲线
    const ck = (this.crackMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: { map: { value: tf.crack() }, uR: { value: 0 }, uG: { value: 0 }, uT: { value: 0 } },
      vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform sampler2D map;uniform float uR,uG,uT;varying vec2 vU;void main(){vec2 t=texture2D(map,vec2(1.-vU.x,vU.y)).rg;float grow=smoothstep(0.,.14,uR*1.16-(1.-vU.y));
        float ln=smoothstep(.14,.5,t.r)*grow,st=smoothstep(.05,.6,t.g)*grow;
        vec3 c=mix(vec3(.42,.012,.008),vec3(1.5,.12,.05),ln);c+=vec3(1.25,.05,.02)*(st*.6+ln*.9)*uG*(.8+.2*sin(uT*9.));
        float a=max(ln*.95,st*.62)*step(.001,uR);if(a<.01)discard;gl_FragColor=vec4(c,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }));
    const crack = new THREE.Mesh(
      revolve(sO, { nu: 40, nv: 40, u0: CRACK.c - 20 * D2R, u1: CRACK.c + 20 * D2R, v0: 0.42, v1: 1.0, disp: thick, offset: 0.006 }),
      ck,
    );
    crack.renderOrder = 3;
    crack.name = 'crack';
    body.add(this.outer, this.inner, lip, foot, disc, dirt, paste, crack);
    this.hitMeshes = [this.outer, this.inner, lip, foot, disc];
    this.knockMeshes = [this.outer, this.inner, lip, foot, disc];
    this.yaw = 0.0;
    this.pitch = 0;
    this.yawV = 0;
    this.pitchV = 0;
    this.yawGoal = null;
    this.pitchGoal = null;
    this.spin = 0;
    this.float = 0;
    this.floatGoal = 0;
    this.rigGoal = 'title';
    this.rig.position.set(0.3, 0.27, 7.35);
    this.rigMix = 1;
    this.resetBowl();
  }
  resetBowl() {
    const x = this.maskX;
    x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, 256, 256);
    x.fillStyle = '#fff';
    x.fillRect(0, 0, 256, 256);
    this.maskT.needsUpdate = true;
    this.wiped = false;
    this.cleanT = 0;
    this.pasteMat.uniforms.uFound.value = 0;
    this.pasteMat.uniforms.uGlow.value = 0;
    this.crackMat.uniforms.uR.value = 0;
    this.crackMat.uniforms.uG.value = 0;
    this.baseMat.emissiveIntensity = 0;
    this.dirt.visible = true;
    this.dirtMat.opacity = 1;
    this.yaw = this.pitch = this.yawV = this.pitchV = 0;
    this.yawGoal = this.pitchGoal = null;
    this.props?.reset();
    this.zoom = this.zoomGoal = 1;
  }

  _candle() {
    const g = (this.candle = new THREE.Group());
    g.scale.setScalar(K);
    this.scene.add(g); // 原点=火焰
    const bz = this.bronze;
    const pts = [
      [0, -0.86],
      [0.2, -0.86],
      [0.22, -0.83],
      [0.1, -0.79],
      [0.05, -0.74],
      [0.05, -0.66],
      [0.09, -0.63],
      [0.2, -0.6],
      [0.22, -0.56],
      [0.19, -0.555],
      [0.075, -0.58],
      [0.07, -0.5],
      [0, -0.5],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const st = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), bz);
    g.add(st);
    const wax = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062, 0.068, 0.42, 20),
      new THREE.MeshStandardMaterial({ color: '#c8452f', roughness: 0.55, emissive: '#8a2412', emissiveIntensity: 0.9 }),
    );
    wax.position.y = -0.31;
    g.add(wax);
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 6), new THREE.MeshBasicMaterial({ color: '#180c06' }));
    wick.position.y = -0.075;
    g.add(wick);
    this.flameMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { t: { value: 0 }, k: { value: 1 } },
      vertexShader:
        'varying vec2 vU;void main(){vU=uv;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);float s=length(modelMatrix[0].xyz);c.xy+=position.xy*s;gl_Position=projectionMatrix*c;}',
      fragmentShader: `uniform float t,k;varying vec2 vU;void main(){float y=vU.y;float x=vU.x-.5;x+=sin(y*5.-t*5.)*.035*y+sin(t*2.3)*.03*y*y;
      float w=.235*pow(clamp(y/.28,0.,1.),.6)*pow(clamp(1.-(y-.1)/.9,0.,1.),.75);float d=abs(x)/max(w,.001);
      float f=smoothstep(1.,.55,d)*step(.001,w);float core=smoothstep(.9,.1,d)*smoothstep(1.,.35,y);
      vec3 c=mix(vec3(.95,.30,.04),vec3(1.,.78,.36),core);c=mix(c,vec3(1.,.95,.78),smoothstep(.45,.95,core)*smoothstep(.1,.3,y)*(1.-smoothstep(.45,.75,y)));c=mix(vec3(.16,.26,.7),c,smoothstep(.02,.2,y));
      gl_FragColor=vec4(c*f*k,f);
      #include <colorspace_fragment>
      }`,
    });
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.34), this.flameMat);
    fl.position.y = 0.06;
    fl.frustumCulled = false;
    fl.renderOrder = 8;
    g.add(fl);
    this.halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.tf.glow(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5 }),
    );
    this.halo.scale.setScalar(1.9);
    this.halo.renderOrder = 7;
    g.add(this.halo);
    this.lookL = new THREE.PointLight('#ffcf90', 0, 4, 1.4);
    this.lookL.position.set(KIT.x - 0.5 * K, KIT.y + 2.3 * K, KIT.z + 2.5 * K);
    this.scene.add(this.lookL);
    const l = (this.candleL = new THREE.PointLight('#ffaa44', 1, 7, 1.7));
    g.add(l);
  }
  _gavel() {
    const s = new THREE.Shape();
    const w = 0.31,
      w2 = 0.265,
      h = 0.17,
      b = 0.02;
    s.moveTo(-w + b, 0);
    s.lineTo(w - b, 0);
    s.quadraticCurveTo(w, 0, w, b);
    s.lineTo(w2, h - b);
    s.quadraticCurveTo(w2, h, w2 - b, h);
    s.lineTo(-w2 + b, h);
    s.quadraticCurveTo(-w2, h, -w2, h - b);
    s.lineTo(-w, b);
    s.quadraticCurveTo(-w, 0, -w + b, 0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.014, bevelSegments: 4, curveSegments: 8 });
    geo.translate(0, 0.014, -0.12);
    const wt = this.tf.wood('#3a130f', '#7d3524', 12);
    wt.repeat.set(1.4, 2.4);
    const g = (this.gavel = new THREE.Group());
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ map: wt, roughness: 0.3, metalness: 0.03, envMapIntensity: 1.1, emissive: '#ff9a3c', emissiveIntensity: 0 }),
    );
    m.castShadow = false;
    g.add(m);
    this.gavelMat = m.material;
    // 顶面「惊堂」
    const c = cv(512, 224),
      x = c.getContext('2d');
    x.fillStyle = '#e9d5ad';
    x.fillRect(0, 0, 512, 224);
    x.globalAlpha = 0.2;
    x.globalCompositeOperation = 'multiply';
    x.drawImage(this.tf.grain, 0, 0, 512, 224);
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
    x.strokeStyle = '#a03426';
    x.lineWidth = 8;
    x.strokeRect(14, 14, 484, 196);
    x.fillStyle = '#7d241b';
    x.font = '150px "QY Title","STKaiti","Kaiti SC",serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('惊堂', 256, 120);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.175), new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.8 }));
    pl.rotation.x = -Math.PI / 2;
    pl.position.y = h + 0.0295;
    g.add(pl);
    this.gavelHome = new V3(1.46, 0, 0.6);
    g.position.copy(this.gavelHome);
    g.rotation.y = -0.16;
    this.scene.add(g);
    this.gavelBlob = this._blob(1.46, 0.6, 0.95, 0.85);
    this.scene.add(this.gavelBlob);
    this.gavelGlow = 0;
    this.gavelMode = 'home';
  }
  _chime() {
    const g = (this.chime = new THREE.Group());
    this.scene.add(g);
    const bz = this.bronze.clone();
    bz.envMapIntensity = 1.6;
    bz.color.set('#a5854e');
    const mesh = (geo, m = bz) => new THREE.Mesh(geo, m),
      cord = new THREE.MeshStandardMaterial({ color: '#8f6a42', roughness: 0.9 });
    const rod = (x, y0, y1, z = 0, p = g, r = 0.004) => {
      const m = mesh(new THREE.CylinderGeometry(r, r, y0 - y1, 6), cord);
      m.position.set(x, (y0 + y1) / 2, z);
      p.add(m);
    };
    rod(0, 0.4, -0.06);
    const ring = mesh(new THREE.TorusGeometry(0.03, 0.008, 8, 24));
    ring.position.y = -0.08;
    g.add(ring);
    const cap = mesh(
      new THREE.LatheGeometry(
        [
          [0, 0.085],
          [0.03, 0.08],
          [0.06, 0.06],
          [0.12, 0.03],
          [0.165, 0],
          [0.17, -0.012],
          [0.16, -0.012],
          [0.11, 0.015],
          [0, 0.04],
        ].map(([x, y]) => new THREE.Vector2(x, y)),
        40,
      ),
    );
    cap.position.y = -0.2;
    g.add(cap);
    const bellG = new THREE.LatheGeometry(
      [
        [0, 0.07],
        [0.012, 0.068],
        [0.026, 0.055],
        [0.03, 0.03],
        [0.033, 0.005],
        [0.044, -0.018],
        [0.04, -0.02],
        [0.028, 0.0],
        [0.02, 0.05],
        [0, 0.06],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      28,
    );
    this.chimeBells = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU,
        p = new THREE.Group();
      p.position.set(Math.cos(a) * 0.13, -0.2, Math.sin(a) * 0.13);
      const len = 0.12 + (i % 2) * 0.055;
      rod(0, 0, -len, 0, p, 0.0028);
      const b = mesh(bellG);
      b.position.y = -len - 0.06;
      b.scale.setScalar(0.95);
      p.add(b);
      g.add(p);
      this.chimeBells.push(p);
    }
    // 中垂短册
    const c = cv(64, 256),
      x = c.getContext('2d');
    x.fillStyle = '#ead9bf';
    x.fillRect(0, 0, 64, 256);
    x.fillStyle = '#7d241b';
    x.font = '44px "QY Title","STKaiti",serif';
    x.textAlign = 'center';
    [...'器语无声'].forEach((ch, i) => x.fillText(ch, 32, 58 + i * 54));
    const t = (this.tag = new THREE.Group());
    t.position.y = -0.2;
    rod(0, 0, -0.27, 0, t, 0.0028);
    const tm = new THREE.Mesh(
      new THREE.PlaneGeometry(0.05, 0.2),
      new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.9, side: THREE.DoubleSide, emissive: '#ead9bf', emissiveIntensity: 0.08 }),
    );
    tm.position.y = -0.37;
    t.add(tm);
    g.add(t);
    this.chimePos = new V3(0.62, 1.2, 7.35);
    g.position.copy(this.chimePos);
    this.chimeSwing = 0;
  }

  /* ---------- 府门 ---------- */
  _gate() {
    const g = (this.gate = new THREE.Group());
    g.position.z = 6.55;
    this.scene.add(g);
    const dt = this.tf.doorLeaf();
    const red = new THREE.MeshLambertMaterial({ map: dt, color: new THREE.Color(1.5, 1.4, 1.4) });
    const gold = new THREE.MeshStandardMaterial({ color: '#e2ad54', roughness: 0.34, metalness: 0.75, envMapIntensity: 1.5 });
    const W = 2.1,
      Y0 = -2,
      HH = 4.2,
      studG = new THREE.SphereGeometry(0.066, 18, 10, 0, TAU, 0, Math.PI / 2);
    this.leaves = [-1, 1].map((sd) => {
      const l = new THREE.Group();
      l.position.set(sd * W, 0, 0);
      const m = new THREE.Mesh(new THREE.BoxGeometry(W - 0.012, HH, 0.14), [red, red, red, red, red, red]);
      m.position.set((-sd * W) / 2, Y0 + HH / 2, 0);
      l.add(m);
      const cols = 6,
        rows = 9,
        im = new THREE.InstancedMesh(studG, gold, cols * rows),
        o = new THREE.Object3D();
      let n = 0;
      for (let a = 0; a < cols; a++)
        for (let b = 0; b < rows; b++) {
          const bx = 0.2 + a * 0.35;
          o.position.set(-sd * bx, Y0 + 0.42 + b * 0.42, 0.07);
          o.rotation.set(Math.PI / 2, 0, 0);
          // 门环处留空
          const hide = a >= 4 && b === 6;
          o.scale.setScalar(hide ? 0.0001 : 1);
          o.updateMatrix();
          im.setMatrixAt(n++, o.matrix);
        }
      l.add(im);
      // 铺首衔环
      const k = new THREE.Group();
      k.position.set(-sd * (W - 0.34), 1.08, 0.08);
      const face = new THREE.Mesh(
        new THREE.LatheGeometry(
          [[0.18, 0], [0.17, 0.022], [0.135, 0.028], [0.13, 0.04], [0.1, 0.058], [0.06, 0.066], [0.055, 0.09], [0.035, 0.108], [0, 0.11]].map(([x, y]) => new THREE.Vector2(x, y)),
          40,
        ),
        gold,
      );
      face.rotation.x = Math.PI / 2;
      k.add(face);
      const rg = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.021, 12, 48), gold);
      rg.position.set(0, -0.15, 0.1);
      rg.rotation.x = -0.12;
      k.add(rg);
      l.add(k);
      l.userData.ring = rg;
      g.add(l);
      return l;
    });
    const wood = new THREE.MeshLambertMaterial({ color: '#8a2a1f' }),
      wall = new THREE.MeshLambertMaterial({ map: this.tf.gateWall(), color: new THREE.Color(1.5, 1.5, 1.5) });
    const box = (w, h, d, x, y, z, m) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      g.add(b);
    };
    [-1, 1].forEach((sd) => {
      box(0.36, 5, 0.34, sd * (W + 0.18), 0.4, 0.02, wood);
      box(4.4, 6.4, 0.2, sd * (W + 0.36 + 2.2), 1.0, -0.06, wall);
    });
    box(2 * W + 0.72, 0.34, 0.36, 0, Y0 + HH + 0.17, 0.02, wood);
    box(9, 2.2, 0.2, 0, Y0 + HH + 1.4, -0.08, wall);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.54), new THREE.MeshBasicMaterial({ map: this.tf.plaque('开封府', 1110), toneMapped: false, fog: false }));
    pl.position.set(0, Y0 + HH + 0.36, 0.26);
    pl.rotation.x = 0.1;
    g.add(pl);
    this.plaqueG = pl.material;
    // 门缝透光
    this.gateLight = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 6),
      new THREE.MeshBasicMaterial({ map: this.tf.glow('rgba(255,236,186,1)', 'rgba(255,184,92,.5)'), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }),
    );
    this.gateLight.position.set(0, 0.5, 0.35);
    this.gateLight.renderOrder = 9;
    g.add(this.gateLight);
    this.gateOpen = 0;
    this.gateShake = 0;
  }
  closeGate() {
    this.gateOpen = 0;
    this.gateShake = 0;
    this.gate.visible = true;
    this.gateLight.material.opacity = 0;
  }
  // 府门震开：先震一下，再猛然洞开
  openGate() {
    this.shake = 1.1;
    this.rigGoal = 'tray';
    this.rigMix = 1;
    this.yaw = this.pitch = this.yawV = this.pitchV = 0;
    this.tween(0.5, (t) => { this.gateLight.material.opacity = Math.sin(t * Math.PI) * 0.9; });
    return this.tween(1.25, (t) => { this.gateOpen = 1 - Math.pow(1 - t, 3.2); });
  }

  /* ---------- 金墨迸溅 ---------- */
  _sparks() {
    const N = 420,
      g = new THREE.BufferGeometry(),
      p = new Float32Array(N * 3),
      v = new Float32Array(N * 3),
      q = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * TAU,
        e = Math.random() * 1.1 + 0.12,
        sp = 0.7 + Math.random() * 2.6;
      v[i * 3] = Math.cos(a) * Math.cos(e) * sp * 1.35;
      v[i * 3 + 1] = Math.sin(e) * sp * 1.15;
      v[i * 3 + 2] = Math.sin(a) * Math.cos(e) * sp;
      q[i * 2] = 0.4 + Math.random() * 1.2;
      q[i * 2 + 1] = Math.random();
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('v', new THREE.BufferAttribute(v, 3));
    g.setAttribute('q', new THREE.BufferAttribute(q, 2));
    const m = (this.sparkMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { t: { value: 9 }, h: { value: 1080 } },
      vertexShader:
        'attribute vec3 v;attribute vec2 q;uniform float t,h;varying float k,c;void main(){k=clamp(1.-t/(1.1+q.x*.8),0.,1.);c=q.y;vec3 p=position+v*(1.-exp(-2.2*t))*.9+vec3(0.,-1.5*t*t,0.);p.y=max(p.y,-.0);vec4 w=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*w;gl_PointSize=h*(c>.62?.030:.016)*q.x*(.35+.65*k)/max(.4,-w.z);}',
      fragmentShader:
        'varying float k,c;void main(){vec2 d=gl_PointCoord-.5;float r=length(d);float a=smoothstep(.5,.28,r)*smoothstep(0.,.35,k);if(a<.01)discard;vec3 col=c>.62?vec3(.03,.03,.05):mix(vec3(1.,.62,.18),vec3(1.,.93,.66),smoothstep(.45,0.,r));if(c>.5&&c<=.62)col=vec3(.86,.2,.12);gl_FragColor=vec4(col,a);}',
    }));
    this.sparks = new THREE.Points(g, m);
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 10;
    this.sparks.visible = false;
    this.scene.add(this.sparks);
  }
  burst(pos) {
    this.sparks.position.copy(pos);
    this.sparkMat.uniforms.t.value = 0;
    this.sparkMat.uniforms.h.value = this.h * this.pr;
    this.sparks.visible = true;
  }
  flashReset() {
    for (const m of [this.outer.material, this.inner.material]) m.emissiveIntensity = 0;
  }
  vec(x, y, z) {
    return new V3(x, y, z);
  }
  // 提示圈位置：照毒膏时烛火该去的地方 / 暗裂中心
  pasteTarget() {
    return this.project(this.props.world(new V3(1.28, RIM + 0.42, -0.1)));
  }
  crackTarget() {
    return this.project(this.body.localToWorld(new V3(Math.cos(CRACK.c + 0.2) * 0.8, 0.62, Math.sin(CRACK.c + 0.2) * 0.8)));
  }
  // 抠下当前盏的画面（无照片时给留念图用）
  captureBowl() {
    this.renderer.render(this.scene, this.camera);
    const c = this.bowlScreen(),
      k = this.canvas.width / this.w,
      S = this.h * 0.62,
      o = cv(1020, 750);
    o.getContext('2d').drawImage(this.canvas, Math.max(0, (c.x - S * 0.68) * k), Math.max(0, (c.y - S * 0.5) * k), S * 1.36 * k, S * k, 0, 0, 1020, 750);
    return o;
  }
  // 叩击时盏身一闪（青=完好，红=暗裂）
  flashBowl(color, k = 1) {
    const ms = [this.outer.material, this.inner.material];
    this.tween(0.55, (t) => { for (const m of ms) { m.emissive.set(color); m.emissiveIntensity = k * Math.pow(1 - t, 2); } });
  }

  /* ---------- 机位 / 灯光 ---------- */
  goTo(name, { speed = 2.4, light = name } = {}) {
    const c = CAM[name];
    this.camName = name;
    Object.assign(this.camGoal, { f: c.f, sx: c.sx, sy: c.sy, speed });
    this.camGoal.p.set(...c.p);
    this.camGoal.t.set(...c.t);
    if (LIGHT[light]) this.lightGoal = LIGHT[light];
  }
  snap() {
    const g = this.camGoal,
      n = this.camNow;
    n.p.copy(g.p);
    n.t.copy(g.t);
    n.f = g.f;
    n.sx = g.sx;
    n.sy = g.sy;
  }
  shift(sx, sy) {
    this.camGoal.sx = sx;
    this.camGoal.sy = sy;
  }
  // 器物亮证机位
  showEvidence(id) {
    this.goTo('inspect', { speed: 3.6 });
    this.evidence = id;
    this.yawV = this.pitchV = 0;
    if (id === 'paste') {
      this.yawGoal = this._near(0.42);
      this.pitchGoal = 0.14;
      this.pasteMat.uniforms.uFound.value = 1;
      this.camGoal.p.set(0.05, 1.42, 1.35);
    }
    if (id === 'liu') {
      this.yawGoal = this._near(0);
      this.pitchGoal = FLIP_PITCH;
      this.camGoal.p.set(0, 1.12, 1.47);
      this.camGoal.t.set(0, 0.34, 0.2);
    }
    if (id === 'crack') {
      this.yawGoal = this._near(-58 * D2R);
      this.pitchGoal = -0.2;
      this.crackMat.uniforms.uR.value = 1;
      this.camGoal.p.set(0.02, 0.62, 1.57);
    }
  }
  endEvidence() {
    this.evidence = null;
    this.yawGoal = this._near(0);
    this.pitchGoal = 0;
  }
  _near(a) {
    return a + Math.round((this.yaw - a) / TAU) * TAU;
  }
  get flipped() {
    return (this.pitchGoal ?? this.pitch) < -70 * D2R;
  }
  toggleFlip(on = !this.flipped) {
    this.yawV = this.pitchV = 0;
    this.yawGoal = this._near(0);
    this.pitchGoal = on ? FLIP_PITCH : 0;
  }
  rotateBy(dx, dy) {
    this.yawGoal = this.pitchGoal = null;
    const k = 0.0075,
      sgn = Math.cos(this.pitch) > -0.15 ? 1 : -1;
    this.yaw += dx * k * sgn;
    this.pitch = clamp(this.pitch + dy * k * 0.85, -158 * D2R, 38 * D2R);
    this.yawV = dx * k * sgn * 60;
    this.pitchV = dy * k * 0.85 * 60;
    this.dragging = true;
  }
  endRotate() {
    this.dragging = false;
  }

  /* ---------- 拾取 ---------- */
  ndc(x, y) {
    return new THREE.Vector2((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1);
  }
  cast(x, y, objs) {
    this.ray.setFromCamera(this.ndc(x, y), this.camera);
    return this.ray.intersectObjects(objs, false)[0] || null;
  }
  project(v) {
    const p = v.clone().project(this.camera);
    return { x: ((p.x + 1) / 2) * this.w, y: ((1 - p.y) / 2) * this.h };
  }
  hitGavel(x, y) {
    const c = this.project(this.gavel.getWorldPosition(new V3()).add(new V3(0, 0.08, 0)));
    return Math.hypot(c.x - x, c.y - y) < Math.max(70, this.h * 0.1);
  }
  gavelScreen() {
    return this.project(this.gavelHome.clone().add(new V3(0, 0.1, 0)));
  }
  bowlScreen() {
    return this.project(this.rig.position);
  }

  /* ---------- 照毒膏 ---------- */
  pasteReveal() {
    // 与着色器同式；返回 {value, screen}
    const L = this.candle.position,
      cam = this.camera.position,
      p = new V3(),
      n = new V3(),
      c = new V3();
    let s = 0,
      w = 0;
    this.body.updateWorldMatrix(true, false);
    const nm = new THREE.Matrix3().getNormalMatrix(this.body.matrixWorld);
    for (const q of this.pastePts) {
      p.copy(q.p).applyMatrix4(this.body.matrixWorld);
      n.copy(q.n).applyMatrix3(nm).normalize();
      const V = cam.clone().sub(p).normalize();
      if (n.dot(V) < 0.15) continue;
      const d = L.clone().sub(p),
        dist = d.length() / K,
        ndl = n.dot(d.normalize());
      const v = sstep(-0.24, -0.02, ndl) * (1 - sstep(0.3, 0.56, ndl)) * (1 - sstep(1.35, 2.3, dist));
      s += v;
      w += v;
      c.addScaledVector(p, v);
    }
    return { value: s / this.pastePts.length, screen: w > 0.01 ? this.project(c.multiplyScalar(1 / w)) : null };
  }
  innerVisible() {
    const up = new V3(0, 1, 0).applyQuaternion(this.bowl.quaternion),
      V = this.camera.position.clone().sub(this.rig.position).normalize();
    return up.dot(V) > 0.12;
  }
  baseVisible() {
    const dn = new V3(0, -1, 0).applyQuaternion(this.bowl.quaternion),
      V = this.camera.position.clone().sub(this.rig.position).normalize();
    return dn.dot(V) > 0.35;
  }

  /* ---------- 拭尘 ---------- */
  // tol：手势容差，1=只认盏底内，1.6=盏底外一圈也收进来
  wipeAt(x, y, tol = 1) {
    if (!this.baseVisible()) return null;
    this.ray.setFromCamera(this.ndc(x, y), this.camera);
    const d = this.dirt,
      R = BASE_R + 0.004;
    d.updateWorldMatrix(true, false);
    const inv = new THREE.Matrix4().copy(d.matrixWorld).invert(),
      o = this.ray.ray.origin.clone().applyMatrix4(inv),
      v = this.ray.ray.direction.clone().transformDirection(inv);
    if (Math.abs(v.z) < 1e-4) return null;
    const t = -o.z / v.z;
    if (t < 0) return null;
    let px = o.x + v.x * t,
      py = o.y + v.y * t;
    const r = Math.hypot(px, py);
    if (r > R * tol) return null;
    if (tol > 1.5) { // 手势：整个容差圈压缩到盏底内
      px /= 1.7;
      py /= 1.7;
    }
    const r2 = Math.hypot(px, py);
    if (r2 > R * 0.9) {
      px *= (R * 0.9) / r2;
      py *= (R * 0.9) / r2;
    }
    return new THREE.Vector2(px / (2 * R) + 0.5, py / (2 * R) + 0.5);
  }
  baseScreen() {
    const c = this.project(this.dirt.getWorldPosition(new V3())),
      e = this.project(this.dirt.localToWorld(new V3(BASE_R, 0, 0)));
    return { x: c.x, y: c.y, r: Math.hypot(e.x - c.x, e.y - c.y) };
  }
  // R：刷子半径（贴图像素，盏底直径 256）；k：力度
  wipe(uv, from, R = 36, k = 1, haze = 0) {
    const x = this.maskX;
    x.globalCompositeOperation = 'destination-out';
    this.hz = (this.hz || 0) + haze; // 手势擦拭的保底：整面一起变淡。攒够再画，否则 8 位透明度会被四舍五入吃掉
    if (this.hz > 0.03) {
      x.fillStyle = `rgba(0,0,0,${this.hz})`;
      x.fillRect(0, 0, 256, 256);
      this.hz = 0;
    }
    if (!uv) {
      this.maskT.needsUpdate = true;
      return;
    }
    const a = from || uv,
      n = Math.max(1, Math.ceil((Math.hypot(uv.x - a.x, uv.y - a.y) * 256) / 9));
    for (let i = 1; i <= n; i++) {
      const px = lerp(a.x, uv.x, i / n) * 256,
        py = (1 - lerp(a.y, uv.y, i / n)) * 256,
        g = x.createRadialGradient(px, py, 0, px, py, R);
      g.addColorStop(0, `rgba(0,0,0,${0.34 * k})`);
      g.addColorStop(0.55, `rgba(0,0,0,${0.2 * k})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(px - R, py - R, 2 * R, 2 * R);
    }
    this.maskT.needsUpdate = true;
  }
  wipeCoverage() {
    // 「柳」字覆盖区透明占比
    const S = 256,
      r = 74,
      d = this.maskX.getImageData(S / 2 - r, S / 2 - r, r * 2, r * 2).data;
    let c = 0,
      n = 0;
    for (let j = 0; j < r * 2; j += 2)
      for (let i = 0; i < r * 2; i += 2) {
        if ((i - r) ** 2 + (j - r) ** 2 > r * r) continue;
        n++;
        if (d[(j * r * 2 + i) * 4 + 3] < 118) c++;
      }
    return c / n;
  }
  finishWipe() {
    this.wiped = true;
    this.tween(0.9, (t) => {
      this.dirtMat.opacity = 1 - t;
    }).then((ok) => {
      if (ok) this.dirt.visible = false;
    });
    this.tween(2.2, (t) => {
      this.baseMat.emissiveIntensity = Math.sin(Math.min(1, t * 1.02) * Math.PI) * 1.1;
    });
  }

  /* ---------- 叩声 ---------- */
  knockAt(x, y, tol = 0) {
    let h = this.cast(x, y, this.knockMeshes);
    if (!h && tol) {
      const c = this.bowlScreen(),
        l = Math.hypot(c.x - x, c.y - y);
      for (let i = 1; i <= 8 && !h; i++) {
        const f = (i / 8) * Math.min(1, tol / (l || 1));
        h = this.cast(lerp(x, c.x, f), lerp(y, c.y, f), this.knockMeshes);
      }
    }
    if (!h) return null;
    const l = this.body.worldToLocal(h.point.clone()),
      ph = Math.atan2(l.z, l.x);
    let d = Math.abs(ph - CRACK.c);
    d = Math.min(d, TAU - d);
    const dull = h.object.name !== 'base' && h.object.name !== 'foot' && l.y > 0.14 && d <= CRACK.half;
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    if (n.dot(this.ray.ray.direction) > 0) n.negate();
    if (this.props.held && this.props.held.id === 'mallet') this.props.strike(h.point, n);
    return { dull, point: h.point.clone() };
  }
  revealCrack(glow = true) {
    this.tween(0.9, (t) => {
      this.crackMat.uniforms.uR.value = t;
    });
    if (glow)
      this.tween(3.2, (t) => {
        this.crackMat.uniforms.uG.value = (1 - t) * 1.1;
      });
    this.yawGoal = this._near(-50 * D2R);
    if (!this.flipped) this.pitchGoal = -0.14;
  }
  revealPaste() {
    this.tween(0.5, (t) => {
      this.pasteMat.uniforms.uFound.value = Math.max(this.pasteMat.uniforms.uFound.value, t);
    });
    this.tween(2.4, (t) => {
      this.pasteMat.uniforms.uGlow.value = Math.sin(t * Math.PI) * 0.55;
    }).then(() =>
      this.tween(1.2, (t) => {
        if (!this.evidence) this.pasteMat.uniforms.uFound.value = lerp(1, 0.5, t);
      }),
    );
  }

  /* ---------- 惊堂木 ---------- */
  gavelTap() {
    // 案上轻拍
    const y0 = 0,
      g = this.gavel;
    this.gavelMode = 'anim';
    return this.tween(0.17, (t) => {
      g.position.y = y0 + Math.sin((t * Math.PI) / 2) * 0.42;
      g.rotation.z = -0.3 * t;
    })
      .then(
        (ok) =>
          ok &&
          this.tween(0.08, (t) => {
            g.position.y = 0.42 * (1 - t * t);
            g.rotation.z = -0.3 * (1 - t);
          }),
      )
      .then((ok) => {
        if (ok) {
          g.position.copy(this.gavelHome);
          g.rotation.set(0, -0.16, 0);
          this.gavelMode = 'home';
          this.shake = 0.35;
        }
        return ok;
      });
  }
  gavelRise() {
    // 定谳：巨型惊堂木自堂顶降下，悬于屏中
    const g = this.gavel,
      p1 = (this.gavelHover = new V3(0, 0.98, 6.1)),
      p0 = new V3(0, 3.1, 5.6);
    this.gavelMode = 'anim';
    g.scale.setScalar(1.55);
    return this.tween(0.85, (t) => {
      const e = 1 - Math.pow(1 - t, 3) * Math.cos(t * 6.5);
      g.position.lerpVectors(p0, p1, e);
      g.rotation.set(0.5, (1 - e) * 0.5, 0);
    }).then((ok) => {
      if (ok) this.gavelMode = 'hover';
      return ok;
    });
  }
  gavelStrike() {
    const g = this.gavel,
      p0 = g.position.clone(),
      r0 = g.rotation.x;
    this.gavelMode = 'anim';
    const up = p0.clone().add(new V3(0, 0.34, 0.12)),
      dn = new V3(0, 0.02, 0.82);
    return this.tween(
      0.16,
      (t) => {
        g.position.lerpVectors(p0, up, t);
        g.rotation.x = lerp(r0, -0.35, t);
      },
      (t) => 1 - (1 - t) * (1 - t),
    )
      .then(
        (ok) =>
          ok &&
          this.tween(
            0.12,
            (t) => {
              g.position.lerpVectors(up, dn, t);
              g.rotation.x = lerp(-0.35, 0, t);
              g.scale.setScalar(lerp(1.55, 2.8, t));
            },
            (t) => t * t * t,
          ),
      )
      .then((ok) => {
        if (ok) {
          this.shake = 1.9;
          this.gavelMode = 'struck';
          this.gavelBlob.position.set(0, 0.004, 0.82);
          this.gavelBlob.scale.setScalar(3);
          this.burst(new V3(0, 0.12, 1.0));
        }
        return ok;
      });
  }
  resetGavel() {
    const g = this.gavel;
    g.position.copy(this.gavelHome);
    g.scale.setScalar(1);
    g.rotation.set(0, -0.16, 0);
    this.gavelMode = 'home';
    this.gavelBlob.position.set(1.46, 0.004, 0.6);
    this.gavelBlob.scale.setScalar(1);
    this.gavelGlow = 0;
  }

  /* ---------- 人物 ---------- */
  focus(name) {
    for (const f of Object.values(this.figs))
      f.focusGoal = f.group === 'run' ? 0.34 : name === null ? 0.82 : f.name === name || (name === 'liu' && f.name === 'liuFall') ? 1 : 0.42;
    this.focusName = name;
  }
  kick(name) {
    const f = this.figs[name];
    if (f) f.kick = 1;
  }
  liuCollapse() {
    this.figs.liu.visGoal = 0;
    this.figs.liuFall.visGoal = 1;
    this.figs.liu.drop = 0;
    this.tween(0.5, (t) => {
      this.figs.liu.drop = t * 0.9;
    });
  }
  dissolve(on) {
    if (on)
      this.tween(2.0, (t) => {
        for (const f of Object.values(this.figs)) f.ds = t;
      });
    else for (const f of Object.values(this.figs)) f.ds = 0;
  }
  resetFigs() {
    const F = this.figs;
    for (const f of Object.values(F)) {
      f.ds = 0;
      f.kick = 0;
      f.drop = 0;
    }
    F.liu.visGoal = F.liu.vis = 1;
    F.liuFall.visGoal = F.liuFall.vis = 0;
  }

  tween(dur, fn, ease = (t) => t) {
    return new Promise((res) => this.tweens.add({ t: 0, dur, fn, ease, res }));
  }
  cancelTweens() {
    for (const t of this.tweens) t.res(false);
    this.tweens.clear();
  }
  ringChime(p = 1) {
    this.chimeSwing = Math.min(1.4, this.chimeSwing + p);
  }

  resize() {
    const w = (this.w = window.innerWidth),
      h = (this.h = window.innerHeight);
    this.renderer.setPixelRatio(this.pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
  }
  setPR(p) {
    this.pr = p;
    this.resize();
  }

  update(dt) {
    const T = (this.time += dt),
      cam = this.camera;
    for (const tw of [...this.tweens]) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(tw.ease(k));
      if (k >= 1) {
        this.tweens.delete(tw);
        tw.res(true);
      }
    }
    /* 灯 */
    const L = this.lightNow,
      G = this.lightGoal;
    for (const k in L) L[k] = damp(L[k], G[k], 2.6, dt);
    this.hemi.intensity = L.hemi;
    this.moon.intensity = L.moon;
    this.fill.intensity = L.fill;
    this.warm.intensity = L.warm;
    this.scene.environmentIntensity = L.env;
    this.rim.intensity = L.rim;
    this.rimG.intensity = L.rimG;
    this.backGlow.material.opacity = L.glow * (0.5 + 0.04 * Math.sin(T * 2.3));
    this.backGlow.visible = L.glow > 0.02;
    this.scene.fog.near = L.fn;
    this.scene.fog.far = L.ff;
    this.backdrop.material.opacity = L.back;
    this.backdrop.visible = L.back > 0.01;
    this.backdrop.material.color.setScalar(L.bk);
    this.scene.fog.color.copy(this.fogBase).multiplyScalar(L.bk);
    const flick = 1 + 0.045 * Math.sin(T * 11.3) + 0.035 * Math.sin(T * 17.7 + 1) + 0.03 * Math.sin(T * 29.1 + 2) + 0.05 * Math.sin(T * 2.1);
    this.candleL.intensity = L.candle * flick * 1.5;
    this.halo.material.opacity = 0.5 * flick * Math.min(1, L.candle * 1.3);
    this.flameMat.uniforms.t.value = T;
    this.flameMat.uniforms.k.value = Math.min(1, L.candle * 2) * flick;
    this.candle.visible = L.candle > 0.03;
    this.lookL.intensity = damp(this.lookL.intensity, (this.camName === 'inspect' && this.flipped) ? 1.5 : 0, 5, dt); // 翻底时补一点暖光，看得清底足
    for (const [m, k] of this.bgMats) m.color.setScalar(L.bg * k);
    /* 盏 */
    const spinning = this.rigGoal !== 'tray' && this.rigGoal !== 'gate';
    if (spinning) {
      this.yaw += dt * (this.rigGoal === 'title' ? 0.35 : 0.42);
      this.pitch = damp(this.pitch, this.rigGoal === 'title' ? 0.16 : 0.2, 2.5, dt);
    } else {
      if (this.yawGoal !== null) {
        this.yaw = damp(this.yaw, this.yawGoal, 6, dt);
        this.pitch = damp(this.pitch, this.pitchGoal ?? this.pitch, 6, dt);
        if (Math.abs(this.yaw - this.yawGoal) < 0.002 && Math.abs(this.pitch - (this.pitchGoal ?? this.pitch)) < 0.002 && !this.evidence) {
          this.yawGoal = null;
          this.pitchGoal = null;
        }
      } else if (!this.dragging) {
        this.yaw += this.yawV * dt;
        this.pitch = clamp(this.pitch + this.pitchV * dt, -158 * D2R, 38 * D2R);
        const k = Math.exp(-4.2 * dt);
        this.yawV *= k;
        this.pitchV *= k * 0.92;
      }
    }
    this.bowl.quaternion.setFromEuler(new THREE.Euler(this.pitch, 0, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), this.yaw));
    const sa = Math.abs(Math.sin(this.pitch)),
      ca = Math.cos(this.pitch),
      low = Math.min((BOWL_H - MID) * ca - sa, -MID * ca - FOOT_R * sa),
      rest = -low + sa * 0.06;
    const tp = this._tp || (this._tp = new V3());
    if (this.rigGoal === 'title') tp.set(0.02, 0.44 + Math.sin(T * 0.8) * 0.014, 7.35);
    else if (this.rigGoal === 'gate') tp.set(0.3, 3.6, 7.35);
    else if (this.rigGoal === 'epilogue') tp.set(KIT.x, KIT.y + (TRAY_TOP + 1.15) * K + Math.sin(T * 0.9) * 0.012, KIT.z);
    else tp.set(KIT.x, KIT.y + (TRAY_TOP + 0.02 + rest + (this.camName === 'inspect' ? 0.13 + Math.sin(T * 1.6) * 0.022 : 0)) * K, KIT.z);
    if (this.rigGoal === 'tray') { this.hov = damp(this.hov ?? tp.y, tp.y, 7, dt); tp.y = this.hov; } else this.hov = undefined;
    this.rig.visible = this.rigGoal !== 'gate' || this.rigMix < 0.95;
    if (this.rigMix < 1) {
      this.rigMix = Math.min(1, this.rigMix + dt / 1.6);
      const e = sstep(0, 1, this.rigMix);
      this.rig.position.lerpVectors(this.rigFrom, tp, e);
      this.rig.position.y += Math.sin(e * Math.PI) * 0.25;
    } else this.rig.position.copy(tp);
    const lift = Math.max(0, (this.rig.position.y - KIT.y) / K - (TRAY_TOP + MID));
    this.bowlBlob.material.opacity = 0.9 * Math.exp(-lift * 2.2) * (this.rigGoal === 'title' || this.rigGoal === 'gate' ? 0 : 1);
    this.pasteMat.uniforms.uL.value.copy(this.candle.position);
    this.pasteMat.uniforms.uT.value = T;
    this.crackMat.uniforms.uT.value = T;
    /* 烛 */
    this.props.update(dt, T);
    const cp = this.props.items.candle.p,
      cr = Math.hypot(cp.x, cp.z);
    const cs = this.cshadow,
      cd = Math.max(0.3, cr);
    cs.rotation.y = Math.atan2(-cp.x, -cp.z);
    cs.scale.set(2.5 + lift * 0.5, 1, 2.3 + cd * 0.75);
    cs.material.opacity = L.candle * flick * 0.8 * Math.exp(-lift * 0.9) * (this.rigGoal === 'title' || this.rigGoal === 'gate' ? 0 : 1) * sstep(0.2, 0.9, cr);
    /* 惊堂木 */
    if (this.gavelMode === 'hover') {
      this.gavel.position.y = this.gavelHover.y + Math.sin(T * 2.4) * 0.03;
      this.gavel.rotation.x = 0.5 + Math.sin(T * 1.7) * 0.03;
    }
    const gg = this.gavelGlow ? (this.gavelMode === 'hover' ? 0.03 + 0.03 * Math.sin(T * 5) : 0.12 + 0.1 * Math.sin(T * 4)) : 0;
    this.gavelMat.emissiveIntensity = damp(this.gavelMat.emissiveIntensity, gg, 6, dt);
    const home = this.gavelMode === 'home' || this.gavelMode === 'struck';
    this.gavelBlob.material.opacity = damp(this.gavelBlob.material.opacity, home ? 0.85 : 0, 10, dt);
    this.gavel.visible = this.camName !== 'title' && this.camName !== 'gate';
    /* 人物 */
    for (const f of Object.values(this.figs)) {
      f.focus = damp(f.focus, f.focusGoal, 5, dt);
      f.vis = damp(f.vis, f.visGoal, 7, dt);
      f.kick = damp(f.kick, 0, 5, dt);
      const u = f.m.uniforms,
        act = sstep(0.7, 1, f.focus);
      u.b.value = lerp(f.focus, f.name === 'bao' ? 0.62 : 0.4, 1 - Math.min(1, L.fig * 1.4)) * lerp(0.3, 1, Math.min(1, L.fig));
      u.sat.value = lerp(0.35, 1, sstep(0.35, 0.85, f.focus) * Math.min(1, L.fig * 1.2));
      u.ds.value = f.ds;
      const bao = f.name === 'bao',
        tl = this.camName === 'title';
      const al = tl ? (bao || f.group === 'run' ? 1 : 0.0) : 1;
      f.al = damp(f.al ?? al, al, 3, dt);
      u.a.value = f.vis * f.al * sstep(0.02, 0.22, this.camName === 'inspect' || this.camName === 'epilogue' ? L.fig : Math.max(L.fig, 0.24));
      f.mesh.visible = u.a.value > 0.01 && f.ds < 0.999;
      const sc = 1 + act * 0.035;
      f.mesh.scale.setScalar(sc);
      f.mesh.position.x = f.base.x + Math.sin(T * 38) * 0.05 * f.kick;
      f.mesh.position.y = f.base.y + ((sc - 1) * f.h) / 2 + Math.sin(T * 1.3 + f.phase) * 0.012 * (0.4 + act) - (f.drop || 0) * 0.9;
      f.mesh.rotation.z = Math.sin(T * 0.9 + f.phase) * 0.004 + f.kick * 0.04;
    }
    /* 檐 / 风铃 */
    const titleLike = this.camName === 'title';
    this.eaveGoal = titleLike ? 1.265 : 2.84;
    this.eaveY = damp(this.eaveY, this.eaveGoal, titleLike ? 3 : 1.6, dt);
    this.eave.position.y = this.eaveY + 0.0;
    this.eave.visible = cam.position.z > 8.9;
    /* 府门 */
    if (this.camName === 'title' && this.gateOpen > 0 && cam.position.z > 7.9) this.gateOpen = Math.max(0, this.gateOpen - dt / 1.1);
    this.gate.visible = cam.position.z > 7.2 && !(this.camName !== 'title' && this.camName !== 'gate' && this.gateOpen >= 1 && cam.position.z < 9.3);
    const gs = this.gateShake,
      rj = Math.sin(T * 47) * 0.012 * gs;
    this.leaves.forEach((l, i) => {
      const sd = i ? 1 : -1;
      l.rotation.y = -sd * (this.gateOpen * 114 * D2R + Math.max(0, Math.sin(T * 31 + i)) * 0.02 * gs);
      l.position.x = sd * 2.1 + rj;
      l.userData.ring.rotation.x = -0.12 - Math.abs(Math.sin(T * 23 + i * 2)) * 0.5 * gs;
    });
    this.gateShake = damp(this.gateShake, 0, 9, dt);
    const closed = this.gateOpen <= 0 && cam.position.z > 7.2;
    this.court.visible = this.desk.visible = this.kit.visible = !closed;
    this.floor.visible = !(this.camName === 'inspect' && cam.position.z < 2.6);
    if (this.sparks.visible) {
      this.sparkMat.uniforms.t.value += dt;
      if (this.sparkMat.uniforms.t.value > 2.6) this.sparks.visible = false;
    }
    const ax = cam.aspect;
    let cx = 0.62,
      cyy = 1.2,
      cz = 7.35;
    if (this.camName === 'epilogue') {
      cx = Math.min(0.72, 0.42 * ax);
      cyy = this.chimeUp ? 2.1 : 0.97;
      cz = 0.35;
    } else if (!titleLike) {
      cyy = 2.8;
      if (this.chime.position.z < 3) cyy = 1.9;
      cx = this.chime.position.x;
      cz = this.chime.position.z;
    } else if (this.chime.position.z < 3) this.chime.position.set(cx, 2.4, cz);
    if (this.camName === 'epilogue' && this.chime.position.z > 3) this.chime.position.set(cx, 1.9, cz);
    this.chime.position.x = damp(this.chime.position.x, cx, 3, dt);
    this.chime.position.y = damp(this.chime.position.y, cyy, 2.2, dt);
    this.chime.position.z = damp(this.chime.position.z, cz, 3, dt);
    this.chime.visible = this.chime.position.y < 2.35 && (titleLike || this.camName === 'epilogue' || this.chime.position.z > 3);
    this.chimeSwing = damp(this.chimeSwing, 0.16, 0.8, dt);
    const sw = this.chimeSwing;
    this.chime.rotation.z = Math.sin(T * 1.7) * 0.1 * sw + Math.sin(T * 2.9) * 0.05 * sw;
    this.chime.rotation.y = T * 0.12;
    this.chimeBells.forEach((b, i) => {
      b.rotation.z = Math.sin(T * (3.1 + i * 0.37) + i) * 0.22 * sw;
      b.rotation.x = Math.cos(T * (2.7 + i * 0.31) + i * 2) * 0.22 * sw;
    });
    this.tag.rotation.z = Math.sin(T * 2.2) * 0.3 * sw;
    this.tag.rotation.y = Math.sin(T * 0.8) * 1.2 - this.chime.rotation.y;
    /* 相机 */
    const n = this.camNow,
      g = this.camGoal,
      sp = g.speed;
    ['p', 't'].forEach((k) => {
      n[k].x = damp(n[k].x, g[k].x, sp, dt);
      n[k].y = damp(n[k].y, g[k].y, sp, dt);
      n[k].z = damp(n[k].z, g[k].z, sp, dt);
    });
    n.f = damp(n.f, g.f, sp, dt);
    n.sx = damp(n.sx, g.sx, sp, dt);
    n.sy = damp(n.sy, g.sy, sp, dt);
    this.zoom = damp(this.zoom, this.zoomGoal, 8, dt);
    const insp = this.camName === 'inspect' && !this.evidence;
    this.autoZoom = damp(this.autoZoom, insp && this.flipped ? 0.9 : 1, 4, dt);
    const z = insp ? this.zoom * this.autoZoom : 1,
      tgt = n.t.clone();
    const lf = insp || this.evidence ? (this.rig.position.y - (KIT.y + (TRAY_TOP + 0.02 + MID) * K)) * 0.8 : 0;
    this.camLift = damp(this.camLift || 0, this.evidence === 'liu' ? lf * 0.2 : lf, 6, dt);
    tgt.y += this.camLift;
    cam.position.copy(n.p).sub(n.t).multiplyScalar(z).add(tgt);
    if (this.shake > 0.002) {
      this.shake = damp(this.shake, 0, 6.5, dt);
      const a = this.shake * 0.05 * (cam.position.z > 4 ? 1.6 : 0.5);
      cam.position.x += Math.sin(T * 71) * a;
      cam.position.y += Math.sin(T * 89 + 1) * a;
    }
    cam.lookAt(tgt);
    const fov = (2 * Math.atan(Math.tan((n.f * D2R) / 2) * Math.max(1, 1.6 / cam.aspect))) / D2R;
    cam.fov = fov;
    cam.setViewOffset(this.w, this.h, n.sx * this.w, n.sy * this.h, this.w, this.h);
    this.renderer.render(this.scene, cam);
  }
  setRig(goal) {
    if (goal === this.rigGoal) return;
    this.rigFrom = this.rig.position.clone();
    this.rigGoal = goal;
    this.rigMix = 0;
    if (goal === 'tray') {
      this.yaw = ((((this.yaw + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
      this.yawGoal = 0;
      this.pitchGoal = 0;
      this.yawV = this.pitchV = 0;
    }
  }
}
