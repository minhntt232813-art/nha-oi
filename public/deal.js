// Phần "đơn": yêu cầu thuê, trò chuyện, xác nhận đã ký.
import { $, $$, h, state, api, post, money, day, dayTime, ago, icon, empty, reload, toast, attempt, busy, ask, shrink, acceptTerms, agreeLabel, termsSummary, REQ, pill } from './lib.js';

// Khách còn gửi được ảnh hợp đồng để nhận hoàn tiền.
const tenant = (r) => r.side === 'renter' || r.side === 'member';
const claimOpen = (r) => r.cashback && [null, 'rejected'].includes(r.cashback.status) && (r.status === 'signed' || (r.status === 'accepted' && r.renterConfirmed));

function cashbackPanel(r) {
  const c = r.cashback;
  if (!c || !tenant(r) || !['accepted', 'signed'].includes(r.status)) return '';
  const sum = money(c.mine), others = c.fileCount - c.files.length;
  const body = claimOpen(r) ? h`${c.status === 'rejected' && h`<p class="form-err">Ảnh lần trước chưa được duyệt: ${c.reason}</p>`}
      ${others > 0 && h`<p>Thành viên khác đã thêm ${others} ảnh. Cả nhóm gửi chung tối đa 5 ảnh.</p>`}<p>Chụp các trang có tên hai bên, địa chỉ, giá thuê và chữ ký. Bạn nên che số CCCD trước khi chụp.</p>
      <div class="drop"><div class="photos" id="proofs"></div></div><input type="file" id="prooffiles" accept="image/jpeg,image/png,image/webp" multiple hidden>
      <p class="assure">${icon('shield')}Chỉ sàn xem được, chủ nhà không thấy. Ảnh bị xoá sau khi hoàn tiền xong.</p>
      <button class="btn primary" data-claim>Gửi duyệt</button>`
    : c.status === 'review' ? h`<p>Đã nhận ảnh hợp đồng, sàn đang kiểm tra.</p>`
      : c.status === 'approved' ? h`<p>${c.collected ? 'Ảnh đã duyệt và chủ nhà đã trả hoa hồng. Sàn sẽ gọi bạn để hỏi cách nhận tiền.' : 'Ảnh đã duyệt. Sàn chuyển tiền sau khi chủ nhà trả hoa hồng.'}</p>`
        : c.status === 'paid' ? h`<p class="good">Sàn đã hoàn ${sum} ngày ${day(c.paidAt)}.</p>`
          : h`<p>Ký xong, bấm “Đã ký hợp đồng” rồi gửi ảnh hợp đồng. Sàn chuyển tiền sau khi duyệt ảnh và chủ nhà trả hoa hồng.</p>`;
  return h`<section class="panel cashback"><h2>${icon('gift')}Hoàn ${sum} cho bạn</h2>${c.parts && h`<p class="muted">Tổng ${money(c.amount)} chia đều: ${c.parts.map((p) => `${p.name} ${money(p.amount)}`).join(', ')}.</p>`}${body}</section>`;
}

function bindCashback(root, r) {
  const grid = $('#proofs', root), input = $('#prooffiles', root);
  if (!grid) return;
  const files = [...r.cashback.files];
  let loading = 0;
  const draw = () => {
    grid.innerHTML = h`${files.map((f, i) => h`<div class="photo"><img src="${f.url}" alt="Ảnh hợp đồng ${i + 1}"><button type="button" class="photo-x" data-x="${i}" aria-label="Xoá ảnh ${i + 1}">${icon('close')}</button></div>`)}${Array.from({ length: loading }, () => h`<div class="photo load">Đang tải…</div>`)}${files.length + loading < 5 && h`<button type="button" class="photo add" data-add>${icon('camera')}<span>Thêm ảnh</span></button>`}`;
    $$('[data-x]', grid).forEach((b) => { b.onclick = () => busy(b, () => attempt(async () => {
      const f = files[+b.dataset.x];
      await post(`/contracts/${f.id}/remove`);
      files.splice(files.indexOf(f), 1);
      draw();
    })); });
    const add = $('[data-add]', grid);
    if (add) add.onclick = () => input.click();
  };
  input.onchange = async () => {
    const pick = [...input.files].slice(0, 5 - files.length - loading);
    if (input.files.length > pick.length) toast('Tối đa 5 ảnh hợp đồng, phần dư đã bỏ qua.', 'err');
    input.value = '';
    loading += pick.length;
    draw();
    for (const f of pick) {
      await attempt(async () => { files.push(await api(`/requests/${r.id}/contract`, { method: 'POST', blob: await shrink(f, 2000) })); });
      loading--;
      draw();
    }
  };
  draw();
  const send = $('[data-claim]', root);
  send.onclick = () => busy(send, () => attempt(async () => {
    if (loading) throw new Error('Đợi ảnh tải xong rồi gửi nhé.');
    await post(`/requests/${r.id}/cashback`);
    toast('Đã gửi ảnh hợp đồng cho sàn.');
    reload();
  }));
}

export function requestRow(r) {
  const other = r.side === 'owner' ? r.renter : r.owner;
  return h`<a class="order" href="/yeu-cau/${r.id}"><span class="order-head"><b>${r.side === 'owner' ? 'Khách' : 'Chủ nhà'}: ${other.name}${r.crew && ` (nhóm ${r.crew.people.length} người)`}</b>${pill(REQ, r.status)}</span>
    <span class="order-body"><img src="${r.listing.cover}" alt=""><span><span class="order-title">${r.listing.title}</span><small>Xem nhà ${dayTime(r.viewingAt)}</small><small>Dọn vào ${day(r.moveIn)}</small>${r.unread && ['pending', 'accepted'].includes(r.status) && h`<small class="hot">Có tin nhắn chưa trả lời</small>`}${r.side === 'renter' && r.followup && h`<small class="hot">Bạn có thuê nhà này không? Hãy trả lời.</small>`}${r.recheck && h`<small class="hot">Cuối cùng bạn có thuê nhà này không?</small>`}${tenant(r) && claimOpen(r) && h`<small class="good">Gửi ảnh hợp đồng để được hoàn ${money(r.cashback.mine)}</small>`}</span>
    <span class="order-price"><b>${money(r.price)}</b><small>mỗi tháng</small></span></span></a>`;
}

const TABS = [['', 'Tất cả'], ['pending', 'Chờ chủ nhà'], ['accepted', 'Lịch xem'], ['signed', 'Đã thuê'], ['closed', 'Đã đóng']];
export function orderTabs(list, cur, base) {
  const inTab = (r, k) => !k || (k === 'closed' ? ['rejected', 'cancelled'].includes(r.status) : r.status === k);
  return {
    items: list.filter((r) => inTab(r, cur)),
    html: h`<nav class="tabs" aria-label="Trạng thái">${TABS.map(([k, label]) => { const n = list.filter((r) => inTab(r, k)).length; return h`<a class="${cur === k ? 'on' : ''}" href="${base}${k}">${label}${k && n > 0 && h` <i>${n}</i>`}</a>`; })}</nav>`,
  };
}
export async function renterList({ query }) {
  const t = orderTabs(await api('/requests?as=renter'), query.get('tt') || '', '/thue?tt=');
  return { title: 'Yêu cầu của tôi', html: h`<div class="wrap narrow"><h1 class="page-title">Yêu cầu thuê của tôi</h1>${t.html}${t.items.length ? t.items.map(requestRow) : empty('Chưa có yêu cầu nào ở đây', 'Chọn một căn nhà rồi bấm “Đặt lịch xem nhà”.', h`<a class="btn primary" href="/tim">Đi tìm nhà</a>`)}</div>` };
}

const bubbles = (msgs, closed) => msgs.length ? msgs.map((m) => h`<div class="msg ${m.mine ? 'me' : ''}">${!m.mine && h`<small>${m.name}</small>`}<p>${m.body}</p><time>${ago(m.createdAt)}</time></div>`) : h`<p class="muted center">${closed ? 'Không có tin nhắn.' : 'Chưa có tin nhắn. Hãy hỏi về điện nước, chỗ để xe, giờ giấc.'}</p>`;

export async function requestPage({ params: [id] }) {
  const r = await api(`/requests/${id}`);
  const isOwner = r.side === 'owner', admin = r.side === 'admin', member = r.side === 'member';
  const meDone = isOwner ? r.ownerConfirmed : r.renterConfirmed, otherDone = isOwner ? r.renterConfirmed : r.ownerConfirmed;
  const closed = ['rejected', 'cancelled'].includes(r.status);
  const step = { pending: 1, accepted: 2, signed: r.reviewed ? 5 : 4 }[r.status] || 0;
  const steps = ['Gửi yêu cầu', 'Nhận lịch xem', 'Xác nhận đã ký', 'Dọn vào ở', 'Đánh giá'];
  const act = (a, label, cls) => h`<button class="btn ${cls} big" data-act="${a}">${label}</button>`;
  let next = '';
  const back = r.cashback ? ` để được hoàn ${money(r.cashback.mine)}` : '';
  if (admin) next = h`<p>Bạn đang xem với quyền quản trị.${r.closeReason && ` Đã đóng: ${r.closeReason}`}${r.cancelReason && ` Lý do khách chọn: ${r.cancelReason}.`}${r.reportedAt && ' Khách báo đã thuê sau khi yêu cầu đóng.'}${r.denyNote && ` Chủ nhà phủ nhận: ${r.denyNote}`}</p>`;
  else if (r.recheck) next = h`<p><b>Cuối cùng bạn có thuê nhà này không?</b> Có thì báo ở đây${back}. Chủ nhà trả hoa hồng, bạn không mất gì.</p><div class="btns"><button class="btn ghost big" data-recheck>Tôi không thuê</button><button class="btn primary big" data-report>Tôi đã thuê nhà này</button></div>`;
  else if (r.canReport) next = h`<p>${r.closeReason}</p><p>Nếu bạn vẫn thuê nhà này, hãy báo ở đây${back}. Còn báo được đến ${day(r.reportUntil)}.</p><div class="btns"><a class="btn ghost big" href="/tim">Tìm nhà khác</a><button class="btn outline big" data-report>Tôi đã thuê nhà này</button></div>`;
  else if (closed && isOwner && r.exposed && ['renter', 'owner'].includes(r.closedBy)) next = h`<p>${r.closeReason}</p><p class="muted">Nếu cho chính khách này thuê trong ${state.config.reportDays} ngày kể từ lúc đóng, hoa hồng vẫn được tính.</p>`;
  else if (closed) next = h`<p>${r.closeReason}</p>${!isOwner && h`<a class="btn primary" href="/tim">Tìm nhà khác</a>`}`;
  else if (r.status === 'pending') next = isOwner
    ? h`<p>Nhận lịch thì hai bên thấy số điện thoại của nhau. Bạn chỉ trả hoa hồng <b>${money(r.fee)}</b> (${r.rate}% một tháng) nếu ký được.</p><p class="muted">Nếu yêu cầu bị đóng mà bạn vẫn cho khách này thuê trong ${state.config.reportDays} ngày sau đó, hoa hồng vẫn được tính. Khách được hoàn tiền khi báo đã ký.</p><div class="btns">${act('reject', 'Từ chối', 'ghost')}${act('accept', 'Nhận lịch xem', 'primary')}</div>`
    : h`<p>Đang chờ chủ nhà trả lời. Bạn có thể nhắn thêm ở khung bên dưới.</p>${!member && h`<div class="btns">${act('cancel', 'Huỷ yêu cầu', 'ghost')}</div>`}`;
  else if (r.status === 'accepted' && r.followup) next = h`<p><b>Bạn xem nhà này rồi, kết quả thế nào?</b>${otherDone && ' Chủ nhà báo đã ký hợp đồng.'}${r.cashback && ` Nếu đã ký, báo ở đây để được hoàn ${money(r.cashback.mine)}.`}</p>
      <div class="btns">${!otherDone && act('cancel', 'Không thuê', 'ghost')}${r.snoozesLeft > 0 && h`<button class="btn ghost big" data-snooze>Vẫn đang cân nhắc</button>`}${act('confirm', 'Đã ký hợp đồng', 'primary')}</div>`;
  else if (r.status === 'accepted') next = meDone
    ? h`<p>${!isOwner && r.ownerDenied ? 'Chủ nhà báo chưa ký. Sàn sẽ liên hệ hai bên; bạn gửi ảnh hợp đồng bên dưới để sàn kiểm tra.' : `Bạn đã xác nhận ký. Đang chờ ${isOwner ? 'khách' : 'chủ nhà'} xác nhận.`}</p>`
    : isOwner && otherDone ? h`<p><b>Khách báo đã ký hợp đồng.</b> ${r.ownerDenied ? 'Bạn đã trả lời là chưa ký, sàn sẽ liên hệ hai bên để kiểm tra.' : `Đúng thì xác nhận, hoa hồng ${money(r.fee)} được ghi vào mục Hoa hồng.`}</p><div class="btns">${!r.ownerDenied && act('deny', 'Không đúng, chưa ký', 'ghost')}${act('confirm', 'Đúng, đã ký', 'primary')}</div>`
    : h`<p>${otherDone ? h`<b>${isOwner ? 'Khách' : 'Chủ nhà'} báo đã ký hợp đồng.</b> ` : 'Xem nhà và ký hợp đồng xong thì bấm xác nhận. '}${isOwner ? h`Khi cả hai xác nhận, hoa hồng ${money(r.fee)} được ghi vào mục Hoa hồng.` : member ? 'Trưởng nhóm hoặc bất kỳ thành viên nào cũng xác nhận được.' : 'Xác nhận xong bạn sẽ được đánh giá căn nhà.'}</p>
      <div class="btns">${!otherDone && !member && act(isOwner ? 'reject' : 'cancel', isOwner ? 'Không cho thuê' : 'Không thuê nữa', 'ghost')}${act('confirm', 'Đã ký hợp đồng', 'primary')}</div>`;
  else next = isOwner
    ? h`<p>Giao dịch đã xong. Hoa hồng <b>${money(r.commission.amount)}</b>: ${r.commission.status === 'paid' ? 'đã thanh toán' : 'chờ thanh toán'}.</p><a class="btn ghost" href="/chu-nha?tab=hoa-hong">Xem hoa hồng</a>`
    : member ? h`<p>Giao dịch đã xong. Chúc cả nhóm ở vui!</p>` : r.reviewed ? h`<p>Cảm ơn bạn đã đánh giá. Chúc bạn ở vui!</p>`
      : h`<form class="review-form"><fieldset class="star-pick"><legend>Bạn chấm căn nhà này mấy sao?</legend>${[5, 4, 3, 2, 1].map((n) => h`<input type="radio" name="rating" id="s${n}" value="${n}" ${n === 5 ? h`checked` : ''}><label for="s${n}" aria-label="${n} sao">★</label>`)}</fieldset><label class="field"><span>Nhận xét</span><textarea name="body" rows="3" required minlength="5" maxlength="1000" placeholder="Nhà có đúng như hình không? Chủ nhà thế nào?"></textarea></label><button class="btn primary">Gửi đánh giá</button></form>`;
  const who = (label, p) => h`<div class="row"><dt>${label}</dt><dd>${p.name}${p.phone ? h`<br><a class="phone" href="tel:${p.phone}">${icon('phone')}${p.phone}</a>` : h`<br><small>${closed ? 'Số điện thoại đã ẩn vì yêu cầu đã đóng.' : member ? 'Trưởng nhóm liên lạc với chủ nhà.' : 'Số điện thoại mở ra khi nhận lịch xem.'}</small>`}</dd></div>`;
  const statusOf = (x) => JSON.stringify([x.status, x.renterConfirmed, x.ownerConfirmed, x.followup, x.cashback?.status, x.cashback?.collected, x.ownerDenied, x.canReport, x.recheck]);
  let timer, last = r.messages.length;
  const lastStatus = statusOf(r);
  return {
    title: 'Yêu cầu thuê',
    html: h`<div class="wrap narrow"><nav class="crumbs"><a href="${isOwner ? '/chu-nha?tab=yeu-cau' : admin ? '/quan-tri' : '/thue'}">${isOwner ? 'Kênh Chủ Nhà' : admin ? 'Quản trị' : 'Yêu cầu của tôi'}</a><span>Yêu cầu số ${r.id}</span></nav>
      <section class="panel"><div class="order-head"><h1>Yêu cầu số ${r.id}</h1>${pill(REQ, r.status)}</div>
        ${!closed && h`<ol class="steps">${steps.map((s, i) => h`<li class="${i < step ? 'done' : i === step ? 'now' : ''}"><span>${i < step ? icon('check') : i + 1}</span>${s}</li>`)}</ol>`}
        ${r.listing.status === 'rejected' && !closed && h`<p class="notice strong">${isOwner ? 'Sàn đang gỡ tin này. Xem lý do trong Kênh Chủ Nhà.' : 'Sàn đã gỡ tin này. Đừng chuyển tiền cho ai trước khi hỏi sàn.'}</p>`}
        <div class="next">${next}</div></section>
      ${r.listing.status === 'rejected' && !r.renterConfirmed && !closed ? '' : cashbackPanel(r)}
      <section class="panel"><a class="order-body" href="/nha/${r.listing.id}"><img src="${r.listing.cover}" alt=""><span><span class="order-title">${r.listing.title}</span><small>${r.listing.district}, ${r.listing.city}</small></span><span class="order-price"><b>${money(r.price)}</b><small>mỗi tháng</small></span></a>
        <dl class="rows">${who('Chủ nhà', r.owner)}${who(r.crew ? 'Trưởng nhóm' : 'Khách thuê', r.renter)}${r.crew && h`<div class="row"><dt>Nhóm thuê chung</dt><dd>${r.crew.people.map((p) => p.name).join(', ')} (${r.crew.people.length}/${r.crew.size} người)${!isOwner && h`<br><a class="link" href="/nhom/${r.crew.id}">Xem nhóm</a>`}</dd></div>`}<div class="row"><dt>Địa chỉ</dt><dd>${r.address ? `${r.address}, ${r.listing.district}, ${r.listing.city}` : h`<small>${closed ? 'Đã ẩn vì yêu cầu đã đóng.' : 'Mở ra khi chủ nhà nhận lịch xem.'}</small>`}</dd></div><div class="row"><dt>Xem nhà</dt><dd>${dayTime(r.viewingAt)}</dd></div><div class="row"><dt>Dọn vào</dt><dd>${day(r.moveIn)}</dd></div>${r.note && h`<div class="row"><dt>Lời nhắn</dt><dd>${r.note}</dd></div>`}${r.terms && h`<div class="row"><dt>Điều khoản</dt><dd><a class="link" href="/dieu-khoan?ban=${r.terms.hash}">Bản ${r.terms.version}</a><br><small>Chủ nhà đồng ý lúc ${dayTime(r.terms.acceptedAt)}.</small></dd></div>`}${admin && r.exposed && !r.terms && h`<div class="row"><dt>Điều khoản</dt><dd><small class="hot">Chủ nhà nhận lịch khi chưa đồng ý điều khoản.</small></dd></div>`}</dl></section>
      <section class="panel chat"><h2>${icon('chat')}Trò chuyện</h2><div class="msgs" aria-live="polite">${bubbles(r.messages, closed)}</div>
        ${!closed && !admin && h`<form class="chat-form"><input name="body" maxlength="1000" placeholder="Nhập tin nhắn…" aria-label="Tin nhắn" autocomplete="off" required><button class="btn primary">Gửi</button></form>`}</section></div>`,
    bind(root) {
      const box = $('.msgs', root);
      box.scrollTop = box.scrollHeight;
      const sync = async () => {
        const n = await api(`/requests/${id}`);
        if (statusOf(n) !== lastStatus) return reload();
        if (n.messages.length !== last) {
          last = n.messages.length;
          box.innerHTML = h`${bubbles(n.messages)}`;
          box.scrollTop = box.scrollHeight;
        }
      };
      timer = setInterval(() => { if (!document.hidden) sync().catch(() => {}); }, 5000);
      const chat = $('.chat-form', root);
      if (chat) chat.onsubmit = (e) => {
        e.preventDefault();
        busy($('button', chat), () => attempt(async () => {
          await post(`/requests/${id}/messages`, { body: chat.elements.body.value });
          chat.reset();
          await sync();
        }));
      };
      $$('[data-act]', root).forEach((b) => { b.onclick = async () => {
        const a = b.dataset.act;
        let reason;
        if (a === 'accept' && !state.terms.acceptedAt) {
          if (!await ask({ title: 'Trước khi nhận lịch', body: termsSummary(), check: agreeLabel(), ok: 'Đồng ý và nhận lịch' })) return;
          if (!await attempt(async () => { await acceptTerms(); return true; })) return;
        }
        if (a === 'reject') { reason = await ask({ title: 'Từ chối yêu cầu?', input: 'Lý do (khách sẽ thấy)', ok: 'Từ chối', danger: true }); if (!reason) return; }
        if (a === 'deny') { reason = await ask({ title: 'Khách báo không đúng?', body: 'Sàn sẽ gọi cả hai bên và xem ảnh hợp đồng để kiểm tra.', input: 'Giải thích cho sàn', ok: 'Gửi' }); if (!reason) return; }
        if (a === 'cancel' && r.status === 'accepted') {
          reason = await ask({ title: 'Vì sao bạn không thuê?', body: `Chủ nhà không thấy câu trả lời này.${r.cashback ? ` Nếu sau này vẫn thuê, bạn quay lại báo để được hoàn ${money(r.cashback.mine)}.` : ''}`, choices: state.config.cancelReasons, ok: 'Không thuê', cancel: 'Giữ lại', danger: true });
          if (!reason) return;
        } else if (a === 'cancel' && !await ask({ title: 'Huỷ yêu cầu này?', body: 'Bạn vẫn có thể gửi lại yêu cầu mới sau.', ok: 'Huỷ yêu cầu', cancel: 'Giữ lại', danger: true })) return;
        if (a === 'confirm' && !await ask({ title: 'Xác nhận đã ký hợp đồng?', body: isOwner ? `Khi khách cũng xác nhận, bạn sẽ có khoản hoa hồng ${money(r.fee)} cần trả cho sàn và tin được gỡ khỏi chợ.` : `Chỉ bấm khi bạn đã ký hợp đồng với chủ nhà. Thao tác này không huỷ được.${r.cashback ? ` Bước tiếp theo là gửi ảnh hợp đồng để được hoàn ${money(r.cashback.mine)}.${r.crew ? ' Danh sách thành viên sẽ được khoá.' : ''}` : ''}`, ok: 'Đã ký' })) return;
        busy(b, () => attempt(async () => {
          const n = await post(`/requests/${id}/action`, { action: a, reason });
          toast({ accept: 'Đã nhận lịch xem.', reject: 'Đã từ chối.', cancel: 'Đã huỷ yêu cầu.', deny: 'Đã gửi cho sàn kiểm tra.', confirm: n.status === 'signed' ? 'Hai bên đã xác nhận. Xong!' : 'Đã ghi nhận xác nhận của bạn.' }[a]);
          reload();
        }));
      }; });
      bindCashback(root, r);
      const rep = $('[data-report]', root);
      if (rep) rep.onclick = async () => {
        if (!await ask({ title: 'Bạn đã thuê nhà này?', body: `Chỉ báo khi bạn đã ký hợp đồng. Bước tiếp theo là gửi ảnh hợp đồng${back}.`, ok: 'Tôi đã thuê' })) return;
        busy(rep, () => attempt(async () => {
          await post(`/requests/${id}/report`);
          toast('Đã ghi nhận. Hãy gửi ảnh hợp đồng.');
          reload();
        }));
      };
      const rc = $('[data-recheck]', root);
      if (rc) rc.onclick = () => busy(rc, () => attempt(async () => {
        await post(`/requests/${id}/recheck`);
        toast('Cảm ơn bạn đã trả lời.');
        reload();
      }));
      const sn = $('[data-snooze]', root);
      if (sn) sn.onclick = () => busy(sn, () => attempt(async () => {
        await post(`/requests/${id}/snooze`);
        toast('Được rồi, vài ngày nữa sàn hỏi lại.');
        reload();
      }));
      const rv = $('.review-form', root);
      if (rv) rv.onsubmit = (e) => {
        e.preventDefault();
        busy($('button', rv), () => attempt(async () => {
          await post(`/requests/${id}/review`, Object.fromEntries(new FormData(rv)));
          toast('Cảm ơn bạn đã đánh giá.');
          reload();
        }));
      };
    },
    leave() { clearInterval(timer); },
  };
}
