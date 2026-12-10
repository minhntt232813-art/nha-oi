// Tranh minh hoạ cho dữ liệu mẫu (không dùng ảnh thật của ai). Nhà do người dùng đăng sẽ dùng ảnh họ tải lên.

const PALETTES = [
  { wall: '#f3e3d0', wall2: '#e6cdb2', floor: '#b9855a', floor2: '#a3724a', main: '#c8553d', soft: '#f7c9a9', dark: '#4a3328', leaf: '#5f8a4c', sky: '#bfe0ee' },
  { wall: '#dfe9e4', wall2: '#c6d8cf', floor: '#c9a27a', floor2: '#b48c64', main: '#2f6f6a', soft: '#f2d8b6', dark: '#24403d', leaf: '#4b8a5e', sky: '#cdeaf2' },
  { wall: '#e8e4f0', wall2: '#d2cbe2', floor: '#a98467', floor2: '#946f53', main: '#6a5a9a', soft: '#f4c6c0', dark: '#332c4d', leaf: '#6c9a63', sky: '#d6e4f7' },
  { wall: '#fbf0cf', wall2: '#f2dea2', floor: '#9c6b46', floor2: '#875a39', main: '#d98a1f', soft: '#fff6e0', dark: '#533517', leaf: '#5d8f55', sky: '#b9dff2' },
  { wall: '#e3edf4', wall2: '#c9dbe7', floor: '#d0b08c', floor2: '#bb9a75', main: '#2d5f8b', soft: '#ffe1c4', dark: '#1e3850', leaf: '#4f8d6b', sky: '#d9f0fa' },
  { wall: '#f6dfd9', wall2: '#eac4ba', floor: '#b48a6c', floor2: '#9d7558', main: '#a6434f', soft: '#fbeee3', dark: '#4c2329', leaf: '#6a9157', sky: '#cfe6ef' },
];

const r = (x, y, w, h, f, rx = 0, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" rx="${rx}" ${extra}/>`;
const c = (x, y, rad, f, extra = '') => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${f}" ${extra}/>`;
const p = (d, f, extra = '') => `<path d="${d}" fill="${f}" ${extra}/>`;

function room(P) {
  let planks = '';
  for (let i = 0; i < 6; i++) planks += r(0, 560 + i * 40, 800, 2, P.floor2, 0, 'opacity=".55"');
  for (let i = 0; i < 18; i++) planks += r((i * 137) % 800, 560 + (i % 6) * 40, 2, 40, P.floor2, 0, 'opacity=".45"');
  return r(0, 0, 800, 560, P.wall) + r(0, 0, 800, 70, P.wall2, 0, 'opacity=".5"') + r(0, 548, 800, 14, '#fff', 0, 'opacity=".7"') +
    r(0, 560, 800, 240, P.floor) + planks;
}

function windowAt(P, x, y, w, h, curtain = true) {
  const b = y + h;
  let city = '';
  [[.04, .34, .16], [.2, .5, .14], [.36, .28, .18], [.56, .44, .13], [.7, .6, .12], [.83, .36, .15]].forEach(([a, hh, ww], i) => {
    city += r(x + a * w, b - hh * h, ww * w, hh * h, i % 2 ? '#8fb3c4' : '#a7c5d2');
  });
  return r(x - 14, y - 14, w + 28, h + 28, '#fff', 4) + r(x, y, w, h, P.sky) + c(x + w * .78, y + h * .22, h * .09, '#fff3c9') + city +
    r(x + w / 2 - 5, y, 10, h, '#fff') + r(x, y + h * .42, w, 8, '#fff') + r(x - 26, b + 12, w + 52, 14, P.wall2, 3) +
    (curtain ? p(`M${x - 50} ${y - 30} h70 q10 ${h * .6} -20 ${h + 70} h-50 z`, P.soft) + p(`M${x + w + 50} ${y - 30} h-70 q-10 ${h * .6} 20 ${h + 70} h50 z`, P.soft) +
      r(x - 70, y - 40, w + 140, 9, P.dark, 5) : '') +
    p(`M${x} ${b + 26} L${x + w} ${b + 26} L${x + w - 110} 800 L${x - 190} 800 Z`, '#fff', 'opacity=".1"');
}

function plant(P, x, y, s = 1) {
  const leaf = (dx, dy, rot) => `<ellipse cx="${x + dx * s}" cy="${y + dy * s}" rx="${15 * s}" ry="${48 * s}" fill="${P.leaf}" transform="rotate(${rot} ${x + dx * s} ${y + dy * s})"/>`;
  return leaf(-34, -92, -38) + leaf(34, -92, 38) + leaf(-17, -116, -16) + leaf(18, -118, 16) + leaf(0, -128, 0) +
    p(`M${x - 36 * s} ${y - 58 * s} h${72 * s} l${-11 * s} ${62 * s} h${-50 * s} z`, P.main);
}

const lamp = (P, x, y) => r(x - 3, 0, 6, y - 34, P.dark) + p(`M${x - 48} ${y} q48 -74 96 0 z`, P.main) + c(x, y + 4, 11, '#fff3c9') + c(x, y + 40, 130, '#fff3c9', 'opacity=".13"');
const frame = (P, x, y, w, h, k) => r(x, y, w, h, P.dark, 3) + r(x + 7, y + 7, w - 14, h - 14, P.soft) +
  (k ? p(`M${x + 7} ${y + h - 7} l${w * .35} ${-h * .5} l${w * .25} ${h * .25} l${w * .16} ${-h * .18} l${w * .24 - 14} ${h * .43} z`, P.leaf) : c(x + w / 2, y + h / 2, w * .22, P.main));

function bedroom(P) {
  return room(P) + windowAt(P, 110, 130, 220, 240) + frame(P, 480, 150, 110, 140, 1) + frame(P, 615, 180, 84, 84, 0) +
    `<ellipse cx="520" cy="740" rx="300" ry="48" fill="${P.soft}" opacity=".8"/>` +
    r(395, 372, 380, 210, P.dark, 16) + r(375, 500, 425, 170, '#fff', 14) + r(375, 566, 425, 122, P.main, 12) +
    r(375, 566, 425, 22, P.soft) + r(420, 452, 140, 76, '#fff', 22) + r(590, 452, 140, 76, P.soft, 22) +
    r(388, 686, 22, 34, P.dark) + r(760, 686, 22, 34, P.dark) +
    r(250, 548, 110, 130, P.floor2, 8) + r(262, 566, 86, 40, P.floor, 4) + r(262, 616, 86, 40, P.floor, 4) +
    p('M285 500 h44 l12 34 h-68 z', P.soft) + r(302, 534, 10, 16, P.dark) + plant(P, 130, 716, 1.25);
}

function bunk(P) {
  return room(P) + windowAt(P, 120, 130, 210, 230) + frame(P, 130, 440, 80, 64, 0) +
    r(405, 170, 20, 540, P.dark) + r(760, 170, 20, 540, P.dark) +
    r(405, 300, 375, 34, P.floor2) + r(415, 254, 355, 52, '#fff', 10) + r(530, 248, 240, 58, P.main, 10) + r(426, 234, 90, 42, P.soft, 14) +
    r(405, 590, 375, 34, P.floor2) + r(415, 544, 355, 52, '#fff', 10) + r(530, 538, 240, 58, P.leaf, 10) + r(426, 524, 90, 42, P.soft, 14) +
    r(360, 250, 10, 470, P.dark) + r(405, 250, 6, 470, P.dark) + [300, 370, 440, 510, 580, 650].map((y) => r(360, y, 50, 9, P.dark)).join('') +
    r(60, 560, 260, 20, P.floor2, 4) + r(74, 580, 14, 140, P.dark) + r(292, 580, 14, 140, P.dark) + r(120, 496, 110, 66, P.dark, 6) + r(127, 503, 96, 50, P.sky) +
    r(244, 520, 14, 42, P.main) + r(260, 528, 14, 34, P.leaf) + r(276, 514, 14, 48, P.soft);
}

function living(P) {
  return room(P) + windowAt(P, 420, 120, 290, 270) + frame(P, 90, 170, 130, 170, 1) + frame(P, 244, 200, 86, 110, 0) + lamp(P, 370, 130) +
    `<ellipse cx="390" cy="730" rx="350" ry="56" fill="${P.soft}" opacity=".85"/>` +
    r(90, 430, 480, 170, P.main, 26) + r(60, 486, 80, 170, P.main, 24) + r(520, 486, 80, 170, P.main, 24) + r(128, 540, 400, 110, P.main, 14) +
    r(128, 540, 400, 12, '#000', 6, 'opacity=".14"') + r(326, 548, 5, 96, P.dark, 0, 'opacity=".25"') + r(160, 474, 92, 82, P.soft, 18) + r(424, 474, 82, 78, '#fff', 18) +
    r(96, 650, 16, 34, P.dark) + r(548, 650, 16, 34, P.dark) +
    `<ellipse cx="390" cy="700" rx="130" ry="24" fill="${P.floor2}"/>` + r(296, 704, 12, 58, P.dark) + r(472, 704, 12, 58, P.dark) +
    r(350, 672, 60, 24, P.dark, 6) + c(440, 684, 14, P.leaf) + plant(P, 700, 716, 1.45);
}

function kitchen(P) {
  let tiles = '';
  for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) tiles += r(i * 50 + 2, 300 + j * 40 + 2, 46, 36, (i + j) % 5 ? '#fff' : P.soft, 2, 'opacity=".75"');
  return room(P) + tiles + [0, 1, 2].map((i) => r(40 + i * 150, 90, 142, 180, P.main, 6) + r(40 + i * 150 + 112, 226, 10, 30, P.soft, 4)).join('') +
    windowAt(P, 540, 110, 190, 150, false) +
    r(0, 452, 800, 26, P.dark) + r(0, 478, 800, 190, P.wall2) + [0, 1, 2, 3].map((i) => r(16 + i * 148, 494, 138, 158, P.main, 6) + r(16 + i * 148 + 54, 508, 30, 8, P.soft, 4)).join('') +
    r(620, 200, 166, 486, '#f4f4f2', 14) + r(620, 380, 166, 5, '#c8c8c4') + r(636, 310, 9, 50, '#9a9a96', 4) + r(636, 400, 9, 70, '#9a9a96', 4) +
    r(70, 440, 130, 12, '#333', 4) + r(96, 396, 78, 44, '#8b8f94', 8) + r(170, 406, 44, 8, '#8b8f94', 4) +
    r(330, 410, 12, 42, '#9aa') + p('M330 416 q0 -26 30 -26 v12 q-18 0 -18 14 z', '#9aa') + c(470, 434, 18, P.leaf) + c(500, 436, 15, P.main) + c(486, 424, 14, P.soft);
}

const trees = (P) => [60, 740].map((x) => r(x - 7, 560, 14, 110, '#7a5638') + c(x, 520, 66, P.leaf) + c(x - 36, 560, 42, P.leaf) + c(x + 38, 556, 46, P.leaf)).join('');
const outdoor = (P) => r(0, 0, 800, 800, P.sky) + c(640, 130, 52, '#fff3c9') + `<g fill="#fff" opacity=".85"><ellipse cx="170" cy="130" rx="90" ry="26"/><ellipse cx="220" cy="112" rx="56" ry="28"/><ellipse cx="520" cy="210" rx="70" ry="18"/></g>` +
  r(0, 660, 800, 140, '#b9b4ab') + r(0, 660, 800, 18, '#d8d3c8') + [0, 1, 2, 3].map((i) => r(40 + i * 200, 738, 110, 8, '#fff', 0, 'opacity=".7"')).join('');

function tubeHouse(P) {
  const win = (x, y, w, h) => r(x - 6, y - 6, w + 12, h + 12, '#fff') + r(x, y, w, h, '#86aebf') + r(x + w / 2 - 2, y, 4, h, '#fff') + p(`M${x} ${y + h} L${x + w * .5} ${y} h${w * .2} L${x + w * .2} ${y + h} z`, '#fff', 'opacity=".25"');
  const rail = (y) => r(246, y, 308, 10, P.dark) + Array.from({ length: 15 }, (_, i) => r(252 + i * 21, y, 4, 46, P.dark)).join('') + r(246, y + 46, 308, 14, P.wall2);
  return outdoor(P) + r(90, 300, 170, 370, P.wall2) + r(540, 250, 170, 420, '#e4ddd2') + win(125, 350, 60, 70) + win(590, 310, 66, 80) + win(590, 450, 66, 80) + win(125, 480, 60, 70) + trees(P) +
    p('M232 170 L400 70 L568 170 Z', P.main) + p('M232 170 L400 70 L568 170 l-10 18 H242 Z', P.main) + r(250, 180, 300, 490, P.wall) + r(250, 180, 300, 12, '#000', 0, 'opacity=".1"') +
    win(290, 212, 90, 104) + win(420, 212, 90, 104) + rail(306) + win(290, 384, 90, 100) + win(420, 384, 90, 100) + rail(476) +
    r(276, 548, 248, 122, P.dark) + [0, 1, 2, 3].map((i) => r(282 + i * 60, 554, 54, 116, P.main)).join('') + [0, 1, 2, 3].map((i) => r(282 + i * 60, 600, 54, 4, P.dark)).join('') +
    plant(P, 210, 690, .7) + plant(P, 590, 690, .7);
}

function building(P) {
  let wins = '';
  for (let f = 0; f < 8; f++) for (let k = 0; k < 4; k++) {
    const x = 226 + k * 92, y = 130 + f * 62;
    wins += r(x, y, 66, 40, (f * 3 + k) % 4 === 0 ? '#fff3c9' : '#86aebf', 2) + r(x - 4, y + 38, 74, 10, (f + k) % 2 ? P.main : P.soft) + ((f + k) % 3 === 0 ? c(x + 14, y + 36, 8, P.leaf) : '');
  }
  return outdoor(P) + r(30, 360, 170, 310, '#c9d3d6') + r(620, 310, 160, 360, '#d7d0c4') + r(196, 96, 408, 574, P.wall) + r(196, 96, 408, 16, P.main) + r(360, 56, 80, 44, P.wall2) + wins +
    r(330, 606, 140, 64, P.dark) + r(340, 614, 58, 56, '#9cc3d2') + r(402, 614, 58, 56, '#9cc3d2') + r(300, 594, 200, 14, P.main) + trees(P);
}

function shop(P) {
  let awn = '';
  for (let i = 0; i < 10; i++) awn += p(`M${110 + i * 58} 330 h58 v54 q-29 34 -58 0 z`, i % 2 ? '#fff' : P.main);
  return outdoor(P) + r(90, 110, 620, 560, P.wall) + r(90, 110, 620, 18, P.wall2) + [0, 1, 2].map((i) => r(150 + i * 180, 160, 120, 90, '#fff') + r(157 + i * 180, 167, 106, 76, '#86aebf')).join('') +
    r(110, 272, 580, 56, P.dark, 4) + r(250, 290, 300, 20, P.soft, 10) + r(120, 390, 250, 280, '#fff') + r(130, 400, 230, 220, '#9cc3d2') + r(390, 390, 120, 280, P.dark) + r(398, 398, 104, 264, '#9cc3d2') + r(484, 520, 10, 56, P.soft) +
    r(530, 390, 150, 280, '#fff') + r(540, 400, 130, 220, '#9cc3d2') + r(150, 560, 190, 10, P.dark) + c(190, 540, 20, P.leaf) + c(250, 544, 16, P.main) + c(306, 540, 20, P.soft) + awn + plant(P, 90, 700, .9) + plant(P, 716, 700, .9);
}

function emptyRoom(P) {
  return room(P) + windowAt(P, 250, 130, 300, 300, false) + r(40, 200, 120, 360, P.wall2) + r(50, 210, 100, 350, P.floor) + c(136, 390, 7, P.dark) + lamp(P, 400, 110) + lamp(P, 640, 110) +
    r(610, 470, 130, 14, P.floor2) + r(622, 484, 10, 110, P.dark) + r(718, 484, 10, 110, P.dark);
}

const SETS = {
  'phong-tro': [bedroom, kitchen, tubeHouse],
  'chung-cu-mini': [bedroom, kitchen, building],
  'can-ho': [living, bedroom, kitchen, building],
  'nha-nguyen-can': [tubeHouse, living, bedroom, kitchen],
  'o-ghep': [bunk, kitchen, building],
  'studio': [living, kitchen, building],
  'homestay': [bedroom, living, tubeHouse],
  'mat-bang': [shop, emptyRoom],
};

export function sceneSet(type, n) {
  const P = PALETTES[n % PALETTES.length];
  return SETS[type].map((fn, i) => {
    const flip = (n + i) % 2 ? ' transform="translate(800 0) scale(-1 1)"' : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800"><g${flip}>${fn(P)}</g></svg>`;
  });
}
