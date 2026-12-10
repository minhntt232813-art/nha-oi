// Hoàn tiền cho khách, hỏi lại sau lịch xem, nâng cấp cơ sở dữ liệu cũ.
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { openDb } from '../db.js';
import { DEMO, seed } from '../seed.js';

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
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b), send: (p, buf) => call('POST', p, null, buf), raw: (p) => fetch(`${base}/api${p}`, { headers: { cookie } }) };
}
async function admin_() {
  const c = client();
  assert.equal((await c.post('/login', { email: DEMO.admin, password: DEMO.password })).status, 200);
  return c;
}
let nextUser = 0;
// Đăng ký bị giới hạn 10 lần mỗi 10 phút, nên dùng lại tài khoản thay vì tạo mới cho từng bài.
const pool = [];
async function person(i) {
  if (!pool[i]) {
    const c = client();
    c.email = `p${++nextUser}@vidu.test`;
    const r = await c.post('/register', { name: `Người ${i}`, email: c.email, phone: `09222222${String(nextUser).padStart(2, '0')}`, password: PW });
    assert.equal(r.status, 200, r.data.error);
    await c.post('/terms/accept', { hash: (await c.get('/terms')).data.hash });
    pool[i] = c;
  }
  return pool[i];
}
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const soon = (d) => new Date(Date.now() + d * DAY).toISOString().slice(0, 10);

async function listing(host, admin) {
  const img = await host.send('/uploads', JPG);
  const made = await host.post('/listings', { title: `Phòng kiểm thử số ${++seq}`, type: 'phong-tro', city: 'Hà Nội', district: 'Cầu Giấy', address: 'Số 12 ngõ 3', price: 5_000_000, deposit: 0, area: 25, bedrooms: 1, bathrooms: 1, maxPeople: 2, elecMode: 'so', elec: 3500, waterMode: 'nguoi', water: 100_000, amenities: [], description: 'Phòng sạch sẽ, thoáng mát, vào ở ngay.', images: [img.data.id] });
  assert.equal(made.status, 200, made.data.error);
  await admin.post(`/admin/listings/${made.data.id}/review`, { approve: true });
  return made.data.id;
}
async function accepted(host, renter, id) {
  const rid = (await renter.post('/requests', { listingId: id, viewingAt: `${soon(2)}T18:00`, moveIn: soon(5), note: '' })).data.id;
  assert.equal((await host.post(`/requests/${rid}/action`, { action: 'accept' })).status, 200);
  return rid;
}
const confirm = (c, rid) => c.post(`/requests/${rid}/action`, { action: 'confirm' });
const files = () => readdirSync(join(dir, 'private')).length;

test('hoàn tiền: chỉ khách gửi ảnh, chủ nhà không xem được, chưa thu hoa hồng thì không hoàn', async () => {
  const host = await person(0), renter = await person(1), stranger = await person(2), admin = await admin_(), anon = client();
  const id = await listing(host, admin);
  assert.equal((await renter.get(`/listings/${id}`)).data.cashback, 300_000);
  const rid = await accepted(host, renter, id);
  assert.equal((await renter.send(`/requests/${rid}/contract`, JPG)).status, 400, 'chưa báo ký thì chưa gửi ảnh');
  await confirm(renter, rid);
  await confirm(host, rid);

  assert.equal((await host.get(`/requests/${rid}`)).data.cashback, null, 'chủ nhà không thấy khoản hoàn');
  assert.equal((await renter.post(`/requests/${rid}/cashback`)).status, 400, 'phải có ảnh');
  assert.equal((await host.send(`/requests/${rid}/contract`, JPG)).status, 403);
  assert.equal((await stranger.send(`/requests/${rid}/contract`, JPG)).status, 404);
  assert.equal((await renter.send(`/requests/${rid}/contract`, Buffer.from('<svg>                  '))).status, 400);

  const a = (await renter.send(`/requests/${rid}/contract`, JPG)).data, b = (await renter.send(`/requests/${rid}/contract`, JPG)).data;
  assert.equal((await stranger.post(`/contracts/${b.id}/remove`)).status, 404);
  assert.equal((await renter.post(`/contracts/${b.id}/remove`)).status, 200);
  assert.equal(files(), 1);

  const own = await renter.raw(`/contracts/${a.id}`);
  assert.equal(own.status, 200);
  assert.equal(own.headers.get('content-type'), 'image/jpeg');
  assert.equal(own.headers.get('cache-control'), 'private, no-store');
  assert.equal((await admin.raw(`/contracts/${a.id}`)).status, 200);
  for (const c of [host, stranger]) assert.equal((await c.raw(`/contracts/${a.id}`)).status, 404);
  assert.equal((await anon.raw(`/contracts/${a.id}`)).status, 401);
  const name = readdirSync(join(dir, 'private'))[0];
  for (const u of [`/uploads/${name}`, `/private/${name}`, `/uploads/..%2fprivate%2f${name}`]) assert.notEqual((await fetch(base + u)).headers.get('content-type'), 'image/jpeg', u);

  assert.equal((await renter.post(`/requests/${rid}/cashback`)).status, 200);
  assert.equal((await renter.send(`/requests/${rid}/contract`, JPG)).status, 400, 'đã gửi thì khoá');
  assert.equal((await renter.post(`/contracts/${a.id}/remove`)).status, 400);
  const cid = (await renter.get(`/requests/${rid}`)).data.cashback.id;
  for (const c of [host, renter, stranger]) {
    assert.equal((await c.post(`/admin/cashbacks/${cid}/review`, { approve: true })).status, 403);
    assert.equal((await c.post(`/admin/cashbacks/${cid}/paid`)).status, 403);
  }

  // Từ chối thì ảnh bị xoá, khách gửi lại được.
  assert.equal((await admin.post(`/admin/cashbacks/${cid}/review`, { approve: false, reason: 'Ảnh mờ' })).status, 200);
  assert.equal(files(), 0);
  assert.equal((await renter.get(`/requests/${rid}`)).data.cashback.reason, 'Ảnh mờ');
  await renter.send(`/requests/${rid}/contract`, JPG);
  assert.equal((await renter.post(`/requests/${rid}/cashback`)).status, 200);

  assert.equal((await admin.post(`/admin/cashbacks/${cid}/paid`)).status, 400, 'chưa duyệt');
  await admin.post(`/admin/cashbacks/${cid}/review`, { approve: true });
  assert.equal((await admin.post(`/admin/cashbacks/${cid}/paid`)).status, 400, 'chưa thu hoa hồng');
  const com = (await host.get('/host')).data.commissions[0];
  await admin.post(`/admin/commissions/${com.id}/paid`);
  assert.equal((await admin.post(`/admin/cashbacks/${cid}/paid`)).status, 200);
  assert.equal((await admin.post(`/admin/cashbacks/${cid}/paid`)).status, 400, 'không hoàn hai lần');
  assert.equal(files(), 0, 'hoàn xong thì xoá ảnh');
  const end = (await renter.get(`/requests/${rid}`)).data.cashback;
  assert.deepEqual([end.status, end.amount], ['paid', 300_000]);
});

test('khách báo ký một mình gửi được bằng chứng; mức hoàn chốt lúc gửi yêu cầu; tắt được hoàn tiền', async () => {
  const host = await person(0), renter = await person(1), admin = await admin_();
  const rid = await accepted(host, renter, await listing(host, admin));
  await confirm(renter, rid);
  for (let i = 0; i < 5; i++) assert.equal((await renter.send(`/requests/${rid}/contract`, JPG)).status, 200);
  assert.equal((await renter.send(`/requests/${rid}/contract`, JPG)).status, 400, 'tối đa 5 ảnh');
  await renter.post(`/requests/${rid}/cashback`);
  assert.equal((await admin.post('/admin/rate', { rate: 30, cashback: 120 })).status, 400);
  await admin.post('/admin/rate', { rate: 30, cashback: 0 });

  const line = (await admin.get('/admin')).data.oneSided.find((r) => r.id === rid);
  assert.equal(line.cashback.files.length, 5, 'chủ sàn thấy ảnh khi xác minh');
  assert.equal(line.cashback.amount, 300_000, 'đổi mức không ảnh hưởng yêu cầu cũ');
  await admin.post(`/admin/cashbacks/${line.cashback.id}/review`, { approve: true });
  assert.equal((await admin.post(`/admin/cashbacks/${line.cashback.id}/paid`)).status, 400, 'chưa chốt giao dịch');
  assert.equal((await admin.post(`/admin/requests/${rid}/settle`)).status, 200);

  const id = await listing(host, admin);
  assert.equal((await renter.get(`/listings/${id}`)).data.cashback, 0);
  const off = await accepted(host, renter, id);
  await confirm(renter, off);
  assert.equal((await renter.send(`/requests/${off}/contract`, JPG)).status, 400, 'đã tắt hoàn tiền');
  assert.equal((await renter.get(`/requests/${off}`)).data.cashback, null);
  await admin.post('/admin/rate', { rate: 30 });
  assert.equal((await admin.get('/admin')).data.cashbackRate, 0, 'không gửi mức hoàn thì giữ nguyên');
  await admin.post('/admin/rate', { rate: 30, cashback: 20 });
});

test('sau lịch xem 3 ngày sàn hỏi khách, khách hoãn tối đa 2 lần', async () => {
  const host = await person(0), renter = await person(2), admin = await admin_();
  const rid = await accepted(host, renter, await listing(host, admin));
  const asks = async () => (await renter.get('/me')).data.asks.map((a) => a.id);
  const adminSees = async () => (await admin.get('/admin')).data.asks.some((a) => a.id === rid);
  assert.deepEqual(await asks(), []);
  assert.equal((await renter.post(`/requests/${rid}/snooze`)).status, 400, 'chưa tới lúc');

  const t0 = Date.now();
  mock.timers.enable({ apis: ['Date'], now: t0 });
  // Tua thời gian rồi đăng nhập lại (phiên chỉ sống 7 ngày).
  const jump = async (d) => {
    mock.timers.setTime(t0 + d * DAY);
    for (const [c, email, password] of [[renter, renter.email, PW], [host, host.email, PW], [admin, DEMO.admin, DEMO.password]]) assert.equal((await c.post('/login', { email, password })).status, 200);
  };
  try {
    await jump(4);
    assert.deepEqual(await asks(), [], 'mới 2 ngày sau lịch xem');
    await jump(6);
    assert.deepEqual(await asks(), [rid]);
    assert.ok(await adminSees());
    assert.equal((await host.get(`/requests/${rid}`)).data.followup, false, 'không hỏi chủ nhà');
    assert.equal((await host.post(`/requests/${rid}/snooze`)).status, 400);
    assert.equal((await renter.post(`/requests/${rid}/snooze`)).status, 200);
    assert.deepEqual(await asks(), []);
    await jump(9.5);
    assert.deepEqual(await asks(), [rid]);
    assert.equal((await renter.post(`/requests/${rid}/snooze`)).status, 200);
    await jump(13);
    assert.equal((await renter.post(`/requests/${rid}/snooze`)).status, 400, 'hết lượt hoãn');
    assert.ok(await adminSees(), 'chủ sàn vẫn thấy');
    assert.equal((await renter.post(`/admin/requests/${rid}/snooze`)).status, 403);
    assert.equal((await admin.post(`/admin/requests/${rid}/snooze`)).status, 200);
    assert.ok(!await adminSees());
    await confirm(renter, rid);
    await jump(20);
    assert.ok(!(await asks()).includes(rid), 'đã báo ký thì thôi hỏi');
  } finally { mock.timers.reset(); }
});

test('nâng cấp cơ sở dữ liệu cũ giữ nguyên dữ liệu', () => {
  const d = mkdtempSync(join(tmpdir(), 'nha-oi-cu-'));
  let db = openDb(d);
  seed(db, d);
  const count = () => ['users', 'listings', 'requests', 'messages', 'commissions'].map((t) => db.prepare(`SELECT count(*) n FROM ${t}`).get().n).join();
  const was = count();
  for (const c of ['cashback_rate', 'followup_at', 'followup_count']) db.exec(`ALTER TABLE requests DROP COLUMN ${c}`);
  db.exec('DROP TABLE cashbacks; DROP TABLE contracts');
  db.close();
  for (let i = 0; i < 2; i++) { // mở hai lần: nâng cấp phải chạy lại được
    db = openDb(d);
    assert.equal(count(), was);
    const rows = db.prepare('SELECT status,cashback_rate c FROM requests').all();
    assert.ok(rows.every((r) => r.c === (['pending', 'accepted'].includes(r.status) ? 20 : 0)));
    db.close();
  }
  rmSync(d, { recursive: true, force: true });
});
