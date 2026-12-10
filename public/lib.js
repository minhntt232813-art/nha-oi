// Công cụ dùng chung: dựng HTML an toàn, gọi API, định dạng, thông báo.

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v).replace(/[&<>"']/g, (ch) => ESC[ch]);
const put = (v) => v == null || v === false || v === true ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(put).join('') : esc(v);

// h`<b>${dữ liệu}</b>` luôn thoát ký tự của dữ liệu chèn vào.
export function h(parts, ...vals) {
  let out = parts[0];
  vals.forEach((v, i) => { out += put(v) + parts[i + 1]; });
  return new Safe(out);
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const state = { config: null, user: null, counts: {}, asks: [], terms: null };

export async function api(path, { method = 'GET', body, blob } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: method === 'GET' ? {} : { 'x-app': '1', 'Content-Type': blob ? blob.type || 'application/octet-stream' : 'application/json' },
      body: blob || (body ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new Error('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Có lỗi xảy ra, hãy thử lại.'), { status: res.status });
  return data;
}
export const post = (path, body) => api(path, { method: 'POST', body });

export async function refreshMe() {
  const me = await api('/me');
  state.user = me.user;
  state.counts = me.counts || {};
  state.asks = me.asks || [];
  state.terms = me.terms || null;
}

const VN = new Intl.NumberFormat('vi-VN');
export const money = (n) => `${VN.format(n)}đ`;
export const number = (n) => VN.format(n);
export function shortMoney(n) {
  if (n >= 1e6) return `${VN.format(Math.round(n / 1e4) / 100)} triệu`;
  return `${VN.format(Math.round(n / 1e3))} nghìn`;
}
const two = (n) => String(n).padStart(2, '0');
export const day = (v) => { const d = new Date(v); return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`; };
// '2026-11-24' -> '24/11/2026', không phụ thuộc múi giờ của máy.
export const dayOf = (s) => s.split('-').reverse().join('/');
export const dayTime = (v) => { const d = new Date(v); return `${two(d.getHours())}:${two(d.getMinutes())} ngày ${day(v)}`; };
export function ago(t) {
  const m = Math.floor((Date.now() - t) / 60e3);
  if (m < 1) return 'vừa xong';
  if (m < 60) return `${m} phút trước`;
  if (m < 1440) return `${Math.floor(m / 60)} giờ trước`;
  if (m < 43200) return `${Math.floor(m / 1440)} ngày trước`;
  return day(t);
}
export const localDate = (plus = 0, withTime = '') => {
  const d = new Date(Date.now() + plus * 864e5);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}${withTime}`;
};
export const typeLabel = (id) => state.config.types.find((t) => t.id === id)?.label || id;

const ICON = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4.5 4.5"/>',
  heart: '<path d="M12 20.5S3.5 15.6 3.5 9.4A4.7 4.7 0 0 1 12 6.7a4.7 4.7 0 0 1 8.5 2.7c0 6.2-8.5 11.1-8.5 11.1z"/>',
  home: '<path d="m3 11 9-7.5L21 11"/><path d="M5.5 9.5V20h13V9.5M10 20v-6h4v6"/>',
  list: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM9 11h6M9 15h4"/>',
  store: '<path d="M4 9.5 5.5 4h13L20 9.5M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12.5V20h13v-7.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21c.8-4.4 3.8-6.5 7.5-6.5s6.7 2.1 7.5 6.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pin: '<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
  ruler: '<path d="M4 4h16v16H4zM4 9h4M4 14h3M9 4v4M14 4v3"/>',
  bed: '<path d="M3 19v-8h18v8M3 16h18M5 11V6h14v5M8 11V9h8v2"/>',
  bath: '<path d="M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM6 12V6a2 2 0 0 1 4 0M7 19l-1 2M17 19l1 2"/>',
  people: '<circle cx="9" cy="8" r="3.300"/><path d="M2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 5.200a3.300 3.300 0 0 1 0 5.800M18 14.500c2.200.7 3.300 2.600 3.500 5.500"/>',
  shield: '<path d="M12 3 5 5.500V11c0 5 3 8.300 7 10 4-1.700 7-5 7-10V5.500z"/><path d="m9 11.800 2.200 2.200L15.200 10"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  camera: '<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.500"/>',
  phone: '<path d="M6 3.500h3.500l1.500 4-2 1.500a11 11 0 0 0 5 5l1.500-2 4 1.500V17a3 3 0 0 1-3.300 3A16 16 0 0 1 3 6.800 3 3 0 0 1 6 3.500z"/>',
  door: '<path d="M6 21V4h12v17M3.500 21h17M14.500 12v1.500"/>',
  tower: '<path d="M6 21V4h12v17M3.500 21h17M9.500 8h1M13.500 8h1M9.500 12h1M13.500 12h1M10.500 21v-4h3v4"/>',
  bunk: '<path d="M4 3v18M20 3v18M4 9h16M4 18h16M7 9V6.500h5V9M7 18v-2.500h5V18"/>',
  sofa: '<path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 12a2 2 0 0 1 4 0v3h10v-3a2 2 0 0 1 4 0v6H3zM6 18v2M18 18v2"/>',
  leaf: '<path d="M5 19C4 10 10 4.500 20 4.500c0 10-5.500 15.500-13 14.500M5 20c2-5 5-8 9-10"/>',
  shop: '<path d="M4 10h16M4 10l1.500-6h13L20 10v10H4zM8 20v-6h4v6M15 14h2.500"/>',
  gift: '<path d="M4 9h16v4H4zM5.500 13v8h13v-8M12 9v12M12 9C9 9 7.500 7.800 7.500 6.200 7.500 4.800 8.600 4 9.700 4 11.500 4 12 6.500 12 9zM12 9c3 0 4.500-1.200 4.500-2.800C16.500 4.800 15.400 4 14.300 4 12.500 4 12 6.500 12 9z"/>',
  chat: '<path d="M4 5h16v11H11l-5 4v-4H4z"/>',
  eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>',
  alert: '<path d="M12 4 2.500 20h19zM12 10v4.500M12 17.200v.3"/>',
};
export const icon = (name, cls = '') => new Safe(`<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`);
export const TYPE_ICON = { 'phong-tro': 'door', 'chung-cu-mini': 'tower', 'can-ho': 'sofa', 'nha-nguyen-can': 'home', 'o-ghep': 'bunk', studio: 'bed', homestay: 'leaf', 'mat-bang': 'shop' };
export const logo = () => new Safe('<svg class="logo-mark" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4 4 20v18a4 4 0 0 0 4 4h8v5l7-5h17a4 4 0 0 0 4-4V20z" fill="currentColor"/><path class="logo-smile" d="M15 26a9 9 0 0 0 18 0" fill="none" stroke-width="4" stroke-linecap="round"/></svg>');
export const stars = (n) => h`<span class="stars" role="img" aria-label="${n} trên 5 sao"><span class="stars-on" style="width:${Math.round(n * 20)}%">★★★★★</span><span aria-hidden="true">★★★★★</span></span>`;

export function toast(msg, kind = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), kind === 'err' ? 5200 : 3200);
}

// Hộp thoại; trả về true/chuỗi khi đồng ý, null khi bỏ qua. choices: [[giá trị, nhãn], …].
export function ask({ title, body = '', ok = 'Đồng ý', cancel = 'Để sau', input, choices, check, danger }) {
  return new Promise((done) => {
    const d = document.createElement('dialog');
    d.className = 'dialog small';
    d.innerHTML = h`<form method="dialog"><h2>${title}</h2>${body && h`<div class="dialog-body">${body}</div>`}
      ${choices && h`<fieldset class="choices">${choices.map(([v, label]) => h`<label><input type="radio" name="c" value="${v}" required>${label}</label>`)}</fieldset>`}
      ${input && h`<label class="field"><span>${input}</span><textarea rows="3" maxlength="200" required></textarea></label>`}
      ${check && h`<label class="agree"><input type="checkbox" required><span>${check}</span></label>`}
      <div class="dialog-foot"><button type="button" class="btn ghost" data-no>${cancel}</button><button class="btn ${danger ? 'danger' : 'primary'}" value="ok">${ok}</button></div></form>`;
    document.body.append(d);
    $('[data-no]', d).onclick = () => d.close('');
    d.addEventListener('close', () => {
      const val = d.returnValue === 'ok' ? (choices ? $('[name=c]:checked', d)?.value || null : input ? $('textarea', d).value.trim() || null : true) : null;
      d.remove();
      done(val);
    });
    d.showModal();
  });
}

// ---- Điều khoản chủ nhà ----
export const termsSummary = () => h`<ul class="sum"><li>Đăng tin miễn phí. Ký được khách của sàn mới trả hoa hồng: hiện là ${state.config.rate}% một tháng tiền thuê, hạn trả ${state.config.dueDays} ngày.</li><li>Đã nhận lịch mà yêu cầu bị đóng, rồi vẫn cho khách đó thuê trong ${state.config.reportDays} ngày, thì hoa hồng vẫn tính.</li><li>Hai bên nói khác nhau thì sàn hỏi cả hai và xem hợp đồng trước khi quyết định.</li></ul>`;
export const agreeLabel = () => h`Tôi đã đọc và đồng ý với <a class="link" href="/dieu-khoan" target="_blank" rel="noopener">Điều khoản chủ nhà</a>, bản ${state.terms.version}.`;
export async function acceptTerms(hash = state.terms.hash) {
  const r = await post('/terms/accept', { hash });
  state.terms.acceptedAt = r.acceptedAt;
}

// Khoá nút trong lúc chờ để không gửi hai lần.
export async function busy(btn, fn) {
  if (btn.disabled) return;
  btn.disabled = true;
  btn.classList.add('busy');
  try { return await fn(); } finally {
    btn.disabled = false;
    btn.classList.remove('busy');
  }
}

export function go(path, { replace = false } = {}) {
  if (!replace) history.replaceState({ y: window.scrollY }, '');
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  window.dispatchEvent(new Event('app:navigate'));
}
export const reload = () => window.dispatchEvent(new CustomEvent('app:navigate', { detail: { keepScroll: true } }));
export function loginFirst() {
  toast('Bạn cần đăng nhập trước.');
  go(`/dang-nhap?tiep=${encodeURIComponent(location.pathname + location.search)}`);
}
// Bọc thao tác: báo lỗi dễ hiểu, chưa đăng nhập thì đưa tới trang đăng nhập.
export async function attempt(fn) {
  try { return await fn(); } catch (e) {
    if (e.status === 401 && !state.user) loginFirst(); else toast(e.message, 'err');
    return undefined;
  }
}

// Thu nhỏ ảnh ngay trên máy: tải nhanh hơn và bỏ luôn toạ độ GPS nằm trong ảnh điện thoại.
export async function shrink(file, max = 1600) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error(`Không đọc được ảnh “${file.name}”. Hãy dùng JPG, PNG hoặc WebP.`); }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k);
  cv.height = Math.round(bmp.height * k);
  const g = cv.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  return new Promise((ok) => { cv.toBlob(ok, 'image/jpeg', 0.85); });
}

export function card(l) {
  const off = l.oldPrice > l.price ? Math.round((1 - l.price / l.oldPrice) * 100) : 0;
  return h`<a class="card ${l.status === 'rented' ? 'is-rented' : ''}" href="/nha/${l.id}">
    <span class="card-img">${l.cover && h`<img src="${l.cover}" alt="" loading="lazy">`}
      ${off > 0 && h`<span class="off">-${off}%</span>`}
      ${l.seenOn && h`<span class="seen-tag">${icon('eye')}Đã xem ${dayOf(l.seenOn)}</span>`}
      ${l.status === 'rented' && h`<span class="rented">Đã cho thuê</span>`}
    </span>
    <span class="card-body">
      <span class="card-title">${l.title}</span>
      <span class="tags"><span class="tag">${typeLabel(l.type)}</span><span class="tag plain">${number(l.area)} m²</span></span>
      <span class="card-price"><b>${shortMoney(l.price)}</b><small>${l.slots === null ? '/tháng' : '/người'}</small>${l.slots > 0 && h`<small class="left">Còn ${l.slots} chỗ</small>`}</span>
      ${l.monthly && h`<small class="card-total">Khoảng ${shortMoney(l.monthly)} cả điện nước, phí</small>`}
      <span class="card-foot">${l.rating ? h`<span class="rate">★ ${number(l.rating)}</span>` : ''}<span class="where">${l.district}, ${l.city}</span></span>
    </span></a>`;
}
export const empty = (title, body, action) => h`<div class="empty">${icon('home')}<h2>${title}</h2><p>${body}</p>${action || ''}</div>`;
export const REQ = {
  pending: ['Chờ chủ nhà', 'wait'], accepted: ['Đã nhận lịch xem', 'go'], signed: ['Đã ký thuê', 'done'],
  rejected: ['Bị từ chối', 'shut'], cancelled: ['Đã huỷ', 'shut'],
};
export const LIST = {
  pending: ['Chờ duyệt', 'wait'], active: ['Đang hiển thị', 'go'], rejected: ['Bị từ chối', 'shut'],
  hidden: ['Đang ẩn', 'shut'], rented: ['Đã cho thuê', 'done'],
};
export const pill = (map, st) => h`<span class="pill ${map[st][1]}">${map[st][0]}</span>`;
