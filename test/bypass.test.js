// Các kiểu đi vòng qua sàn: huỷ rồi ký riêng, từ chối rồi ký riêng, báo khống, nhét liên hệ.
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { DEMO } from '../seed.js';

const DAY = 864e5, PW = 'mat-khau-thu';
let server, base, dir, seq = 0;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nha-oi-'));
  server = createApp({ dataDir: dir, withSeed: true });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.closeAllConnections();
  await new Promise((ok) => server.close(ok));
  rmSync(dir, { recursive: true, force: true });
});

function client() {
  let cookie = '';
  const call = async (method, path, body, buf) => {
    const res = await fetch(`${base}/api${path}`, { method, headers: { 'x-app': '1', cookie }, body: buf || (body ? JSON.stringify(body) : undefined) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b), send: (p, buf) => call('POST', p, null, buf) };
}
const people = [];
async function person(i) {
  if (!people[i]) {
    const c = client();
    c.email = `b${i}@vidu.test`;
    const r = await c.post('/register', { name: `Người ${i}`, email: c.email, phone: `09333333${String(i).padStart(2, '0')}`, password: PW });
    assert.equal(r.status, 200, r.data.error);
    await c.post('/terms/accept', { hash: (await c.get('/terms')).data.hash });
    people[i] = c;
  }
  return people[i];
}
const adm = client();
const relogin = async () => {
  for (const c of people.filter(Boolean)) assert.equal((await c.post('/login', { email: c.email, password: PW })).status, 200);
  assert.equal((await adm.post('/login', { email: DEMO.admin, password: DEMO.password })).status, 200);
};
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const soon = (d) => new Date(Date.now() + d * DAY).toISOString().slice(0, 10);
async function listing(host) {
  await adm.post('/login', { email: DEMO.admin, password: DEMO.password });
  const img = await host.send('/uploads', JPG);
  const made = await host.post('/listings', { title: `Phòng kiểm thử số ${++seq}`, type: 'phong-tro', city: 'Hà Nội', district: 'Cầu Giấy', address: 'Số 12 ngõ 3', price: 5_000_000, deposit: 0, area: 25, bedrooms: 1, bathrooms: 1, maxPeople: 2, elecMode: 'so', elec: 3500, waterMode: 'nguoi', water: 100_000, amenities: [], description: 'Phòng sạch sẽ, thoáng mát, vào ở ngay.', images: [img.data.id] });
  assert.equal(made.status, 200, made.data.error);
  await adm.post(`/admin/listings/${made.data.id}/review`, { approve: true });
  return made.data.id;
}
const book = async (renter, id) => (await renter.post('/requests', { listingId: id, viewingAt: `${soon(2)}T18:00`, moveIn: soon(5), note: '' })).data.id;
const act = (c, rid, action, reason) => c.post(`/requests/${rid}/action`, { action, reason });
async function accepted(host, renter, id) {
  const rid = await book(renter, id);
  assert.equal((await act(host, rid, 'accept')).status, 200);
  return rid;
}
const view = async (c, rid) => (await c.get(`/requests/${rid}`)).data;
const admin = async () => (await adm.get('/admin')).data;
async function travel(fn) {
  const t0 = Date.now();
  mock.timers.enable({ apis: ['Date'], now: t0 });
  try { await fn(async (d) => { mock.timers.setTime(t0 + d * DAY); await relogin(); }); } finally { mock.timers.reset(); await relogin(); }
}

test('huỷ rồi ký riêng: khách báo lại được, chủ sàn chốt được hoa hồng', async () => {
  const host = await person(0), renter = await person(1), other = await person(2);
  const id = await listing(host), rid = await accepted(host, renter, id);
  assert.equal((await act(renter, rid, 'cancel')).status, 400, 'phải chọn lý do');
  assert.equal((await act(renter, rid, 'cancel', 'linh tinh')).status, 400);
  assert.equal((await act(renter, rid, 'cancel', 'ngoai-san')).status, 200);

  const h = await view(host, rid);
  assert.ok(!JSON.stringify(h).includes('ngoai-san') && !JSON.stringify(h).includes('ngoài sàn') && !('cancelReason' in h), 'chủ nhà không thấy lý do');
  assert.equal(h.renter.phone, null, 'đóng rồi thì ẩn số trở lại');
  assert.equal(h.canReport, false);
  assert.equal((await host.post(`/requests/${rid}/report`)).status, 403);
  assert.equal((await other.post(`/requests/${rid}/report`)).status, 404);

  const w = (await admin()).watch.find((r) => r.id === rid);
  assert.match(w.warnings.join(), /rủ ký ngoài sàn/);
  assert.equal(w.cancelReason, 'Chủ nhà rủ ký ngoài sàn');

  assert.equal((await view(renter, rid)).canReport, true);
  assert.equal((await renter.post(`/requests/${rid}/report`)).status, 200);
  assert.equal((await renter.post(`/requests/${rid}/report`)).status, 400, 'không báo hai lần');
  assert.equal((await act(renter, rid, 'cancel', 'khac')).status, 400, 'đã báo ký thì không rút được nữa');
  assert.equal((await act(host, rid, 'reject', 'x')).status, 400);
  assert.equal((await renter.send(`/requests/${rid}/contract`, JPG)).status, 200);
  assert.equal((await renter.post(`/requests/${rid}/cashback`)).status, 200);

  assert.equal((await act(renter, rid, 'deny', 'x')).status, 400, 'chỉ chủ nhà phủ nhận được');
  assert.equal((await act(host, rid, 'deny', 'Khách này không thuê')).status, 200);
  assert.equal((await act(host, rid, 'deny', 'Lần nữa')).status, 400);
  const one = (await admin()).oneSided.find((r) => r.id === rid);
  assert.ok(one.ownerDenied && one.reportedAt && one.cashback.files.length === 1);
  assert.equal((await view(renter, rid)).denyNote, null, 'lời giải thích chỉ cho chủ sàn');
  assert.ok(!(await admin()).watch.some((r) => r.id === rid));
  assert.equal((await adm.post(`/admin/requests/${rid}/settle`)).status, 200);
  assert.equal((await host.get('/host')).data.commissions.filter((c) => c.amount === 1_500_000).length, 1);
});

test('chủ nhà bấm "Không cho thuê" rồi ký riêng cũng bị bắt; ẩn tin thì bị đánh dấu', async () => {
  const host = await person(3), renter = await person(1);
  const id = await listing(host), rid = await accepted(host, renter, id);
  assert.equal((await act(host, rid, 'reject', 'Gọi 0912345678 nhé')).status, 200);
  assert.equal((await view(renter, rid)).closeReason, 'Gọi [đã ẩn liên hệ] nhé');
  assert.ok(!(await admin()).watch.some((r) => r.id === rid), 'chưa có dấu hiệu thì không nêu tên');
  await host.post(`/listings/${id}/status`, { status: 'hidden' });
  assert.match((await admin()).watch.find((r) => r.id === rid).warnings.join(), /ẩn tin/);
  await host.post(`/listings/${id}/status`, { status: 'active' });
  assert.ok(!(await admin()).watch.some((r) => r.id === rid));
  await host.post(`/listings/${id}/status`, { status: 'hidden' });
  assert.equal((await renter.post(`/admin/requests/${rid}/checked`)).status, 403);
  assert.equal((await adm.post(`/admin/requests/${rid}/checked`)).status, 200);
  assert.ok(!(await admin()).watch.some((r) => r.id === rid));
  assert.equal((await renter.post(`/requests/${rid}/report`)).status, 200);
  assert.equal((await act(host, rid, 'confirm')).data.status, 'signed');
});

test('chủ nhà nhiều lần nhận khách rồi đóng mà không ký ai thì bị đánh dấu', async () => {
  const host = await person(4), renter = await person(5);
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const rid = await accepted(host, renter, await listing(host));
    await act(renter, rid, 'cancel', 'gia');
    ids.push(rid);
    const seen = (await admin()).watch.filter((r) => ids.includes(r.id)).length;
    assert.equal(seen, i < 2 ? 0 : 3, `sau ${i + 1} lần`);
  }
});

test('khách báo khống: chủ sàn bác bỏ, huỷ hoàn tiền, xoá ảnh, không báo lại được', async () => {
  const host = await person(6), renter = await person(5);
  const rid = await accepted(host, renter, await listing(host));
  assert.equal((await adm.post(`/admin/requests/${rid}/dismiss`, { reason: 'x' })).status, 400, 'chưa ai báo');
  await act(renter, rid, 'cancel', 'khac');
  await renter.post(`/requests/${rid}/report`);
  await renter.send(`/requests/${rid}/contract`, JPG);
  await renter.post(`/requests/${rid}/cashback`);
  await act(host, rid, 'deny', 'Chưa từng ký');
  const c = (await admin()).oneSided.find((r) => r.id === rid).cashback;
  await adm.post(`/admin/cashbacks/${c.id}/review`, { approve: true });
  const before = readdirSync(join(dir, 'private')).length;
  assert.equal((await host.post(`/admin/requests/${rid}/dismiss`, { reason: 'x' })).status, 403);
  assert.equal((await adm.post(`/admin/requests/${rid}/dismiss`, {})).status, 400);
  assert.equal((await adm.post(`/admin/requests/${rid}/dismiss`, { reason: 'Hợp đồng không đúng' })).status, 200);
  assert.equal(readdirSync(join(dir, 'private')).length, before - 1);
  const v = await view(renter, rid);
  assert.deepEqual([v.status, v.cashback.status, v.canReport], ['rejected', 'rejected', false]);
  assert.equal((await renter.post(`/requests/${rid}/report`)).status, 400);
  assert.equal((await renter.send(`/requests/${rid}/contract`, JPG)).status, 400);
  assert.equal((await adm.post(`/admin/cashbacks/${c.id}/paid`)).status, 400);
  assert.equal((await host.get('/host')).data.commissions.length, 0, 'chủ nhà không mất hoa hồng');
});

test('hỏi lại sau 14 ngày, báo được trong 60 ngày', async () => {
  const host = await person(6), renter = await person(7);
  const a = await accepted(host, renter, await listing(host));
  await act(renter, a, 'cancel', 'gia');
  const b = await accepted(host, renter, await listing(host));
  await act(renter, b, 'cancel', 'khac-hinh');
  const asks = async () => (await renter.get('/me')).data.asks;
  await travel(async (at) => {
    await at(13);
    assert.deepEqual(await asks(), []);
    assert.equal((await renter.post(`/requests/${a}/recheck`)).status, 400);
    await at(14.1);
    assert.deepEqual((await asks()).map((x) => [x.id, x.after, x.back]).sort(), [[a, true, 300_000], [b, true, 300_000]].sort());
    assert.equal((await host.get('/me')).data.asks.length, 0);
    assert.equal((await host.post(`/requests/${a}/recheck`)).status, 400);
    assert.equal((await renter.post(`/requests/${a}/recheck`)).status, 200);
    assert.deepEqual((await asks()).map((x) => x.id), [b], 'chỉ hỏi một lần');
    await at(59);
    assert.equal((await view(renter, a)).canReport, true, 'nói không rồi vẫn đổi ý được');
    assert.equal((await renter.post(`/requests/${a}/report`)).status, 200);
    await at(61);
    assert.deepEqual(await asks(), []);
    assert.equal((await renter.post(`/requests/${b}/report`)).status, 400, 'quá hạn');
  });
});

test('không báo lại được khi chưa thấy số, khi nhà đã ký với người khác, hoặc đã có yêu cầu mới', async () => {
  const host = await person(8), r1 = await person(7), r2 = await person(2);
  const id = await listing(host);
  const early = await book(r1, id);
  assert.equal((await act(r1, early, 'cancel')).status, 200, 'chưa nhận lịch thì không cần lý do');
  assert.equal((await r1.post(`/requests/${early}/report`)).status, 400);

  const first = await accepted(host, r1, id);
  await act(r1, first, 'cancel', 'khac');
  const second = await accepted(host, r1, id);
  assert.equal((await view(r1, first)).canReport, false, 'đã có yêu cầu mới hơn');
  assert.equal((await r1.post(`/requests/${first}/report`)).status, 400);

  const win = await accepted(host, r2, id);
  await act(r2, win, 'confirm');
  await act(host, win, 'confirm');
  assert.equal((await view(r1, second)).status, 'rejected');
  assert.equal((await r1.post(`/requests/${second}/report`)).status, 400, 'sàn đóng vì nhà đã ký');
});

test('không nhét liên hệ vào họ tên', async () => {
  const c = client();
  for (const name of ['Hạnh 0912345678', 'zalo.me/hanh', 'Hạnh a@b.com']) assert.equal((await c.post('/register', { name, email: 'x@vidu.test', phone: '0912345678', password: PW })).status, 400, name);
});
