import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { DEMO } from '../seed.js';
import { maskContacts } from '../auth.js';

let server, base, dir;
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
  const call = async (method, path, body, raw) => {
    const res = await fetch(`${base}/api${path}`, { method, headers: { 'x-app': '1', cookie }, body: raw || (body ? JSON.stringify(body) : undefined) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b), put: (p, b) => call('PUT', p, b), upload: (buf) => call('POST', '/uploads', null, buf) };
}
async function as(email) {
  const c = client();
  assert.equal((await c.post('/login', { email, password: DEMO.password })).status, 200);
  return c;
}
let seq = 0;
async function fresh(name) {
  const c = client();
  const r = await c.post('/register', { name, email: `u${++seq}@vidu.test`, phone: `09111111${String(seq).padStart(2, '0')}`, password: 'mat-khau-thu' });
  assert.equal(r.status, 200, r.data.error);
  await c.post('/terms/accept', { hash: (await c.get('/terms')).data.hash });
  return c;
}
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const draft = (images) => ({ title: 'Phòng kiểm thử có ban công', type: 'phong-tro', city: 'Hà Nội', district: 'Cầu Giấy', address: 'Số 12 ngõ 3 Dịch Vọng', price: 5_000_000, deposit: 5_000_000, area: 25, bedrooms: 1, bathrooms: 1, maxPeople: 2, elecMode: 'so', elec: 3500, waterMode: 'nguoi', water: 100_000, amenities: ['Wifi', 'Lạ'], description: 'Phòng sạch, gọi 0912 345 678 hoặc zalo.me/abc để xem nhà.', images });
const soon = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);

async function publish(host, admin) {
  const img = await host.upload(JPG);
  assert.equal(img.status, 200);
  const made = await host.post('/listings', draft([img.data.id]));
  assert.equal(made.status, 200, made.data.error);
  assert.equal((await admin.post(`/admin/listings/${made.data.id}/review`, { approve: true })).status, 200);
  return made.data.id;
}
const book = (c, id) => c.post('/requests', { listingId: id, viewingAt: `${soon(2)}T18:00`, moveIn: soon(5), note: 'Gọi em 0987654321' });

test('trọn luồng: đăng tin, duyệt, đặt lịch, hai bên ký, ghi hoa hồng, thu, đánh giá', async () => {
  const host = await fresh('Chủ A'), renter = await fresh('Khách B'), other = await fresh('Khách C'), admin = await as(DEMO.admin);
  const img = await host.upload(JPG);
  const id = (await host.post('/listings', draft([img.data.id]))).data.id;
  assert.equal((await renter.get(`/listings/${id}`)).status, 404, 'tin chờ duyệt phải bị ẩn với khách');
  await admin.post(`/admin/listings/${id}/review`, { approve: true });

  const l = (await renter.get(`/listings/${id}`)).data;
  assert.equal(l.address, null);
  assert.ok(!/0912|zalo\.me/.test(l.description), l.description);
  assert.deepEqual(l.amenities, ['Wifi']);

  const rid = (await book(renter, id)).data.id, rid2 = (await book(other, id)).data.id;
  assert.equal((await book(renter, id)).status, 409, 'không gửi trùng');
  let view = (await host.get(`/requests/${rid}`)).data;
  assert.equal(view.renter.phone, null);
  assert.ok(!view.note.includes('0987654321'));
  assert.equal((await host.post(`/requests/${rid}/action`, { action: 'confirm' })).status, 400, 'chưa nhận lịch thì chưa ký được');

  await host.post(`/requests/${rid}/action`, { action: 'accept' });
  view = (await renter.get(`/requests/${rid}`)).data;
  assert.match(view.owner.phone, /^09111111/);
  assert.equal(view.address, 'Số 12 ngõ 3 Dịch Vọng');
  assert.equal(view.fee, null, 'khách không cần thấy hoa hồng');

  // Đổi mức hoa hồng giữa chừng không ảnh hưởng yêu cầu đã gửi.
  await admin.post('/admin/rate', { rate: 50 });
  await renter.post(`/requests/${rid}/action`, { action: 'confirm' });
  assert.equal((await host.get('/host')).data.commissions.length, 0, 'mới một bên xác nhận thì chưa phát sinh');
  assert.equal((await host.post(`/requests/${rid}/action`, { action: 'reject', reason: 'x' })).status, 400, 'chủ không huỷ được khi khách đã báo ký');
  const done = await host.post(`/requests/${rid}/action`, { action: 'confirm' });
  assert.equal(done.data.status, 'signed');
  await admin.post('/admin/rate', { rate: 30 });

  const [c] = (await host.get('/host')).data.commissions;
  assert.equal(c.amount, 1_500_000);
  assert.equal(c.status, 'due');
  assert.equal((await other.get(`/requests/${rid2}`)).data.status, 'rejected', 'yêu cầu còn lại tự đóng');
  assert.equal((await renter.get(`/listings/${id}`)).data.status, 'rented');
  assert.equal((await book(other, id)).status, 400);

  assert.equal((await admin.post(`/admin/commissions/${c.id}/paid`)).status, 200);
  assert.equal((await admin.post(`/admin/commissions/${c.id}/paid`)).status, 400, 'không thu hai lần');
  assert.equal((await other.post(`/requests/${rid2}/review`, { rating: 1, body: 'Đánh giá ảo' })).status, 400);
  assert.equal((await renter.post(`/requests/${rid}/review`, { rating: 5, body: 'Nhà đúng như hình' })).status, 200);
  assert.equal((await renter.post(`/requests/${rid}/review`, { rating: 5, body: 'Lần nữa' })).status, 409);
});

test('quản trị chốt thay khi chỉ một bên báo đã ký', async () => {
  const host = await fresh('Chủ D'), renter = await fresh('Khách E'), admin = await as(DEMO.admin);
  const id = await publish(host, admin);
  const rid = (await book(renter, id)).data.id;
  await host.post(`/requests/${rid}/action`, { action: 'accept' });
  assert.equal((await admin.post(`/admin/requests/${rid}/settle`)).status, 400, 'chưa bên nào báo thì không được chốt');
  await renter.post(`/requests/${rid}/action`, { action: 'confirm' });
  assert.ok((await admin.get('/admin')).data.oneSided.some((r) => r.id === rid));
  assert.equal((await host.post(`/admin/requests/${rid}/settle`)).status, 403);
  assert.equal((await admin.post(`/admin/requests/${rid}/settle`)).status, 200);
  assert.equal((await admin.post(`/admin/requests/${rid}/settle`)).status, 400);
  assert.equal((await host.get('/host')).data.commissions[0].amount, 1_500_000);
});

test('quyền truy cập và dữ liệu xấu bị chặn', async () => {
  const anon = client(), host = await fresh('Chủ F'), stranger = await fresh('Người lạ'), admin = await as(DEMO.admin);
  const id = await publish(host, admin);
  assert.equal((await anon.post('/requests', { listingId: id })).status, 401);
  assert.equal((await anon.get('/admin')).status, 401);
  assert.equal((await stranger.get('/admin')).status, 403);
  assert.equal((await stranger.post('/admin/rate', { rate: 0 })).status, 403);
  assert.equal((await stranger.put(`/listings/${id}`, draft([]))).status, 404);
  assert.equal((await book(host, id)).status, 400, 'không tự thuê nhà mình');
  const rid = (await book(await fresh('Khách G'), id)).data.id;
  assert.equal((await stranger.get(`/requests/${rid}`)).status, 404);
  assert.equal((await stranger.post(`/requests/${rid}/action`, { action: 'accept' })).status, 404);
  assert.equal((await stranger.upload(Buffer.from('<svg onload=alert(1)>                '))).status, 400);
  const stolen = (await host.get(`/listings/${id}`)).data.images[0].id;
  assert.equal((await stranger.post('/listings', draft([stolen]))).status, 400, 'không dùng ảnh của người khác');
  assert.equal((await host.post('/listings', { ...draft([stolen]), price: -1 })).status, 400);
  assert.equal((await anon.post('/login', { email: DEMO.admin, password: 'sai' })).status, 401);
  const noHeader = await fetch(`${base}/api/logout`, { method: 'POST' });
  assert.equal(noHeader.status, 403, 'thiếu x-app thì chặn');
  assert.notEqual((await fetch(`${base}/..%2f..%2fserver.js`)).status, 200);
  assert.notEqual((await fetch(`${base}/uploads/..%2fnha-oi.db`)).status, 200, 'không lộ cơ sở dữ liệu');
});

test('tìm không dấu, lọc, và che liên hệ không đụng vào giá tiền', async () => {
  const c = client();
  assert.ok((await c.get('/listings?q=cau%20giay')).data.items.every((l) => l.district === 'Cầu Giấy'));
  assert.ok((await c.get('/listings?q=cau%20giay')).data.total > 0);
  assert.ok((await c.get('/listings?max=3000000&sort=asc')).data.items.every((l) => l.price <= 3e6));
  assert.equal((await c.get('/listings?q=%25')).data.total, 0);
  assert.equal(maskContacts('Giá 5.000.000đ, cọc 10.000.000, điện 3.800đ'), 'Giá 5.000.000đ, cọc 10.000.000, điện 3.800đ');
  for (const s of ['0912345678', '0912.345.678', '+84 912 345 678', 'a.b@gmail.com', 'https://zalo.me/0912']) assert.equal(maskContacts(`gọi ${s} nhé`), 'gọi [đã ẩn liên hệ] nhé', s);
});
