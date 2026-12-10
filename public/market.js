// Phần "chợ": trang chủ, tìm kiếm, chi tiết nhà, đã lưu, tài khoản.
import { $, $$, h, state, api, post, refreshMe, money, number, shortMoney, day, ago, localDate, typeLabel, icon, TYPE_ICON, stars, card, empty, go, reload, toast, attempt, busy, loginFirst } from './lib.js';

import { crewCard, crewPanel, crewDialog, bindCrewPanel } from './crews.js';
import { visitBox, visitLine, bindVisit } from './visit.js';
import { estimate, baseKwh, EST } from './cost.js';

const header = () => window.dispatchEvent(new Event('app:header'));

export async function home() {
  const [sale, fresh, hot, crews, seen] = await Promise.all([api('/listings?sale=1&sort=new'), api('/listings?sort=new'), api('/listings?sort=hot'), api('/crews'), api('/listings?seen=1&sort=new')]);
  const { types, rate, cities } = state.config;
  const art = hot.items.slice(0, 3);
  return {
    html: h`<div class="wrap">
      <section class="hero">
        <a class="hero-main" href="/tim"><div><h1>${state.config.brand.tagline}</h1><p>Xem ảnh, so giá, đặt lịch xem nhà ngay trên sàn. Khách thuê không mất phí.</p><span class="btn white">Tìm nhà ngay</span></div>
          <span class="hero-art" aria-hidden="true">${art.map((l) => h`<img src="${l.cover}" alt="">`)}</span></a>
        <a class="hero-side host" href="/chu-nha/dang"><b>Có nhà cho thuê?</b><span>Đăng tin miễn phí, hoa hồng ${rate}% một tháng tiền thuê và chỉ trả khi đã ký.</span></a>
        ${seen.total > 0 ? h`<a class="hero-side safe" href="/tim?seen=1"><b>${seen.total} nhà đã xem tận nơi</b><span>Ghi rõ ngày xem, đã kiểm tra gì và chưa kiểm tra gì.</span></a>` : h`<a class="hero-side safe" href="/cach-xem"><b>Cách sàn xem nhà</b><span>Đã xem thì ghi ngày và ghi rõ chưa kiểm tra gì.</span></a>`}
      </section>
      <section class="panel"><h2>Danh mục</h2><div class="cats">${types.map((t) => h`<a href="/tim?type=${t.id}"><span>${icon(TYPE_ICON[t.id])}</span>${t.label}</a>`)}</div></section>
      ${sale.items.length > 0 && h`<section class="panel sale"><div class="sec-head"><h2>Đang giảm giá</h2><a href="/tim?sale=1">Xem tất cả</a></div>
        <div class="strip">${sale.items.map((l) => h`<a href="/nha/${l.id}"><span class="card-img"><img src="${l.cover}" alt="" loading="lazy"><span class="off">-${Math.round((1 - l.price / l.oldPrice) * 100)}%</span></span><b>${shortMoney(l.price)}</b><s>${shortMoney(l.oldPrice)}</s><small>${typeLabel(l.type)}, ${l.district}</small></a>`)}</div></section>`}
      <section class="panel"><div class="sec-head"><h2>Tìm người thuê chung</h2><a href="/nhom">Xem tất cả</a></div>${crews.length ? h`<div class="crew-grid">${crews.slice(0, 4).map(crewCard)}</div>` : h`<p class="muted">Một nhà rộng chia cho nhiều người thường rẻ hơn phòng riêng. Mở một căn nhà rồi bấm “Lập nhóm”.</p>`}</section>
      <section class="panel"><h2>Tìm theo thành phố</h2><div class="cities">${Object.entries(cities).map(([c, ds]) => h`<div><a class="city" href="/tim?city=${encodeURIComponent(c)}">${icon('pin')}${c}</a><p>${ds.slice(0, 6).map((d) => h`<a href="/tim?city=${encodeURIComponent(c)}&district=${encodeURIComponent(d)}">${d}</a>`)}</p></div>`)}</div></section>
      <section class="feed"><h2 class="feed-title">Mới lên sàn</h2>
        ${fresh.items.length ? h`<div class="grid">${fresh.items.map((l) => card(l))}</div><p class="more"><a class="btn ghost" href="/tim?sort=new">Xem thêm nhà</a></p>` : empty('Chưa có nhà nào', 'Hãy là người đầu tiên đăng tin trên sàn.', h`<a class="btn primary" href="/chu-nha/dang">Đăng tin</a>`)}
      </section></div>`,
  };
}

const PRICES = [['Dưới 3 triệu', '', '3000000'], ['3 đến 5 triệu', '3000000', '5000000'], ['5 đến 10 triệu', '5000000', '10000000'], ['10 đến 20 triệu', '10000000', '20000000'], ['Trên 20 triệu', '20000000', '']];
export async function search({ query }) {
  const data = await api(`/listings?${query}`);
  const { types, cities, amenities } = state.config;
  const link = (patch) => {
    const p = new URLSearchParams(query);
    p.delete('page');
    Object.entries(patch).forEach(([k, v]) => v ? p.set(k, v) : p.delete(k));
    return `/tim?${p}`;
  };
  const city = query.get('city') || '', amen = query.getAll('amen'), sort = query.get('sort') || 'hot';
  const radio = (on, href, label) => h`<a class="opt ${on ? 'on' : ''}" href="${href}" ${on ? h`aria-current="true"` : ''}>${label}</a>`;
  const what = [query.get('q') && `“${query.get('q')}”`, query.get('type') && typeLabel(query.get('type')), query.get('district') || city, query.get('sale') && 'đang giảm giá', query.get('seen') && 'đã xem tận nơi'].filter(Boolean).join(', ');
  const active = ['type', 'city', 'district', 'min', 'max', 'area', 'sale', 'seen'].filter((k) => query.get(k)).length + amen.length;
  return {
    title: what ? `Tìm ${what}` : 'Tìm nhà',
    html: h`<div class="wrap search-page">
      <aside class="filters" id="filters" aria-label="Bộ lọc"><div class="filters-head"><h2>${icon('filter')}Bộ lọc</h2><button class="icon-btn only-mobile" data-close aria-label="Đóng bộ lọc">${icon('close')}</button></div>
        <div class="checks seen-filter"><label><input type="checkbox" data-seen ${query.get('seen') ? h`checked` : ''}>${icon('eye')}Đã xem tận nơi</label></div>
        <h3>Loại nhà</h3><div class="opts">${types.map((t) => radio(query.get('type') === t.id, link({ type: query.get('type') === t.id ? '' : t.id }), t.label))}</div>
        <h3>Khu vực</h3><div class="opts">${Object.keys(cities).map((c) => radio(city === c, link({ city: city === c ? '' : c, district: '' }), c))}</div>
        ${cities[city] && h`<div class="chips">${cities[city].map((d) => radio(query.get('district') === d, link({ district: query.get('district') === d ? '' : d }), d))}</div>`}
        <h3>Giá mỗi tháng</h3><div class="opts">${PRICES.map(([label, a, b]) => { const on = (query.get('min') || '') === a && (query.get('max') || '') === b; return radio(on, link(on ? { min: '', max: '' } : { min: a, max: b }), label); })}</div>
        <form class="range" data-price><input name="min" inputmode="decimal" placeholder="Từ (triệu)" aria-label="Giá từ, triệu" value="${query.get('min') ? number(query.get('min') / 1e6) : ''}"><input name="max" inputmode="decimal" placeholder="Đến (triệu)" aria-label="Giá đến, triệu" value="${query.get('max') ? number(query.get('max') / 1e6) : ''}"><button class="btn primary sm">Áp dụng</button></form>
        <h3>Diện tích</h3><div class="opts">${[20, 30, 50, 80].map((a) => radio(query.get('area') === String(a), link({ area: query.get('area') === String(a) ? '' : a }), `Từ ${a} m²`))}</div>
        <h3>Tiện ích</h3><div class="checks">${amenities.map((a) => h`<label><input type="checkbox" value="${a}" data-amen ${amen.includes(a) ? h`checked` : ''}>${a}</label>`)}</div>
        ${active > 0 && h`<a class="btn ghost wide" href="/tim${query.get('q') ? `?q=${encodeURIComponent(query.get('q'))}` : ''}">Xoá bộ lọc</a>`}
      </aside>
      <section class="results"><p class="result-line">${what ? h`Kết quả cho <b>${what}</b>: ` : ''}<b>${data.total}</b> nhà</p>
        <div class="sortbar"><span>Sắp xếp</span>${[['hot', 'Xem nhiều'], ['new', 'Mới nhất'], ['asc', 'Giá thấp'], ['desc', 'Giá cao']].map(([k, label]) => h`<a class="${sort === k ? 'on' : ''}" href="${link({ sort: k })}">${label}</a>`)}<button class="btn ghost sm only-mobile" data-open>${icon('filter')}Lọc${active > 0 && h` (${active})`}</button></div>
        ${data.items.length ? h`<div class="grid four">${data.items.map((l) => card(l))}</div>` : empty('Chưa có nhà khớp', 'Thử bỏ bớt bộ lọc hoặc tìm bằng tên quận, tên đường.', h`<a class="btn primary" href="/tim">Xem tất cả nhà</a>`)}
        ${data.pages > 1 && h`<nav class="pager" aria-label="Trang">${Array.from({ length: data.pages }, (_, i) => { const p = new URLSearchParams(query); p.set('page', i + 1); return h`<a class="${data.page === i + 1 ? 'on' : ''}" href="/tim?${p}">${i + 1}</a>`; })}</nav>`}
      </section></div>`,
    bind(root) {
      const box = $('#filters', root);
      $('[data-open]', root).onclick = () => { box.classList.add('open'); document.body.classList.add('lock'); };
      $('[data-close]', root).onclick = () => { box.classList.remove('open'); document.body.classList.remove('lock'); };
      $('[data-seen]', root).onchange = (e) => go(link({ seen: e.target.checked ? '1' : '' }));
      $$('[data-amen]', root).forEach((c) => { c.onchange = () => {
        const p = new URLSearchParams(query);
        p.delete('amen'); p.delete('page');
        $$('[data-amen]:checked', root).forEach((x) => p.append('amen', x.value));
        go(`/tim?${p}`);
      }; });
      $('[data-price]', root).onsubmit = (e) => {
        e.preventDefault();
        const f = new FormData(e.target), tr = (v) => { const n = parseFloat(String(v).replace(',', '.')); return n > 0 ? String(Math.round(n * 1e6)) : ''; };
        go(link({ min: tr(f.get('min')), max: tr(f.get('max')) }));
      };
    },
    leave() { document.body.classList.remove('lock'); },
  };
}

export async function detail({ params: [id] }) {
  const l = await api(`/listings/${id}`);
  const off = l.oldPrice > l.price ? Math.round((1 - l.price / l.oldPrice) * 100) : 0;
  const closed = l.status !== 'active';
  const answer = l.host.total ? `${Math.round(l.host.answered / l.host.total * 100)}%` : 'Chưa có';
  const cta = l.isOwner ? h`<a class="btn primary big" href="/chu-nha/sua/${l.id}">Sửa tin này</a>`
    : l.openRequest ? h`<a class="btn primary big" href="/yeu-cau/${l.openRequest.id}">Xem yêu cầu đã gửi</a>`
      : h`<button class="btn primary big" data-rent ${closed ? h`disabled` : ''}>${closed ? 'Đã có người thuê' : 'Đặt lịch xem nhà'}</button>`;
  const row = (k, v) => h`<div class="row"><dt>${k}</dt><dd>${v}</dd></div>`;
  const share = l.slots !== null, people = share ? 1 : Math.max(1, Math.min(l.maxPeople, l.bedrooms || 1));
  const c = l.costs, per = share ? '/người/tháng' : '/tháng';
  const elecText = c && { so: `${money(c.elec)}/số`, evn: 'Theo giá nhà nước', gom: 'Đã gồm trong giá thuê' }[c.elecMode];
  const waterText = c && { m3: `${money(c.water)}/m³`, nguoi: `${money(c.water)}/người/tháng`, gom: 'Đã gồm trong giá thuê' }[c.waterMode];
  const costPanel = c ? h`<section class="panel cost" id="cost"><h2>Mỗi tháng trả khoảng bao nhiêu</h2>
      <div class="cost-in">${!share && h`<label class="field"><span>Số người ở</span><input type="number" name="people" min="1" max="${l.maxPeople}" value="${people}"></label>`}${c.elecMode !== 'gom' && h`<label class="field"><span>Số điện mỗi tháng</span><input type="number" name="kwh" min="0" max="5000" value="${baseKwh(people, share)}"></label>`}${c.parking > 0 && h`<label class="field"><span>Số xe gửi</span><input type="number" name="bikes" min="0" max="20" value="${people}"></label>`}</div>
      <dl class="rows split">${[['Tiền thuê', 'rent', ''], ['Điện', 'elec', elecText], ['Nước', 'water', waterText], ['Phí dịch vụ', 'service', ''], ['Gửi xe', 'parking', c.parking > 0 ? `${money(c.parking)}/xe` : '']].map(([k, id, how]) => row(h`${k}${how && h`<br><small>${how}</small>`}`, h`<span data-sum="${id}"></span>`))}${row(h`<b>Cộng${per}</b>`, h`<b class="hot" data-sum="total"></b>`)}</dl>
      <p class="muted">Tạm tính, bạn sửa số theo thói quen của mình.${c.waterMode === 'm3' && ` Nước tính ${EST.m3} khối mỗi người.`}${c.elecMode === 'evn' && ` Điện giá nhà nước tạm tính ${money(EST.evn)}/số.`} Hỏi chủ nhà về cách đọc công tơ và phí khác trước khi ký.</p></section>`
    : h`<section class="panel cost"><h2>Điện, nước, phí</h2><p class="muted">Chủ nhà chưa ghi. Hỏi rõ trước khi đi xem.</p></section>`;
  return {
    title: l.title,
    html: h`<div class="wrap detail">
      <nav class="crumbs" aria-label="Đường dẫn"><a href="/">${state.config.brand.name}</a><a href="/tim?type=${l.type}">${typeLabel(l.type)}</a><a href="/tim?city=${encodeURIComponent(l.city)}">${l.city}</a><span>${l.title}</span></nav>
      ${['pending', 'rejected', 'hidden'].includes(l.status) && h`<p class="notice">${{ pending: 'Tin đang chờ duyệt, khách chưa nhìn thấy.', rejected: `Tin bị từ chối: ${l.rejectReason}`, hidden: 'Tin đang ẩn, khách chưa nhìn thấy.' }[l.status]}</p>`}
      <section class="panel product">
        <div class="gallery"><div class="shot"><img id="shot" src="${l.images[0]?.url}" alt="Ảnh 1 của ${l.title}"></div>
          <div class="thumbs">${l.images.map((im, i) => h`<button class="${i ? '' : 'on'}" data-shot="${im.url}" aria-label="Xem ảnh ${i + 1}"><img src="${im.url}" alt=""></button>`)}</div></div>
        <div class="info"><h1>${l.title}</h1>
          <p class="sub">${l.rating ? h`<span class="rate-num">${number(l.rating)}</span>${stars(l.rating)}<span>${l.reviewCount} đánh giá</span>` : h`<span>Chưa có đánh giá</span>`}<span>${number(l.views)} lượt xem</span></p>
          <div class="pricebox">${off > 0 && h`<s>${money(l.oldPrice)}</s>`}<strong>${money(l.price)}</strong><span>${l.slots === null ? 'mỗi tháng' : `mỗi người một tháng${l.slots > 0 ? `, còn ${l.slots} chỗ` : ''}`}</span>${off > 0 && h`<em>Giảm ${off}%</em>`}</div>
          ${off > 0 && h`<p class="sale-why">Giá cũ từng hiện trên sàn ${l.oldDays} ngày, giảm từ ${day(l.oldAt)}.</p>`}
          ${visitLine(l)}
          <dl class="rows">
            ${l.monthly && row('Cả tháng', h`Khoảng <b>${money(l.monthly)}</b> cả điện nước, phí <a class="link" href="#cost" data-cost>Xem cách tính</a>`)}
            ${l.status === 'active' && l.confirmedAt && row('Còn trống', `Chủ nhà xác nhận ${ago(l.confirmedAt)}`)}
            ${row('Đặt cọc', l.deposit ? money(l.deposit) : 'Không cần cọc')}
            ${row('Phí cho khách', h`<b class="good">Miễn phí</b>`)}
            ${l.cashback > 0 && !closed && row('Hoàn tiền', h`<b class="good">${money(l.cashback)}</b> khi bạn báo đã ký<br><small>Sàn chuyển sau khi duyệt ảnh hợp đồng và chủ nhà trả hoa hồng.</small>`)}
            ${row('Khu vực', h`${l.district}, ${l.city}${l.address ? h`<br><small>${l.address} (chỉ bạn thấy)</small>` : h`<br><small>Địa chỉ chính xác mở ra khi chủ nhà nhận lịch xem.</small>`}`)}
            ${row('Không gian', h`<span class="facts"><span>${icon('ruler')}${number(l.area)} m²</span>${l.bedrooms > 0 && h`<span>${icon('bed')}${l.bedrooms} phòng ngủ</span>`}<span>${icon('bath')}${l.bathrooms} vệ sinh</span><span>${icon('people')}Tối đa ${l.maxPeople} người</span></span>`)}
          </dl>
          <div class="cta"><button class="btn outline big" data-fav aria-pressed="${l.favorite}">${icon('heart', l.favorite ? 'full' : '')}<span>${l.favorite ? 'Đã lưu' : 'Lưu nhà'}</span></button>${cta}</div>
          <p class="assure">${icon('shield')}Không chuyển cọc trước khi xem nhà và ký hợp đồng.</p>
        </div>
      </section>
      <section class="panel hostbox"><span class="avatar" aria-hidden="true">${l.host.name.trim()[0]}</span><div><b>${l.host.name}</b><small>Chủ nhà, tham gia ${day(l.host.since)}</small></div>
        <dl><div><dt>Đang cho thuê</dt><dd>${l.host.listings} nhà</dd></div><div><dt>Tỉ lệ phản hồi</dt><dd>${answer}</dd></div><div><dt>Đánh giá</dt><dd>${l.host.rating ? number(l.host.rating) : 'Chưa có'}</dd></div></dl></section>
      ${visitBox(l)}
      ${costPanel}
      ${crewPanel(l)}
      <section class="panel"><h2>Tiện ích</h2>${l.amenities.length ? h`<ul class="amen">${l.amenities.map((a) => h`<li>${icon('check')}${a}</li>`)}</ul>` : h`<p class="muted">Chủ nhà chưa ghi tiện ích.</p>`}<h2>Mô tả</h2><p class="desc">${l.description}</p></section>
      <section class="panel"><h2>Đánh giá từ khách đã thuê</h2>${l.reviews.length ? l.reviews.map((v) => h`<article class="review"><b>${v.name}</b>${stars(v.rating)}<p>${v.body}</p><small>${day(v.createdAt)}</small></article>`) : h`<p class="muted">Chỉ khách đã ký thuê qua sàn mới được đánh giá. Nhà này chưa có đánh giá nào.</p>`}</section>
      ${l.similar.length > 0 && h`<section class="feed"><h2 class="feed-title">Nhà tương tự</h2><div class="grid">${l.similar.map((x) => card(x))}</div></section>`}
      <div class="buybar">${cta}</div></div>
      <dialog class="dialog" id="rent"><form><h2>Đặt lịch xem nhà</h2><p class="muted">Chủ nhà nhận lịch thì bạn sẽ thấy địa chỉ và số điện thoại. Gửi yêu cầu không mất phí.</p>
        <label class="field"><span>Giờ xem nhà</span><input type="datetime-local" name="viewingAt" required min="${localDate(0, 'T00:00')}" value="${localDate(1, 'T18:00')}"></label>
        <label class="field"><span>Ngày muốn dọn vào</span><input type="date" name="moveIn" required min="${localDate(0)}" value="${localDate(7)}"></label>
        <label class="field"><span>Lời nhắn (không bắt buộc)</span><textarea name="note" rows="3" maxlength="500" placeholder="Ở mấy người, có xe không, muốn thuê bao lâu…"></textarea></label>
        <div class="dialog-foot"><button type="button" class="btn ghost" data-cancel>Để sau</button><button class="btn primary">Gửi yêu cầu</button></div></form></dialog>${crewDialog(l)}`,
    bind(root) {
      $$('[data-shot]', root).forEach((b, i) => { b.onclick = () => {
        $('#shot', root).src = b.dataset.shot;
        $('#shot', root).alt = `Ảnh ${i + 1} của ${l.title}`;
        $$('[data-shot]', root).forEach((x) => x.classList.toggle('on', x === b));
      }; });
      $('[data-fav]', root).onclick = (e) => busy(e.currentTarget, () => attempt(async () => {
        if (!state.user) return loginFirst();
        const { favorite } = await post(`/favorites/${l.id}`);
        const b = $('[data-fav]', root);
        b.setAttribute('aria-pressed', favorite);
        $('svg', b).classList.toggle('full', favorite);
        $('span', b).textContent = favorite ? 'Đã lưu' : 'Lưu nhà';
        await refreshMe();
        header();
      }));
      bindCrewPanel(root, l);
      bindVisit(root, l);
      const box = $('#cost', root), jump = $('[data-cost]', root);
      if (box) {
        const val = (k, d) => { const i = $(`[name=${k}]`, box); return i && i.value !== '' ? Math.max(0, Number(i.value)) : d; };
        const draw = () => {
          const n = Math.max(1, val('people', people)), e = estimate(l.price, l.costs, { people: n, share, kwh: val('kwh', 0), bikes: val('bikes', 0) });
          $$('[data-sum]', box).forEach((x) => { x.textContent = money(e[x.dataset.sum]); });
        };
        // Đổi số người thì gợi ý lại số điện và số xe, trừ khi khách đã tự sửa.
        $$('input', box).forEach((i) => { i.oninput = () => {
          i.dataset.own = '1';
          if (i.name === 'people') for (const [k, v] of [['kwh', baseKwh(Math.max(1, val('people', 1)), share)], ['bikes', Math.max(1, val('people', 1))]]) { const x = $(`[name=${k}]`, box); if (x && !x.dataset.own) x.value = v; }
          draw();
        }; });
        draw();
        if (jump) jump.onclick = (ev) => { ev.preventDefault(); box.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
      } else if (jump) jump.remove();
      const dlg = $('#rent', root);
      $$('[data-rent]', root).forEach((b) => { b.onclick = () => state.user ? dlg.showModal() : loginFirst(); });
      $('[data-cancel]', dlg).onclick = () => dlg.close();
      $('form', dlg).onsubmit = (e) => {
        e.preventDefault();
        busy($('.primary', dlg), () => attempt(async () => {
          const r = await post('/requests', { listingId: l.id, ...Object.fromEntries(new FormData(e.target)) });
          dlg.close();
          toast('Đã gửi yêu cầu cho chủ nhà.');
          go(`/yeu-cau/${r.id}`);
        }));
      };
    },
  };
}

export async function favorites() {
  const items = await api('/favorites');
  return { title: 'Nhà đã lưu', html: h`<div class="wrap"><h1 class="page-title">Nhà đã lưu</h1>${items.length ? h`<div class="grid">${items.map((l) => card(l))}</div>` : empty('Chưa lưu nhà nào', 'Bấm “Lưu nhà” ở trang chi tiết để so sánh lại sau.', h`<a class="btn primary" href="/tim">Đi tìm nhà</a>`)}</div>` };
}

// Chỉ quay lại đường dẫn nội bộ sau khi đăng nhập.
const nextPath = (q) => { const p = q.get('tiep') || '/'; return /^\/(?![/\\])/.test(p) ? p : '/'; };
function authPage({ title, fields, button, path, swap, query }) {
  if (state.user) { setTimeout(() => go(nextPath(query), { replace: true })); }
  const keep = query.get('tiep') ? `?tiep=${encodeURIComponent(query.get('tiep'))}` : '';
  return {
    title,
    html: h`<div class="auth"><div class="wrap"><div class="auth-pitch"><h2>Một tài khoản, hai vai</h2><p>Vừa đi thuê vừa cho thuê được, không cần đăng ký lại. Khách thuê không mất phí.</p></div>
      <form class="auth-card" novalidate><h1>${title}</h1>${fields.map(([name, label, type, auto, hint]) => h`<label class="field"><span>${label}</span><input name="${name}" type="${type}" autocomplete="${auto}" required>${hint && h`<small>${hint}</small>`}</label>`)}
        <p class="form-err" role="alert" hidden></p><button class="btn primary big wide">${button}</button><p class="swap">${swap[0]} <a href="${swap[1]}${keep}">${swap[2]}</a></p></form></div></div>`,
    bind(root) {
      $('form', root).onsubmit = (e) => {
        e.preventDefault();
        const err = $('.form-err', root);
        busy($('.primary', root), async () => {
          try {
            await post(path, Object.fromEntries(new FormData(e.target)));
            await refreshMe();
            toast(`Chào ${state.user.name}!`);
            go(nextPath(query), { replace: true });
          } catch (x) { err.textContent = x.message; err.hidden = false; }
        });
      };
    },
  };
}
export const login = ({ query }) => authPage({ query, title: 'Đăng nhập', button: 'Đăng nhập', path: '/login', swap: ['Chưa có tài khoản?', '/dang-ky', 'Đăng ký'], fields: [['email', 'Email', 'email', 'username'], ['password', 'Mật khẩu', 'password', 'current-password']] });
export const register = ({ query }) => authPage({ query, title: 'Đăng ký', button: 'Tạo tài khoản', path: '/register', swap: ['Đã có tài khoản?', '/dang-nhap', 'Đăng nhập'], fields: [['name', 'Họ tên', 'text', 'name'], ['email', 'Email', 'email', 'username'], ['phone', 'Số điện thoại', 'tel', 'tel', 'Chỉ hiện với bên kia sau khi nhận lịch xem nhà.'], ['password', 'Mật khẩu', 'password', 'new-password', 'Ít nhất 8 ký tự.']] });

export function account() {
  const u = state.user;
  return {
    title: 'Tài khoản',
    html: h`<div class="wrap narrow"><h1 class="page-title">Tài khoản</h1><section class="panel"><dl class="rows"><div class="row"><dt>Họ tên</dt><dd>${u.name}</dd></div><div class="row"><dt>Email</dt><dd>${u.email}</dd></div><div class="row"><dt>Điện thoại</dt><dd>${u.phone || 'Chưa có'}</dd></div></dl></section>
      <nav class="panel menu" aria-label="Tài khoản"><a href="/thue">${icon('list')}Yêu cầu thuê của tôi</a><a href="/nhom-cua-toi">${icon('people')}Nhóm thuê chung của tôi</a><a href="/yeu-thich">${icon('heart')}Nhà đã lưu</a><a href="/chu-nha">${icon('store')}Kênh Chủ Nhà</a><a href="/dieu-khoan">${icon('shield')}Điều khoản chủ nhà</a>${u.role === 'admin' && h`<a href="/quan-tri">${icon('shield')}Quản trị sàn</a>`}<button data-out>${icon('door')}Đăng xuất</button></nav></div>`,
    bind(root) { $('[data-out]', root).onclick = () => window.dispatchEvent(new Event('app:logout')); },
  };
}
export const notFound = () => ({ title: 'Không tìm thấy', html: h`<div class="wrap">${empty('Không có trang này', 'Đường dẫn có thể đã đổi.', h`<a class="btn primary" href="/">Về trang chủ</a>`)}</div>` });
export { reload };
