// Kênh Chủ Nhà (đăng tin, yêu cầu, hoa hồng) và trang Quản trị.
import { $, $$, h, state, api, post, money, number, day, dayOf, ago, typeLabel, icon, empty, go, reload, toast, attempt, busy, ask, shrink, acceptTerms, agreeLabel, termsSummary, LIST, pill, dayTime } from './lib.js';
import { orderTabs, requestRow } from './deal.js';
import { seenPill } from './visit.js';

export async function host({ query }) {
  const tab = query.get('tab') || 'tin';
  const [d, reqs] = await Promise.all([api('/host'), api('/requests?as=owner')]);
  const due = d.commissions.filter((c) => c.status === 'due').reduce((s, c) => s + c.amount, 0);
  const waiting = reqs.filter((r) => r.status === 'pending').length;
  const t = orderTabs(reqs, query.get('tt') || '', '/chu-nha?tab=yeu-cau&tt=');
  const tabs = [['tin', 'Tin của tôi', d.listings.length], ['yeu-cau', 'Yêu cầu thuê', waiting], ['hoa-hong', 'Hoa hồng', d.commissions.filter((c) => c.status === 'due').length]];
  const listings = d.listings.length ? d.listings.map((l) => h`<article class="mine"><a href="/nha/${l.id}"><img src="${l.cover}" alt=""></a><div><a class="order-title" href="/nha/${l.id}">${l.title}</a><small>${typeLabel(l.type)}, ${l.district}, ${number(l.views)} lượt xem</small>${l.rejectReason && h`<small class="hot">Lý do từ chối: ${l.rejectReason}</small>`}${l.status === 'active' && h`<small class="${l.needConfirm ? 'hot' : ''}">Xác nhận còn trống ${ago(l.confirmedAt)}${l.needConfirm && `. Chưa bấm lại thì tự ẩn ngày ${day(l.hideAt)}`}.</small>`}${l.status === 'hidden' && l.autoHidden && h`<small class="hot">Sàn tự ẩn vì quá ${state.config.expireDays} ngày chưa xác nhận còn trống. Nhà còn trống thì bấm Hiện lại.</small>`}${['active', 'hidden'].includes(l.status) && !l.monthly && l.type !== 'mat-bang' && h`<small class="hot">Chưa ghi điện, nước, phí. Bấm Sửa để bổ sung.</small>`}<b>${money(l.price)}</b>${l.seenOn && seenPill(l.seenOn)}</div>
      <div class="mine-act">${pill(LIST, l.status)}<span>${l.slots !== null && ['active', 'hidden'].includes(l.status) && h`<label class="slots">Chỗ trống <input type="number" min="1" max="100" value="${l.slots}" data-slots="${l.id}"></label>`}${l.status === 'active' && h`<button class="btn ${l.needConfirm ? 'primary' : 'ghost'} sm" data-still="${l.id}">Còn trống</button>`}<a class="btn ghost sm" href="/chu-nha/sua/${l.id}">Sửa</a>${l.status === 'active' && h`<button class="btn ghost sm" data-set="hidden" data-id="${l.id}">Ẩn tin</button>`}${l.status === 'hidden' && h`<button class="btn ghost sm" data-set="active" data-id="${l.id}">Hiện lại</button>`}${l.status === 'rented' && h`<button class="btn ghost sm" data-set="active" data-id="${l.id}">Cho thuê lại</button>`}</span></div></article>`)
    : empty('Bạn chưa đăng tin nào', 'Đăng tin miễn phí. Chỉ trả hoa hồng khi có khách ký thuê qua sàn.', h`<a class="btn primary" href="/chu-nha/dang">Đăng tin đầu tiên</a>`);
  const money_ = d.commissions.length ? h`<div class="panel"><p>Cần thanh toán: <b class="hot">${money(due)}</b>. Mức hiện tại: ${d.rate}% một tháng tiền thuê.</p><div class="tablewrap"><table><thead><tr><th>Nhà</th><th>Ngày ký</th><th class="r">Tiền thuê</th><th class="r">Mức</th><th class="r">Hoa hồng</th><th>Tình trạng</th></tr></thead><tbody>${d.commissions.map((c) => h`<tr><td>${c.title}</td><td>${day(c.createdAt)}</td><td class="r">${money(c.rent)}</td><td class="r">${c.rate}%</td><td class="r"><b>${money(c.amount)}</b></td><td>${c.status === 'paid' ? h`<span class="pill done">Đã trả</span>` : c.dueAt && c.dueAt < Date.now() ? h`<span class="pill late">Quá hạn từ ${day(c.dueAt)}</span>` : h`<span class="pill wait">${c.dueAt ? `Hạn trả ${day(c.dueAt)}` : 'Chờ trả'}</span>`}</td></tr>`)}</tbody></table></div></div>`
    : empty('Chưa có khoản hoa hồng nào', `Khi bạn và khách cùng xác nhận đã ký, sàn ghi ${d.rate}% một tháng tiền thuê vào đây.`);
  return {
    title: 'Kênh Chủ Nhà',
    html: h`<div class="wrap narrow"><div class="title-row"><h1 class="page-title">Kênh Chủ Nhà</h1><a class="btn primary" href="/chu-nha/dang">${icon('plus')}Đăng tin</a></div>
      ${!state.terms.acceptedAt && (d.listings.length > 0 || reqs.length > 0) && h`<p class="notice">Bạn cần đồng ý <a class="link" href="/dieu-khoan">Điều khoản chủ nhà bản ${state.terms.version}</a> để đăng tin và nhận lịch tiếp.</p>`}
      ${d.listings.some((l) => l.needConfirm) && h`<p class="notice">${d.listings.filter((l) => l.needConfirm).length} tin cần bạn xác nhận còn trống. Quá ${state.config.expireDays} ngày không xác nhận, sàn tự ẩn tin.</p>`}
      <nav class="tabs" aria-label="Kênh Chủ Nhà">${tabs.map(([k, label, n]) => h`<a class="${tab === k ? 'on' : ''}" href="/chu-nha?tab=${k}">${label}${n > 0 && h` <i>${n}</i>`}</a>`)}</nav>
      ${tab === 'tin' ? listings : tab === 'yeu-cau' ? h`${t.html}${t.items.length ? t.items.map(requestRow) : empty('Chưa có yêu cầu nào ở đây', 'Tin có nhiều ảnh rõ và mô tả đủ điện nước thường được hỏi nhiều hơn.')}` : money_}</div>`,
    bind(root) {
      $$('[data-slots]', root).forEach((i) => { i.onchange = () => attempt(async () => {
        try { await post(`/listings/${i.dataset.slots}/slots`, { slots: i.value }); toast('Đã cập nhật số chỗ trống.'); } catch (e) { i.value = i.defaultValue; throw e; }
        i.defaultValue = i.value;
      }); });
      $$('[data-still]', root).forEach((b) => { b.onclick = () => busy(b, () => attempt(async () => {
        await post(`/listings/${b.dataset.still}/confirm`);
        toast('Đã ghi nhận nhà còn trống.');
        reload();
      })); });
      $$('[data-set]', root).forEach((b) => { b.onclick = () => busy(b, () => attempt(async () => {
        await post(`/listings/${b.dataset.id}/status`, { status: b.dataset.set });
        toast(b.dataset.set === 'hidden' ? 'Đã ẩn tin.' : 'Tin đã hiện trở lại.');
        reload();
      })); });
    },
  };
}

export async function editor({ params: [id] }) {
  const { types, cities, amenities, rate, elecModes, waterModes, saleMinDays } = state.config;
  const l = id ? await api(`/listings/${id}`) : null;
  if (l && !l.isOwner) throw Object.assign(new Error('Tin này không phải của bạn.'), { status: 403 });
  let photos = l ? l.images.map((i) => ({ ...i })) : [];
  const v = l || { type: '', city: '', district: '', bedrooms: 1, bathrooms: 1, maxPeople: 2, amenities: [], title: '', address: '', description: '' };
  const opt = (val, label, on) => h`<option value="${val}" ${on ? h`selected` : ''}>${label}</option>`;
  const input = (name, label, val, attrs, hint) => h`<label class="field"><span>${label}</span><input name="${name}" value="${val ?? ''}" ${attrs}>${hint && h`<small>${hint}</small>`}</label>`;
  const cash = h`inputmode="numeric" autocomplete="off" data-cash`;
  return {
    title: l ? 'Sửa tin' : 'Đăng tin',
    html: h`<div class="wrap narrow"><h1 class="page-title">${l ? 'Sửa tin cho thuê' : 'Đăng tin cho thuê'}</h1>
      <form class="editor" novalidate>
        <section class="panel"><h2>Ảnh nhà</h2><p class="muted">Tối đa 10 ảnh. Ảnh đầu tiên là ảnh bìa; bấm vào ảnh khác để đưa lên làm bìa.</p><div class="drop" id="drop"><div class="photos" id="photos"></div></div><input type="file" id="files" accept="image/jpeg,image/png,image/webp" multiple hidden></section>
        <section class="panel"><h2>Thông tin chính</h2>
          ${input('title', 'Tiêu đề', v.title, h`maxlength="120" placeholder="Phòng khép kín có ban công, gần ĐH Quốc Gia"`)}
          <div class="cols"><label class="field"><span>Loại nhà</span><select name="type">${opt('', 'Chọn loại nhà', !v.type)}${types.map((t) => opt(t.id, t.label, v.type === t.id))}</select></label>
          <label class="field"><span>Thành phố</span><select name="city">${opt('', 'Chọn thành phố', !v.city)}${Object.keys(cities).map((c) => opt(c, c, v.city === c))}</select></label>
          <label class="field"><span>Quận</span><select name="district"></select></label></div>
          ${input('address', 'Địa chỉ', v.address, h`maxlength="160" placeholder="Số nhà, ngõ, tên đường"`, 'Khách chỉ thấy sau khi bạn nhận lịch xem.')}</section>
        <section class="panel"><h2>Giá</h2><div class="cols">${input('price', 'Giá thuê mỗi tháng (đồng)', l ? number(v.price) : '', cash)}${input('deposit', 'Tiền cọc (đồng)', l ? number(v.deposit) : '', cash)}</div><p class="muted">Muốn hiện “giảm giá” thì chỉ cần hạ giá thuê. Sàn tự ghi giá cũ nếu giá đó đã hiện trên sàn ít nhất ${saleMinDays} ngày.</p><p class="fee-line" id="fee">Hoa hồng ${rate}% một tháng tiền thuê, chỉ trả khi hai bên xác nhận đã ký.</p></section>
        <section class="panel"><h2>Điện, nước, phí</h2><p class="muted">Khách thấy tổng tiền mỗi tháng. Ghi đúng thì ít bị hỏi lại, và lần xem tận nơi sẽ đối chiếu.</p>
          <div class="cols two"><label class="field"><span>Tiền điện</span><select name="elecMode">${opt('', 'Chọn cách tính', !v.costs)}${elecModes.map(([k, label]) => opt(k, label, v.costs?.elecMode === k))}</select></label>${input('elec', 'Giá mỗi số (đồng)', v.costs?.elec ? number(v.costs.elec) : '', h`${cash} placeholder="3.500"`)}
          </div><div class="cols two"><label class="field"><span>Tiền nước</span><select name="waterMode">${opt('', 'Chọn cách tính', !v.costs)}${waterModes.map(([k, label]) => opt(k, label, v.costs?.waterMode === k))}</select></label>${input('water', 'Giá nước (đồng)', v.costs?.water ? number(v.costs.water) : '', h`${cash} placeholder="100.000"`)}
          </div><div class="cols two">${input('service', 'Phí dịch vụ mỗi tháng', v.costs ? number(v.costs.service) : '', cash, 'Rác, thang máy, wifi… Không có thì để trống. Tin ở ghép: ghi mức mỗi người.')}${input('parking', 'Gửi xe mỗi tháng', v.costs ? number(v.costs.parking) : '', cash, 'Giá mỗi xe. Miễn phí thì để trống.')}</div></section>
        <section class="panel"><h2>Chi tiết</h2><div class="cols four">${input('area', 'Diện tích (m²)', v.area, h`inputmode="decimal"`)}${input('bedrooms', 'Phòng ngủ', v.bedrooms, h`type="number" min="0" max="50"`)}${input('bathrooms', 'Vệ sinh', v.bathrooms, h`type="number" min="0" max="50"`)}${input('maxPeople', 'Ở tối đa', v.maxPeople, h`type="number" min="1" max="100"`)}</div>
          <div id="slots" hidden>${input('slots', 'Số chỗ còn trống', v.slots ?? 1, h`type="number" min="1" max="100"`, 'Tin ở ghép: giá thuê là giá mỗi người. Mỗi khách ký thì sàn trừ một chỗ, hết chỗ mới gỡ tin.')}</div>
          <fieldset class="checks big"><legend>Tiện ích</legend>${amenities.map((a) => h`<label><input type="checkbox" name="amenities" value="${a}" ${v.amenities.includes(a) ? h`checked` : ''}>${a}</label>`)}</fieldset>
          <label class="field"><span>Mô tả</span><textarea name="description" rows="7" maxlength="4000" placeholder="Giờ giấc, hợp đồng tối thiểu, nội quy, đường vào…">${v.description}</textarea><small>Số điện thoại và link liên hệ trong mô tả sẽ được ẩn với khách.</small></label></section>
        ${state.terms.acceptedAt ? h`<p class="agreed">Bạn đã đồng ý <a class="link" href="/dieu-khoan" target="_blank" rel="noopener">Điều khoản chủ nhà</a> bản ${state.terms.version} ngày ${day(state.terms.acceptedAt)}.</p>` : h`<section class="panel"><h2>Điều khoản chủ nhà</h2>${termsSummary()}<label class="agree"><input type="checkbox" name="agree"><span>${agreeLabel()}</span></label></section>`}
        <p class="form-err" role="alert" hidden></p>
        <div class="form-foot"><a class="btn ghost big" href="/chu-nha">Huỷ</a><button class="btn primary big">${l ? 'Lưu và gửi duyệt lại' : 'Gửi duyệt tin'}</button></div>
      </form></div>`,
    bind(root) {
      const form = $('form', root), grid = $('#photos', root), files = $('#files', root), drop = $('#drop', root);
      let loading = 0;
      const draw = () => {
        grid.innerHTML = h`${photos.map((p, i) => h`<div class="photo"><button type="button" class="photo-pick" data-cover="${i}" aria-label="${i ? `Đưa ảnh ${i + 1} làm ảnh bìa` : 'Ảnh bìa'}"><img src="${p.url}" alt=""></button>${i === 0 && h`<span class="cover-tag">Ảnh bìa</span>`}<button type="button" class="photo-x" data-x="${i}" aria-label="Xoá ảnh ${i + 1}">${icon('close')}</button></div>`)}${Array.from({ length: loading }, () => h`<div class="photo load">Đang tải…</div>`)}${photos.length + loading < 10 && h`<button type="button" class="photo add" data-add>${icon('camera')}<span>Thêm ảnh</span></button>`}`;
        $$('[data-cover]', grid).forEach((b) => { b.onclick = () => { photos.unshift(...photos.splice(+b.dataset.cover, 1)); draw(); }; });
        $$('[data-x]', grid).forEach((b) => { b.onclick = () => { photos.splice(+b.dataset.x, 1); draw(); }; });
        const add = $('[data-add]', grid);
        if (add) add.onclick = () => files.click();
      };
      const take = async (list) => {
        const room = 10 - photos.length - loading, pick = [...list].slice(0, room);
        if (list.length > room) toast('Mỗi tin tối đa 10 ảnh, phần dư đã bỏ qua.', 'err');
        loading += pick.length;
        draw();
        for (const f of pick) {
          await attempt(async () => { photos.push(await api('/uploads', { method: 'POST', blob: await shrink(f) })); });
          loading--;
          draw();
        }
      };
      files.onchange = () => { take(files.files).then(() => { files.value = ''; }); };
      drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
      drop.ondragleave = () => drop.classList.remove('over');
      drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); take([...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'))); };
      draw();

      const districts = (cur) => { form.elements.district.innerHTML = h`${opt('', 'Chọn quận', !cur)}${(cities[form.elements.city.value] || []).map((d) => opt(d, d, d === cur))}`; };
      districts(v.district);
      form.elements.city.onchange = () => districts('');
      const bySlot = () => { $('#slots', root).hidden = form.elements.type.value !== 'o-ghep'; };
      form.elements.type.onchange = bySlot;
      bySlot();
      // Chỉ hiện ô giá khi cách tính cần đến giá.
      const byMode = () => {
        const set = (name, on) => { const i = form.elements[name]; i.closest('label').hidden = !on; i.disabled = !on; };
        set('elec', form.elements.elecMode.value === 'so');
        set('water', ['m3', 'nguoi'].includes(form.elements.waterMode.value));
      };
      form.elements.elecMode.onchange = byMode;
      form.elements.waterMode.onchange = byMode;
      byMode();
      const digits = (s) => s.replace(/\D/g, '');
      const fee = () => {
        const p = Number(digits(form.elements.price.value));
        $('#fee', root).textContent = p ? `Ký được khách, bạn trả sàn ${money(Math.round(p * rate / 100))} (${rate}% một tháng tiền thuê). Không ký thì không mất gì.` : `Hoa hồng ${rate}% một tháng tiền thuê, chỉ trả khi hai bên xác nhận đã ký.`;
      };
      $$('[data-cash]', form).forEach((i) => { i.oninput = () => { const d = digits(i.value); i.value = d ? number(d) : ''; fee(); }; });
      fee();

      form.onsubmit = (e) => {
        e.preventDefault();
        const err = $('.form-err', root), f = new FormData(form);
        busy($('.primary', form), async () => {
          try {
            if (loading) throw new Error('Đợi ảnh tải xong rồi gửi nhé.');
            if (!state.terms.acceptedAt) {
              if (!form.elements.agree.checked) throw new Error('Bạn cần đọc và tích đồng ý Điều khoản chủ nhà.');
              await acceptTerms();
            }
            const cashOf = (k) => { const d = digits(f.get(k) || ''); return d ? Number(d) : k === 'deposit' ? 0 : ''; };
            const body = { ...Object.fromEntries(f), price: cashOf('price'), deposit: cashOf('deposit'), elec: cashOf('elec'), water: cashOf('water'), service: cashOf('service'), parking: cashOf('parking'), area: String(f.get('area')).replace(',', '.'), amenities: f.getAll('amenities'), images: photos.map((p) => p.id) };
            await api(l ? `/listings/${l.id}` : '/listings', { method: l ? 'PUT' : 'POST', body });
            toast('Đã gửi tin, đang chờ duyệt.');
            go('/chu-nha');
          } catch (x) {
            err.textContent = x.message;
            err.hidden = false;
            err.scrollIntoView({ block: 'center' });
          }
        });
      };
    },
  };
}

const proofs = (r) => r.cashback?.files.length > 0 && h`<span class="proofs">${r.cashback.files.map((f, i) => h`<a href="${f.url}" target="_blank" rel="noopener"><img src="${f.url}" alt="Ảnh hợp đồng ${i + 1}"></a>`)}</span>`;

export async function admin() {
  const d = await api('/admin');
  const s = d.stats;
  const tile = (label, val, cls = '') => h`<div class="tile ${cls}"><span>${label}</span><b>${val}</b></div>`;
  return {
    title: 'Quản trị sàn',
    html: h`<div class="wrap"><h1 class="page-title">Quản trị sàn</h1>
      ${d.termsGaps.length > 0 && h`<p class="notice"><a class="link" href="/dieu-khoan">Điều khoản chủ nhà</a> vẫn là bản nháp: ${d.termsGaps.join(', ')}. Sửa trong terms.js và config.js trước khi mở cho người thật.</p>`}
      <section class="tiles">${tile('Hoa hồng chờ thu', money(s.due), 'main')}${tile('Hoa hồng đã thu', money(s.paid))}${tile('Chờ hoàn cho khách', money(s.backDue))}${tile('Đã hoàn cho khách', money(s.backPaid))}${tile('Phát sinh tháng này', money(s.month))}${tile('Giao dịch đã ký', s.deals)}${tile('Tin đang hiển thị', s.active)}${tile('Người dùng', s.users)}</section>
      <section class="panel"><h2>Mức thu và hoàn</h2><form class="rate-form"><label class="field inline"><span>Chủ nhà trả (% một tháng tiền thuê)</span><input name="rate" type="number" min="0" max="100" step="0.5" value="${d.rate}" required></label><label class="field inline"><span>Hoàn khách (% của hoa hồng)</span><input name="cashback" type="number" min="0" max="100" step="0.5" value="${d.cashbackRate}" required></label><button class="btn primary">Lưu</button></form><p class="fee-line" id="split"></p><small class="muted">Áp dụng cho yêu cầu mới. Yêu cầu đã gửi giữ mức cũ. Hoàn khách bằng 0 là tắt.</small></section>
      ${d.oneSided.length > 0 && h`<section class="panel alert"><h2>Cần kiểm tra: mới một bên báo đã ký</h2><p class="muted">Đây là chỗ dễ thất thoát hoa hồng. Gọi cho cả hai bên và xem ảnh hợp đồng: đúng thì chốt thay, sai thì bác bỏ.</p>${d.oneSided.map((r) => h`<div class="line"><div><a class="order-title" href="/yeu-cau/${r.id}">${r.listing.title}</a><small>${r.renterConfirmed ? 'Khách' : 'Chủ nhà'} đã báo, ${ago(r.updatedAt)}. Khách: ${r.renter.name} ${r.renter.phone}. Chủ: ${r.owner.name} ${r.owner.phone}.</small>${r.reportedAt && h`<small class="hot">Khách báo sau khi yêu cầu đã đóng${r.cancelReason && ` (lúc huỷ chọn: ${r.cancelReason})`}.</small>`}${r.ownerDenied && h`<small class="hot">Chủ nhà phủ nhận: ${r.denyNote}</small>`}${!r.terms && h`<small class="hot">Chủ nhà nhận lịch khi chưa đồng ý điều khoản.</small>`}${proofs(r)}</div><span class="btns">${r.renterConfirmed && h`<button class="btn ghost sm" data-dismiss="${r.id}">Bác bỏ</button>`}<button class="btn primary sm" data-settle="${r.id}" data-fee="${r.fee}">Chốt ${money(r.fee)}</button></span></div>`)}</section>`}
      ${d.cashbacks.length > 0 && h`<section class="panel"><h2>Hoàn tiền cho khách <i class="count">${d.cashbacks.length}</i></h2><p class="muted">Đối chiếu tên, địa chỉ, giá và chữ ký trong ảnh. Chỉ chuyển tiền sau khi đã thu hoa hồng; gọi khách để hỏi cách nhận.</p>${d.cashbacks.map((r) => { const c = r.cashback; return h`<div class="line"><div><a class="order-title" href="/yeu-cau/${r.id}">${r.listing.title}</a><small>${r.renter.name} ${r.renter.phone}, hoàn <b>${money(c.amount)}</b></small>${c.parts && h`<small>Chia cho nhóm: ${c.parts.map((p) => `${p.name} ${p.phone} ${money(p.amount)}`).join('; ')}.</small>`}${proofs(r)}</div>
        ${c.status === 'review' ? h`<span class="btns"><button class="btn ghost sm" data-backno="${c.id}">Từ chối</button><button class="btn primary sm" data-backyes="${c.id}">Duyệt ảnh</button></span>` : c.collected ? h`<button class="btn primary sm" data-backpaid="${c.id}" data-amount="${c.amount}">Đánh dấu đã hoàn</button>` : h`<span class="pill wait">${r.status === 'signed' ? 'Chờ thu hoa hồng' : 'Chờ chốt giao dịch'}</span>`}</div>`; })}</section>`}
      ${d.crewReports.length > 0 && h`<section class="panel alert"><h2>Báo cáo nhóm thuê chung <i class="count">${d.crewReports.length}</i></h2>${d.crewReports.map((x) => h`<div class="line"><div><a class="order-title" href="/nhom/${x.crewId}">${x.title}</a><small class="hot">${x.reason}${x.note && `: ${x.note}`}</small><small>${ago(x.createdAt)}. Người báo: ${x.reporter} ${x.reporterPhone}. Trưởng nhóm: ${x.leader} ${x.leaderPhone}.</small></div><span class="btns"><button class="btn ghost sm" data-rep="${x.id}">Bỏ qua</button>${x.crewStatus !== 'hidden' && h`<button class="btn danger sm" data-rephide="${x.id}">Ẩn nhóm</button>`}</span></div>`)}</section>`}
      ${d.watch.length > 0 && h`<section class="panel alert"><h2>Có thể đã ký riêng <i class="count">${d.watch.length}</i></h2><p class="muted">Yêu cầu bị đóng sau khi hai bên đã thấy số của nhau, kèm dấu hiệu bên dưới. Đây chỉ là gợi ý: hãy gọi khách hỏi, và nhắc khách báo để được hoàn tiền.</p>${d.watch.map((r) => h`<div class="line"><div><a class="order-title" href="/yeu-cau/${r.id}">${r.listing.title}</a><small>${r.closedBy === 'owner' ? 'Chủ nhà' : 'Khách'} đóng ${ago(r.closedAt)}${r.cancelReason && `, lý do: ${r.cancelReason}`}. Khách: ${r.renter.name} ${r.renter.phone}. Chủ: ${r.owner.name} ${r.owner.phone}.</small>${r.warnings.map((w) => h`<small class="hot">${w}</small>`)}</div><button class="btn ghost sm" data-checked="${r.id}">Đã kiểm tra</button></div>`)}</section>`}
      ${d.asks.length > 0 && h`<section class="panel"><h2>Qua lịch xem, chưa rõ kết quả <i class="count">${d.asks.length}</i></h2><p class="muted">Sàn đã hỏi khách trên web. Khách chưa trả lời thì bạn gọi.</p>${d.asks.map((r) => h`<div class="line"><div><a class="order-title" href="/yeu-cau/${r.id}">${r.listing.title}</a><small>Hẹn xem ${dayTime(r.viewingAt)}. Khách: ${r.renter.name} ${r.renter.phone}. Chủ: ${r.owner.name} ${r.owner.phone}.</small>${r.listing.status === 'hidden' && !r.listing.autoHidden && h`<small class="hot">Chủ nhà đang ẩn tin này, nên kiểm tra trước.</small>`}${r.snoozed > 0 && h`<small>Khách đã hoãn trả lời ${r.snoozed} lần.</small>`}</div><button class="btn ghost sm" data-asked="${r.id}">Đã gọi, hỏi lại sau</button></div>`)}</section>`}
      <section class="panel"><h2>Tin chờ duyệt <i class="count">${d.pending.length}</i></h2>${d.pending.length ? d.pending.map((l) => h`<div class="line"><a href="/nha/${l.id}"><img src="${l.cover}" alt=""></a><div><a class="order-title" href="/nha/${l.id}">${l.title}</a><small>${l.ownerName}, ${typeLabel(l.type)}, ${l.district}, ${money(l.price)}</small>${l.visit && h`<small class="${l.visit.flags.length ? 'hot' : ''}">Lần xem ${dayOf(l.visit.on)}: ${l.visit.flags.length ? `cờ đỏ (${l.visit.flags.join('; ').toLowerCase()}). Xem lại trước khi duyệt.` : l.visit.changed.length ? `đạt, sau đó đã đổi ${l.visit.changed.join(', ')}.` : 'đạt.'}</small>`}</div><span class="btns"><a class="btn ghost sm" href="/quan-tri/xem/${l.id}">Ghi lần xem</a><button class="btn ghost sm" data-no="${l.id}">Từ chối</button><button class="btn primary sm" data-yes="${l.id}">Duyệt</button></span></div>`) : h`<p class="muted">Không còn tin nào chờ duyệt.</p>`}</section>
      ${d.unconfirmed.length > 0 && h`<section class="panel"><h2>Chờ chủ nhà xác nhận còn trống <i class="count">${d.unconfirmed.length}</i></h2><p class="muted">Sàn nhắc trong Kênh Chủ Nhà. Chủ nhà ít mở web thì bạn gọi hỏi.</p>${d.unconfirmed.map((l) => h`<div class="line"><a href="/nha/${l.id}"><img src="${l.cover}" alt=""></a><div><a class="order-title" href="/nha/${l.id}">${l.title}</a><small>${l.ownerName} ${l.phone}. Xác nhận ${ago(l.confirmedAt)}, tự ẩn ngày ${day(l.hideAt)}.</small></div><button class="btn ghost sm" data-still="${l.id}">Đã gọi, còn trống</button></div>`)}</section>`}
      ${d.unseen.length > 0 && h`<section class="panel"><h2>Tin chưa có nhãn “Đã xem tận nơi”</h2><p class="muted">Xếp theo lượt xem. Đi xem về thì ghi kết quả ở đây. <a class="link" href="/cach-xem">Cách sàn xem nhà</a></p>${d.unseen.map((l) => h`<div class="line"><a href="/nha/${l.id}"><img src="${l.cover}" alt=""></a><div><a class="order-title" href="/nha/${l.id}">${l.title}</a><small>${l.ownerName}, ${l.district}, ${money(l.price)}, ${number(l.views)} lượt xem</small>${l.visit && h`<small>Lần xem ${dayOf(l.visit.on)}${l.visit.old ? ' đã quá hạn' : l.visit.changed.length ? `, sau đó đã đổi ${l.visit.changed.join(', ')}` : ''}.</small>`}</div><a class="btn ghost sm" href="/quan-tri/xem/${l.id}">Ghi lần xem</a></div>`)}</section>`}
      <section class="panel"><h2>Sổ hoa hồng</h2>${d.commissions.length ? h`<div class="tablewrap"><table><thead><tr><th>Nhà</th><th>Chủ nhà</th><th>Ngày ký</th><th class="r">Tiền thuê</th><th class="r">Mức</th><th class="r">Hoa hồng</th><th></th></tr></thead><tbody>${d.commissions.map((c) => h`<tr><td><a href="/yeu-cau/${c.requestId}">${c.title}</a></td><td>${c.owner}<br><small>${c.ownerPhone}</small><br>${c.terms ? h`<a class="link" href="/dieu-khoan?ban=${c.terms.hash}"><small>Đồng ý bản ${c.terms.version}</small></a>` : h`<small class="hot">Chưa đồng ý điều khoản</small>`}</td><td>${day(c.createdAt)}</td><td class="r">${money(c.rent)}</td><td class="r">${c.rate}%</td><td class="r"><b>${money(c.amount)}</b></td><td>${c.status === 'paid' ? h`<span class="pill done">Đã thu ${day(c.paidAt)}</span>` : h`<button class="btn ghost sm" data-paid="${c.id}" data-amount="${c.amount}">Đánh dấu đã thu</button>${c.dueAt && h`<br><small class="${c.dueAt < Date.now() ? 'hot' : ''}">${c.dueAt < Date.now() ? 'Quá hạn từ' : 'Hạn'} ${day(c.dueAt)}</small>`}`}</td></tr>`)}</tbody></table></div>` : h`<p class="muted">Chưa có giao dịch nào.</p>`}</section></div>`,
    bind(root) {
      const act = (sel, key, fn) => $$(sel, root).forEach((b) => { b.onclick = () => attempt(async () => {
        const msg = await fn(b, b.dataset[key]);
        if (msg) { toast(msg); reload(); }
      }); });
      act('[data-yes]', 'yes', async (b, id) => { await post(`/admin/listings/${id}/review`, { approve: true }); return 'Đã duyệt tin.'; });
      act('[data-no]', 'no', async (b, id) => {
        const reason = await ask({ title: 'Từ chối tin này?', input: 'Lý do (chủ nhà sẽ thấy)', ok: 'Từ chối', danger: true });
        if (!reason) return null;
        await post(`/admin/listings/${id}/review`, { approve: false, reason });
        return 'Đã từ chối tin.';
      });
      act('[data-paid]', 'paid', async (b, id) => {
        if (!await ask({ title: `Đã nhận ${money(b.dataset.amount)}?`, body: 'Chỉ bấm khi tiền đã về tài khoản của sàn.', ok: 'Đã nhận' })) return null;
        await post(`/admin/commissions/${id}/paid`);
        return 'Đã ghi nhận.';
      });
      act('[data-settle]', 'settle', async (b, id) => {
        if (!await ask({ title: 'Chốt giao dịch thay hai bên?', body: `Sàn ghi hoa hồng ${money(b.dataset.fee)} cho chủ nhà và gỡ tin khỏi chợ. Không hoàn lại được.`, ok: 'Chốt' })) return null;
        await post(`/admin/requests/${id}/settle`);
        return 'Đã chốt giao dịch.';
      });
      act('[data-backyes]', 'backyes', async (b, id) => { await post(`/admin/cashbacks/${id}/review`, { approve: true }); return 'Đã duyệt ảnh hợp đồng.'; });
      act('[data-backno]', 'backno', async (b, id) => {
        const reason = await ask({ title: 'Từ chối ảnh hợp đồng?', body: 'Ảnh sẽ bị xoá, khách có thể gửi lại ảnh khác.', input: 'Lý do (khách sẽ thấy)', ok: 'Từ chối', danger: true });
        if (!reason) return null;
        await post(`/admin/cashbacks/${id}/review`, { approve: false, reason });
        return 'Đã từ chối.';
      });
      act('[data-backpaid]', 'backpaid', async (b, id) => {
        if (!await ask({ title: `Đã chuyển đủ ${money(b.dataset.amount)}?`, body: 'Sàn không tự chuyển tiền: chỉ bấm khi bạn đã chuyển xong. Ảnh hợp đồng sẽ bị xoá.', ok: 'Đã chuyển' })) return null;
        await post(`/admin/cashbacks/${id}/paid`);
        return 'Đã ghi nhận hoàn tiền.';
      });
      act('[data-rep]', 'rep', async (b, id) => { await post(`/admin/crew-reports/${id}/resolve`, { hide: false }); return 'Đã bỏ qua báo cáo.'; });
      act('[data-rephide]', 'rephide', async (b, id) => {
        if (!await ask({ title: 'Ẩn nhóm này?', body: 'Nhóm không nhận thêm người và không đặt lịch được nữa. Không mở lại được.', ok: 'Ẩn nhóm', danger: true })) return null;
        await post(`/admin/crew-reports/${id}/resolve`, { hide: true });
        return 'Đã ẩn nhóm.';
      });
      act('[data-still]', 'still', async (b, id) => { await post(`/listings/${id}/confirm`); return 'Đã ghi nhận còn trống.'; });
      act('[data-checked]', 'checked', async (b, id) => { await post(`/admin/requests/${id}/checked`); return 'Đã bỏ khỏi danh sách.'; });
      act('[data-dismiss]', 'dismiss', async (b, id) => {
        const reason = await ask({ title: 'Bác bỏ báo cáo của khách?', body: 'Yêu cầu đóng hẳn, khoản hoàn bị huỷ và ảnh hợp đồng bị xoá. Khách không báo lại được.', input: 'Lý do (hai bên sẽ thấy)', ok: 'Bác bỏ', danger: true });
        if (!reason) return null;
        await post(`/admin/requests/${id}/dismiss`, { reason });
        return 'Đã bác bỏ.';
      });
      act('[data-asked]', 'asked', async (b, id) => { await post(`/admin/requests/${id}/snooze`); return 'Sẽ nhắc lại sau 3 ngày.'; });
      const rf = $('.rate-form', root), split = () => {
        const fee = Math.round(5e6 * rf.elements.rate.value / 100), back = Math.round(fee * rf.elements.cashback.value / 100);
        $('#split', root).textContent = `Ví dụ nhà 5 triệu: thu chủ nhà ${money(fee)}, hoàn khách ${money(back)}, bạn còn ${money(fee - back)}.`;
      };
      rf.oninput = split;
      split();
      rf.onsubmit = (e) => {
        e.preventDefault();
        busy($('button', e.target), () => attempt(async () => {
          const r = await post('/admin/rate', { rate: rf.elements.rate.value, cashback: rf.elements.cashback.value });
          Object.assign(state.config, r);
          toast(`Đã lưu: thu ${r.rate}%, hoàn ${r.cashbackRate}%.`);
        }));
      };
    },
  };
}
