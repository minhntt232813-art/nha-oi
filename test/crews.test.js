// Nhóm thuê chung và số chỗ của tin ở ghép.
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { split } from '../crews.js';
import { DEMO } from '../seed.js';

const DAY = 864e5, PW = 'mat-khau-thu';
let server, base, dir, seq = 0;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nha-oi-'));
  server = createApp({ dataDir: dir, withSeed: true });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}`;
  await adm.post('/login', { email: DEMO.admin, password: DEMO.password });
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
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b), send: (p, buf) => call('POST', p, null, buf), raw: (p) => fetch(`${base}/api${p}`, { headers: { cookie } }) };
}
const adm = client(), anon = client(), people = [];
async function person(i) {
  if (!people[i]) {
    const c = client();
    c.email = `n${i}@vidu.test`;
    c.phone = `09444444${String(i).padStart(2, '0')}`;
    const r = await c.post('/register', { name: `Người ${i}`, email: c.email, phone: c.phone, password: PW });
    assert.equal(r.status, 200, r.data.error);
    await c.post('/terms/accept', { hash: (await c.get('/terms')).data.hash });
    c.uid = (await c.get('/me')).data.user.id;
    people[i] = c;
  }
  return people[i];
}
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const soon = (d) => new Date(Date.now() + d * DAY).toISOString().slice(0, 10);
async function listing(host, over = {}) {
  const img = await host.send('/uploads', JPG);
  const made = await host.post('/listings', { title: `Nhà kiểm thử số ${++seq}`, type: 'nha-nguyen-can', city: 'Hà Nội', district: 'Cầu Giấy', address: 'Số 12 ngõ 3', price: 15_000_000, deposit: 15_000_000, area: 90, bedrooms: 3, bathrooms: 2, maxPeople: 4, elecMode: 'so', elec: 3500, waterMode: 'nguoi', water: 100_000, amenities: [], description: 'Nhà rộng rãi, thoáng mát, vào ở ngay.', images: [img.data.id], ...over });
  assert.equal(made.status, 200, made.data.error);
  await adm.post(`/admin/listings/${made.data.id}/review`, { approve: true });
  return made.data.id;
}
const form = (id, over) => ({ listingId: id, size: 3, moveIn: soon(10), gender: 'any', schedule: 'tu-do', smoke: false, pets: true, utilities: 1_500_000, note: 'Nhóm vui vẻ, gọi 0912345678 nhé.', ...over });
const newCrew = async (leader, id, over) => (await leader.post('/crews', form(id, over))).data.id;
const join_ = (c, id) => c.post(`/crews/${id}/join`, { intro: 'Mình ở sạch sẽ, số 0987654321.' });
const take = (leader, id, c, accept = true) => leader.post(`/crews/${id}/decide`, { userId: c.uid, accept });
const see = async (c, id) => (await c.get(`/crews/${id}`)).data;
const act = (c, rid, action, reason) => c.post(`/requests/${rid}/action`, { action, reason });
const visit = { viewingAt: `${soon(2)}T18:00`, moveIn: soon(5), note: 'Nhóm ba người' };
async function fullCrew(lead, a, b, id) {
  const cid = await newCrew(lead, id);
  for (const m of [a, b]) { assert.equal((await join_(m, cid)).status, 200); assert.equal((await take(lead, cid, m)).status, 200); }
  return cid;
}

test('chia tiền: đủ cho chủ nhà, không ai bị tính thiếu', () => {
  const e = split(10_000_000, 10_000_000, 500_000, 3, 600_000);
  assert.deepEqual(e, { rent: 3_334_000, utilities: 167_000, total: 3_500_000, deposit: 3_334_000, cashback: 200_000 });
  for (const n of [2, 3, 7]) assert.ok(split(9_999_999, 1, 1, n, 0).rent * n >= 9_999_999);
});

test('lập nhóm, xin vào, duyệt: số điện thoại chỉ hiện giữa thành viên', async () => {
  const host = await person(0), lead = await person(1), a = await person(2), b = await person(3), c = await person(4);
  const id = await listing(host);
  assert.equal((await anon.post('/crews', form(id))).status, 401);
  assert.equal((await host.post('/crews', form(id))).status, 400, 'chủ nhà không lập nhóm cho nhà mình');
  for (const over of [{ size: 1 }, { size: 5 }, { gender: 'x' }, { note: 'ngắn' }, { moveIn: '2020-01-01' }]) assert.equal((await lead.post('/crews', form(id, over))).status, 400, JSON.stringify(over));
  const cid = await newCrew(lead, id);
  assert.equal((await lead.post('/crews', form(id))).status, 409, 'một nhà một nhóm mỗi người');

  const out = await see(anon, cid);
  assert.ok(!/0912345678|09444444/.test(JSON.stringify(out)), 'người ngoài không thấy số nào');
  assert.deepEqual([out.people, out.applications, out.leaderName, out.each.total], [[], [], 'Người 1', 5_500_000]);
  assert.ok((await anon.get('/crews')).data.some((x) => x.id === cid));
  assert.ok((await anon.get(`/listings/${id}`)).data.crews.some((x) => x.id === cid));
  assert.ok(!(await anon.get('/crews?max=5000000')).data.some((x) => x.id === cid));

  assert.equal((await join_(host, cid)).status, 400);
  assert.equal((await join_(a, cid)).status, 200);
  assert.equal((await join_(a, cid)).status, 409);
  assert.equal((await lead.get('/me')).data.counts.crewInbox, 1);
  const wait = await see(lead, cid);
  assert.ok(!JSON.stringify(wait).includes(a.phone), 'chưa duyệt thì trưởng nhóm chưa thấy số');
  assert.match(wait.applications[0].intro, /đã ẩn liên hệ/);
  assert.ok(!JSON.stringify(await see(a, cid)).includes(lead.phone), 'chưa duyệt thì người xin chưa thấy số');
  assert.deepEqual((await see(b, cid)).applications, [], 'người khác không thấy đơn xin');
  assert.equal((await take(a, cid, a)).status, 403, 'không tự duyệt mình');
  assert.equal((await take(b, cid, a)).status, 403);
  await take(lead, cid, a);
  assert.ok((await see(a, cid)).people.some((p) => p.phone === lead.phone));
  assert.ok((await see(lead, cid)).people.some((p) => p.phone === a.phone));

  await join_(b, cid); await join_(c, cid);
  await take(lead, cid, c, false);
  assert.equal((await join_(c, cid)).status, 400, 'bị từ chối thì không xin lại');
  assert.ok(!JSON.stringify(await see(c, cid)).includes(lead.phone));
  assert.equal((await a.post(`/crews/${cid}/book`, visit)).status, 403, 'chỉ trưởng nhóm đặt lịch');
  assert.equal((await lead.post(`/crews/${cid}/book`, visit)).status, 400, 'chưa đủ người');
  await take(lead, cid, b);
  assert.ok(!(await anon.get('/crews')).data.some((x) => x.id === cid), 'đủ người thì không rao nữa');
  assert.equal((await join_(await person(5), cid)).status, 400);

  // Rời và mời ra.
  assert.equal((await lead.post(`/crews/${cid}/leave`)).status, 400);
  assert.equal((await b.post(`/crews/${cid}/leave`)).status, 200);
  assert.ok(!JSON.stringify(await see(b, cid)).includes(lead.phone), 'rời rồi thì không thấy số nữa');
  assert.equal((await a.post(`/crews/${cid}/remove`, { userId: lead.uid })).status, 403);
  assert.equal((await lead.post(`/crews/${cid}/remove`, { userId: a.uid })).status, 200);
  assert.equal((await join_(a, cid)).status, 400);
  assert.equal((await a.post(`/crews/${cid}/close`)).status, 403);
  assert.equal((await lead.post(`/crews/${cid}/close`)).status, 200);
  assert.equal((await anon.get(`/crews/${cid}`)).status, 404);
  assert.equal((await join_(b, cid)).status, 400);
});

test('nhóm đi trọn luồng: đặt lịch chung, một thành viên báo là đủ, hoàn tiền chia đều', async () => {
  const host = await person(0), lead = await person(1), a = await person(2), b = await person(3), out = await person(4);
  const id = await listing(host), cid = await fullCrew(lead, a, b, id);
  const rid = (await lead.post(`/crews/${cid}/book`, visit)).data.id;
  assert.equal((await lead.post(`/crews/${cid}/book`, visit)).status, 409);
  assert.equal((await lead.post(`/crews/${cid}/close`)).status, 400, 'đang có lịch xem thì không giải tán');
  assert.equal((await out.get(`/requests/${rid}`)).status, 404);
  assert.equal((await a.get('/requests?as=renter')).data.some((r) => r.id === rid), true);
  const own = (await host.get(`/requests/${rid}`)).data;
  assert.deepEqual([own.side, own.crew.people.length, own.crew.people.some((p) => p.phone)], ['owner', 3, false]);
  await act(host, rid, 'accept');
  const m = (await a.get(`/requests/${rid}`)).data;
  assert.deepEqual([m.side, m.address, m.owner.phone, m.fee, m.rate, m.commission], ['member', 'Số 12 ngõ 3', null, null, null, null]);
  assert.equal((await lead.get(`/requests/${rid}`)).data.owner.phone, host.phone);
  assert.ok(!JSON.stringify((await host.get(`/requests/${rid}`)).data).includes(a.phone), 'chủ nhà chỉ thấy số trưởng nhóm');
  assert.equal((await act(a, rid, 'cancel', 'gia')).status, 400, 'thành viên không huỷ thay');
  assert.equal((await act(a, rid, 'accept')).status, 400);
  assert.equal((await a.post(`/requests/${rid}/messages`, { body: 'Em là thành viên nhóm' })).status, 200);
  assert.equal((await out.post(`/requests/${rid}/messages`, { body: 'x' })).status, 404);

  assert.equal((await act(a, rid, 'confirm')).status, 200);
  for (const r of [await b.post(`/crews/${cid}/leave`), await lead.post(`/crews/${cid}/remove`, { userId: a.uid }), await lead.post(`/crews/${cid}/close`)]) assert.equal(r.status, 400, 'đã báo ký thì khoá danh sách');
  assert.equal((await act(lead, rid, 'cancel', 'gia')).status, 400, 'trưởng nhóm không rút lại thay thành viên');
  await act(host, rid, 'confirm');
  assert.equal((await host.get('/host')).data.commissions[0].amount, 4_500_000);
  assert.equal((await see(lead, cid)).status, 'done');
  assert.equal((await anon.get(`/listings/${id}`)).data.status, 'rented');

  const f1 = (await a.send(`/requests/${rid}/contract`, JPG)).data, f2 = (await b.send(`/requests/${rid}/contract`, JPG)).data;
  assert.equal((await b.raw(`/contracts/${f1.id}`)).status, 404, 'thành viên khác không xem được ảnh của mình');
  assert.equal((await lead.raw(`/contracts/${f1.id}`)).status, 404);
  assert.equal((await a.raw(`/contracts/${f1.id}`)).status, 200);
  assert.equal((await adm.raw(`/contracts/${f2.id}`)).status, 200);
  assert.equal((await b.post(`/contracts/${f1.id}/remove`)).status, 404);
  const cb = (await lead.get(`/requests/${rid}`)).data.cashback;
  assert.deepEqual([cb.amount, cb.mine, cb.files.length, cb.fileCount], [900_000, 300_000, 0, 2]);
  assert.ok(!JSON.stringify((await a.get(`/requests/${rid}`)).data.cashback).includes('09444444'));
  assert.equal((await b.post(`/requests/${rid}/cashback`)).status, 200);
  const line = (await adm.get('/admin')).data.cashbacks.find((r) => r.id === rid).cashback;
  assert.deepEqual(line.parts.map((p) => [p.phone, p.amount]), [[lead.phone, 300_000], [a.phone, 300_000], [b.phone, 300_000]]);
  assert.equal((await a.post(`/requests/${rid}/review`, { rating: 5, body: 'Nhà đẹp lắm' })).status, 400, 'trưởng nhóm đánh giá');
  assert.equal((await lead.post(`/requests/${rid}/review`, { rating: 5, body: 'Nhà đẹp lắm' })).status, 200);
});

test('trưởng nhóm huỷ rồi ký riêng: thành viên vẫn báo được, được hỏi lại riêng từng người', async () => {
  const host = await person(0), lead = await person(1), a = await person(2), b = await person(3);
  const cid = await fullCrew(lead, a, b, await listing(host));
  const rid = (await lead.post(`/crews/${cid}/book`, visit)).data.id;
  await act(host, rid, 'accept');
  await act(lead, rid, 'cancel', 'khac');
  assert.equal((await see(lead, cid)).status, 'open', 'nhóm vẫn còn để thử lại');
  const t0 = Date.now();
  mock.timers.enable({ apis: ['Date'], now: t0 });
  const relogin = async () => { for (const p of people.filter(Boolean)) await p.post('/login', { email: p.email, password: PW }); await adm.post('/login', { email: DEMO.admin, password: DEMO.password }); };
  try {
    mock.timers.setTime(t0 + 15 * DAY);
    await relogin();
    const asks = async (p) => (await p.get('/me')).data.asks.filter((x) => x.id === rid).length;
    assert.deepEqual([await asks(lead), await asks(a), await asks(b)], [1, 1, 1]);
    await lead.post(`/requests/${rid}/recheck`);
    assert.deepEqual([await asks(lead), await asks(a), await asks(b)], [0, 1, 1], 'trưởng nhóm nói không chẳng bịt miệng được người khác');
    assert.equal((await a.post(`/requests/${rid}/report`)).status, 200);
    assert.ok((await adm.get('/admin')).data.oneSided.some((r) => r.id === rid));
    assert.equal((await lead.post(`/crews/${cid}/remove`, { userId: a.uid })).status, 400);
    assert.equal((await adm.post(`/admin/requests/${rid}/settle`)).status, 200);
  } finally { mock.timers.reset(); await relogin(); }
});

test('báo cáo: chỉ chủ sàn thấy ai báo, ẩn nhóm thì dừng mọi việc', async () => {
  const host = await person(0), lead = await person(6), a = await person(2), b = await person(3);
  const cid = await newCrew(lead, await listing(host), { size: 2 });
  await join_(a, cid);
  await take(lead, cid, a);
  assert.equal((await anon.post(`/crews/${cid}/report`, { reason: 'lua-coc' })).status, 401);
  assert.equal((await b.post(`/crews/${cid}/report`, { reason: 'linh-tinh' })).status, 400);
  assert.equal((await a.post(`/crews/${cid}/report`, { reason: 'lua-coc', note: 'Đòi chuyển trước 2 triệu' })).status, 200);
  assert.equal((await a.post(`/crews/${cid}/report`, { reason: 'khac' })).status, 409);
  assert.equal((await see(lead, cid)).reported, false);
  assert.ok(!JSON.stringify(await see(lead, cid)).includes('lua-coc'));
  const rep = (await adm.get('/admin')).data.crewReports.find((x) => x.crewId === cid);
  assert.equal(rep.reason, 'Đòi chuyển tiền, nghi lừa cọc');
  assert.equal((await lead.post(`/admin/crew-reports/${rep.id}/resolve`, { hide: false })).status, 403);
  assert.equal((await adm.post(`/admin/crew-reports/${rep.id}/resolve`, { hide: true })).status, 200);
  assert.equal((await adm.post(`/admin/crew-reports/${rep.id}/resolve`, { hide: true })).status, 400);
  assert.equal((await b.get(`/crews/${cid}`)).status, 404);
  assert.equal((await lead.post(`/crews/${cid}/book`, visit)).status, 400);
});

test('nhà đã ký với người khác thì các nhóm của nhà đó đóng; nhà ẩn thì nhóm không rao', async () => {
  const host = await person(0), lead = await person(6), solo = await person(5);
  const id = await listing(host), cid = await newCrew(lead, id);
  await host.post(`/listings/${id}/status`, { status: 'hidden' });
  assert.ok(!(await anon.get('/crews')).data.some((x) => x.id === cid));
  assert.equal((await anon.get(`/crews/${cid}`)).status, 404);
  await host.post(`/listings/${id}/status`, { status: 'active' });
  const rid = (await solo.post('/requests', { listingId: id, ...visit })).data.id;
  await act(host, rid, 'accept'); await act(solo, rid, 'confirm'); await act(host, rid, 'confirm');
  const c = await see(lead, cid);
  assert.deepEqual([c.status, c.closeReason], ['closed', 'Nhà đã có người thuê.']);
});

test('tin ở ghép: ký một chỗ trừ một chỗ, hết chỗ mới gỡ tin', async () => {
  const host = await person(0), a = await person(2), b = await person(3), c = await person(4);
  assert.equal((await host.post('/listings', { type: 'o-ghep' })).status, 400);
  const id = await listing(host, { type: 'o-ghep', price: 1_500_000, maxPeople: 6, slots: 2 });
  assert.equal((await anon.get(`/listings/${id}`)).data.slots, 2);
  assert.equal((await a.post('/crews', form(id))).status, 400, 'ở ghép không lập nhóm');
  const rs = [];
  for (const p of [a, b, c]) { const rid = (await p.post('/requests', { listingId: id, ...visit })).data.id; await act(host, rid, 'accept'); rs.push(rid); }
  const sign = async (p, rid) => { await act(p, rid, 'confirm'); return (await act(host, rid, 'confirm')).data.status; };
  const st = async (p, rid) => (await p.get(`/requests/${rid}`)).data.status;
  assert.equal(await sign(a, rs[0]), 'signed');
  let l = (await anon.get(`/listings/${id}`)).data;
  assert.deepEqual([l.status, l.slots, await st(b, rs[1]), await st(c, rs[2])], ['active', 1, 'accepted', 'accepted'], 'còn chỗ thì không đóng của ai');
  assert.equal(await sign(b, rs[1]), 'signed');
  l = (await anon.get(`/listings/${id}`)).data;
  assert.deepEqual([l.status, l.slots, await st(c, rs[2])], ['rented', 0, 'rejected']);
  assert.equal((await host.get('/host')).data.commissions.filter((x) => x.rent === 1_500_000 && x.amount === 450_000).length, 2);
  await host.post(`/listings/${id}/status`, { status: 'active' });
  assert.equal((await anon.get(`/listings/${id}`)).data.slots, 1, 'cho thuê lại có ít nhất 1 chỗ');
  assert.equal((await host.post(`/listings/${id}/slots`, { slots: 7 })).status, 400, 'không quá số người ở');
  assert.equal((await a.post(`/listings/${id}/slots`, { slots: 2 })).status, 404);
  assert.equal((await host.post(`/listings/${id}/slots`, { slots: 4 })).status, 200);
  assert.deepEqual([(await anon.get(`/listings/${id}`)).data.slots, (await anon.get(`/listings/${id}`)).data.status], [4, 'active'], 'đổi số chỗ không phải duyệt lại');
});
