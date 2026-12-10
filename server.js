import { createServer } from 'node:http';
import { writeFileSync, existsSync, createReadStream, statSync, rmSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { openDb, tx, fold } from './db.js';
import { hashPassword, checkPassword, newToken, hashToken, maskContacts } from './auth.js';
import { BRAND, TYPES, CITIES, AMENITIES, DEFAULT_COMMISSION_RATE, DEFAULT_CASHBACK_RATE, FOLLOWUP_DAYS, FOLLOWUP_SNOOZES, RECHECK_DAYS, REPORT_DAYS, HOST_PATTERN, CANCEL_REASONS, TERMS_REVIEWED, COMMISSION_DUE_DAYS, CREW_GENDERS, CREW_SCHEDULES, CREW_REPORTS, INSPECT_DAYS, INSPECT_BACK, INSPECT_ITEMS, RED_FLAGS, SALE_MIN_DAYS, SALE_DAYS, CONFIRM_DAYS, EXPIRE_DAYS, ELEC_MODES, WATER_MODES } from './config.js';
import { crewModule } from './crews.js';
import { currentTerms, termsGaps } from './terms.js';
import { seed, seedExtras } from './seed.js';
import { estimate } from './public/cost.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC = join(ROOT, 'public');
const PROD = process.env.NODE_ENV === 'production';
const DAY = 864e5;
const WEEK = 7 * DAY;
const PAGE = 20;
const MAX_IMG = 6 * 1024 * 1024;
const MAX_CONTRACT = 5;
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => new ApiError(400, m);
class FileOut { constructor(file) { this.file = file; } }

// ---------- Đọc và kiểm tra dữ liệu gửi lên ----------
function readBody(req, limit) {
  return new Promise((ok, fail) => {
    const parts = [];
    let size = 0;
    req.on('data', (d) => {
      size += d.length;
      if (size > limit) { req.resume(); fail(new ApiError(413, 'Dữ liệu gửi lên quá lớn.')); } else parts.push(d);
    });
    req.on('end', () => ok(Buffer.concat(parts)));
    req.on('error', fail);
  });
}
async function readJson(req) {
  const raw = await readBody(req, 100_000);
  try {
    const v = JSON.parse(raw.toString('utf8') || '{}');
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  } catch { /* rơi xuống lỗi chung bên dưới */ }
  throw bad('Dữ liệu gửi lên không hợp lệ.');
}
function text(v, label, min, max) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) throw bad(min <= 1 ? `Bạn chưa nhập ${label}.` : `${label[0].toUpperCase() + label.slice(1)} cần ít nhất ${min} ký tự.`);
  if (s.length > max) throw bad(`${label[0].toUpperCase() + label.slice(1)} tối đa ${max} ký tự.`);
  return s;
}
function num(v, label, min, max, int = true) {
  const n = Number(v);
  if (v === '' || v == null || !Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) throw bad(`${label} chưa hợp lệ.`);
  return n;
}
function date(v, label, re) {
  if (typeof v !== 'string' || !re.test(v) || Number.isNaN(Date.parse(v))) throw bad(`Bạn chưa chọn ${label}.`);
  return v;
}
function imageKind(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return '.jpg';
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return '.webp';
  return null;
}

export function createApp({ dataDir = join(ROOT, 'data'), withSeed = !PROD } = {}) {
  const db = openDb(dataDir);
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);

  if (!one('SELECT 1 FROM users LIMIT 1')) {
    if (withSeed) seed(db, dataDir);
    else if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
      run("INSERT INTO users(name,email,phone,pass,role,created_at) VALUES ('Quản trị',?,'',?,'admin',?)", process.env.ADMIN_EMAIL, hashPassword(process.env.ADMIN_PASSWORD), Date.now());
    }
  }
  if (withSeed) seedExtras(db);
  // ---------- Điều khoản chủ nhà ----------
  const terms = currentTerms();
  run('INSERT OR IGNORE INTO terms_texts(hash,version,body,report_days,due_days,created_at) VALUES (?,?,?,?,?,?)', terms.hash, terms.version, terms.body, terms.reportDays, terms.dueDays, Date.now());
  const agreedDays = (r, col, fallback) => (r.terms_hash ? one(`SELECT ${col} d FROM terms_texts WHERE hash=?`, r.terms_hash).d : fallback);
  const reportUntil = (r) => r.closed_at + agreedDays(r, 'report_days', REPORT_DAYS) * DAY;
  const acceptedAt = (userId, hash = terms.hash) => one('SELECT accepted_at t FROM terms_accepts WHERE user_id=? AND hash=?', userId, hash)?.t ?? null;
  const needTerms = (user) => { if (!acceptedAt(need(user).id)) throw new ApiError(403, 'Bạn cần đọc và đồng ý Điều khoản chủ nhà trước.'); };
  // Chủ nhà đã đồng ý gì cho yêu cầu này; null nếu nhận lịch từ trước khi có điều khoản.
  function termsOf(r) {
    if (!r.terms_hash) return null;
    return { hash: r.terms_hash, version: one('SELECT version v FROM terms_texts WHERE hash=?', r.terms_hash).v, acceptedAt: acceptedAt(r.owner_id, r.terms_hash) };
  }

  const setting = (key, fallback) => Number(one('SELECT value FROM settings WHERE key=?', key)?.value ?? fallback);
  const saveSetting = (key, v) => run('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, String(v));
  const rate = () => setting('commission_rate', DEFAULT_COMMISSION_RATE);
  const cashbackRate = () => setting('cashback_rate', DEFAULT_CASHBACK_RATE);
  const feeOf = (price, pct) => Math.round(price * pct / 100);
  const cashbackOf = (price, pct, back) => Math.round(feeOf(price, pct) * back / 100);

  // ---------- Phiên đăng nhập ----------
  const cookieOf = (req) => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
  function currentUser(req) {
    const t = cookieOf(req);
    if (!t) return null;
    return one('SELECT u.id,u.name,u.email,u.phone,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?', hashToken(t), Date.now()) || null;
  }
  function login(res, userId) {
    const t = newToken();
    run('DELETE FROM sessions WHERE expires_at<?', Date.now());
    run('INSERT INTO sessions VALUES (?,?,?)', hashToken(t), userId, Date.now() + WEEK);
    res.setHeader('Set-Cookie', `sid=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${WEEK / 1000}${PROD ? '; Secure' : ''}`);
  }
  const need = (u) => { if (!u) throw new ApiError(401, 'Bạn cần đăng nhập để tiếp tục.'); return u; };
  const needAdmin = (u) => { if (need(u).role !== 'admin') throw new ApiError(403, 'Chỉ quản trị viên mới xem được trang này.'); return u; };

  // Giới hạn số lần thử đăng nhập.
  const tries = new Map();
  function throttle(key) {
    const now = Date.now();
    const list = (tries.get(key) || []).filter((t) => now - t < 10 * 60e3);
    if (list.length >= 10) throw new ApiError(429, 'Bạn thử quá nhiều lần. Đợi 10 phút rồi thử lại.');
    list.push(now);
    tries.set(key, list);
    if (tries.size > 5000) tries.clear();
  }

  // ---------- Dạng dữ liệu trả về ----------
  const CARD = `SELECT l.*, u.name owner_name,
      (SELECT file FROM images i WHERE i.listing_id=l.id ORDER BY pos LIMIT 1) cover,
      (SELECT round(avg(rating),1) FROM reviews v WHERE v.listing_id=l.id) rating,
      (SELECT count(*) FROM reviews v WHERE v.listing_id=l.id) review_count
    FROM listings l JOIN users u ON u.id=l.owner_id`;
  const vnDay = (t = Date.now()) => new Date(t + 7 * 36e5).toISOString().slice(0, 10);
  const costsOf = (l) => (l.elec_mode && l.water_mode ? { elecMode: l.elec_mode, elec: l.elec, waterMode: l.water_mode, water: l.water, service: l.service ?? 0, parking: l.parking ?? 0 } : null);
  const monthlyOf = (l) => estimate(l.price, costsOf(l), { people: l.type === 'o-ghep' ? 1 : Math.max(1, l.bedrooms), share: l.type === 'o-ghep' })?.total ?? null;
  const onSale = (l) => l.old_price > l.price && l.old_at >= Date.now() - SALE_DAYS * DAY;
  const seenFrom = () => Date.now() - INSPECT_DAYS * DAY;
  const card = (l) => ({
    id: l.id, title: l.title, type: l.type, city: l.city, district: l.district, price: l.price, oldPrice: onSale(l) ? l.old_price : null,
    monthly: monthlyOf(l), seenOn: l.seen_at >= seenFrom() ? vnDay(l.seen_at) : null,
    confirmedAt: l.confirmed_at, autoHidden: !!l.auto_hidden, needConfirm: l.status === 'active' && l.confirmed_at < Date.now() - CONFIRM_DAYS * DAY, hideAt: l.status === 'active' ? l.confirmed_at + EXPIRE_DAYS * DAY : null,
    area: l.area, bedrooms: l.bedrooms, cover: l.cover && `/uploads/${l.cover}`, rating: l.rating, reviewCount: l.review_count,
    status: l.status, views: l.views, createdAt: l.created_at, rejectReason: l.reject_reason, ownerName: l.owner_name, slots: l.type === 'o-ghep' ? l.slots : null,
  });

  function search(q) {
    const where = ["l.status='active'"], args = [];
    const eq = (key, col) => { if (q.get(key)) { where.push(`l.${col}=?`); args.push(q.get(key)); } };
    eq('type', 'type'); eq('city', 'city'); eq('district', 'district');
    for (const w of fold(q.get('q') || '').split(/\s+/).filter(Boolean).slice(0, 8)) {
      where.push("l.search LIKE ? ESCAPE '\\'");
      args.push(`%${w.replace(/[\\%_]/g, '\\$&')}%`);
    }
    const range = (key, sql) => { const n = Number(q.get(key)); if (q.get(key) && Number.isFinite(n)) { where.push(sql); args.push(n); } };
    range('min', 'l.price>=?'); range('max', 'l.price<=?'); range('area', 'l.area>=?');
    if (q.get('sale')) { where.push('l.old_price>l.price AND l.old_at>=?'); args.push(Date.now() - SALE_DAYS * DAY); }
    if (q.get('seen')) { where.push('l.seen_at>=?'); args.push(seenFrom()); }
    for (const a of q.getAll('amen').filter((x) => AMENITIES.includes(x))) {
      where.push('EXISTS (SELECT 1 FROM json_each(l.amenities) j WHERE j.value=?)');
      args.push(a);
    }
    const order = { new: 'l.created_at DESC', asc: 'l.price ASC', desc: 'l.price DESC', hot: 'l.views DESC' }[q.get('sort')] || 'l.views DESC, l.created_at DESC';
    const page = Math.max(1, Math.trunc(Number(q.get('page'))) || 1);
    const w = where.join(' AND ');
    const total = one(`SELECT count(*) n FROM listings l WHERE ${w}`, ...args).n;
    const items = all(`${CARD} WHERE ${w} ORDER BY ${order}, l.id LIMIT ? OFFSET ?`, ...args, PAGE, (page - 1) * PAGE).map(card);
    return { items, total, page, pages: Math.max(1, Math.ceil(total / PAGE)) };
  }

  // ---------- Xem tận nơi ----------
  const lastVisit = (id) => one('SELECT * FROM inspections WHERE listing_id=? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1', id);
  const visitTime = (v) => Date.parse(`${v.visited_on}T00:00:00+07:00`);
  const snapshotOf = (l) => ({
    type: l.type, address: [l.address, l.district, l.city].join(', '), price: l.price, deposit: l.deposit, area: l.area, costs: costsOf(l),
    amenities: JSON.parse(l.amenities), images: all('SELECT id FROM images WHERE listing_id=? ORDER BY pos', l.id).map((i) => i.id),
  });
  // Những gì đã đổi theo hướng bất lợi cho khách kể từ lần xem. Giảm giá hay bớt ảnh thì không tính.
  function changedSince(l, v) {
    const was = JSON.parse(v.snapshot), now = snapshotOf(l), out = [];
    if (l.relisted_at > v.created_at) out.push('đã có người thuê rồi cho thuê lại');
    if (now.type !== was.type) out.push('loại nhà');
    if (now.address !== was.address) out.push('địa chỉ');
    if (now.area !== was.area) out.push('diện tích');
    if (now.price > was.price) out.push('tăng giá');
    if (now.deposit > was.deposit) out.push('tăng cọc');
    const a = was.costs, b = now.costs;
    if (!a !== !b || (a && (a.elecMode !== b.elecMode || a.waterMode !== b.waterMode || ['elec', 'water', 'service', 'parking'].some((k) => (b[k] ?? 0) > (a[k] ?? 0))))) out.push('điện, nước, phí');
    if (now.amenities.some((x) => !was.amenities.includes(x))) out.push('thêm tiện ích');
    if (now.images.some((x) => !was.images.includes(x))) out.push('ảnh mới');
    return out;
  }
  // seen_at chỉ có khi lần xem gần nhất sạch và tin chưa đổi gì bất lợi. Mọi nơi hiện nhãn đều dựa vào cột này.
  function refreshSeen(id) {
    const l = one('SELECT * FROM listings WHERE id=?', id), v = lastVisit(id);
    const ok = v && v.flags === '[]' && !changedSince(l, v).length;
    run('UPDATE listings SET seen_at=? WHERE id=?', ok ? visitTime(v) : null, id);
  }
  function visitView(l, admin) {
    const v = lastVisit(l.id);
    if (!v || (v.flags !== '[]' && !admin)) return null;
    const got = JSON.parse(v.items), flags = JSON.parse(v.flags);
    const pick = (want) => INSPECT_ITEMS.filter((x) => got.includes(x.key) === want).map((x) => ({ key: x.key, label: x.label }));
    return {
      id: v.id, on: v.visited_on, measured: v.measured, fireOn: v.fire_on, note: maskContacts(v.note), seen: pick(true), missing: pick(false),
      changed: flags.length ? [] : changedSince(l, v), old: visitTime(v) < seenFrom(), flags: RED_FLAGS.filter(([k]) => flags.includes(k)).map(([, label]) => label),
    };
  }
  // Tin quá hạn xác nhận còn trống thì tự ẩn. hidden_at để trống: đây không phải chủ nhà chủ động ẩn.
  function sweep() {
    const cut = Date.now() - EXPIRE_DAYS * DAY;
    if (one("SELECT 1 FROM listings WHERE status='active' AND confirmed_at<? LIMIT 1", cut)) run("UPDATE listings SET status='hidden', hidden_at=NULL, auto_hidden=1 WHERE status='active' AND confirmed_at<?", cut);
  }

  function detail(id, user) {
    const l = one(`${CARD} WHERE l.id=?`, id);
    const mine = user && l && (l.owner_id === user.id || user.role === 'admin');
    if (!l || (!mine && !['active', 'rented'].includes(l.status))) throw new ApiError(404, 'Tin này không còn hiển thị.');
    const host = one(`SELECT u.id,u.name,u.created_at since,
        (SELECT count(*) FROM listings x WHERE x.owner_id=u.id AND x.status='active') listings,
        (SELECT count(*) FROM requests r WHERE r.owner_id=u.id) total,
        (SELECT count(*) FROM requests r WHERE r.owner_id=u.id AND r.status<>'pending') answered,
        (SELECT round(avg(v.rating),1) FROM reviews v JOIN listings x ON x.id=v.listing_id WHERE x.owner_id=u.id) rating
      FROM users u WHERE u.id=?`, l.owner_id);
    const open = user && one("SELECT id,status FROM requests WHERE listing_id=? AND renter_id=? AND status IN ('pending','accepted')", id, user.id);
    return {
      ...card(l), visit: visitView(l, user?.role === 'admin'), costs: costsOf(l), oldDays: onSale(l) ? l.old_days : null, oldAt: onSale(l) ? l.old_at : null,
      deposit: l.deposit, bathrooms: l.bathrooms, maxPeople: l.max_people, amenities: JSON.parse(l.amenities),
      // Địa chỉ chính xác và thông tin liên hệ chỉ mở sau khi chủ nhà nhận lịch xem.
      description: mine ? l.description : maskContacts(l.description), address: mine ? l.address : null,
      images: all('SELECT id,file FROM images WHERE listing_id=? ORDER BY pos', id).map((i) => ({ id: i.id, url: `/uploads/${i.file}` })),
      host, isOwner: !!user && l.owner_id === user.id, openRequest: open || null, cashback: cashbackOf(l.price, rate(), cashbackRate()),
      crews: crews.forListing(id, user), canCrew: crews.crewable(l) && !(user && l.owner_id === user.id), myCrew: user ? crews.mineOn(id, user.id) : null,
      favorite: !!(user && one('SELECT 1 FROM favorites WHERE user_id=? AND listing_id=?', user.id, id)),
      reviews: all('SELECT v.rating,v.body,v.created_at createdAt,u.name FROM reviews v JOIN users u ON u.id=v.user_id WHERE v.listing_id=? ORDER BY v.id DESC', id),
      similar: all(`${CARD} WHERE l.status='active' AND l.id<>? AND (l.type=? OR l.city=?) ORDER BY (l.type=?)+(l.city=?) DESC, l.views DESC LIMIT 5`, id, l.type, l.city, l.type, l.city).map(card),
    };
  }

  const TENANT = "(renter_id=? OR crew_id IN (SELECT crew_id FROM crew_members WHERE user_id=? AND status='in'))";
  // Đã qua lịch xem mà khách chưa báo kết quả.
  const followupDue = (r) => r.status === 'accepted' && !r.renter_confirmed && (r.followup_at ?? Date.parse(r.viewing_at) + FOLLOWUP_DAYS * 864e5) <= Date.now();

  // ---------- Yêu cầu đóng SAU KHI hai bên đã thấy số của nhau ----------
  // Đóng bởi sàn (nhà đã ký với người khác) hoặc bị chủ sàn bác bỏ thì không tính.
  const exposedClosed = (r) => !!r.accepted_at && ['cancelled', 'rejected'].includes(r.status) && ['renter', 'owner'].includes(r.closed_by);
  const newerRequest = (r) => !!one("SELECT 1 FROM requests WHERE listing_id=? AND renter_id=? AND id>? AND status IN ('pending','accepted','signed')", r.listing_id, r.renter_id, r.id);
  const canReport = (r) => exposedClosed(r) && !r.report_blocked && Date.now() <= reportUntil(r) && !newerRequest(r);
  // Hỏi thêm một lần, trừ khi khách đã ký nhà khác qua sàn.
  const isTenant = (r, uid) => r.renter_id === uid || crews.isIn(r.crew_id, uid);
  const recheckDone = (r, uid) => (r.renter_id === uid ? r.recheck_done : one('SELECT recheck_done d FROM crew_members WHERE crew_id=? AND user_id=?', r.crew_id, uid)?.d ?? 1);
  const recheckDue = (r, uid) => canReport(r) && !recheckDone(r, uid) && Date.now() >= r.closed_at + RECHECK_DAYS * DAY
    && !one(`SELECT 1 FROM requests WHERE ${TENANT} AND status='signed' AND updated_at>=?`, uid, uid, r.accepted_at);

  // Dấu hiệu có thể đã ký riêng. Chỉ là gợi ý để chủ sàn gọi hỏi, không tự phạt ai.
  function warnings(r) {
    const out = [];
    if (r.cancel_reason === 'ngoai-san') out.push('Khách báo chủ nhà rủ ký ngoài sàn.');
    const hidden = one("SELECT hidden_at h FROM listings WHERE id=? AND status='hidden'", r.listing_id)?.h;
    if (hidden && hidden >= r.accepted_at && hidden <= r.closed_at + 30 * DAY) out.push('Chủ nhà ẩn tin sau khi nhận khách này.');
    const h = one("SELECT sum(status='signed') signed, sum(status IN ('cancelled','rejected') AND closed_by IN ('renter','owner')) lost FROM requests WHERE owner_id=? AND accepted_at>=?", r.owner_id, Date.now() - 90 * DAY);
    if (!h.signed && h.lost >= HOST_PATTERN) out.push(`Chủ nhà có ${h.lost} khách đã nhận lịch rồi đóng trong 90 ngày, chưa ký ai qua sàn.`);
    return out;
  }

  // Chủ nhà không thấy ảnh hợp đồng và khoản hoàn của khách.
  // Nhóm thuê chung chia đều; phần lẻ về trưởng nhóm (người đứng đầu danh sách).
  function shares(r, total) {
    const p = r.crew_id ? crews.people(r.crew_id) : [];
    if (!p.length) return null;
    const each = Math.floor(total / p.length);
    return p.map((x, i) => ({ id: x.id, name: x.name, phone: x.phone, amount: i ? each : total - each * (p.length - 1) }));
  }
  function cashbackView(r, side, uid) {
    const offer = cashbackOf(r.price, r.rate, r.cashback_rate);
    const c = one('SELECT * FROM cashbacks WHERE request_id=?', r.id);
    if (side === 'owner' || (!offer && !c)) return null;
    const amount = c?.amount ?? offer, parts = shares(r, amount);
    const files = all('SELECT id,uploader_id u FROM contracts WHERE request_id=? ORDER BY id', r.id);
    return {
      mine: parts ? parts.find((x) => x.id === uid)?.amount ?? 0 : amount, parts: parts && (side === 'admin' ? parts : parts.map(({ name, amount: a }) => ({ name, amount: a }))), fileCount: files.length,
      id: c?.id ?? null, amount, status: c?.status ?? null, reason: c?.reason ?? null, paidAt: c?.paid_at ?? null,
      collected: one('SELECT status FROM commissions WHERE request_id=?', r.id)?.status === 'paid',
      // Trong nhóm, ai gửi ảnh nào thì chỉ người đó và chủ sàn xem được ảnh đó.
      files: files.filter((f) => side === 'admin' || (f.u ?? r.renter_id) === uid).map((f) => ({ id: f.id, url: `/api/contracts/${f.id}` })),
    };
  }
  const canClaim = (r) => r.status === 'signed' || (r.status === 'accepted' && !!r.renter_confirmed);
  // Gỡ ảnh hợp đồng khỏi đĩa ngay khi không còn cần tới (ảnh có thông tin cá nhân).
  function purgeContracts(requestId) {
    const files = all('SELECT file FROM contracts WHERE request_id=?', requestId);
    run('DELETE FROM contracts WHERE request_id=?', requestId);
    for (const f of files) {
      try { rmSync(join(dataDir, 'private', f.file), { force: true, maxRetries: 3, retryDelay: 50 }); } catch (e) { console.error('Chưa xoá được ảnh hợp đồng', f.file, e.code); }
    }
  }

  function requestView(r, user) {
    const l = one(`${CARD} WHERE l.id=?`, r.listing_id);
    const side = r.renter_id === user.id ? 'renter' : r.owner_id === user.id ? 'owner' : crews.isIn(r.crew_id, user.id) ? 'member' : 'admin';
    const tenant = side === 'renter' || side === 'member';
    const crew = r.crew_id ? { id: r.crew_id, size: crews.get(r.crew_id).size, people: crews.people(r.crew_id).map((p) => ({ name: p.name, leader: !!p.leader, phone: side === 'owner' ? null : p.phone })) } : null;
    const person = (id) => one('SELECT name,phone FROM users WHERE id=?', id);
    const renter = person(r.renter_id), owner = person(r.owner_id);
    const contact = side === 'admin' || ['accepted', 'signed'].includes(r.status);
    const hide = (u) => ({ name: u.name, phone: contact ? u.phone : null });
    const commission = tenant ? null : one('SELECT amount,status FROM commissions WHERE request_id=?', r.id) || null;
    return {
      id: r.id, status: r.status, side, viewingAt: r.viewing_at, moveIn: r.move_in, note: contact ? r.note : maskContacts(r.note),
      closeReason: r.close_reason, price: r.price, createdAt: r.created_at, updatedAt: r.updated_at,
      renterConfirmed: !!r.renter_confirmed, ownerConfirmed: !!r.owner_confirmed, renter: hide(renter), owner: side === 'member' ? { name: owner.name, phone: null } : hide(owner), crew,
      address: contact ? l.address : null, listing: card(l), commission,
      rate: tenant ? null : r.rate, fee: tenant ? null : feeOf(r.price, r.rate),
      cashback: cashbackView(r, side, user.id), followup: ['renter', 'admin'].includes(side) && followupDue(r), exposed: !!r.accepted_at,
      canReport: tenant && canReport(r), reportUntil: tenant && canReport(r) ? reportUntil(r) : null, recheck: tenant && recheckDue(r, user.id),
      ownerDenied: !!r.owner_denied, denyNote: tenant ? null : r.deny_note, closedAt: r.closed_at, closedBy: r.closed_by, terms: tenant ? null : termsOf(r),
      ...(side === 'admin' && { cancelReason: CANCEL_REASONS.find(([k]) => k === r.cancel_reason)?.[1] ?? null, reportedAt: r.reported_at }), snoozesLeft: Math.max(0, FOLLOWUP_SNOOZES - r.followup_count),
      reviewed: !!one('SELECT 1 FROM reviews WHERE request_id=?', r.id),
      unread: one('SELECT sender_id FROM messages WHERE request_id=? ORDER BY id DESC LIMIT 1', r.id)?.sender_id !== user.id && !!one('SELECT 1 FROM messages WHERE request_id=?', r.id),
    };
  }
  function getRequest(id, user) {
    const r = one('SELECT * FROM requests WHERE id=?', id);
    if (!r || (!isTenant(r, user.id) && r.owner_id !== user.id && user.role !== 'admin')) throw new ApiError(404, 'Không tìm thấy yêu cầu này.');
    return r;
  }

  // Chốt giao dịch: ghi hoa hồng, gỡ tin khỏi chợ, đóng các yêu cầu còn lại. Gọi trong transaction.
  function settle(r) {
    const now = Date.now();
    run("UPDATE requests SET status='signed', renter_confirmed=1, owner_confirmed=1, updated_at=? WHERE id=?", now, r.id);
    // Hạn trả chỉ có khi chủ nhà đã đồng ý điều khoản nêu hạn đó.
    run('INSERT INTO commissions(request_id,owner_id,listing_id,rent,rate,amount,created_at,due_at) VALUES (?,?,?,?,?,?,?,?)', r.id, r.owner_id, r.listing_id, r.price, r.rate, feeOf(r.price, r.rate), now, r.terms_hash ? now + agreedDays(r, 'due_days') * DAY : null);
    if (r.crew_id) run("UPDATE crews SET status='done', close_reason='Nhóm đã ký thuê.' WHERE id=?", r.crew_id);
    const l = one('SELECT type,slots FROM listings WHERE id=?', r.listing_id);
    if (l.type === 'o-ghep' && l.slots > 1) {
      run('UPDATE listings SET slots=slots-1 WHERE id=?', r.listing_id);
      return;
    }
    run("UPDATE listings SET status='rented', slots=CASE WHEN type='o-ghep' THEN 0 ELSE slots END WHERE id=?", r.listing_id);
    run("UPDATE crews SET status='closed', close_reason='Nhà đã có người thuê.' WHERE listing_id=? AND status='open'", r.listing_id);
    run("UPDATE requests SET status='rejected', close_reason='Nhà đã có người thuê.', closed_by='settle', closed_at=?, updated_at=? WHERE listing_id=? AND id<>? AND status IN ('pending','accepted')", now, now, r.listing_id, r.id);
  }

  function listingInput(b, user, currentId) {
    const type = TYPES.find((t) => t.id === b.type);
    if (!type) throw bad('Bạn chưa chọn loại nhà.');
    if (!CITIES[b.city]?.includes(b.district)) throw bad('Bạn chưa chọn khu vực.');
    const price = num(b.price, 'Giá thuê', 100_000, 1e9);
    const pick = (v, list, what) => { if (!list.some(([k]) => k === v)) throw bad(`Bạn chưa chọn ${what}.`); return v; };
    // Mặt bằng kinh doanh được bỏ trống điện nước; nhà để ở thì bắt buộc.
    const bare = type.id === 'mat-bang' && !b.elecMode && !b.waterMode;
    const elecMode = bare ? null : pick(b.elecMode, ELEC_MODES, 'cách tính tiền điện'), waterMode = bare ? null : pick(b.waterMode, WATER_MODES, 'cách tính tiền nước');
    const extra = (v, label) => (bare ? null : num(v === '' || v == null ? 0 : v, label, 0, 1e7));
    const costs = {
      elecMode, elec: elecMode === 'so' ? num(b.elec, 'Giá điện mỗi số', 500, 20_000) : null,
      waterMode, water: waterMode === 'm3' ? num(b.water, 'Giá nước mỗi khối', 1000, 200_000) : waterMode === 'nguoi' ? num(b.water, 'Tiền nước mỗi người', 1000, 2_000_000) : null,
      service: extra(b.service, 'Phí dịch vụ'), parking: extra(b.parking, 'Phí gửi xe'),
    };
    const amen = (Array.isArray(b.amenities) ? b.amenities : []).filter((a) => AMENITIES.includes(a));
    const imgs = [...new Set(Array.isArray(b.images) ? b.images.filter((x) => typeof x === 'string') : [])];
    if (imgs.length < 1) throw bad('Tin cần ít nhất 1 ảnh.');
    if (imgs.length > 10) throw bad('Mỗi tin tối đa 10 ảnh.');
    for (const id of imgs) {
      const im = one('SELECT uploader_id,listing_id FROM images WHERE id=?', id);
      if (!im || im.uploader_id !== user.id || (im.listing_id && im.listing_id !== currentId)) throw bad('Có ảnh không hợp lệ, hãy tải lại ảnh đó.');
    }
    const v = {
      title: maskContacts(text(b.title, 'tiêu đề', 10, 120)), type: type.id, city: b.city, district: b.district,
      address: text(b.address, 'địa chỉ', 3, 160), price, costs, deposit: num(b.deposit ?? 0, 'Tiền cọc', 0, 1e9),
      area: num(b.area, 'Diện tích', 3, 5000, false), bedrooms: num(b.bedrooms ?? 0, 'Số phòng ngủ', 0, 50),
      bathrooms: num(b.bathrooms ?? 1, 'Số phòng vệ sinh', 0, 50), people: num(b.maxPeople ?? 2, 'Số người ở', 1, 100),
      amen: JSON.stringify(amen), description: text(b.description, 'mô tả', 20, 4000), imgs,
    };
    v.slots = type.id === 'o-ghep' ? num(b.slots ?? 1, 'Số chỗ trống', 1, v.people) : 1;
    v.search = fold([v.title, type.label, v.city, v.district, v.address, amen.join(' ')].join(' '));
    return v;
  }
  function attachImages(listingId, imgs) {
    run('UPDATE images SET listing_id=NULL WHERE listing_id=?', listingId);
    imgs.forEach((id, i) => run('UPDATE images SET listing_id=?, pos=? WHERE id=?', listingId, i, id));
  }

  // ---------- Đường dẫn API ----------
  const routes = [];
  const on = (method, path, fn) => routes.push({ method, re: new RegExp(`^/api${path.replace(/:id/g, '(\\d+)')}$`), fn });

  on('GET', '/config', () => ({ brand: BRAND, types: TYPES, cities: CITIES, amenities: AMENITIES, rate: rate(), cashbackRate: cashbackRate(), inspectItems: INSPECT_ITEMS, inspectDays: INSPECT_DAYS, elecModes: ELEC_MODES, waterModes: WATER_MODES, saleMinDays: SALE_MIN_DAYS, confirmDays: CONFIRM_DAYS, expireDays: EXPIRE_DAYS, cancelReasons: CANCEL_REASONS, reportDays: REPORT_DAYS, dueDays: COMMISSION_DUE_DAYS, termsVersion: terms.version, crewGenders: CREW_GENDERS, crewSchedules: CREW_SCHEDULES, crewReports: CREW_REPORTS, demo: withSeed }));
  on('GET', '/terms', ({ url, user }) => {
    const ban = url.searchParams.get('ban');
    const t = one('SELECT hash,version,body FROM terms_texts WHERE hash=?', ban || terms.hash);
    if (!t) throw new ApiError(404, 'Không có bản điều khoản này.');
    return {
      hash: t.hash, version: t.version, sections: JSON.parse(t.body), current: t.hash === terms.hash, gaps: t.hash === terms.hash ? termsGaps(TERMS_REVIEWED) : [],
      acceptedAt: user ? acceptedAt(user.id, t.hash) : null,
      history: user ? all('SELECT a.hash,t.version,a.accepted_at acceptedAt FROM terms_accepts a JOIN terms_texts t ON t.hash=a.hash WHERE a.user_id=? ORDER BY a.accepted_at DESC', user.id) : [],
    };
  });
  on('POST', '/terms/accept', async ({ req, user }) => {
    need(user);
    // Phải đúng bản đang hiện trên màn hình người bấm.
    if ((await readJson(req)).hash !== terms.hash) throw new ApiError(409, 'Điều khoản vừa được cập nhật. Hãy tải lại trang và đọc bản mới.');
    run('INSERT OR IGNORE INTO terms_accepts(user_id,hash,accepted_at) VALUES (?,?,?)', user.id, terms.hash, Date.now());
    return { acceptedAt: acceptedAt(user.id) };
  });
  on('GET', '/me', ({ user }) => {
    if (!user) return { user: null };
    const asks = all("SELECT r.*, l.title FROM requests r JOIN listings l ON l.id=r.listing_id WHERE r.renter_id=? AND r.status='accepted' AND r.renter_confirmed=0", user.id).filter(followupDue).map((r) => ({ id: r.id, title: r.title, after: false }));
    const again = all("SELECT r.*, l.title FROM requests r JOIN listings l ON l.id=r.listing_id WHERE (r.renter_id=? OR r.crew_id IN (SELECT crew_id FROM crew_members WHERE user_id=? AND status='in')) AND r.status IN ('cancelled','rejected') AND r.accepted_at IS NOT NULL", user.id, user.id).filter((r) => recheckDue(r, user.id))
      .map((r) => { const total = cashbackOf(r.price, r.rate, r.cashback_rate); return { id: r.id, title: r.title, after: true, back: shares(r, total)?.find((x) => x.id === user.id)?.amount ?? total }; });
    const n = (sql) => one(sql, user.id).n;
    return {
      user, terms: { hash: terms.hash, version: terms.version, acceptedAt: acceptedAt(user.id) }, asks: [...asks, ...again], counts: {
        favorites: n('SELECT count(*) n FROM favorites WHERE user_id=?'),
        renterOpen: one(`SELECT count(*) n FROM requests WHERE ${TENANT} AND status IN ('pending','accepted')`, user.id, user.id).n,
        crewInbox: n("SELECT count(*) n FROM crew_members m JOIN crews c ON c.id=m.crew_id WHERE c.leader_id=? AND c.status='open' AND m.status='pending'"),
        ownerPending: n("SELECT count(*) n FROM requests WHERE owner_id=? AND status='pending'"),
        ownerConfirm: one("SELECT count(*) n FROM listings WHERE owner_id=? AND status='active' AND confirmed_at<?", user.id, Date.now() - CONFIRM_DAYS * DAY).n,
      },
    };
  });
  on('POST', '/register', async ({ req, res }) => {
    const b = await readJson(req);
    const name = text(b.name, 'họ tên', 2, 60);
    if (maskContacts(name) !== name) throw bad('Họ tên không được chứa số điện thoại, email hoặc link.');
    const email = text(b.email, 'email', 5, 120).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Email chưa đúng định dạng.');
    const phone = text(b.phone, 'số điện thoại', 1, 20).replace(/[\s.-]/g, '');
    if (!/^(0|\+84)\d{9}$/.test(phone)) throw bad('Số điện thoại cần có 10 số, bắt đầu bằng 0.');
    const pw = typeof b.password === 'string' ? b.password : '';
    if (pw.length < 8 || pw.length > 200) throw bad('Mật khẩu cần ít nhất 8 ký tự.');
    throttle(`reg:${req.socket.remoteAddress}`);
    if (one('SELECT 1 FROM users WHERE email=?', email)) throw new ApiError(409, 'Email này đã có tài khoản. Hãy đăng nhập.');
    const id = Number(run('INSERT INTO users(name,email,phone,pass,created_at) VALUES (?,?,?,?,?)', name, email, phone, hashPassword(pw), Date.now()).lastInsertRowid);
    login(res, id);
    return { ok: true };
  });
  on('POST', '/login', async ({ req, res }) => {
    const b = await readJson(req);
    const email = String(b.email || '').trim().toLowerCase();
    const key = `login:${req.socket.remoteAddress}:${email}`;
    throttle(key);
    const u = one('SELECT id,pass FROM users WHERE email=?', email);
    if (!u || !checkPassword(String(b.password || ''), u.pass)) throw new ApiError(401, 'Email hoặc mật khẩu chưa đúng.');
    tries.delete(key);
    login(res, u.id);
    return { ok: true };
  });
  on('POST', '/logout', ({ req, res }) => {
    const t = cookieOf(req);
    if (t) run('DELETE FROM sessions WHERE token_hash=?', hashToken(t));
    res.setHeader('Set-Cookie', 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    return { ok: true };
  });

  on('GET', '/listings', ({ url }) => search(url.searchParams));
  on('GET', '/listings/:id', ({ id, user }) => {
    const d = detail(id, user);
    if (!d.isOwner && d.status === 'active') run('UPDATE listings SET views=views+1 WHERE id=?', id);
    return d;
  });
  on('POST', '/uploads', async ({ req, user }) => {
    need(user);
    if (one('SELECT count(*) n FROM images WHERE uploader_id=? AND listing_id IS NULL AND created_at>?', user.id, Date.now() - 864e5).n >= 60) throw new ApiError(429, 'Bạn đã tải quá nhiều ảnh hôm nay.');
    const buf = await readBody(req, MAX_IMG);
    const ext = imageKind(buf);
    if (!ext) throw bad('Chỉ nhận ảnh JPG, PNG hoặc WebP.');
    const id = randomUUID();
    writeFileSync(join(dataDir, 'uploads', id + ext), buf);
    run('INSERT INTO images(id,uploader_id,file,created_at) VALUES (?,?,?,?)', id, user.id, id + ext, Date.now());
    return { id, url: `/uploads/${id}${ext}` };
  });
  on('POST', '/listings', async ({ req, user }) => {
    needTerms(user);
    const v = listingInput(await readJson(req), user, null);
    return tx(db, () => {
      const c = v.costs;
      const id = Number(run(`INSERT INTO listings(owner_id,title,type,city,district,address,price,deposit,area,bedrooms,bathrooms,max_people,amenities,description,search,slots,elec_mode,elec,water_mode,water,service,parking,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, user.id, v.title, v.type, v.city, v.district, v.address, v.price, v.deposit, v.area, v.bedrooms, v.bathrooms, v.people, v.amen, v.description, v.search, v.slots, c.elecMode, c.elec, c.waterMode, c.water, c.service, c.parking, Date.now()).lastInsertRowid);
      attachImages(id, v.imgs);
      return { id };
    });
  });
  const ownListing = (id, user) => {
    const l = one('SELECT * FROM listings WHERE id=?', id);
    if (!l || l.owner_id !== need(user).id) throw new ApiError(404, 'Không tìm thấy tin của bạn.');
    return l;
  };
  on('PUT', '/listings/:id', async ({ req, id, user }) => {
    ownListing(id, user);
    needTerms(user);
    const v = listingInput(await readJson(req), user, id);
    return tx(db, () => {
      const l = ownListing(id, user), c = v.costs, now = Date.now();
      // Giá cũ chỉ lấy từ giá thật đang có trên sàn, và giá đó phải từng hiện đủ lâu. Nâng giá rồi hạ ngay thì không tính.
      const shownDays = Math.floor((l.shown_ms + (l.shown_from ? now - l.shown_from : 0)) / DAY);
      let sale = [l.old_price, l.old_at, l.old_days];
      if (v.price > l.price || (v.price < l.price && !onSale(l))) sale = [null, null, null];
      if (v.price < l.price && shownDays >= SALE_MIN_DAYS) sale = [l.price, now, shownDays];
      run(`UPDATE listings SET title=?,type=?,city=?,district=?,address=?,price=?,old_price=?,old_at=?,old_days=?,shown_ms=?,deposit=?,area=?,bedrooms=?,bathrooms=?,max_people=?,amenities=?,description=?,search=?,slots=?,elec_mode=?,elec=?,water_mode=?,water=?,service=?,parking=?,auto_hidden=0,status='pending',reject_reason=NULL WHERE id=?`,
        v.title, v.type, v.city, v.district, v.address, v.price, ...sale, v.price === l.price ? l.shown_ms : 0, v.deposit, v.area, v.bedrooms, v.bathrooms, v.people, v.amen, v.description, v.search, v.slots, c.elecMode, c.elec, c.waterMode, c.water, c.service, c.parking, id);
      attachImages(id, v.imgs);
      refreshSeen(id);
      return { id };
    });
  });
  on('POST', '/listings/:id/status', async ({ req, id, user }) => {
    const l = ownListing(id, user);
    const { status } = await readJson(req);
    // Chủ nhà chỉ ẩn/hiện tin đã duyệt, hoặc cho thuê lại sau khi khách cũ trả nhà.
    const ok = { active: ['hidden', 'rented'], hidden: ['active', 'rented'] }[status]?.includes(l.status);
    if (!ok) throw bad('Không đổi được trạng thái tin này.');
    run('UPDATE listings SET status=?, hidden_at=?, auto_hidden=0, slots=max(slots,1) WHERE id=?', status, status === 'hidden' ? Date.now() : null, id);
    return { ok: true };
  });
  // Xác nhận nhà còn trống. Chủ sàn gọi điện hỏi rồi bấm thay cũng được.
  on('POST', '/listings/:id/confirm', ({ id, user }) => {
    if (need(user).role !== 'admin') ownListing(id, user);
    const now = Date.now();
    if (!run("UPDATE listings SET confirmed_at=? WHERE id=? AND status='active'", now, id).changes) throw bad('Tin này không đang hiển thị.');
    return { confirmedAt: now };
  });
  // Đổi số chỗ trống của tin ở ghép, không cần duyệt lại.
  on('POST', '/listings/:id/slots', async ({ req, id, user }) => {
    const l = ownListing(id, user);
    if (l.type !== 'o-ghep' || !['active', 'hidden'].includes(l.status)) throw bad('Tin này không đổi số chỗ được.');
    run('UPDATE listings SET slots=? WHERE id=?', num((await readJson(req)).slots, 'Số chỗ trống', 1, l.max_people), id);
    return { ok: true };
  });

  on('GET', '/favorites', ({ user }) => all(`${CARD} JOIN favorites f ON f.listing_id=l.id WHERE f.user_id=? AND l.status IN ('active','rented') ORDER BY f.created_at DESC`, need(user).id).map(card));
  on('POST', '/favorites/:id', ({ id, user }) => {
    need(user);
    if (!one('SELECT 1 FROM listings WHERE id=?', id)) throw new ApiError(404, 'Không tìm thấy tin.');
    const had = run('DELETE FROM favorites WHERE user_id=? AND listing_id=?', user.id, id).changes;
    if (!had) run('INSERT INTO favorites VALUES (?,?,?)', user.id, id, Date.now());
    return { favorite: !had };
  });

  function createRequest(user, b, crewId = null) {
    const l = one("SELECT * FROM listings WHERE id=? AND status='active'", num(b.listingId, 'Tin', 1, 1e12));
    if (!l) throw bad('Nhà này không còn nhận yêu cầu.');
    if (l.owner_id === user.id) throw bad('Bạn không thể thuê nhà của chính mình.');
    const viewing = date(b.viewingAt, 'lịch xem nhà', /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
    const move = date(b.moveIn, 'ngày dọn vào', /^\d{4}-\d\d-\d\d$/);
    if (Date.parse(viewing) < Date.now() - 36e5) throw bad('Lịch xem nhà đã qua, hãy chọn giờ khác.');
    if (move < viewing.slice(0, 10)) throw bad('Ngày dọn vào phải từ ngày xem nhà trở đi.');
    if (one("SELECT 1 FROM requests WHERE listing_id=? AND renter_id=? AND status IN ('pending','accepted')", l.id, user.id)) throw new ApiError(409, 'Bạn đã gửi yêu cầu cho nhà này rồi.');
    const note = text(b.note ?? '', 'lời nhắn', 0, 500);
    const now = Date.now();
    return { id: Number(run('INSERT INTO requests(listing_id,renter_id,owner_id,viewing_at,move_in,note,price,rate,cashback_rate,crew_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', l.id, user.id, l.owner_id, viewing, move, note, l.price, rate(), cashbackRate(), crewId, now, now).lastInsertRowid) };
  }
  on('POST', '/requests', async ({ req, user }) => createRequest(need(user), await readJson(req)));
  on('GET', '/requests', ({ url, user }) => {
    need(user);
    const rows = url.searchParams.get('as') === 'owner' ? all('SELECT * FROM requests WHERE owner_id=? ORDER BY updated_at DESC', user.id) : all(`SELECT * FROM requests WHERE ${TENANT} ORDER BY updated_at DESC`, user.id, user.id);
    return rows.map((r) => requestView(r, user));
  });
  on('GET', '/requests/:id', ({ id, user }) => {
    const r = getRequest(id, need(user));
    const open = user.role === 'admin' || ['accepted', 'signed'].includes(r.status);
    return {
      ...requestView(r, user),
      messages: all('SELECT m.id,m.body,m.created_at createdAt,m.sender_id,u.name FROM messages m JOIN users u ON u.id=m.sender_id WHERE request_id=? ORDER BY m.id', id)
        .map((m) => ({ id: m.id, name: m.name, createdAt: m.createdAt, mine: m.sender_id === user.id, body: open || m.sender_id === user.id ? m.body : maskContacts(m.body) })),
    };
  });
  on('POST', '/requests/:id/messages', async ({ req, id, user }) => {
    const r = getRequest(id, need(user));
    if (!isTenant(r, user.id) && r.owner_id !== user.id) throw new ApiError(403, 'Bạn không tham gia cuộc trò chuyện này.');
    if (['rejected', 'cancelled'].includes(r.status)) throw bad('Yêu cầu đã đóng, không nhắn tiếp được.');
    run('INSERT INTO messages(request_id,sender_id,body,created_at) VALUES (?,?,?,?)', id, user.id, text((await readJson(req)).body, 'tin nhắn', 1, 1000), Date.now());
    return { ok: true };
  });
  on('POST', '/requests/:id/action', async ({ req, id, user }) => {
    need(user);
    const b = await readJson(req);
    return tx(db, () => {
      const r = getRequest(id, user);
      const owner = r.owner_id === user.id, renter = r.renter_id === user.id, tenant = isTenant(r, user.id), now = Date.now();
      const close = (st, by, why, code = null) => run('UPDATE requests SET status=?, close_reason=?, closed_by=?, closed_at=?, cancel_reason=?, updated_at=? WHERE id=?', st, why, by, now, code, now, id);
      if (b.action === 'accept' && owner && r.status === 'pending') {
        needTerms(user);
        run("UPDATE requests SET status='accepted', accepted_at=?, terms_hash=?, updated_at=? WHERE id=?", now, terms.hash, now, id);
      }
      // Lý do từ chối cũng bị ẩn liên hệ, kẻo thành đường trao số trước khi nhận lịch.
      else if (b.action === 'reject' && owner && ['pending', 'accepted'].includes(r.status) && !r.renter_confirmed) close('rejected', 'owner', maskContacts(text(b.reason || 'Chủ nhà từ chối.', 'lý do', 1, 200)));
      else if (b.action === 'cancel' && renter && ['pending', 'accepted'].includes(r.status) && !r.owner_confirmed && !r.renter_confirmed) {
        if (r.status === 'accepted' && !CANCEL_REASONS.some(([k]) => k === b.reason)) throw bad('Hãy chọn lý do không thuê.');
        close('cancelled', 'renter', 'Khách huỷ yêu cầu.', r.status === 'accepted' ? b.reason : null);
      } else if (b.action === 'deny' && owner && r.status === 'accepted' && r.renter_confirmed && !r.owner_confirmed && !r.owner_denied) {
        run('UPDATE requests SET owner_denied=1, deny_note=?, updated_at=? WHERE id=?', text(b.reason, 'lý do', 1, 200), now, id);
      } else if (b.action === 'confirm' && (owner || tenant) && r.status === 'accepted') {
        // Trong nhóm, một thành viên báo là đủ tính cho bên khách.
        // Cần CẢ HAI bên xác nhận thì hoa hồng mới phát sinh.
        run(`UPDATE requests SET ${owner ? 'owner_confirmed' : 'renter_confirmed'}=1, updated_at=? WHERE id=?`, now, id);
        if (owner ? r.renter_confirmed : r.owner_confirmed) settle(r);
      } else throw bad('Không làm được thao tác này ở trạng thái hiện tại.');
      return requestView(getRequest(id, user), user);
    });
  });
  // ---------- Hỏi lại sau lịch xem ----------
  const snooze = (id, count) => run('UPDATE requests SET followup_at=?, followup_count=followup_count+? WHERE id=?', Date.now() + FOLLOWUP_DAYS * 864e5, count, id);
  on('POST', '/requests/:id/snooze', ({ id, user }) => {
    const r = getRequest(id, need(user));
    if (r.renter_id !== user.id || !followupDue(r)) throw bad('Hiện không cần trả lời câu này.');
    // Không cho hoãn mãi: hết lượt thì câu hỏi ở lại và chủ sàn vẫn thấy.
    if (r.followup_count >= FOLLOWUP_SNOOZES) throw bad('Bạn đã hoãn nhiều lần. Hãy cho biết bạn đã thuê hay không.');
    snooze(id, 1);
    return { ok: true };
  });

  // Khách báo "tôi đã thuê" sau khi yêu cầu đã đóng: mở lại với xác nhận của khách, chờ chủ nhà hoặc chủ sàn.
  on('POST', '/requests/:id/report', ({ id, user }) => tx(db, () => {
    const r = getRequest(id, need(user));
    if (!isTenant(r, user.id)) throw new ApiError(403, 'Chỉ khách thuê mới báo được.');
    if (!canReport(r)) throw bad('Yêu cầu này không báo lại được nữa.');
    const now = Date.now();
    run("UPDATE requests SET status='accepted', renter_confirmed=1, owner_confirmed=0, owner_denied=0, deny_note=NULL, close_reason=NULL, recheck_done=1, reported_at=?, updated_at=? WHERE id=?", now, now, id);
    return requestView(getRequest(id, user), user);
  }));
  on('POST', '/requests/:id/recheck', ({ id, user }) => {
    const r = getRequest(id, need(user));
    if (!isTenant(r, user.id) || !recheckDue(r, user.id)) throw bad('Hiện không cần trả lời câu này.');
    if (r.renter_id === user.id) run('UPDATE requests SET recheck_done=1 WHERE id=?', id);
    else run('UPDATE crew_members SET recheck_done=1 WHERE crew_id=? AND user_id=?', r.crew_id, user.id);
    return { ok: true };
  });

  // ---------- Hoàn tiền cho khách ----------
  function claimable(id, user) {
    const r = getRequest(id, need(user));
    if (!isTenant(r, user.id)) throw new ApiError(403, 'Chỉ khách thuê mới gửi được ảnh hợp đồng.');
    if (!canClaim(r)) throw bad('Bấm “Đã ký hợp đồng” trước rồi mới gửi ảnh hợp đồng.');
    if (!cashbackOf(r.price, r.rate, r.cashback_rate)) throw bad('Yêu cầu này không có hoàn tiền.');
    const c = one('SELECT status FROM cashbacks WHERE request_id=?', id);
    if (c && c.status !== 'rejected') throw bad('Ảnh hợp đồng đã gửi, không sửa được nữa.');
    return r;
  }
  on('POST', '/requests/:id/contract', async ({ req, id, user }) => {
    claimable(id, user);
    const buf = await readBody(req, MAX_IMG);
    const ext = imageKind(buf);
    if (!ext) throw bad('Chỉ nhận ảnh JPG, PNG hoặc WebP.');
    const file = randomUUID() + ext;
    const r = tx(db, () => {
      claimable(id, user);
      if (one('SELECT count(*) n FROM contracts WHERE request_id=?', id).n >= MAX_CONTRACT) throw bad(`Tối đa ${MAX_CONTRACT} ảnh hợp đồng.`);
      return run('INSERT INTO contracts(request_id,uploader_id,file,created_at) VALUES (?,?,?,?)', id, user.id, file, Date.now());
    });
    writeFileSync(join(dataDir, 'private', file), buf);
    const fid = Number(r.lastInsertRowid);
    return { id: fid, url: `/api/contracts/${fid}` };
  });
  on('GET', '/contracts/:id', ({ id, user }) => {
    need(user);
    const f = one('SELECT c.file, coalesce(c.uploader_id, r.renter_id) u FROM contracts c JOIN requests r ON r.id=c.request_id WHERE c.id=?', id);
    if (!f || (f.u !== user.id && user.role !== 'admin')) throw new ApiError(404, 'Không tìm thấy ảnh.');
    return new FileOut(join(dataDir, 'private', f.file));
  });
  on('POST', '/contracts/:id/remove', ({ id, user }) => {
    need(user);
    const f = one('SELECT c.file,c.request_id,coalesce(c.uploader_id, r.renter_id) u FROM contracts c JOIN requests r ON r.id=c.request_id WHERE c.id=?', id);
    if (!f) throw new ApiError(404, 'Không tìm thấy ảnh.');
    claimable(f.request_id, user);
    if (f.u !== user.id) throw new ApiError(404, 'Không tìm thấy ảnh.');
    run('DELETE FROM contracts WHERE id=?', id);
    rmSync(join(dataDir, 'private', f.file), { force: true });
    return { ok: true };
  });
  on('POST', '/requests/:id/cashback', ({ id, user }) => tx(db, () => {
    const r = claimable(id, user);
    if (!one('SELECT 1 FROM contracts WHERE request_id=?', id)) throw bad('Hãy thêm ít nhất 1 ảnh hợp đồng.');
    run(`INSERT INTO cashbacks(request_id,renter_id,amount,created_at) VALUES (?,?,?,?)
      ON CONFLICT(request_id) DO UPDATE SET status='review', reason=NULL, created_at=excluded.created_at`, id, user.id, cashbackOf(r.price, r.rate, r.cashback_rate), Date.now());
    return { ok: true };
  }));

  on('POST', '/requests/:id/review', async ({ req, id, user }) => {
    const r = getRequest(id, need(user));
    if (r.renter_id !== user.id || r.status !== 'signed') throw bad('Chỉ khách đã thuê mới đánh giá được.');
    if (one('SELECT 1 FROM reviews WHERE request_id=?', id)) throw new ApiError(409, 'Bạn đã đánh giá rồi.');
    const b = await readJson(req);
    run('INSERT INTO reviews(request_id,listing_id,user_id,rating,body,created_at) VALUES (?,?,?,?,?,?)', id, r.listing_id, user.id, num(b.rating, 'Số sao', 1, 5), maskContacts(text(b.body, 'đánh giá', 5, 1000)), Date.now());
    return { ok: true };
  });

  on('GET', '/host', ({ user }) => {
    need(user);
    return {
      rate: rate(),
      listings: all(`${CARD} WHERE l.owner_id=? ORDER BY l.id DESC`, user.id).map(card),
      commissions: all(`SELECT c.id,c.rent,c.rate,c.amount,c.status,c.created_at createdAt,c.paid_at paidAt,c.due_at dueAt,l.title FROM commissions c JOIN listings l ON l.id=c.listing_id WHERE c.owner_id=? ORDER BY c.id DESC`, user.id),
    };
  });

  on('GET', '/admin', ({ user }) => {
    needAdmin(user);
    const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
    const n = (sql, ...a) => one(sql, ...a).n ?? 0;
    const passed = all("SELECT * FROM requests WHERE status='accepted' AND renter_confirmed=0 AND owner_confirmed=0 ORDER BY viewing_at").filter(followupDue);
    return {
      rate: rate(), cashbackRate: cashbackRate(), termsGaps: termsGaps(TERMS_REVIEWED),
      stats: {
        backDue: n("SELECT sum(amount) n FROM cashbacks WHERE status='approved'"),
        backPaid: n("SELECT sum(amount) n FROM cashbacks WHERE status='paid'"),
        due: n("SELECT sum(amount) n FROM commissions WHERE status='due'"),
        paid: n("SELECT sum(amount) n FROM commissions WHERE status='paid'"),
        month: n('SELECT sum(amount) n FROM commissions WHERE created_at>=?', month.getTime()),
        deals: n("SELECT count(*) n FROM requests WHERE status='signed'"),
        active: n("SELECT count(*) n FROM listings WHERE status='active'"),
        users: n("SELECT count(*) n FROM users WHERE role='user'"),
      },
      watch: all("SELECT * FROM requests WHERE accepted_at IS NOT NULL AND status IN ('cancelled','rejected') AND closed_by IN ('renter','owner') AND checked_at IS NULL AND closed_at>=? ORDER BY closed_at DESC", Date.now() - REPORT_DAYS * DAY)
        .filter((r) => !newerRequest(r)).map((r) => ({ ...requestView(r, user), warnings: warnings(r) })).filter((r) => r.warnings.length),
      crewReports: crews.adminReports(),
      asks: passed.map((r) => ({ ...requestView(r, user), snoozed: r.followup_count })),
      cashbacks: all("SELECT r.* FROM cashbacks c JOIN requests r ON r.id=c.request_id WHERE c.status IN ('review','approved') ORDER BY c.status DESC, c.created_at").map((r) => requestView(r, user)),
      pending: all(`${CARD} WHERE l.status='pending' ORDER BY l.id`).map((l) => ({ ...card(l), visit: visitView(l, true) })),
      unseen: all(`${CARD} WHERE l.status='active' AND (l.seen_at IS NULL OR l.seen_at<?) ORDER BY l.views DESC, l.id LIMIT 10`, seenFrom()).map((l) => ({ ...card(l), visit: visitView(l, true) })),
      unconfirmed: all(`${CARD} WHERE l.status='active' AND l.confirmed_at<? ORDER BY l.confirmed_at LIMIT 20`, Date.now() - CONFIRM_DAYS * DAY).map((l) => ({ ...card(l), phone: one('SELECT phone FROM users WHERE id=?', l.owner_id).phone })),
      commissions: all(`SELECT c.id,c.request_id requestId,c.rent,c.rate,c.amount,c.status,c.created_at createdAt,c.paid_at paidAt,c.due_at dueAt,l.title,u.name owner,u.phone ownerPhone
        FROM commissions c JOIN listings l ON l.id=c.listing_id JOIN users u ON u.id=c.owner_id ORDER BY c.status, c.id DESC`).map((c) => ({ ...c, terms: termsOf(one('SELECT terms_hash,owner_id FROM requests WHERE id=?', c.requestId)) })),
      oneSided: all("SELECT * FROM requests WHERE status='accepted' AND renter_confirmed<>owner_confirmed ORDER BY updated_at").map((r) => requestView(r, user)),
    };
  });
  on('POST', '/admin/listings/:id/review', async ({ req, id, user }) => {
    needAdmin(user);
    const b = await readJson(req);
    const ok = b.approve === true;
    const reason = ok ? null : text(b.reason, 'lý do từ chối', 1, 200);
    if (!run("UPDATE listings SET status=?, reject_reason=? WHERE id=? AND status='pending'", ok ? 'active' : 'rejected', reason, id).changes) throw bad('Tin này không còn chờ duyệt.');
    return { ok: true };
  });
  on('GET', '/admin/inspect-form', ({ user }) => { needAdmin(user); return { flags: RED_FLAGS, today: vnDay(), from: vnDay(Date.now() - INSPECT_BACK * DAY) }; });
  on('POST', '/admin/listings/:id/inspect', async ({ req, id, user }) => {
    needAdmin(user);
    const b = await readJson(req);
    const keys = (v, list) => (Array.isArray(v) ? list.filter((k) => v.includes(k)) : []);
    const items = keys(b.items, INSPECT_ITEMS.map((x) => x.key)), flags = keys(b.flags, RED_FLAGS.map(([k]) => k));
    const visited = date(b.visitedOn, 'ngày xem', /^\d{4}-\d\d-\d\d$/), today = vnDay();
    if (visited > today) throw bad('Ngày xem không được ở tương lai.');
    if (visited < vnDay(Date.now() - INSPECT_BACK * DAY)) throw bad(`Chỉ ghi được lần xem trong ${INSPECT_BACK} ngày gần đây.`);
    const measured = items.includes('dien-tich') ? num(b.measured, 'Diện tích đo được', 1, 5000, false) : null;
    const fireOn = items.includes('pccc') ? date(b.fireOn, 'ngày trên biên bản phòng cháy', /^\d{4}-\d\d-\d\d$/) : null;
    if (fireOn && fireOn > today) throw bad('Ngày trên biên bản không được ở tương lai.');
    const note = text(b.note ?? '', 'ghi chú', 0, 500);
    if (!flags.length) {
      const miss = INSPECT_ITEMS.filter((x) => x.need && !items.includes(x.key));
      if (miss.length) throw bad(`Chưa đủ để ghi “Đã xem tận nơi”. Còn thiếu: ${miss.map((x) => x.label.toLowerCase()).join('; ')}.`);
    }
    const reason = flags.length ? text(b.reason, 'lý do gỡ tin', 5, 200) : null;
    return tx(db, () => {
      const l = one('SELECT * FROM listings WHERE id=?', id), now = Date.now();
      if (!l || !['pending', 'active', 'hidden'].includes(l.status)) throw bad('Tin này không ghi kết quả xem được.');
      if (!flags.length && l.type !== 'mat-bang' && !costsOf(l)) throw bad('Chủ nhà chưa ghi điện, nước nên chưa đối chiếu được. Nhờ chủ nhà sửa tin trước.');
      run('INSERT INTO inspections(listing_id,admin_id,visited_on,items,flags,measured,fire_on,note,snapshot,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', id, user.id, visited, JSON.stringify(items), JSON.stringify(flags), measured, fireOn, note, JSON.stringify(snapshotOf(l)), now);
      if (flags.length) {
        // Có cờ đỏ: gỡ tin, đóng yêu cầu chưa nhận lịch và nhóm chưa có lịch. Yêu cầu đã nhận lịch thì giữ, khách thấy cảnh báo.
        run("UPDATE listings SET status='rejected', reject_reason=? WHERE id=?", reason, id);
        run("UPDATE requests SET status='rejected', close_reason='Sàn gỡ tin này sau khi tới xem.', closed_by='admin', closed_at=?, updated_at=? WHERE listing_id=? AND status='pending'", now, now, id);
        run("UPDATE crews SET status='closed', close_reason='Sàn gỡ tin này sau khi tới xem.' WHERE listing_id=? AND status='open' AND id NOT IN (SELECT crew_id FROM requests WHERE crew_id IS NOT NULL AND status='accepted')", id);
      }
      refreshSeen(id);
      return { pulled: flags.length > 0 };
    });
  });
  on('POST', '/admin/inspections/:id/revoke', async ({ req, id, user }) => {
    needAdmin(user);
    const reason = text((await readJson(req)).reason, 'lý do', 3, 200);
    return tx(db, () => {
      const v = one('SELECT listing_id l FROM inspections WHERE id=? AND revoked_at IS NULL', id);
      if (!v) throw bad('Kết quả này đã gỡ rồi.');
      // Gỡ cả các lần xem cũ hơn, để nhãn của lần trước không tự hiện lại.
      run('UPDATE inspections SET revoked_at=?, revoke_reason=? WHERE listing_id=? AND id<=? AND revoked_at IS NULL', Date.now(), reason, v.l, id);
      refreshSeen(v.l);
      return { ok: true };
    });
  });
  on('POST', '/admin/commissions/:id/paid', ({ id, user }) => {
    needAdmin(user);
    if (!run("UPDATE commissions SET status='paid', paid_at=? WHERE id=? AND status='due'", Date.now(), id).changes) throw bad('Khoản này đã được thu.');
    return { ok: true };
  });
  on('POST', '/admin/requests/:id/settle', ({ id, user }) => {
    needAdmin(user);
    return tx(db, () => {
      const r = getRequest(id, user);
      if (r.status !== 'accepted' || !(r.renter_confirmed || r.owner_confirmed)) throw bad('Cần ít nhất một bên xác nhận đã ký.');
      settle(r);
      return { ok: true };
    });
  });
  on('POST', '/admin/requests/:id/snooze', ({ id, user }) => {
    needAdmin(user);
    if (!followupDue(getRequest(id, user))) throw bad('Yêu cầu này không còn chờ trả lời.');
    snooze(id, 0);
    return { ok: true };
  });
  on('POST', '/admin/requests/:id/checked', ({ id, user }) => {
    needAdmin(user);
    if (!exposedClosed(getRequest(id, user))) throw bad('Yêu cầu này không nằm trong danh sách cần để ý.');
    run('UPDATE requests SET checked_at=? WHERE id=?', Date.now(), id);
    return { ok: true };
  });
  // Khách báo sai: đóng hẳn, không cho báo lại, huỷ hoàn tiền và xoá ảnh.
  on('POST', '/admin/requests/:id/dismiss', async ({ req, id, user }) => {
    needAdmin(user);
    const reason = text((await readJson(req)).reason, 'lý do bác bỏ', 1, 200);
    tx(db, () => {
      const r = getRequest(id, user), now = Date.now();
      if (r.status !== 'accepted' || !r.renter_confirmed || r.owner_confirmed) throw bad('Chỉ bác bỏ được khi mới mình khách báo đã ký.');
      run("UPDATE requests SET status='rejected', renter_confirmed=0, close_reason=?, closed_by='admin', closed_at=?, report_blocked=1, updated_at=? WHERE id=?", reason, now, now, id);
      run("UPDATE cashbacks SET status='rejected', reason=? WHERE request_id=? AND status IN ('review','approved')", reason, id);
    });
    purgeContracts(id);
    return { ok: true };
  });
  on('POST', '/admin/cashbacks/:id/review', async ({ req, id, user }) => {
    needAdmin(user);
    const b = await readJson(req);
    const ok = b.approve === true;
    const reason = ok ? null : text(b.reason, 'lý do từ chối', 1, 200);
    const c = one("SELECT request_id FROM cashbacks WHERE id=? AND status='review'", id);
    if (!c) throw bad('Khoản này không còn chờ duyệt.');
    run('UPDATE cashbacks SET status=?, reason=? WHERE id=?', ok ? 'approved' : 'rejected', reason, id);
    if (!ok) purgeContracts(c.request_id); // khách chụp lại rồi gửi mới
    return { ok: true };
  });
  on('POST', '/admin/cashbacks/:id/paid', ({ id, user }) => {
    needAdmin(user);
    const c = one("SELECT request_id FROM cashbacks WHERE id=? AND status='approved'", id);
    if (!c) throw bad('Khoản này chưa duyệt hoặc đã hoàn rồi.');
    // Chốt chặn chống ký khống: chưa thu được hoa hồng thì không hoàn.
    if (one('SELECT status FROM commissions WHERE request_id=?', c.request_id)?.status !== 'paid') throw bad('Chưa thu được hoa hồng từ chủ nhà nên chưa hoàn được.');
    run("UPDATE cashbacks SET status='paid', paid_at=? WHERE id=?", Date.now(), id);
    purgeContracts(c.request_id);
    return { ok: true };
  });
  on('POST', '/admin/rate', async ({ req, user }) => {
    needAdmin(user);
    const b = await readJson(req);
    const v = num(b.rate, 'Mức hoa hồng', 0, 100, false);
    const back = b.cashback === undefined ? cashbackRate() : num(b.cashback, 'Mức hoàn tiền', 0, 100, false);
    saveSetting('commission_rate', v);
    saveSetting('cashback_rate', back);
    return { rate: v, cashbackRate: back };
  });

  const crews = crewModule({ one, all, run, tx, db, ApiError, bad, need, needAdmin, readJson, text, num, date, card, CARD, createRequest, offerOf: (price) => cashbackOf(price, rate(), cashbackRate()) });
  crews.routes(on);

  // ---------- HTTP ----------
  function sendFile(req, res, file, cache) {
    const st = existsSync(file) && statSync(file);
    if (!st || !st.isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': cache });
    if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
  }
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'");
    try {
      if (url.pathname.startsWith('/api/')) {
        sweep();
        // Chặn trang web khác gửi lệnh thay người dùng.
        if (req.method !== 'GET' && (req.headers['x-app'] !== '1' || (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host))) throw new ApiError(403, 'Yêu cầu bị chặn.');
        for (const r of routes) {
          const m = r.method === req.method && r.re.exec(url.pathname);
          if (!m) continue;
          const out = await r.fn({ req, res, url, user: currentUser(req), id: m[1] ? Number(m[1]) : undefined });
          if (out instanceof FileOut) return sendFile(req, res, out.file, 'private, no-store');
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify(out));
          return;
        }
        throw new ApiError(404, 'Không có đường dẫn này.');
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
      const safe = normalize(decodeURIComponent(url.pathname)).replace(/\\/g, '/');
      if (safe.includes('..') || safe.includes('\0')) { res.writeHead(400); res.end(); return; }
      if (safe.startsWith('/uploads/')) return sendFile(req, res, join(dataDir, safe), 'public, max-age=31536000, immutable');
      if (extname(safe)) return sendFile(req, res, join(PUBLIC, safe), 'no-cache');
      sendFile(req, res, join(PUBLIC, 'index.html'), 'no-cache');
    } catch (e) {
      const status = e instanceof ApiError ? e.status : e instanceof URIError ? 400 : 500;
      if (status === 500) console.error(e);
      if (res.headersSent) { res.end(); return; }
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: status === 500 ? 'Máy chủ gặp lỗi, hãy thử lại.' : e.message }));
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 3100;
  if (PROD && termsGaps(TERMS_REVIEWED).length) console.warn('CẢNH BÁO: Điều khoản chủ nhà', termsGaps(TERMS_REVIEWED).join(', ') + '. Sửa trong config.js trước khi mở cho người thật.');
  createApp(process.env.DATA_DIR ? { dataDir: process.env.DATA_DIR } : {}).listen(port, () => console.log(`${BRAND.name} đang chạy tại http://localhost:${port}`));
}
