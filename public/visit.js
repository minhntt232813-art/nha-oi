// Xem tận nơi: nhãn, hộp kết quả trên tin, trang giải thích, và phiếu ghi của chủ sàn.
import { $, $$, h, state, api, post, money, number, dayOf, typeLabel, icon, go, reload, toast, attempt, busy, ask } from './lib.js';

export const seenPill = (on) => h`<span class="pill seen">${icon('eye')}Đã xem tận nơi ${dayOf(on)}</span>`;

// Một dòng ngắn cạnh giá.
export function visitLine(l) {
  const v = l.visit;
  if (l.seenOn) return h`<a class="visit-line ok" href="#visit" data-visit>${icon('eye')}<span>Sàn đã xem tận nơi ngày <b>${dayOf(l.seenOn)}</b>, kiểm tra ${v.seen.length}/${v.seen.length + v.missing.length} mục</span></a>`;
  if (v && !v.flags.length) return h`<a class="visit-line" href="#visit" data-visit>${icon('alert')}<span>Sàn xem ngày ${dayOf(v.on)}, ${v.changed.length ? `sau đó tin đã đổi: ${v.changed.join(', ')}` : 'nay đã quá lâu'}</span></a>`;
  return h`<p class="visit-line">${icon('alert')}<span>Sàn chưa tới xem nhà này. <a class="link" href="/cach-xem">Nghĩa là gì?</a></span></p>`;
}

const extraOf = (v, key) => (key === 'dien-tich' && v.measured ? `: ${number(v.measured)} m²` : key === 'pccc' && v.fireOn ? `, ghi ngày ${dayOf(v.fireOn)}` : '');

export function visitBox(l) {
  const v = l.visit, admin = state.user?.role === 'admin';
  const tools = admin && ['pending', 'active', 'hidden'].includes(l.status) && h`<p class="btns"><a class="btn ghost sm" href="/quan-tri/xem/${l.id}">Ghi lần xem</a>${v && h`<button class="btn ghost sm" data-revoke="${v.id}">Gỡ kết quả này</button>`}</p>`;
  if (!v) return tools ? h`<section class="panel" id="visit"><h2>Xem tận nơi</h2><p class="muted">Chưa có lần xem nào.</p>${tools}</section>` : '';
  if (v.flags.length) return h`<section class="panel alert" id="visit"><h2>Lần xem ${dayOf(v.on)}: có cờ đỏ</h2><p class="muted">Chỉ chủ sàn thấy phần này.</p><ul class="sum">${v.flags.map((f) => h`<li>${f}</li>`)}</ul>${v.note && h`<p>${v.note}</p>`}${tools}</section>`;
  const state_ = l.seenOn ? '' : v.changed.length ? h`<p class="notice">Kết quả này không còn khớp: từ sau lần xem, tin đã đổi ${v.changed.join(', ')}. Sàn chưa xem lại.</p>` : h`<p class="notice">Lần xem này đã quá ${state.config.inspectDays} ngày.</p>`;
  return h`<section class="panel visit" id="visit"><h2>${icon('eye')}Sàn xem tận nơi ngày ${dayOf(v.on)}</h2>${state_}
    <div class="visit-cols"><div><h3>Đã kiểm tra</h3><ul class="ticks">${v.seen.map((x) => h`<li>${icon('check')}<span>${x.label}${extraOf(v, x.key)}${x.key === 'dien-tich' && v.measured && Math.abs(v.measured - l.area) >= 0.5 && h` <small>(tin ghi ${number(l.area)} m²)</small>`}</span></li>`)}</ul></div>
      <div><h3>Chưa kiểm tra</h3>${v.missing.length ? h`<ul class="ticks no">${v.missing.map((x) => h`<li>${icon('close')}<span>${x.label}</span></li>`)}</ul>` : h`<p class="muted">Không còn mục nào.</p>`}</div></div>
    ${v.note && h`<p class="visit-note"><b>Ghi chú:</b> ${v.note}</p>`}
    <p class="muted">Đây là những gì nhìn thấy vào ngày xem. Giấy tờ có thể giả, nhà có thể đổi sau đó. Bạn vẫn nên tự đi xem, và đừng chuyển cọc trước khi ký. <a class="link" href="/cach-xem">Cách sàn xem nhà</a></p>${tools}</section>`;
}

export function bindVisit(root) {
  const line = $('[data-visit]', root);
  if (line) line.onclick = (e) => { e.preventDefault(); $('#visit', root)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  const off = $('[data-revoke]', root);
  if (off) off.onclick = () => attempt(async () => {
    const reason = await ask({ title: 'Gỡ kết quả xem này?', body: 'Nhãn “Đã xem tận nơi” biến mất khỏi tin, kể cả các lần xem cũ hơn. Muốn có lại thì phải đi xem lại.', input: 'Lý do (chỉ bạn thấy)', ok: 'Gỡ', danger: true });
    if (!reason) return;
    await post(`/admin/inspections/${off.dataset.revoke}/revoke`, { reason });
    toast('Đã gỡ kết quả.');
    reload();
  });
}

export function howPage() {
  const { inspectItems: items, inspectDays, confirmDays, expireDays, saleMinDays } = state.config;
  return {
    title: 'Cách sàn xem nhà',
    html: h`<div class="wrap narrow"><h1 class="page-title">Cách sàn xem nhà</h1>
      <section class="panel"><p>Nhãn <span class="pill seen">${icon('eye')}Đã xem tận nơi</span> nghĩa là người của sàn đã tới căn nhà vào ngày ghi trên nhãn. Mỗi tin ghi rõ mục nào đã kiểm tra và mục nào chưa.</p>
        <h2>Bắt buộc phải có</h2><ul class="ticks">${items.filter((x) => x.need).map((x) => h`<li>${icon('check')}<span>${x.label}</span></li>`)}</ul>
        <h2>Kiểm tra thêm khi được</h2><ul class="ticks">${items.filter((x) => !x.need).map((x) => h`<li>${icon('check')}<span>${x.label}</span></li>`)}</ul></section>
      <section class="panel"><h2>Nhãn mất khi nào</h2><ul class="sum"><li>Quá ${inspectDays} ngày kể từ ngày xem.</li><li>Chủ nhà tăng giá, tăng cọc, đổi điện nước, đổi địa chỉ, thêm ảnh hoặc thêm tiện ích.</li><li>Nhà đã có người thuê rồi cho thuê lại.</li><li>Lần xem sau có dấu hiệu rủi ro. Khi đó sàn gỡ tin.</li></ul></section>
      <section class="panel"><h2>Nhãn không có nghĩa là</h2><ul class="sum"><li>Sàn bảo đảm căn nhà an toàn. Sàn chỉ ghi đã thấy gì, không kết luận về phòng cháy hay kết cấu.</li><li>Giấy tờ chắc chắn thật. Sàn xem bằng mắt, không chụp và không giữ.</li><li>Bạn không cần tự đi xem.</li></ul></section>
      <section class="panel"><h2>Giá và phòng trống</h2><ul class="sum"><li>Giá giảm chỉ hiện khi giá cũ từng hiện trên sàn ít nhất ${saleMinDays} ngày. Chủ nhà không tự ghi được giá gốc.</li><li>Chủ nhà xác nhận còn trống ${confirmDays} ngày một lần. Quá ${expireDays} ngày không xác nhận, tin tự ẩn.</li></ul></section></div>`,
  };
}

// Phiếu ghi của chủ sàn, dùng được trên điện thoại lúc đang ở nhà trọ.
export async function inspectPage({ params: [id] }) {
  if (state.user.role !== 'admin') throw Object.assign(new Error('Chỉ quản trị viên mới xem được trang này.'), { status: 403 });
  const [l, f] = await Promise.all([api(`/listings/${id}`), api('/admin/inspect-form')]);
  const { inspectItems: items, elecModes, waterModes } = state.config;
  const c = l.costs, label = (list, k) => list.find(([x]) => x === k)?.[1].split(' (')[0];
  const row = (k, v) => h`<div class="row"><dt>${k}</dt><dd>${v}</dd></div>`;
  const need = items.filter((x) => x.need), more = items.filter((x) => !x.need);
  const box = (x) => h`<label><input type="checkbox" name="items" value="${x.key}">${x.label}</label>`;
  return {
    title: 'Ghi lần xem',
    html: h`<div class="wrap narrow"><nav class="crumbs"><a href="/quan-tri">Quản trị</a><a href="/nha/${l.id}">${l.title}</a><span>Ghi lần xem</span></nav>
      <form class="inspect" novalidate>
        <section class="panel"><h1 class="page-title">Ghi lần xem tận nơi</h1><p class="muted">Đối chiếu với lời chủ nhà. Sai chỗ nào thì nhờ chủ nhà sửa tin trước, rồi mới ghi.</p>
          <dl class="rows">${row('Địa chỉ', `${l.address}, ${l.district}, ${l.city}`)}${row('Loại', `${typeLabel(l.type)}, ${number(l.area)} m²`)}${row('Giá, cọc', `${money(l.price)}, cọc ${money(l.deposit)}`)}${row('Điện', c ? `${label(elecModes, c.elecMode)}${c.elec ? `, ${money(c.elec)}` : ''}` : h`<span class="hot">Chưa ghi</span>`)}${row('Nước', c ? `${label(waterModes, c.waterMode)}${c.water ? `, ${money(c.water)}` : ''}` : h`<span class="hot">Chưa ghi</span>`)}${c && row('Dịch vụ, gửi xe', `${money(c.service)}, ${money(c.parking)}/xe`)}</dl>
          <label class="field"><span>Ngày xem</span><input type="date" name="visitedOn" value="${f.today}" min="${f.from}" max="${f.today}" required></label></section>
        <section class="panel"><h2>Bắt buộc</h2><div class="checks tall">${need.map(box)}</div><h2>Kiểm tra thêm</h2><div class="checks tall">${more.map(box)}</div>
          <div class="cols two"><label class="field" data-when="dien-tich" hidden><span>Diện tích đo được (m²)</span><input name="measured" inputmode="decimal"></label><label class="field" data-when="pccc" hidden><span>Ngày trên biên bản phòng cháy</span><input type="date" name="fireOn" max="${f.today}"></label></div>
          <label class="field"><span>Ghi chú cho khách (không bắt buộc)</span><textarea name="note" rows="3" maxlength="500" placeholder="Ngõ hẹp, tầng 4 không thang máy, gần chợ ồn buổi sáng…"></textarea><small>Khách thấy. Đừng ghi “an toàn” hay “đảm bảo”. Đừng ghi tên, số giấy tờ của ai.</small></label></section>
        <section class="panel flags"><h2>${icon('alert')}Cờ đỏ</h2><p class="muted">Có một cờ đỏ thì không đăng. Chỉ bạn thấy phần này.</p><div class="checks tall">${f.flags.map(([k, t]) => h`<label><input type="checkbox" name="flags" value="${k}">${t}</label>`)}</div>
          <label class="field" data-flag hidden><span>Lý do gỡ tin (chủ nhà thấy)</span><textarea name="reason" rows="2" maxlength="200" placeholder="Tin chưa khớp với lần xem ngày…, liên hệ sàn để làm rõ."></textarea></label></section>
        <p class="form-err" role="alert" hidden></p>
        <div class="form-foot"><a class="btn ghost big" href="/nha/${l.id}">Huỷ</a><button class="btn primary big" data-save>Ghi “Đã xem tận nơi”</button></div></form></div>`,
    bind(root) {
      const form = $('form', root), err = $('.form-err', root), save = $('[data-save]', root);
      const picked = (name) => $$(`[name=${name}]:checked`, form).map((x) => x.value);
      const draw = () => {
        const got = picked('items'), bad = picked('flags').length > 0;
        $$('[data-when]', form).forEach((x) => { x.hidden = !got.includes(x.dataset.when); });
        $('[data-flag]', form).hidden = !bad;
        save.textContent = bad ? 'Ghi cờ đỏ và gỡ tin' : 'Ghi “Đã xem tận nơi”';
        save.classList.toggle('danger', bad);
        save.classList.toggle('primary', !bad);
      };
      form.onchange = draw;
      form.onsubmit = (e) => {
        e.preventDefault();
        busy(save, async () => {
          try {
            const bad = picked('flags');
            if (bad.length && !await ask({ title: 'Gỡ tin này?', body: 'Tin rời khỏi sàn, các yêu cầu chưa nhận lịch bị đóng. Khách đã có lịch sẽ thấy cảnh báo đừng chuyển tiền.', ok: 'Gỡ tin', danger: true })) return;
            const r = await post(`/admin/listings/${id}/inspect`, { visitedOn: form.elements.visitedOn.value, items: picked('items'), flags: bad, measured: form.elements.measured.value.replace(',', '.'), fireOn: form.elements.fireOn.value, note: form.elements.note.value, reason: form.elements.reason.value });
            toast(r.pulled ? 'Đã ghi cờ đỏ và gỡ tin.' : 'Đã ghi lần xem.');
            go(r.pulled ? '/quan-tri' : `/nha/${id}`);
          } catch (x) {
            err.textContent = x.message;
            err.hidden = false;
            err.scrollIntoView({ block: 'center' });
          }
        });
      };
      draw();
    },
  };
}

