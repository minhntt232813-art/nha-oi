// Nhóm thuê chung: tìm nhóm, lập nhóm, duyệt người, chia tiền, đặt lịch xem chung.
import { $, $$, h, state, api, post, money, shortMoney, number, day, ago, localDate, icon, empty, go, reload, toast, attempt, busy, ask, loginFirst } from './lib.js';

const label = (list, k) => list.find(([x]) => x === k)?.[1] ?? k;
const traits = (c) => h`<span class="tags">${c.gender !== 'any' && h`<span class="tag">${label(state.config.crewGenders, c.gender)}</span>`}<span class="tag plain">${label(state.config.crewSchedules, c.schedule)}</span><span class="tag plain">${c.smoke ? 'Được hút thuốc' : 'Không hút thuốc'}</span>${c.pets && h`<span class="tag plain">Có thú cưng</span>`}</span>`;
const seats = (c) => h`<span class="seats" role="img" aria-label="Đã có ${c.count} trên ${c.size} người">${Array.from({ length: c.size }, (_, i) => h`<i class="${i < c.count ? 'on' : ''}"></i>`)}</span>`;

export const crewCard = (c) => h`<a class="crew" href="/nhom/${c.id}"><img src="${c.listing.cover}" alt="" loading="lazy"><span class="crew-body"><b class="order-title">${c.listing.title}</b><small>${c.listing.district}, ${c.listing.city}. Dọn vào ${day(c.moveIn)}</small>${traits(c)}<span class="crew-foot">${seats(c)}<span>${c.status !== 'open' ? c.closeReason : c.left > 0 ? `Còn ${c.left} chỗ` : 'Đã đủ người'}</span>${c.waiting > 0 && h`<span class="pill wait">${c.waiting} người xin vào</span>`}${c.mine === 'pending' && h`<span class="pill wait">Đang chờ duyệt</span>`}</span></span><span class="crew-price"><b>${shortMoney(c.each.total)}</b><small>mỗi người/tháng</small></span></a>`;

// ---- Khối trên trang chi tiết nhà ----
export function crewPanel(l) {
  if (!l.canCrew && !l.crews.length) return '';
  const min = shortMoney(Math.ceil(l.price / l.maxPeople / 1000) * 1000);
  return h`<section class="panel" id="crews"><div class="sec-head"><h2>${icon('people')}Thuê chung nhà này</h2>${l.canCrew && (l.myCrew ? h`<a class="btn outline sm" href="/nhom/${l.myCrew}">Xem nhóm của bạn</a>` : h`<button class="btn outline sm" data-newcrew>Lập nhóm</button>`)}</div>
    ${l.canCrew && h`<p class="muted">Đủ ${l.maxPeople} người thì mỗi người khoảng ${min} tiền nhà. Lập nhóm hoặc xin vào nhóm có sẵn, đủ người thì cùng đi xem.</p>`}
    ${l.crews.map(crewCard)}</section>`;
}
export function crewDialog(l) {
  if (!l.canCrew || l.myCrew) return '';
  const opts = (list) => list.map(([k, t]) => h`<option value="${k}">${t}</option>`);
  return h`<dialog class="dialog" id="newcrew"><form novalidate><h2>Lập nhóm thuê chung</h2>
    <div class="cols two"><label class="field"><span>Nhóm mấy người</span><select name="size">${Array.from({ length: Math.min(l.maxPeople, 12) - 1 }, (_, i) => h`<option value="${i + 2}">${i + 2} người</option>`)}</select></label><label class="field"><span>Ngày dọn vào</span><input type="date" name="moveIn" min="${localDate(0)}" value="${localDate(21)}"></label>
    <label class="field"><span>Dành cho</span><select name="gender">${opts(state.config.crewGenders)}</select></label><label class="field"><span>Giờ giấc</span><select name="schedule">${opts(state.config.crewSchedules)}</select></label></div>
    <div class="checks pair"><label><input type="checkbox" name="smoke">Được hút thuốc</label><label><input type="checkbox" name="pets">Có thú cưng</label></div>
    <label class="field"><span>Điện nước cả nhà mỗi tháng (ước tính)</span><input name="utilities" inputmode="numeric" data-cash placeholder="1.500.000"></label>
    <label class="field"><span>Giới thiệu nhóm</span><textarea name="note" rows="3" maxlength="500" placeholder="Bạn làm gì, muốn ở với người thế nào, thuê bao lâu…"></textarea><small>Số điện thoại trong lời giới thiệu sẽ bị ẩn. Thành viên được duyệt mới thấy số của nhau.</small></label>
    <p class="form-err" role="alert" hidden></p><p class="fee-line" data-each></p>
    <div class="dialog-foot"><button type="button" class="btn ghost" data-cancel>Để sau</button><button class="btn primary">Lập nhóm</button></div></form></dialog>`;
}
const digits = (s) => String(s).replace(/\D/g, '');
export function bindCrewPanel(root, l) {
  const open = $('[data-newcrew]', root), d = $('#newcrew', root);
  if (!open) return;
  const f = $('form', d), err = $('.form-err', d);
  const each = () => { const n = Number(f.elements.size.value), u = Number(digits(f.elements.utilities.value)); $('[data-each]', d).textContent = `Mỗi người khoảng ${money(Math.ceil((l.price + u) / n / 1000) * 1000)} một tháng, cọc ${money(Math.ceil(l.deposit / n / 1000) * 1000)}.`; };
  f.oninput = (e) => { if (e.target.matches('[data-cash]')) { const v = digits(e.target.value); e.target.value = v ? number(v) : ''; } each(); };
  each();
  open.onclick = () => (state.user ? d.showModal() : loginFirst());
  $('[data-cancel]', d).onclick = () => d.close();
  f.onsubmit = (e) => {
    e.preventDefault();
    busy($('.primary', d), async () => {
      try {
        const b = Object.fromEntries(new FormData(f));
        const r = await post('/crews', { ...b, listingId: l.id, size: Number(b.size), utilities: digits(b.utilities), smoke: !!b.smoke, pets: !!b.pets });
        d.close();
        toast('Đã lập nhóm.');
        go(`/nhom/${r.id}`);
      } catch (x) { err.textContent = x.message; err.hidden = false; }
    });
  };
}

// ---- Danh sách nhóm ----
const BUDGET = [['2000000', 'Dưới 2 triệu'], ['3000000', 'Dưới 3 triệu'], ['5000000', 'Dưới 5 triệu'], ['8000000', 'Dưới 8 triệu']];
export async function browse({ query }) {
  const list = await api(`/crews?${query}`);
  const link = (k, v) => { const p = new URLSearchParams(query); if (p.get(k) === v) p.delete(k); else p.set(k, v); return `/nhom?${p}`; };
  const chip = (k, v, t) => h`<a class="opt ${query.get(k) === v ? 'on' : ''}" href="${link(k, v)}" ${query.get(k) === v ? h`aria-current="true"` : ''}>${t}</a>`;
  return {
    title: 'Tìm người thuê chung',
    html: h`<div class="wrap narrow"><div class="title-row"><h1 class="page-title">Tìm người thuê chung</h1>${state.user && h`<a class="btn ghost" href="/nhom-cua-toi">Nhóm của tôi</a>`}</div>
      <section class="panel"><div class="chips">${Object.keys(state.config.cities).map((c) => chip('city', c, c))}</div><div class="chips">${BUDGET.map(([v, t]) => chip('max', v, t))}</div><div class="chips">${state.config.crewGenders.filter(([k]) => k !== 'any').map(([k, t]) => chip('gender', k, t))}</div></section>
      ${list.length ? list.map(crewCard) : empty('Chưa có nhóm nào khớp', 'Chọn một căn nhà đủ rộng rồi bấm “Lập nhóm” để rủ người ở chung.', h`<a class="btn primary" href="/tim?area=50">Xem nhà rộng</a>`)}</div>`,
  };
}
export async function myCrews() {
  const list = await api('/crews/mine');
  return { title: 'Nhóm của tôi', html: h`<div class="wrap narrow"><div class="title-row"><h1 class="page-title">Nhóm thuê chung của tôi</h1><a class="btn ghost" href="/nhom">Tìm nhóm khác</a></div>${list.length ? list.map(crewCard) : empty('Bạn chưa ở nhóm nào', 'Xin vào một nhóm đang thiếu người, hoặc lập nhóm từ trang nhà bạn thích.', h`<a class="btn primary" href="/nhom">Tìm nhóm</a>`)}</div>` };
}

// ---- Trang một nhóm ----
export async function crewPage({ params: [id] }) {
  const c = await api(`/crews/${id}`);
  const inside = c.mine === 'in', open = c.status === 'open';
  const row = (k, v) => h`<div class="row"><dt>${k}</dt><dd>${v}</dd></div>`;
  let next = '';
  if (!open) next = h`<p>${c.closeReason}</p>${c.request && h`<a class="btn ghost" href="/yeu-cau/${c.request.id}">Xem yêu cầu thuê</a>`}`;
  else if (c.request && ['pending', 'accepted', 'signed'].includes(c.request.status)) next = h`<p>Nhóm đã đặt lịch xem nhà. Cả nhóm cùng xem được yêu cầu và cùng báo được khi đã ký.</p><a class="btn primary big" href="/yeu-cau/${c.request.id}">Xem yêu cầu thuê</a>`;
  else if (c.canBook) next = h`<p><b>Nhóm đã đủ ${c.size} người.</b> Đặt lịch để cả nhóm cùng đi xem. Chủ nhà sẽ thấy tên các thành viên.</p><button class="btn primary big" data-book>Đặt lịch xem nhà</button>`;
  else if (c.leader) next = h`<p>${c.left > 0 ? `Nhóm còn thiếu ${c.left} người. Đủ người thì bạn đặt lịch xem nhà.` : 'Nhà này tạm thời không nhận lịch xem.'}</p>`;
  else if (inside) next = h`<p>${c.left > 0 ? `Nhóm còn thiếu ${c.left} người.` : 'Nhóm đã đủ người, chờ trưởng nhóm đặt lịch xem nhà.'}</p>`;
  else if (c.mine === 'pending') next = h`<p>Bạn đã xin vào nhóm, đang chờ trưởng nhóm duyệt.</p><button class="btn ghost" data-leave>Rút lại</button>`;
  else if (c.mine === 'rejected' || c.mine === 'removed') next = h`<p>Bạn không ở trong nhóm này. Hãy tìm nhóm khác.</p><a class="btn ghost" href="/nhom">Tìm nhóm khác</a>`;
  else if (c.isOwner) next = h`<p>Đây là nhóm khách đang tìm người để thuê nhà của bạn. Đủ người, nhóm sẽ gửi yêu cầu cho bạn.</p>`;
  else if (c.canJoin || !state.user) next = h`<p>Nhóm còn ${c.left} chỗ. Trưởng nhóm duyệt xong thì các thành viên thấy số điện thoại của nhau.</p><button class="btn primary big" data-join>Xin vào nhóm</button>`;
  else next = h`<p>Nhóm hiện không nhận thêm người.</p>`;
  const e = c.each;
  return {
    title: 'Nhóm thuê chung',
    html: h`<div class="wrap narrow"><nav class="crumbs"><a href="/nhom">Tìm người thuê chung</a><span>Nhóm số ${c.id}</span></nav>
      <section class="panel"><div class="order-head"><h1>Nhóm ${c.size} người, dọn vào ${day(c.moveIn)}</h1>${seats(c)}</div><p class="crew-note">${c.note}</p>${traits(c)}<div class="next gap">${next}</div></section>
      ${c.applications.length > 0 && open && h`<section class="panel alert"><h2>Xin vào nhóm <i class="count">${c.applications.length}</i></h2>${c.applications.map((a) => h`<div class="line"><div><b>${a.name}</b><small>${ago(a.createdAt)}</small><p>${a.intro}</p></div><span class="btns"><button class="btn ghost sm" data-no="${a.id}">Từ chối</button><button class="btn primary sm" data-yes="${a.id}" ${c.left > 0 ? '' : h`disabled`}>Nhận vào</button></span></div>`)}</section>`}
      <section class="panel"><a class="order-body" href="/nha/${c.listing.id}"><img src="${c.listing.cover}" alt=""><span><span class="order-title">${c.listing.title}</span><small>${c.listing.district}, ${c.listing.city}</small></span><span class="order-price"><b>${money(c.listing.price)}</b><small>cả nhà/tháng</small></span></a>
        <h2>Mỗi người trả</h2><label class="field inline util"><span>Điện nước cả nhà</span><input id="util" inputmode="numeric" value="${c.utilities ? number(c.utilities) : ''}" placeholder="0"></label>
        <dl class="rows split">${row('Tiền nhà', h`<span id="s-rent">${money(e.rent)}</span>`)}${row('Điện nước', h`<span id="s-util">${money(e.utilities)}</span>`)}${row('Cộng mỗi tháng', h`<b id="s-total">${money(e.total)}</b>`)}${row('Cọc một lần', money(e.deposit))}${e.cashback > 0 && row('Được hoàn', h`<span class="good">${money(e.cashback)}</span><br><small>Khi nhóm báo đã ký và chủ nhà trả hoa hồng.</small>`)}</dl><small>Chia đều cho ${c.size} người, làm tròn lên nghìn. Sàn chỉ tính giúp, không thu hộ.</small></section>
      ${c.people.length > 0 && h`<section class="panel"><h2>Thành viên</h2>${c.people.map((p) => h`<div class="line"><div><b>${p.name}</b>${p.leader && h` <span class="tag">Trưởng nhóm</span>`}${p.me ? h` <span class="tag plain">Bạn</span>` : h`<br><a class="phone" href="tel:${p.phone}">${icon('phone')}${p.phone}</a>`}</div>${c.leader && !p.leader && !c.locked && h`<button class="btn ghost sm" data-kick="${p.id}" data-name="${p.name}">Mời ra</button>`}</div>`)}${c.locked && h`<p class="muted">Đã có người báo ký hợp đồng nên danh sách được khoá.</p>`}</section>`}
      ${!c.people.length && h`<p class="muted center pad">Trưởng nhóm: ${c.leaderName}. Tên và số của thành viên chỉ hiện khi bạn vào nhóm.</p>`}
      <section class="panel safe-tips"><h2>${icon('shield')}Trước khi ở chung</h2><ul class="sum"><li>Cả nhóm cùng đi xem nhà và cùng đứng tên trong hợp đồng.</li><li>Không chuyển tiền cho người trong nhóm để "giữ chỗ". Chỉ đặt cọc cho chủ nhà khi ký.</li><li>Gặp nhau ở nơi công cộng trước khi quyết định. Sàn chưa xác minh danh tính từng người.</li></ul>
        <div class="btns">${state.user && !c.leader && (c.reported ? h`<span class="muted">Bạn đã báo cáo, sàn đang xem.</span>` : h`<button class="btn ghost sm" data-report>Báo cáo nhóm</button>`)}${inside && !c.leader && !c.locked && open && h`<button class="btn ghost sm" data-leave>Rời nhóm</button>`}${c.leader && open && !c.locked && h`<button class="btn ghost sm" data-close>Giải tán nhóm</button>`}</div></section></div>
      <dialog class="dialog" id="book"><form><h2>Đặt lịch xem cho cả nhóm</h2><label class="field"><span>Giờ xem nhà</span><input type="datetime-local" name="viewingAt" required min="${localDate(0, 'T00:00')}" value="${localDate(2, 'T18:00')}"></label><label class="field"><span>Ngày muốn dọn vào</span><input type="date" name="moveIn" required min="${localDate(0)}" value="${c.moveIn > localDate(2) ? c.moveIn : localDate(7)}"></label><label class="field"><span>Lời nhắn cho chủ nhà</span><textarea name="note" rows="3" maxlength="500">Nhóm ${c.size} người muốn thuê cả nhà.</textarea></label><div class="dialog-foot"><button type="button" class="btn ghost" data-cancel>Để sau</button><button class="btn primary">Gửi yêu cầu</button></div></form></dialog>`,
    bind(root) {
      const util = $('#util', root);
      util.oninput = () => {
        const u = Number(digits(util.value)), up = (n) => money(Math.ceil(n / c.size / 1000) * 1000);
        util.value = u ? number(u) : '';
        $('#s-util', root).textContent = up(u);
        $('#s-total', root).textContent = up(c.listing.price + u);
      };
      const act = (sel, fn) => $$(sel, root).forEach((b) => { b.onclick = () => busy(b, () => attempt(async () => { const msg = await fn(b); if (msg) { toast(msg); reload(); } })); });
      act('[data-join]', async () => {
        if (!state.user) { loginFirst(); return null; }
        const intro = await ask({ title: 'Xin vào nhóm', body: 'Nếu được nhận, các thành viên trong nhóm (kể cả người vào sau) sẽ thấy số điện thoại của bạn, và bạn thấy số của họ.', input: 'Giới thiệu ngắn về bạn', ok: 'Xin vào', cancel: 'Để sau' });
        if (!intro) return null;
        await post(`/crews/${id}/join`, { intro });
        return 'Đã gửi. Chờ trưởng nhóm duyệt.';
      });
      act('[data-yes]', async (b) => { await post(`/crews/${id}/decide`, { userId: Number(b.dataset.yes), accept: true }); return 'Đã nhận vào nhóm.'; });
      act('[data-no]', async (b) => { await post(`/crews/${id}/decide`, { userId: Number(b.dataset.no), accept: false }); return 'Đã từ chối.'; });
      act('[data-kick]', async (b) => {
        if (!await ask({ title: `Mời ${b.dataset.name} ra khỏi nhóm?`, body: 'Người này không xin lại vào nhóm này được.', ok: 'Mời ra', danger: true })) return null;
        await post(`/crews/${id}/remove`, { userId: Number(b.dataset.kick) });
        return 'Đã mời ra khỏi nhóm.';
      });
      act('[data-leave]', async () => {
        if (inside && !await ask({ title: 'Rời nhóm này?', body: 'Nhóm sẽ thiếu người và có thể phải tìm thêm.', ok: 'Rời nhóm', danger: true })) return null;
        await post(`/crews/${id}/leave`);
        return inside ? 'Đã rời nhóm.' : 'Đã rút lại.';
      });
      act('[data-close]', async () => {
        if (!await ask({ title: 'Giải tán nhóm?', body: 'Mọi thành viên sẽ không còn trong nhóm. Không mở lại được.', ok: 'Giải tán', danger: true })) return null;
        await post(`/crews/${id}/close`);
        return 'Đã giải tán nhóm.';
      });
      act('[data-report]', async () => {
        const reason = await ask({ title: 'Báo cáo nhóm này', body: 'Chỉ sàn thấy ai báo cáo. Đang gặp nguy hiểm, hãy gọi công an 113.', choices: state.config.crewReports, ok: 'Gửi báo cáo' });
        if (!reason) return null;
        await post(`/crews/${id}/report`, { reason });
        return 'Đã gửi báo cáo cho sàn.';
      });
      const d = $('#book', root), bk = $('[data-book]', root);
      if (bk) bk.onclick = () => d.showModal();
      $('[data-cancel]', d).onclick = () => d.close();
      $('form', d).onsubmit = (e2) => {
        e2.preventDefault();
        busy($('.primary', d), () => attempt(async () => {
          const r = await post(`/crews/${id}/book`, Object.fromEntries(new FormData(e2.target)));
          d.close();
          toast('Đã gửi yêu cầu cho chủ nhà.');
          go(`/yeu-cau/${r.id}`);
        }));
      };
    },
  };
}
