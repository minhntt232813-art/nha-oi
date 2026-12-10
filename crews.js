// Nhóm thuê chung: nhiều khách cùng đi thuê MỘT nhà đang có trên sàn.
// Sàn chỉ tính tiền chia, không giữ tiền của ai.
import { CREW_GENDERS, CREW_SCHEDULES, CREW_REPORTS } from './config.js';
import { maskContacts } from './auth.js';

const MAX_LED = 3, MAX_PENDING = 5;
const NO_CREW = ['o-ghep', 'mat-bang']; // ở ghép thuê theo chỗ; mặt bằng không phải để ở
const up1000 = (n) => Math.ceil(n / 1000) * 1000;
const has = (list, k) => list.some(([x]) => x === k);

export function split(price, deposit, utilities, size, cashback) {
  return { rent: up1000(price / size), utilities: up1000(utilities / size), total: up1000((price + utilities) / size), deposit: up1000(deposit / size), cashback: Math.floor(cashback / size) };
}

export function crewModule({ one, all, run, tx, db, ApiError, bad, need, needAdmin, readJson, text, num, date, card, CARD, offerOf, createRequest }) {
  const get = (id) => one('SELECT * FROM crews WHERE id=?', id);
  const people = (id) => all(`SELECT u.id,u.name,u.phone,(m.user_id=c.leader_id) leader FROM crew_members m JOIN users u ON u.id=m.user_id JOIN crews c ON c.id=m.crew_id
    WHERE m.crew_id=? AND m.status='in' ORDER BY leader DESC, m.joined_at, u.id`, id);
  const isIn = (id, uid) => !!id && !!one("SELECT 1 FROM crew_members WHERE crew_id=? AND user_id=? AND status='in'", id, uid);
  const openRequest = (id) => one("SELECT id,status FROM requests WHERE crew_id=? AND status IN ('pending','accepted')", id) || null;
  // Đã có người báo ký thì danh sách thành viên khoá lại: không ai bị gạt ra để mất phần hoàn.
  const locked = (id) => !!one("SELECT 1 FROM requests WHERE crew_id=? AND (status='signed' OR (status='accepted' AND (renter_confirmed=1 OR owner_confirmed=1)))", id);
  const crewable = (l) => l.status === 'active' && !NO_CREW.includes(l.type) && l.max_people >= 2;
  const now = () => Date.now();

  function view(c, user, { brief = false } = {}) {
    const l = one(`${CARD} WHERE l.id=?`, c.listing_id);
    const ps = people(c.id), me = user ? one('SELECT status FROM crew_members WHERE crew_id=? AND user_id=?', c.id, user.id)?.status ?? null : null;
    const leader = user?.id === c.leader_id, inside = me === 'in' || user?.role === 'admin';
    const base = {
      id: c.id, size: c.size, count: ps.length, left: Math.max(0, c.size - ps.length), moveIn: c.move_in, gender: c.gender, schedule: c.schedule, smoke: !!c.smoke, pets: !!c.pets,
      note: c.note, status: c.status, closeReason: c.close_reason, createdAt: c.created_at, leaderName: ps.find((p) => p.leader)?.name ?? '', mine: me, leader,
      listing: { ...card(l), deposit: l.deposit }, utilities: c.utilities, each: split(l.price, l.deposit, c.utilities, c.size, offerOf(l.price)),
    };
    if (brief) return { ...base, waiting: leader ? one("SELECT count(*) n FROM crew_members WHERE crew_id=? AND status='pending'", c.id).n : 0 };
    const req = inside ? one('SELECT id,status FROM requests WHERE crew_id=? ORDER BY id DESC LIMIT 1', c.id) ?? null : null;
    return {
      ...base,
      // Người ngoài chỉ thấy tên trưởng nhóm. Số điện thoại chỉ thành viên thấy của nhau.
      people: inside ? ps.map((p) => ({ id: p.id, name: p.name, phone: p.phone, leader: !!p.leader, me: p.id === user.id })) : [],
      applications: leader ? all("SELECT u.id,u.name,m.intro,m.created_at createdAt FROM crew_members m JOIN users u ON u.id=m.user_id WHERE m.crew_id=? AND m.status='pending' ORDER BY m.created_at", c.id) : [],
      request: req, locked: locked(c.id), isOwner: !!user && l.owner_id === user.id,
      canJoin: !!user && c.status === 'open' && crewable(l) && ps.length < c.size && (!me || me === 'left') && l.owner_id !== user.id,
      canBook: leader && c.status === 'open' && crewable(l) && ps.length >= c.size && !openRequest(c.id),
      reported: !!user && !!one("SELECT 1 FROM crew_reports WHERE crew_id=? AND reporter_id=? AND status='open'", c.id, user.id),
    };
  }
  function seen(id, user) {
    const c = get(id);
    const inside = c && user && (user.role === 'admin' || !!one('SELECT 1 FROM crew_members WHERE crew_id=? AND user_id=?', id, user.id));
    const open = c && c.status === 'open' && one("SELECT 1 FROM listings WHERE id=? AND status='active'", c.listing_id);
    if (!c || (!inside && !open)) throw new ApiError(404, 'Nhóm này không còn hiển thị.');
    return c;
  }
  function led(id, user) {
    const c = seen(id, need(user));
    if (c.leader_id !== user.id) throw new ApiError(403, 'Chỉ trưởng nhóm làm được việc này.');
    return c;
  }
  const openOnly = (c) => { if (c.status !== 'open') throw bad('Nhóm không còn mở.'); return c; };
  const unlocked = (c) => { if (locked(c.id)) throw bad('Đã có người báo ký hợp đồng nên danh sách thành viên được khoá.'); return c; };
  const userIdOf = (b) => num(b.userId, 'Thành viên', 1, 1e12);

  // Các nhóm còn chỗ của một nhà, cho trang chi tiết.
  const forListing = (lid, user) => all("SELECT * FROM crews WHERE listing_id=? AND status='open' ORDER BY id DESC", lid).map((c) => view(c, user, { brief: true })).filter((c) => c.left > 0);
  const mineOn = (lid, uid) => one("SELECT c.id FROM crews c JOIN crew_members m ON m.crew_id=c.id WHERE c.listing_id=? AND c.status='open' AND m.user_id=? AND m.status IN ('in','pending')", lid, uid)?.id ?? null;

  function routes(on) {
    on('GET', '/crews', ({ url, user }) => {
      const q = url.searchParams, where = ["c.status='open'", "l.status='active'"], args = [];
      if (q.get('city')) { where.push('l.city=?'); args.push(q.get('city')); }
      if (has(CREW_GENDERS, q.get('gender'))) { where.push('c.gender=?'); args.push(q.get('gender')); }
      const max = Number(q.get('max')) || 0;
      return all(`SELECT c.* FROM crews c JOIN listings l ON l.id=c.listing_id WHERE ${where.join(' AND ')} ORDER BY c.id DESC LIMIT 200`, ...args)
        .map((c) => view(c, user, { brief: true })).filter((c) => c.left > 0 && (!max || c.each.total <= max)).slice(0, 60);
    });
    on('GET', '/crews/mine', ({ user }) => all("SELECT c.* FROM crews c JOIN crew_members m ON m.crew_id=c.id WHERE m.user_id=? AND m.status IN ('in','pending') ORDER BY (c.status='open') DESC, c.id DESC", need(user).id).map((c) => view(c, user, { brief: true })));
    on('GET', '/crews/:id', ({ id, user }) => view(seen(id, user), user));

    on('POST', '/crews', async ({ req, user }) => {
      need(user);
      const b = await readJson(req);
      const l = one('SELECT * FROM listings WHERE id=?', num(b.listingId, 'Tin', 1, 1e12));
      if (!l || !crewable(l)) throw bad('Nhà này không lập nhóm thuê chung được.');
      if (l.owner_id === user.id) throw bad('Bạn là chủ nhà này nên không lập nhóm được.');
      const size = num(b.size, 'Số người', 2, l.max_people);
      const move = date(b.moveIn, 'ngày dọn vào', /^\d{4}-\d\d-\d\d$/);
      if (Date.parse(move) < now() - 864e5) throw bad('Ngày dọn vào đã qua.');
      if (!has(CREW_GENDERS, b.gender)) throw bad('Bạn chưa chọn nhóm dành cho ai.');
      if (!has(CREW_SCHEDULES, b.schedule)) throw bad('Bạn chưa chọn giờ giấc.');
      const utilities = b.utilities === '' || b.utilities == null ? 0 : num(b.utilities, 'Tiền điện nước', 0, 5e7);
      const note = maskContacts(text(b.note, 'lời giới thiệu', 10, 500));
      return tx(db, () => {
        if (mineOn(l.id, user.id)) throw new ApiError(409, 'Bạn đang ở trong một nhóm cho nhà này rồi.');
        if (one("SELECT count(*) n FROM crews WHERE leader_id=? AND status='open'", user.id).n >= MAX_LED) throw bad(`Mỗi người mở tối đa ${MAX_LED} nhóm cùng lúc.`);
        const id = Number(run('INSERT INTO crews(listing_id,leader_id,size,move_in,gender,schedule,smoke,pets,utilities,note,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', l.id, user.id, size, move, b.gender, b.schedule, b.smoke ? 1 : 0, b.pets ? 1 : 0, utilities, note, now()).lastInsertRowid);
        run("INSERT INTO crew_members(crew_id,user_id,status,intro,created_at,joined_at) VALUES (?,?,'in','',?,?)", id, user.id, now(), now());
        return { id };
      });
    });

    on('POST', '/crews/:id/join', async ({ req, id, user }) => {
      need(user);
      const intro = maskContacts(text((await readJson(req)).intro, 'lời giới thiệu', 10, 300));
      return tx(db, () => {
        const c = unlocked(openOnly(seen(id, user)));
        const l = one('SELECT * FROM listings WHERE id=?', c.listing_id);
        if (!crewable(l)) throw bad('Nhà này không còn nhận nhóm.');
        if (l.owner_id === user.id) throw bad('Bạn là chủ nhà này nên không vào nhóm được.');
        if (people(id).length >= c.size) throw bad('Nhóm đã đủ người.');
        const old = one('SELECT status FROM crew_members WHERE crew_id=? AND user_id=?', id, user.id)?.status;
        if (old === 'in' || old === 'pending') throw new ApiError(409, 'Bạn đã ở trong nhóm hoặc đang chờ duyệt.');
        if (old === 'rejected' || old === 'removed') throw bad('Trưởng nhóm đã từ chối bạn ở nhóm này.');
        const other = mineOn(c.listing_id, user.id);
        if (other) throw new ApiError(409, 'Bạn đang ở trong một nhóm khác cho nhà này.');
        if (one("SELECT count(*) n FROM crew_members WHERE user_id=? AND status='pending'", user.id).n >= MAX_PENDING) throw bad(`Bạn đang chờ ${MAX_PENDING} nhóm duyệt. Đợi trả lời rồi xin tiếp.`);
        run("INSERT INTO crew_members(crew_id,user_id,status,intro,created_at) VALUES (?,?,'pending',?,?) ON CONFLICT(crew_id,user_id) DO UPDATE SET status='pending', intro=excluded.intro, created_at=excluded.created_at", id, user.id, intro, now());
        return { ok: true };
      });
    });
    on('POST', '/crews/:id/decide', async ({ req, id, user }) => {
      need(user);
      const b = await readJson(req), uid = userIdOf(b);
      return tx(db, () => {
        const c = unlocked(openOnly(led(id, user)));
        if (b.accept === true && people(id).length >= c.size) throw bad('Nhóm đã đủ người.');
        if (b.accept === true && one("SELECT 1 FROM crews c JOIN crew_members m ON m.crew_id=c.id WHERE c.listing_id=? AND c.status='open' AND c.id<>? AND m.user_id=? AND m.status='in'", c.listing_id, id, uid)) throw bad('Người này đã vào nhóm khác cho nhà này.');
        if (!run("UPDATE crew_members SET status=?, joined_at=? WHERE crew_id=? AND user_id=? AND status='pending'", b.accept === true ? 'in' : 'rejected', b.accept === true ? now() : null, id, uid).changes) throw bad('Người này không còn chờ duyệt.');
        return { ok: true };
      });
    });
    on('POST', '/crews/:id/remove', async ({ req, id, user }) => {
      need(user);
      const uid = userIdOf(await readJson(req));
      return tx(db, () => {
        unlocked(led(id, user));
        if (uid === user.id) throw bad('Trưởng nhóm không tự xoá mình. Hãy giải tán nhóm.');
        if (!run("UPDATE crew_members SET status='removed' WHERE crew_id=? AND user_id=? AND status='in'", id, uid).changes) throw bad('Người này không ở trong nhóm.');
        return { ok: true };
      });
    });
    on('POST', '/crews/:id/leave', ({ id, user }) => tx(db, () => {
      const c = unlocked(seen(id, need(user)));
      if (c.leader_id === user.id) throw bad('Trưởng nhóm không rời được. Hãy giải tán nhóm.');
      if (!run("UPDATE crew_members SET status='left' WHERE crew_id=? AND user_id=? AND status IN ('in','pending')", id, user.id).changes) throw bad('Bạn không ở trong nhóm này.');
      return { ok: true };
    }));
    on('POST', '/crews/:id/close', ({ id, user }) => tx(db, () => {
      unlocked(openOnly(led(id, user)));
      if (openRequest(id)) throw bad('Nhóm đang có lịch xem nhà. Hãy huỷ yêu cầu đó trước.');
      run("UPDATE crews SET status='closed', close_reason='Trưởng nhóm đã giải tán nhóm.' WHERE id=?", id);
      return { ok: true };
    }));
    on('POST', '/crews/:id/book', async ({ req, id, user }) => {
      need(user);
      const b = await readJson(req);
      return tx(db, () => {
        const c = unlocked(openOnly(led(id, user)));
        if (people(id).length < c.size) throw bad('Nhóm chưa đủ người.');
        if (openRequest(id)) throw new ApiError(409, 'Nhóm đã có lịch xem nhà.');
        return createRequest(user, { ...b, listingId: c.listing_id }, id);
      });
    });
    on('POST', '/crews/:id/report', async ({ req, id, user }) => {
      need(user);
      const b = await readJson(req);
      if (!has(CREW_REPORTS, b.reason)) throw bad('Hãy chọn lý do báo cáo.');
      const note = text(b.note ?? '', 'mô tả', 0, 500);
      return tx(db, () => {
        seen(id, user);
        if (one("SELECT 1 FROM crew_reports WHERE crew_id=? AND reporter_id=? AND status='open'", id, user.id)) throw new ApiError(409, 'Bạn đã báo cáo nhóm này, sàn đang xem.');
        run('INSERT INTO crew_reports(crew_id,reporter_id,reason,note,created_at) VALUES (?,?,?,?,?)', id, user.id, b.reason, note, now());
        return { ok: true };
      });
    });
    on('POST', '/admin/crew-reports/:id/resolve', async ({ req, id, user }) => {
      needAdmin(user);
      const hide = (await readJson(req)).hide === true;
      return tx(db, () => {
        const r = one("SELECT crew_id FROM crew_reports WHERE id=? AND status='open'", id);
        if (!r) throw bad('Báo cáo này đã được xử lý.');
        if (hide) {
          run("UPDATE crews SET status='hidden', close_reason='Sàn đã ẩn nhóm sau khi nhận báo cáo.' WHERE id=?", r.crew_id);
          run("UPDATE crew_reports SET status='done' WHERE crew_id=?", r.crew_id);
        } else run("UPDATE crew_reports SET status='done' WHERE id=?", id);
        return { ok: true };
      });
    });
  }
  const adminReports = () => all(`SELECT x.id,x.reason,x.note,x.created_at createdAt,x.crew_id crewId,c.status crewStatus,l.title,u.name reporter,u.phone reporterPhone,k.name leader,k.phone leaderPhone
    FROM crew_reports x JOIN crews c ON c.id=x.crew_id JOIN listings l ON l.id=c.listing_id JOIN users u ON u.id=x.reporter_id JOIN users k ON k.id=c.leader_id WHERE x.status='open' ORDER BY x.id`)
    .map((r) => ({ ...r, reason: CREW_REPORTS.find(([k]) => k === r.reason)?.[1] ?? r.reason }));

  return { routes, people, isIn, get, crewable, forListing, mineOn, adminReports };
}
