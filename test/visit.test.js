// Xem tận nơi, giảm giá thật, điện nước, và tin tự ẩn khi không xác nhận còn trống.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { DEMO } from '../seed.js';
import { estimate, EST } from '../public/cost.js';
import { INSPECT_ITEMS, INSPECT_DAYS, SALE_MIN_DAYS, SALE_DAYS, CONFIRM_DAYS, EXPIRE_DAYS } from '../config.js';

const DAY = 864e5;
let server, base, dir, db;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nha-oi-'));
  server = createApp({ dataDir: dir, withSeed: true });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}`;
  db = new DatabaseSync(join(dir, 'nha-oi.db'));
});
after(async () => {
  db.close();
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
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b), put: (p, b) => call('PUT', p, b), send: (p, buf) => call('POST', p, null, buf) };
}
const login = async (email) => {
  const c = client();
  assert.equal((await c.post('/login', { email, password: DEMO.password })).status, 200);
  return c;
};
// Đăng ký bị giới hạn 10 lượt mỗi 10 phút, nên cả file dùng chung vài tài khoản.
const people = {};
let seq = 0;
async function who(name) {
  if (people[name]) return people[name];
  const c = client();
  const r = await c.post('/register', { name, email: `v${++seq}@vidu.test`, phone: `09222222${String(seq).padStart(2, '0')}`, password: 'mat-khau-thu' });
  assert.equal(r.status, 200, r.data.error);
  await c.post('/terms/accept', { hash: (await c.get('/terms')).data.hash });
  return (people[name] = c);
}
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const photo = async (c) => (await c.send('/uploads', JPG)).data.id;
const draft = (images, over) => ({ title: 'Phòng kiểm thử xem tận nơi', type: 'phong-tro', city: 'Hà Nội', district: 'Hai Bà Trưng', address: 'Số 5 ngõ 323', price: 4_000_000, deposit: 4_000_000, area: 20, bedrooms: 1, bathrooms: 1, maxPeople: 2, amenities: ['Wifi'], elecMode: 'so', elec: 3500, waterMode: 'nguoi', water: 100_000, service: 50_000, parking: '', description: 'Phòng sạch sẽ, thoáng mát, vào ở ngay.', images, ...over });
const day = (plus = 0) => new Date(Date.now() + 7 * 36e5 + plus * DAY).toISOString().slice(0, 10);
const NEED = INSPECT_ITEMS.filter((x) => x.need).map((x) => x.key);
const clean = (over) => ({ visitedOn: day(), items: NEED, ...over });

async function publish(host, admin, over) {
  const img = await photo(host);
  const made = await host.post('/listings', draft([img], over));
  assert.equal(made.status, 200, made.data.error);
  assert.equal((await admin.post(`/admin/listings/${made.data.id}/review`, { approve: true })).status, 200);
  return { id: made.data.id, img };
}
const edit = async (host, admin, l, over, images = [l.img]) => {
  const r = await host.put(`/listings/${l.id}`, draft(images, over));
  assert.equal(r.status, 200, r.data.error);
  assert.equal((await admin.post(`/admin/listings/${l.id}/review`, { approve: true })).status, 200);
};
const see = async (c, id) => (await c.get(`/listings/${id}`)).data;

test('ghi lần xem: chỉ chủ sàn, đủ mục bắt buộc, ngày thật; tin hiện cả phần chưa kiểm tra', async () => {
  const host = await who('Chủ xem'), guest = await who('Khách xem'), admin = await login(DEMO.admin);
  const l = await publish(host, admin);
  const go = (c, b) => c.post(`/admin/listings/${l.id}/inspect`, b);
  assert.equal((await go(client(), clean())).status, 401);
  assert.equal((await go(guest, clean())).status, 403);
  assert.equal((await go(host, clean())).status, 403, 'chủ nhà không tự ghi cho mình');
  assert.equal((await guest.get('/admin/inspect-form')).status, 403);

  for (const k of NEED) {
    const r = await go(admin, clean({ items: NEED.filter((x) => x !== k) }));
    assert.equal(r.status, 400, k);
    assert.match(r.data.error, /Còn thiếu/);
  }
  assert.equal((await go(admin, clean({ visitedOn: day(1) }))).status, 400, 'ngày tương lai');
  assert.equal((await go(admin, clean({ visitedOn: day(-40) }))).status, 400, 'ghi lùi quá xa');
  assert.equal((await go(admin, clean({ items: [...NEED, 'dien-tich'] }))).status, 400, 'đã đo thì phải ghi số');
  assert.equal((await go(admin, clean({ items: [...NEED, 'pccc'] }))).status, 400, 'thấy biên bản thì phải ghi ngày');
  assert.equal((await go(admin, clean({ items: [...NEED, 'pccc'], fireOn: day(2) }))).status, 400);
  assert.equal((await see(guest, l.id)).seenOn, null, 'ghi hỏng thì không được có nhãn');

  const r = await go(admin, clean({ visitedOn: day(-2), items: [...NEED, 'dien-tich', 'la-hoac'], measured: 18.5, note: 'Ngõ hẹp, gọi 0912345678' }));
  assert.equal(r.status, 200, r.data.error);
  const v = await see(guest, l.id);
  assert.equal(v.seenOn, day(-2));
  assert.equal(v.visit.measured, 18.5);
  assert.deepEqual(v.visit.seen.map((x) => x.key).sort(), [...NEED, 'dien-tich'].sort());
  assert.ok(v.visit.missing.some((x) => x.key === 'pccc') && v.visit.missing.some((x) => x.key === 'loi-thoat'));
  assert.ok(!v.visit.note.includes('0912345678'), 'ghi chú không lộ liên hệ');
  assert.equal(v.address, null, 'xem tận nơi không làm lộ địa chỉ');
  const found = (await guest.get('/listings?seen=1')).data.items;
  assert.ok(found.some((x) => x.id === l.id) && found.every((x) => x.seenOn));
  assert.ok(!(await admin.get('/admin')).data.unseen.some((x) => x.id === l.id));
});

test('nhãn mất khi tin đổi theo hướng bất lợi, còn khi giảm giá; sửa về như cũ thì có lại', async () => {
  const host = await who('Chủ xem'), guest = await who('Khách xem'), admin = await login(DEMO.admin);
  const l = await publish(host, admin);
  await admin.post(`/admin/listings/${l.id}/inspect`, clean());
  const expect = async (over, changed, images) => {
    await edit(host, admin, l, over, images);
    const v = await see(guest, l.id);
    assert.deepEqual(v.visit.changed, changed, JSON.stringify(over));
    assert.equal(v.seenOn, changed.length ? null : day());
    assert.equal((await guest.get('/listings?seen=1')).data.items.some((x) => x.id === l.id), !changed.length);
  };
  await expect({ price: 4_500_000 }, ['tăng giá']);
  await expect({ price: 3_800_000 }, []);
  await expect({}, []);
  await expect({ deposit: 8_000_000 }, ['tăng cọc']);
  await expect({ deposit: 0 }, []);
  await expect({ elec: 4000 }, ['điện, nước, phí']);
  await expect({ elecMode: 'evn' }, ['điện, nước, phí']);
  await expect({ service: 0 }, []);
  await expect({ address: 'Số 7 ngõ 323' }, ['địa chỉ']);
  await expect({ amenities: ['Wifi', 'Ban công'] }, ['thêm tiện ích']);
  await expect({ amenities: [] }, []);
  await expect({}, ['ảnh mới'], [l.img, await photo(host)]);
  await expect({}, []);

  // Quá hạn thì nhãn tự mất, không cần ai bấm.
  const old = day(-INSPECT_DAYS - 1);
  db.prepare('UPDATE inspections SET visited_on=? WHERE listing_id=?').run(old, l.id);
  db.prepare('UPDATE listings SET seen_at=? WHERE id=?').run(Date.parse(`${old}T00:00:00+07:00`), l.id);
  const v = await see(guest, l.id);
  assert.equal(v.seenOn, null);
  assert.equal(v.visit.old, true);
});

test('cho thuê lại thì phải xem lại; gỡ kết quả thì nhãn cũ không tự hiện', async () => {
  const host = await who('Chủ xem'), guest = await who('Khách xem'), admin = await login(DEMO.admin);
  const l = await publish(host, admin);
  await admin.post(`/admin/listings/${l.id}/inspect`, clean());
  db.prepare("UPDATE listings SET status='rented' WHERE id=?").run(l.id);
  // Đi vòng qua "ẩn" rồi mới hiện lại cũng vậy.
  assert.equal((await host.post(`/listings/${l.id}/status`, { status: 'hidden' })).status, 200);
  assert.equal((await host.post(`/listings/${l.id}/status`, { status: 'active' })).status, 200);
  let v = await see(guest, l.id);
  assert.equal(v.seenOn, null);
  assert.deepEqual(v.visit.changed, ['đã có người thuê rồi cho thuê lại']);
  await edit(host, admin, l, {});
  assert.equal((await see(guest, l.id)).seenOn, null, 'sửa tin không làm nhãn cũ sống lại');

  await new Promise((ok) => setTimeout(ok, 5));
  await admin.post(`/admin/listings/${l.id}/inspect`, clean());
  v = await see(guest, l.id);
  assert.equal(v.seenOn, day());
  assert.equal((await host.post(`/admin/inspections/${v.visit.id}/revoke`, { reason: 'thử' })).status, 403);
  assert.equal((await admin.post(`/admin/inspections/${v.visit.id}/revoke`, { reason: '' })).status, 400);
  assert.equal((await admin.post(`/admin/inspections/${v.visit.id}/revoke`, { reason: 'Chủ nhà yêu cầu gỡ' })).status, 200);
  assert.equal((await admin.post(`/admin/inspections/${v.visit.id}/revoke`, { reason: 'lần hai' })).status, 400);
  v = await see(guest, l.id);
  assert.equal(v.seenOn, null);
  assert.equal(v.visit, null);
});

test('cờ đỏ: gỡ tin, đóng yêu cầu chưa nhận lịch, khách đã có lịch được cảnh báo, chủ nhà không thấy cờ', async () => {
  const host = await who('Chủ xem'), a = await who('Khách xem'), b = await who('Khách hai'), admin = await login(DEMO.admin);
  const l = await publish(host, admin);
  await admin.post(`/admin/listings/${l.id}/inspect`, clean());
  const book = (c) => c.post('/requests', { listingId: l.id, viewingAt: `${day(2)}T18:00`, moveIn: day(5) });
  const ra = (await book(a)).data.id, rb = (await book(b)).data.id;
  assert.equal((await host.post(`/requests/${ra}/action`, { action: 'accept' })).status, 200);

  const bad = { visitedOn: day(), items: [], flags: ['tra-truoc', 'khong-co'] };
  assert.equal((await admin.post(`/admin/listings/${l.id}/inspect`, bad)).status, 400, 'gỡ tin phải có lý do');
  const r = await admin.post(`/admin/listings/${l.id}/inspect`, { ...bad, reason: 'Tin chưa khớp lần xem, liên hệ sàn.' });
  assert.equal(r.status, 200, r.data.error);
  assert.equal(r.data.pulled, true);
  assert.equal((await a.get(`/listings/${l.id}`)).status, 404);
  assert.equal((await b.get(`/requests/${rb}`)).data.status, 'rejected');
  const kept = (await a.get(`/requests/${ra}`)).data;
  assert.equal(kept.status, 'accepted');
  assert.equal(kept.listing.status, 'rejected', 'khách dựa vào đây để thấy cảnh báo');
  assert.equal((await book(b)).status, 400);
  assert.ok(!(await admin.get('/admin')).data.watch.some((x) => x.id === rb), 'sàn đóng thì không nghi khách hay chủ ký riêng');

  const mine = await see(host, l.id);
  assert.equal(mine.visit, null, 'chủ nhà không thấy cờ đỏ');
  assert.equal(mine.rejectReason, 'Tin chưa khớp lần xem, liên hệ sàn.');
  assert.ok(!JSON.stringify((await host.get('/host')).data).includes('Đòi trả trước'));
  assert.deepEqual((await see(admin, l.id)).visit.flags, ['Đòi trả trước nhiều tháng']);

  // Chủ nhà sửa rồi gửi lại: chủ sàn thấy cờ cũ ngay ở hàng chờ duyệt. Duyệt lại cũng không có nhãn.
  await host.put(`/listings/${l.id}`, draft([l.img]));
  assert.deepEqual((await admin.get('/admin')).data.pending.find((x) => x.id === l.id).visit.flags, ['Đòi trả trước nhiều tháng']);
  await admin.post(`/admin/listings/${l.id}/review`, { approve: true });
  const v = await see(a, l.id);
  assert.equal(v.seenOn, null);
  assert.equal(v.visit, null);
  await admin.post(`/admin/listings/${l.id}/inspect`, clean());
  assert.equal((await see(a, l.id)).seenOn, day(), 'đi xem lại và sạch thì có nhãn');
});

test('giảm giá chỉ hiện khi giá cũ từng hiện đủ lâu trên sàn', async () => {
  const host = await who('Chủ giá'), guest = await who('Khách xem'), admin = await login(DEMO.admin);
  const l = await publish(host, admin, { oldPrice: 9_000_000 });
  const shown = (days) => db.prepare('UPDATE listings SET shown_from=? WHERE id=?').run(Date.now() - days * DAY, l.id);
  const price = async () => { const v = await see(guest, l.id); return [v.price, v.oldPrice]; };
  const inSale = async () => (await guest.get('/listings?sale=1&sort=new')).data.items.some((x) => x.id === l.id);

  assert.deepEqual(await price(), [4_000_000, null], 'giá gốc tự gõ bị bỏ qua');
  await edit(host, admin, l, { price: 3_500_000, oldPrice: 9_000_000 });
  assert.deepEqual(await price(), [3_500_000, null], 'vừa đăng đã hạ thì không tính');
  await edit(host, admin, l, { price: 8_000_000 });
  await edit(host, admin, l, { price: 3_500_000 });
  assert.deepEqual(await price(), [3_500_000, null], 'nâng rồi hạ ngay thì không tính');
  assert.equal(await inSale(), false);

  await edit(host, admin, l, { price: 4_000_000 });
  shown(SALE_MIN_DAYS - 1);
  await edit(host, admin, l, { price: 3_900_000 });
  assert.deepEqual(await price(), [3_900_000, null], 'chưa đủ ngày');

  // Hai quãng hiện, giữa là lần ẩn: không quãng nào tự nó đủ ngày.
  for (const days of [SALE_MIN_DAYS - 2, 4]) {
    shown(days);
    await host.post(`/listings/${l.id}/status`, { status: 'hidden' });
    await host.post(`/listings/${l.id}/status`, { status: 'active' });
  }
  await edit(host, admin, l, { price: 3_600_000 });
  assert.deepEqual(await price(), [3_600_000, 3_900_000], 'thời gian đã hiện được cộng dồn qua lần ẩn');
  assert.equal(await inSale(), true);
  assert.equal((await see(guest, l.id)).oldDays, SALE_MIN_DAYS + 2);

  // Hạ tiếp ngay sau đó: vẫn so với giá thật đã hiện đủ lâu, không có mốc mới.
  await edit(host, admin, l, { price: 3_500_000 });
  assert.deepEqual(await price(), [3_500_000, 3_900_000]);
  await edit(host, admin, l, { title: 'Phòng kiểm thử đổi tiêu đề', price: 3_500_000 });
  assert.deepEqual(await price(), [3_500_000, 3_900_000], 'sửa chữ không mất mốc giảm giá');
  db.prepare('UPDATE listings SET old_at=? WHERE id=?').run(Date.now() - (SALE_DAYS + 1) * DAY, l.id);
  assert.deepEqual(await price(), [3_500_000, null], 'hết hạn khoe giảm giá');
  assert.equal(await inSale(), false);

  // Thời gian ẩn không được tính là thời gian hiện.
  const k = await publish(host, admin);
  await host.post(`/listings/${k.id}/status`, { status: 'hidden' });
  db.prepare('UPDATE listings SET hidden_at=? WHERE id=?').run(Date.now() - 20 * DAY, k.id);
  await host.post(`/listings/${k.id}/status`, { status: 'active' });
  await edit(host, admin, k, { price: 3_000_000 });
  assert.equal((await see(guest, k.id)).oldPrice, null);
});

test('điện, nước, phí: bắt buộc với nhà ở, tính tổng tháng đúng', async () => {
  const host = await who('Chủ giá'), guest = await who('Khách xem'), admin = await login(DEMO.admin);
  const img = await photo(host);
  const bad = async (over, re) => {
    const r = await host.post('/listings', draft([img], over));
    assert.equal(r.status, 400, JSON.stringify(over));
    assert.match(r.data.error, re);
  };
  await bad({ elecMode: '' }, /tiền điện/);
  await bad({ elecMode: 'lạ' }, /tiền điện/);
  await bad({ waterMode: undefined }, /tiền nước/);
  await bad({ elec: '' }, /Giá điện/);
  await bad({ elec: 35 }, /Giá điện/);
  await bad({ waterMode: 'm3', water: 0 }, /Giá nước/);
  await bad({ service: -1 }, /Phí dịch vụ/);
  await bad({ parking: 'abc' }, /gửi xe/);

  const l = await publish(host, admin, { parking: 120_000 });
  const v = await see(guest, l.id);
  assert.deepEqual(v.costs, { elecMode: 'so', elec: 3500, waterMode: 'nguoi', water: 100_000, service: 50_000, parking: 120_000 });
  assert.equal(v.monthly, 4_000_000 + EST.kwh * 3500 + 100_000 + 50_000 + 120_000);
  assert.equal((await guest.get('/listings?sort=new')).data.items.find((x) => x.id === l.id).monthly, v.monthly);

  const gom = await publish(host, admin, { elecMode: 'gom', elec: 9999, waterMode: 'gom', service: '', parking: '' });
  const g = await see(guest, gom.id);
  assert.equal(g.costs.elec, null, 'đã gồm thì không giữ giá điện thừa');
  assert.equal(g.monthly, 4_000_000);
  const shop = await publish(host, admin, { type: 'mat-bang', elecMode: '', waterMode: '', elec: '', water: '' });
  assert.equal((await see(guest, shop.id)).monthly, null);
  assert.equal((await admin.post(`/admin/listings/${shop.id}/inspect`, clean())).status, 200);

  const c = v.costs;
  assert.equal(estimate(4e6, null), null);
  assert.equal(estimate(4e6, c, { people: 2 }).elec, (EST.kwh + EST.kwhMore) * 3500);
  assert.equal(estimate(4e6, c, { people: 2, kwh: 0, bikes: 0 }).total, 4e6 + 200_000 + 50_000);
  assert.equal(estimate(1.5e6, c, { share: true }).elec, EST.kwhShare * 3500);
  assert.equal(estimate(4e6, { ...c, elecMode: 'evn', waterMode: 'm3', water: 30_000 }, { people: 3, kwh: 10 }).water, 3 * EST.m3 * 30_000);
  assert.equal(estimate(4e6, { ...c, elecMode: 'evn' }, { kwh: 10 }).elec, 10 * EST.evn);

  // Tin có từ trước chưa ghi điện nước thì chưa ghi nhãn được.
  db.prepare('UPDATE listings SET elec_mode=NULL WHERE id=?').run(l.id);
  const r = await admin.post(`/admin/listings/${l.id}/inspect`, clean());
  assert.equal(r.status, 400);
  assert.match(r.data.error, /chưa ghi điện, nước/);
});

test('không xác nhận còn trống thì nhắc rồi tự ẩn; tự ẩn không bị coi là chủ nhà trốn', async () => {
  const host = await who('Chủ giá'), guest = await who('Khách xem'), admin = await login(DEMO.admin);
  const l = await publish(host, admin);
  const age = (d) => db.prepare('UPDATE listings SET confirmed_at=? WHERE id=?').run(Date.now() - d * DAY, l.id);
  const mine = async () => (await host.get('/host')).data.listings.find((x) => x.id === l.id);
  assert.equal((await mine()).needConfirm, false);

  const n = (await host.get('/me')).data.counts.ownerConfirm;
  age(CONFIRM_DAYS + 1);
  assert.equal((await host.get('/me')).data.counts.ownerConfirm, n + 1);
  assert.equal((await mine()).needConfirm, true);
  assert.ok((await admin.get('/admin')).data.unconfirmed.some((x) => x.id === l.id && x.phone));
  assert.equal((await guest.post(`/listings/${l.id}/confirm`)).status, 404, 'người khác không xác nhận hộ');
  assert.equal((await client().post(`/listings/${l.id}/confirm`)).status, 401);
  assert.equal((await host.post(`/listings/${l.id}/confirm`)).status, 200);
  assert.equal((await mine()).needConfirm, false);
  age(CONFIRM_DAYS + 1);
  assert.equal((await admin.post(`/listings/${l.id}/confirm`)).status, 200, 'chủ sàn gọi hỏi rồi bấm thay');

  const rid = (await guest.post('/requests', { listingId: l.id, viewingAt: `${day(2)}T18:00`, moveIn: day(5) })).data.id;
  await host.post(`/requests/${rid}/action`, { action: 'accept' });
  age(EXPIRE_DAYS + 1);
  assert.ok(!(await guest.get('/listings?sort=new')).data.items.some((x) => x.id === l.id));
  assert.equal((await guest.get(`/listings/${l.id}`)).status, 404);
  const m = await mine();
  assert.deepEqual([m.status, m.autoHidden], ['hidden', true]);
  assert.equal((await host.post(`/listings/${l.id}/confirm`)).status, 400, 'đã ẩn thì phải bấm hiện lại');
  await guest.post(`/requests/${rid}/action`, { action: 'cancel', reason: 'gia' });
  assert.ok(!(await admin.get('/admin')).data.watch.some((x) => x.id === rid), 'tự ẩn không phải dấu hiệu ký riêng');

  assert.equal((await host.post(`/listings/${l.id}/status`, { status: 'active' })).status, 200);
  const back = await mine();
  assert.deepEqual([back.status, back.autoHidden, back.needConfirm], ['active', false, false]);
  assert.equal((await guest.get(`/listings/${l.id}`)).status, 200);
});

test('nâng cấp dữ liệu cũ: giá gốc tự gõ thôi hiện, tin đang hiện không bị ẩn ngay', async (t) => {
  const d2 = mkdtempSync(join(tmpdir(), 'nha-oi-cu-'));
  const boot = async () => {
    const s = createApp({ dataDir: d2, withSeed: true });
    await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
    const stop = async () => { if (!s.listening) return; s.closeAllConnections(); await new Promise((ok) => s.close(ok)); };
    return { get: async (p) => (await fetch(`http://127.0.0.1:${s.address().port}/api${p}`)).json(), stop };
  };
  let app = await boot();
  t.after(async () => { await app.stop().catch(() => {}); rmSync(d2, { recursive: true, force: true }); });
  await app.stop();
  // Dựng lại dữ liệu như trước khi có gói này.
  const old = new DatabaseSync(join(d2, 'nha-oi.db'));
  for (const t of ['born', 'on', 'off', 'again']) old.exec(`DROP TRIGGER listings_${t}`);
  for (const c of ['elec_mode', 'elec', 'water_mode', 'water', 'service', 'parking', 'old_at', 'old_days', 'shown_from', 'shown_ms', 'confirmed_at', 'auto_hidden', 'seen_at', 'relisted_at']) old.exec(`ALTER TABLE listings DROP COLUMN ${c}`);
  old.exec('DROP TABLE inspections');
  old.exec("DELETE FROM settings WHERE key='mau_xem_tan_noi'");
  // Tin này không phải tin mẫu còn nguyên: chủ nhà đã sửa và tự gõ giá gốc, tạo từ lâu.
  old.prepare("UPDATE listings SET title='Tin thật của chủ nhà', description='Mô tả riêng của chủ nhà, đủ dài.', old_price=price+1000000, created_at=? WHERE id=2").run(Date.now() - 200 * DAY);
  const live = old.prepare("SELECT count(*) n FROM listings WHERE status='active'").get().n;
  old.close();

  app = await boot();
  const l = await app.get('/listings/2');
  assert.equal(l.oldPrice, null);
  assert.equal(l.costs, null, 'không tự bịa điện nước cho tin thật');
  assert.equal(l.seenOn, null);
  assert.equal((await app.get('/listings')).total, live, 'không tin nào biến mất khi nâng cấp');
  assert.ok((await app.get('/listings?seen=1')).items.length >= 1, 'dữ liệu mẫu có sẵn ví dụ để xem');
  await app.stop();
  app = await boot();
  assert.equal((await app.get('/listings')).total, live, 'mở lại lần nữa vẫn vậy');
});
