// Điều khoản chủ nhà: bắt buộc đồng ý, lưu bằng chứng, đổi bản thì hỏi lại.
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { DEMO } from '../seed.js';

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
const act = (c, rid, action, reason) => c.post(`/requests/${rid}/action`, { action, reason });
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const draft = (images) => ({ title: 'Phòng kiểm thử điều khoản', type: 'phong-tro', city: 'Hà Nội', district: 'Cầu Giấy', address: 'Số 12 ngõ 3', price: 5_000_000, deposit: 0, area: 25, bedrooms: 1, bathrooms: 1, maxPeople: 2, elecMode: 'so', elec: 3500, waterMode: 'nguoi', water: 100_000, amenities: [], description: 'Phòng sạch sẽ, thoáng mát, vào ở ngay.', images });
const soon = (d) => new Date(Date.now() + d * DAY).toISOString().slice(0, 10);

test('chưa đồng ý thì không đăng tin, không sửa tin, không nhận lịch', async () => {
  const anon = client(), host = await login(DEMO.hosts[0]), renter = await login(DEMO.renter2);
  const t = (await anon.get('/terms')).data;
  assert.ok(t.current && t.sections.length >= 8 && t.hash.length === 64 && t.acceptedAt === null);
  assert.match(JSON.stringify(t.sections), /60 ngày kể từ ngày đóng/);
  assert.equal((await anon.post('/terms/accept', { hash: t.hash })).status, 401);

  const img = (await host.send('/uploads', JPG)).data.id;
  const n = () => db.prepare('SELECT count(*) n FROM listings').get().n;
  const before = n();
  const no = await host.post('/listings', { ...draft([img]), agree: 'on', terms: t.hash });
  assert.equal(no.status, 403);
  assert.match(no.data.error, /đồng ý Điều khoản/);
  assert.equal(n(), before);
  assert.equal((await host.put('/listings/1', draft([img]))).status, 403);

  // Yêu cầu số 3 trong dữ liệu mẫu đang chờ chủ nhà này.
  assert.equal((await act(host, 3, 'accept')).status, 403);
  const row = db.prepare('SELECT status,accepted_at,terms_hash FROM requests WHERE id=3').get();
  assert.deepEqual({ ...row }, { status: 'pending', accepted_at: null, terms_hash: null }, 'không nhận lịch nửa vời');
  assert.equal((await renter.get('/requests/3')).data.owner.phone, null);

  assert.equal((await host.post('/terms/accept', {})).status, 409, 'không gửi mã');
  assert.equal((await host.post('/terms/accept', { hash: 'x'.repeat(64) })).status, 409, 'mã của bản khác');
  assert.equal((await host.get('/me')).data.terms.acceptedAt, null);
  const ok = await host.post('/terms/accept', { hash: t.hash });
  assert.equal(ok.status, 200);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal((await host.post('/terms/accept', { hash: t.hash })).data.acceptedAt, ok.data.acceptedAt, 'bấm lại không đổi thời điểm gốc');

  assert.equal((await host.post('/listings', draft([img]))).status, 200);
  assert.equal((await act(host, 3, 'accept')).status, 200);
  assert.equal((await host.get('/requests/3')).data.terms.hash, t.hash);
  assert.equal((await renter.get('/requests/3')).data.terms, null, 'khách không thấy');
  assert.equal((await renter.get('/me')).data.terms.acceptedAt, null, 'đồng ý của người này không tính cho người khác');
});

test('sổ hoa hồng ghi đúng bằng chứng và hạn trả', async () => {
  const host = await login(DEMO.hosts[0]), renter = await login(DEMO.renter2), admin = await login(DEMO.admin);
  await act(renter, 3, 'confirm');
  await act(host, 3, 'confirm');
  // Yêu cầu số 5: chủ nhà nhận lịch từ trước khi có điều khoản, khách báo một mình.
  const old = (await admin.get('/admin')).data.oneSided.find((r) => r.id === 5);
  assert.equal(old.terms, null);
  await admin.post('/admin/requests/5/settle');
  const book = (await admin.get('/admin')).data;
  const a = book.commissions.find((c) => c.requestId === 3), b = book.commissions.find((c) => c.requestId === 5);
  assert.equal(a.dueAt - a.createdAt, 7 * DAY);
  assert.ok(a.terms.version && a.terms.acceptedAt);
  assert.deepEqual([b.terms, b.dueAt], [null, null], 'chưa đồng ý thì không có hạn trả');
  assert.equal((await host.get('/host')).data.commissions.find((c) => c.id === a.id).dueAt, a.dueAt);
  assert.ok(book.termsGaps.length >= 1, 'còn là bản nháp thì nhắc chủ sàn');
});

test('đổi điều khoản: phải đồng ý lại, yêu cầu cũ theo bản cũ, xem lại được nguyên văn', async () => {
  const host = await login(DEMO.hosts[1]), renter = await login(DEMO.renter);
  const uid = (e) => db.prepare('SELECT id FROM users WHERE email=?').get(e).id;
  const OLD = 'a'.repeat(64), body = JSON.stringify([{ title: 'Bản cũ', items: ['Chỉ 30 ngày.'] }]);
  db.prepare('INSERT INTO terms_texts(hash,version,body,report_days,due_days,created_at) VALUES (?,?,?,?,?,?)').run(OLD, '01/01/2026', body, 30, 10, 1);
  db.prepare('INSERT INTO terms_accepts VALUES (?,?,?)').run(uid(DEMO.hosts[1]), OLD, 1234);

  assert.equal((await host.get('/me')).data.terms.acceptedAt, null, 'đồng ý bản cũ không tính cho bản mới');
  const list = (await renter.get(`/listings?district=${encodeURIComponent('Tây Hồ')}`)).data.items[0].id;
  const book = async (c) => (await c.post('/requests', { listingId: list, viewingAt: `${soon(2)}T18:00`, moveIn: soon(5), note: '' })).data.id;
  const r1 = await book(renter), r2 = await book(await login(DEMO.renter2));
  assert.equal((await act(host, r1, 'accept')).status, 403);
  assert.equal((await host.post('/terms/accept', { hash: OLD })).status, 409, 'không đồng ý ngược về bản cũ');

  const seen = (await host.get(`/terms?ban=${OLD}`)).data;
  assert.deepEqual([seen.current, seen.version, seen.sections[0].items[0], seen.acceptedAt], [false, '01/01/2026', 'Chỉ 30 ngày.', 1234]);
  assert.equal((await host.get('/terms?ban=khong-co')).status, 404);
  assert.deepEqual((await renter.get('/terms')).data.history, [], 'không lộ lịch sử của người khác');

  await host.post('/terms/accept', { hash: (await host.get('/terms')).data.hash });
  assert.equal((await host.get('/terms')).data.history.length, 2);
  await act(host, r1, 'accept');
  await act(host, r2, 'accept');
  db.prepare('UPDATE requests SET terms_hash=? WHERE id=?').run(OLD, r2); // giả lập: nhận lịch dưới bản cũ
  await act(renter, r1, 'cancel', 'khac');
  await act(await login(DEMO.renter2), r2, 'cancel', 'khac');

  const t0 = Date.now();
  mock.timers.enable({ apis: ['Date'], now: t0 });
  try {
    mock.timers.setTime(t0 + 31 * DAY);
    const k1 = await login(DEMO.renter), k2 = await login(DEMO.renter2), adm = await login(DEMO.admin);
    assert.equal((await k1.get(`/requests/${r1}`)).data.canReport, true, 'bản mới: 60 ngày');
    assert.equal((await k2.get(`/requests/${r2}`)).data.canReport, false, 'bản cũ: 30 ngày');
    assert.equal((await k2.post(`/requests/${r2}/report`)).status, 400);
    await k1.post(`/requests/${r1}/report`);
    db.prepare('UPDATE requests SET terms_hash=? WHERE id=?').run(OLD, r1);
    await adm.post(`/admin/requests/${r1}/settle`);
    const c = (await adm.get('/admin')).data.commissions.find((x) => x.requestId === r1);
    assert.equal(c.dueAt - c.createdAt, 10 * DAY, 'hạn trả theo bản đã đồng ý');
    assert.equal(c.terms.version, '01/01/2026');
  } finally { mock.timers.reset(); }
});
