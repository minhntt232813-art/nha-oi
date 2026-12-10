import { $, h, state, api, post, refreshMe, money, icon, logo, go, toast, attempt } from './lib.js';
import * as market from './market.js';
import * as deal from './deal.js';
import * as manage from './manage.js';
import { termsPage } from './terms.js';
import * as crews from './crews.js';
import * as visit from './visit.js';

const ROUTES = [
  [/^\/$/, market.home],
  [/^\/tim$/, market.search],
  [/^\/nha\/(\d+)$/, market.detail],
  [/^\/yeu-thich$/, market.favorites, true],
  [/^\/dang-nhap$/, market.login],
  [/^\/dang-ky$/, market.register],
  [/^\/dieu-khoan$/, termsPage],
  [/^\/nhom$/, crews.browse],
  [/^\/nhom\/(\d+)$/, crews.crewPage],
  [/^\/nhom-cua-toi$/, crews.myCrews, true],
  [/^\/toi$/, market.account, true],
  [/^\/thue$/, deal.renterList, true],
  [/^\/yeu-cau\/(\d+)$/, deal.requestPage, true],
  [/^\/chu-nha$/, manage.host, true],
  [/^\/chu-nha\/dang$/, manage.editor, true],
  [/^\/chu-nha\/sua\/(\d+)$/, manage.editor, true],
  [/^\/quan-tri$/, manage.admin, true],
  [/^\/quan-tri\/xem\/(\d+)$/, visit.inspectPage, true],
  [/^\/cach-xem$/, visit.howPage],
];

function header() {
  const u = state.user, n = state.counts, q = location.pathname === '/tim' ? new URLSearchParams(location.search).get('q') || '' : '';
  const badge = (x) => x > 0 && h`<span class="badge">${x > 99 ? '99+' : x}</span>`;
  $('#header').innerHTML = h`
    <div class="topbar"><div class="wrap">
      <nav aria-label="Kênh"><a href="/chu-nha">Kênh Chủ Nhà ${badge(n.ownerPending + n.ownerConfirm)}</a><a href="/chu-nha/dang">Đăng tin miễn phí</a><a href="${n.crewInbox > 0 ? '/nhom-cua-toi' : '/nhom'}">Tìm người thuê chung ${badge(n.crewInbox)}</a>${u?.role === 'admin' && h`<a href="/quan-tri">Quản trị sàn</a>`}</nav>
      <nav aria-label="Tài khoản">${u
    ? h`<a href="/thue">Nhà tôi đang hỏi ${badge(n.renterOpen)}</a><a href="/toi">${u.name}</a><button data-logout>Đăng xuất</button>`
    : h`<a href="/dang-ky">Đăng ký</a><a href="/dang-nhap">Đăng nhập</a>`}</nav>
    </div></div>
    <div class="mainbar"><div class="wrap">
      <a class="brand" href="/" aria-label="${state.config.brand.name}, về trang chủ">${logo()}<span>${state.config.brand.name}</span></a>
      <div class="searchbox">
        <form role="search"><input name="q" type="search" value="${q}" placeholder="Tìm theo quận, đường, loại nhà…" aria-label="Tìm nhà" autocomplete="off"><button aria-label="Tìm">${icon('search')}</button></form>
        <div class="hints">${['Cầu Giấy', 'Quận 1', 'có ban công', 'studio', 'nuôi thú cưng', 'ở ghép', 'gần biển'].map((k) => h`<a href="/tim?q=${encodeURIComponent(k === 'có ban công' ? 'ban công' : k === 'gần biển' ? 'biển' : k)}">${k}</a>`)}</div>
      </div>
      <a class="fav" href="/yeu-thich" aria-label="Nhà đã lưu">${icon('heart')}${badge(n.favorites)}</a>
    </div></div>`;
  $('#header form').onsubmit = (e) => {
    e.preventDefault();
    go(`/tim?q=${encodeURIComponent(new FormData(e.target).get('q').trim())}`);
  };
  const out = $('[data-logout]');
  if (out) out.onclick = logout;

  const at = location.pathname;
  const tab = (href, ic, label, count, on = at === href) => h`<a href="${href}" class="${on ? 'on' : ''}" ${on ? h`aria-current="page"` : ''}>${icon(ic)}<span>${label}</span>${badge(count)}</a>`;
  $('#tabbar').innerHTML = h`${tab('/', 'home', 'Trang chủ')}${tab('/yeu-thich', 'heart', 'Đã lưu')}${tab('/thue', 'list', 'Yêu cầu', n.renterOpen)}${tab('/chu-nha', 'store', 'Cho thuê', n.ownerPending + n.ownerConfirm, at.startsWith('/chu-nha'))}${tab(u ? '/toi' : '/dang-nhap', 'user', u ? 'Tôi' : 'Đăng nhập')}`;
}

export async function logout() {
  await attempt(async () => {
    await post('/logout');
    await refreshMe();
    toast('Đã đăng xuất.');
    go('/');
  });
}

let ticket = 0, leave = null;
history.scrollRestoration = 'manual';
async function show({ keepScroll = false, y = 0 } = {}) {
  const mine = ++ticket;
  const path = location.pathname;
  if (leave) { leave(); leave = null; }
  const route = ROUTES.find(([re]) => re.test(path));
  const view = $('#view');
  let page;
  try {
    await refreshMe();
    if (mine !== ticket) return;
    if (!route) page = market.notFound();
    else if (route[2] && !state.user) return go(`/dang-nhap?tiep=${encodeURIComponent(path + location.search)}`, { replace: true });
    else page = await route[1]({ params: route[0].exec(path).slice(1), query: new URLSearchParams(location.search) });
  } catch (e) {
    page = { title: 'Có lỗi', html: h`<div class="wrap"><div class="empty">${icon('home')}<h2>${e.status === 404 ? 'Không tìm thấy' : e.status === 403 ? 'Bạn không có quyền xem' : 'Chưa mở được trang'}</h2><p>${e.message}</p><a class="btn primary" href="/">Về trang chủ</a></div></div>` };
  }
  if (mine !== ticket) return;
  header();
  document.title = page.title ? `${page.title} | ${state.config.brand.name}` : `${state.config.brand.name}: ${state.config.brand.tagline}`;
  document.body.dataset.page = path === '/' ? 'home' : path.split('/')[1];
  // Nhắc khách trả lời sau lịch xem, ở mọi trang dành cho khách.
  const ask = !/^\/(yeu-cau|quan-tri|chu-nha|dang-)/.test(path) && state.asks[0];
  view.innerHTML = h`${ask && h`<div class="askbar"><div class="wrap"><span>${ask.after ? h`Cuối cùng bạn có thuê <b>${ask.title}</b> không?${ask.back > 0 && ` Có thì báo để được hoàn ${money(ask.back)}.`}` : h`Bạn đã xem <b>${ask.title}</b>. Bạn có thuê không?`}${state.asks.length > 1 && h` (và ${state.asks.length - 1} nhà khác)`}</span><a class="btn primary sm" href="/yeu-cau/${ask.id}">Trả lời</a></div></div>`}${page.html}`;
  page.bind?.(view);
  leave = page.leave || null;
  if (!keepScroll) window.scrollTo(0, y);
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/"]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button || a.target) return;
  e.preventDefault();
  go(a.getAttribute('href'));
});
window.addEventListener('popstate', (e) => show({ y: e.state?.y }));
window.addEventListener('app:navigate', (e) => show(e.detail || {}));
window.addEventListener('app:logout', logout);
window.addEventListener('app:header', header);

try {
  state.config = await api('/config');
  $('#footer').innerHTML = h`<div class="wrap"><div><b>${state.config.brand.name}</b><p>${state.config.brand.tagline}.</p></div>
    <div><b>Khách thuê</b><a href="/tim">Tìm nhà</a><a href="/cach-xem">Cách sàn xem nhà</a><a href="/nhom">Tìm người thuê chung</a><a href="/thue">Yêu cầu của tôi</a><a href="/yeu-thich">Nhà đã lưu</a></div>
    <div><b>Chủ nhà</b><a href="/chu-nha/dang">Đăng tin</a><a href="/chu-nha">Kênh Chủ Nhà</a><a href="/dieu-khoan">Điều khoản chủ nhà</a><p>Hoa hồng ${state.config.rate}% một tháng tiền thuê, chỉ thu khi đã ký.</p></div></div>
    ${state.config.demo && h`<p class="demo-note">Bản chạy thử: nhà, người và đánh giá mẫu đều không có thật.</p>`}`;
  await show();
} catch (e) {
  $('#view').innerHTML = h`<p class="loading">${e.message}</p>`;
}
