// Trang Điều khoản chủ nhà: đọc, đồng ý, xem lại bản đã đồng ý.
import { $, h, state, api, dayTime, reload, toast, attempt, busy, acceptTerms, termsSummary } from './lib.js';

export async function termsPage({ query }) {
  const ban = query.get('ban');
  const t = await api(`/terms${ban ? `?ban=${encodeURIComponent(ban)}` : ''}`);
  const box = t.acceptedAt ? h`<p class="agreed">Bạn đã đồng ý bản này lúc ${dayTime(t.acceptedAt)}.</p>`
    : !t.current ? ''
      : state.user ? h`<form class="panel" id="agree"><h2>Đồng ý điều khoản</h2>${termsSummary()}<label class="agree"><input type="checkbox" required><span>Tôi đã đọc và đồng ý với Điều khoản chủ nhà, bản ${t.version}.</span></label><button class="btn primary">Đồng ý</button></form>`
        : h`<p class="muted">Bạn chỉ cần đồng ý khi đăng tin hoặc nhận lịch xem đầu tiên.</p>`;
  return {
    title: 'Điều khoản chủ nhà',
    html: h`<div class="wrap narrow"><h1 class="page-title">Điều khoản chủ nhà</h1>
      <p class="muted">Bản ${t.version}${!t.current && ' (bản cũ)'}. <a class="link" href="/dieu-khoan">${!t.current && 'Xem bản hiện tại'}</a></p>
      ${t.gaps.length > 0 && h`<p class="notice">Bản nháp để chạy thử: ${t.gaps.join(', ')}.</p>`}
      <article class="panel terms">${t.sections.map((s, i) => h`<h2>${i + 1}. ${s.title}</h2><ol>${s.items.map((x, j) => h`<li><span>${i + 1}.${j + 1}</span>${x}</li>`)}</ol>`)}</article>
      ${box}
      ${t.history.length > 0 && h`<section class="panel"><h2>Các bản bạn đã đồng ý</h2>${t.history.map((x) => h`<p><a class="link" href="/dieu-khoan?ban=${x.hash}">Bản ${x.version}</a> <small>đồng ý lúc ${dayTime(x.acceptedAt)}</small></p>`)}</section>`}</div>`,
    bind(root) {
      const form = $('#agree', root);
      if (form) form.onsubmit = (e) => {
        e.preventDefault();
        busy($('button', form), () => attempt(async () => {
          // Gửi đúng mã của bản đang hiện trên màn hình.
          await acceptTerms(t.hash);
          toast('Đã ghi nhận đồng ý.');
          reload();
        }));
      };
    },
  };
}
