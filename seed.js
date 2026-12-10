// Dữ liệu mẫu để bấm thử. KHÔNG chạy khi NODE_ENV=production (xem server.js).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hashPassword } from './auth.js';
import { fold, tx } from './db.js';
import { sceneSet } from './seed-images.js';
import { TYPES, DEFAULT_COMMISSION_RATE, DEFAULT_CASHBACK_RATE } from './config.js';

// Điện, nước, phí mẫu theo loại nhà: [điện, giá, nước, giá, dịch vụ, gửi xe]
const COSTS = {
  'phong-tro': ['so', 3500, 'nguoi', 100_000, 50_000, 100_000], 'chung-cu-mini': ['so', 3800, 'm3', 30_000, 150_000, 120_000],
  'can-ho': ['evn', null, 'm3', 15_000, 600_000, 100_000], 'nha-nguyen-can': ['evn', null, 'm3', 15_000, 0, 0],
  'o-ghep': ['so', 3500, 'nguoi', 80_000, 50_000, 80_000], studio: ['so', 4000, 'nguoi', 100_000, 150_000, 100_000],
  homestay: ['gom', null, 'gom', null, 0, 0], 'mat-bang': [null, null, null, null, null, null],
};

// Tài khoản thử, chỉ tồn tại trong cơ sở dữ liệu trên máy bạn.
export const DEMO = {
  password: 'thu-nha-oi-2026',
  admin: 'admin@nhaoi.test',
  hosts: ['chunha@nhaoi.test', 'chunha2@nhaoi.test', 'chunha3@nhaoi.test'],
  renter: 'khach@nhaoi.test',
  renter2: 'khach2@nhaoi.test',
};

const tr = (x) => Math.round(x * 1e6);
// [chủ, tiêu đề, loại, thành phố, quận, địa chỉ, giá, giá cũ, m2, PN, WC, người, tiện ích]
const ROWS = [
  [0, 'Phòng khép kín có ban công, gần ĐH Quốc Gia, vào ở ngay', 'phong-tro', 'Hà Nội', 'Cầu Giấy', 'Ngõ 165 Xuân Thủy', 3.2, 3.6, 22, 1, 1, 2, 'Điều hoà,Nóng lạnh,Giường,WC khép kín,Ban công,Wifi,Giờ tự do'],
  [1, 'Căn hộ 2 ngủ full nội thất, view hồ, tầng 18', 'can-ho', 'Hà Nội', 'Tây Hồ', 'Đường Võ Chí Công', 14.5, null, 78, 2, 2, 4, 'Điều hoà,Nóng lạnh,Máy giặt,Tủ lạnh,Bếp riêng,Ban công,Thang máy,Chỗ để xe,Bảo vệ 24/7'],
  [2, 'Studio sáng thoáng giữa Quận 1, đi bộ ra phố đi bộ', 'studio', 'TP. Hồ Chí Minh', 'Quận 1', 'Hẻm Nguyễn Trãi', 8.5, 9.5, 34, 1, 1, 2, 'Điều hoà,Máy giặt,Tủ lạnh,Bếp riêng,WC khép kín,Thang máy,Wifi'],
  [0, 'Chung cư mini mới xây, thang máy, khoá vân tay', 'chung-cu-mini', 'Hà Nội', 'Thanh Xuân', 'Ngõ 42 Triều Khúc', 4.6, null, 30, 1, 1, 3, 'Điều hoà,Nóng lạnh,Tủ lạnh,Tủ quần áo,Bếp riêng,WC khép kín,Thang máy,Giờ tự do,Không chung chủ'],
  [2, 'Nhà nguyên căn 3 tầng, hẻm xe hơi, hợp gia đình', 'nha-nguyen-can', 'TP. Hồ Chí Minh', 'Bình Thạnh', 'Hẻm Bạch Đằng', 18, 20, 120, 4, 3, 8, 'Điều hoà,Nóng lạnh,Bếp riêng,Ban công,Chỗ để xe,Nuôi thú cưng,Không chung chủ'],
  [1, 'Giường ở ghép nữ, ký túc xá sạch sẽ, gần Bách Khoa', 'o-ghep', 'Hà Nội', 'Hai Bà Trưng', 'Ngõ Trại Cá', 1.5, null, 40, 1, 2, 6, 'Điều hoà,Nóng lạnh,Máy giặt,Tủ lạnh,Giường,Wifi,Bảo vệ 24/7'],
  [2, 'Phòng gác lửng cao, cửa sổ lớn, gần ĐH Công Nghiệp', 'phong-tro', 'TP. Hồ Chí Minh', 'Gò Vấp', 'Đường Phan Văn Trị', 3.8, null, 25, 1, 1, 3, 'Điều hoà,Giường,Bếp riêng,WC khép kín,Chỗ để xe,Giờ tự do'],
  [1, 'Homestay sân vườn, cách biển 5 phút đi bộ', 'homestay', 'Đà Nẵng', 'Sơn Trà', 'Đường Hà Bổng', 7.2, 8, 45, 1, 1, 2, 'Điều hoà,Nóng lạnh,Tủ lạnh,Bếp riêng,Ban công,Wifi,Nuôi thú cưng'],
  [0, 'Mặt bằng góc hai mặt tiền, hợp quán cà phê', 'mat-bang', 'Hà Nội', 'Đống Đa', 'Phố Chùa Láng', 25, null, 85, 0, 1, 10, 'Điều hoà,Chỗ để xe,Không chung chủ'],
  [2, 'Căn hộ 1 ngủ Quận 7, hồ bơi và phòng gym', 'can-ho', 'TP. Hồ Chí Minh', 'Quận 7', 'Đường Nguyễn Hữu Thọ', 11, 12.5, 52, 1, 1, 2, 'Điều hoà,Nóng lạnh,Máy giặt,Tủ lạnh,Bếp riêng,Ban công,Thang máy,Chỗ để xe,Bảo vệ 24/7'],
  [0, 'Phòng trọ giá rẻ cho sinh viên, điện nước giá dân', 'phong-tro', 'Hà Nội', 'Hà Đông', 'Đường Trần Phú', 2.1, null, 18, 1, 1, 2, 'Nóng lạnh,Giường,WC khép kín,Chỗ để xe,Wifi'],
  [1, 'Studio có bếp tách riêng, cho nuôi mèo', 'studio', 'Đà Nẵng', 'Hải Châu', 'Đường Nguyễn Chí Thanh', 5.5, 6, 32, 1, 1, 2, 'Điều hoà,Nóng lạnh,Máy giặt,Tủ lạnh,Bếp riêng,WC khép kín,Nuôi thú cưng,Giờ tự do'],
  [2, 'Chung cư mini gần sân bay, dọn phòng hằng tuần', 'chung-cu-mini', 'TP. Hồ Chí Minh', 'Tân Bình', 'Đường Bạch Đằng', 6.3, null, 28, 1, 1, 2, 'Điều hoà,Máy giặt,Tủ lạnh,Bếp riêng,WC khép kín,Thang máy,Wifi,Bảo vệ 24/7'],
  [0, 'Nhà 2 tầng trong ngõ yên tĩnh, có sân để xe', 'nha-nguyen-can', 'Hà Nội', 'Hoàng Mai', 'Ngõ 99 Định Công', 9.5, null, 70, 2, 2, 5, 'Điều hoà,Nóng lạnh,Bếp riêng,Ban công,Chỗ để xe,Không chung chủ'],
  [2, 'Ở ghép nam Thủ Đức, gần Làng Đại học', 'o-ghep', 'TP. Hồ Chí Minh', 'Thủ Đức', 'Đường số 8, Linh Trung', 1.3, 1.5, 45, 1, 2, 8, 'Điều hoà,Máy giặt,Giường,Wifi,Chỗ để xe,Giờ tự do'],
  [1, 'Căn hộ biển 2 ngủ, ban công nhìn thẳng ra biển', 'can-ho', 'Đà Nẵng', 'Ngũ Hành Sơn', 'Đường Võ Nguyên Giáp', 13.8, null, 70, 2, 2, 4, 'Điều hoà,Nóng lạnh,Máy giặt,Tủ lạnh,Bếp riêng,Ban công,Thang máy,Bảo vệ 24/7'],
  [0, 'Phòng mới sơn, cửa sổ hướng Nam, gần Mỹ Đình', 'phong-tro', 'Hà Nội', 'Nam Từ Liêm', 'Đường Mễ Trì Thượng', 3.5, null, 24, 1, 1, 2, 'Điều hoà,Nóng lạnh,Giường,Tủ quần áo,WC khép kín,Wifi,Giờ tự do'],
  [2, 'Studio Quận 3 nội thất gỗ, hợp đồng linh hoạt', 'studio', 'TP. Hồ Chí Minh', 'Quận 3', 'Hẻm Võ Văn Tần', 7.9, null, 30, 1, 1, 2, 'Điều hoà,Máy giặt,Tủ lạnh,Bếp riêng,WC khép kín,Ban công,Wifi'],
];

const NOTE = {
  'phong-tro': 'Phòng sạch, khoá cửa riêng, có thể dọn vào trong tuần. Điện nước tính theo đồng hồ riêng.',
  'chung-cu-mini': 'Toà nhà mới, hành lang có camera, giờ giấc tự do. Phí dịch vụ đã gồm rác và thang máy.',
  'can-ho': 'Nội thất đầy đủ như hình, chỉ cần mang quần áo tới. Hợp đồng từ 12 tháng.',
  'nha-nguyen-can': 'Nhà riêng, không chung chủ, ngõ rộng xe máy quay đầu được. Ưu tiên gia đình ở lâu dài.',
  'o-ghep': 'Mỗi người một giường, tủ có khoá riêng. Phòng có nội quy giữ vệ sinh chung.',
  'studio': 'Không gian mở, ánh sáng tự nhiên cả ngày, bếp có máy hút mùi.',
  'homestay': 'Phòng có lối đi riêng ra sân vườn, dọn phòng hai lần mỗi tuần. Nhận thuê theo tháng.',
  'mat-bang': 'Mặt bằng trống suốt, điện ba pha, vỉa hè rộng để được xe khách.',
};

// Phần mẫu thêm sau: điện nước, ngày xác nhận còn trống, hai lần xem tận nơi, hai lần giảm giá.
// Chạy một lần, chỉ đụng vào tin mẫu còn nguyên, nên dữ liệu mẫu đã có từ trước cũng được bổ sung.
export function seedExtras(db) {
  if (db.prepare("SELECT 1 FROM settings WHERE key='mau_xem_tan_noi'").get()) return;
  const now = Date.now(), DAY = 864e5;
  const day = (ago) => new Date(now - ago * DAY + 7 * 36e5).toISOString().slice(0, 10);
  const admin = db.prepare('SELECT id FROM users WHERE email=?').get(DEMO.admin)?.id;
  tx(db, () => {
    db.prepare("INSERT INTO settings(key,value) VALUES ('mau_xem_tan_noi','1')").run();
    ROWS.forEach((row, n) => {
      const l = db.prepare("SELECT * FROM listings WHERE title=? AND description LIKE '%(Tin mẫu để bấm thử%' AND elec_mode IS NULL").get(row[1]);
      if (!l) return;
      db.prepare('UPDATE listings SET elec_mode=?,elec=?,water_mode=?,water=?,service=?,parking=? WHERE id=?').run(...COSTS[l.type], l.id);
      if (l.status !== 'active') return;
      db.prepare('UPDATE listings SET confirmed_at=? WHERE id=?').run(now - (n === 10 ? 9 : n % 5 + 0.4) * DAY, l.id);
      if ([0, 4].includes(n) && l.old_price) db.prepare('UPDATE listings SET old_at=?, old_days=? WHERE id=?').run(now - 5 * DAY, 18, l.id);
      const items = { 0: ['danh-tinh', 'quyen', 'anh', 'gia', 'hoa-don', 'dien-tich', 'thiet-bi', 'loi-thoat', 'thu-hoi'], 5: ['danh-tinh', 'quyen', 'anh', 'gia', 'hang-xom', 'thiet-bi'] }[n];
      if (!items || !admin) return;
      const c = COSTS[l.type];
      const snapshot = { type: l.type, address: [l.address, l.district, l.city].join(', '), price: l.price, deposit: l.deposit, area: l.area, costs: { elecMode: c[0], elec: c[1], waterMode: c[2], water: c[3], service: c[4], parking: c[5] }, amenities: JSON.parse(l.amenities), images: db.prepare('SELECT id FROM images WHERE listing_id=? ORDER BY pos').all(l.id).map((i) => i.id) };
      const on = day(n ? 12 : 3);
      db.prepare('INSERT INTO inspections(listing_id,admin_id,visited_on,items,measured,note,snapshot,created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(l.id, admin, on, JSON.stringify(items), items.includes('dien-tich') ? l.area - 1 : null, '(Kết quả mẫu) Ngõ vào hẹp, xe máy đi vừa.', JSON.stringify(snapshot), now);
      db.prepare('UPDATE listings SET seen_at=? WHERE id=?').run(Date.parse(`${on}T00:00:00+07:00`), l.id);
    });
  });
}

export function seed(db, dataDir) {
  const now = Date.now(), DAY = 864e5;
  tx(db, () => {
    const pass = hashPassword(DEMO.password);
    const addUser = db.prepare('INSERT INTO users(name,email,phone,pass,role,created_at) VALUES (?,?,?,?,?,?)');
    const uid = (n, e, ph, role, ago) => Number(addUser.run(n, e, ph, pass, role, now - ago * DAY).lastInsertRowid);
    uid('Chủ sàn (mẫu)', DEMO.admin, '0900000000', 'admin', 200);
    const hosts = [
      uid('Cô Hạnh (mẫu)', DEMO.hosts[0], '0900000001', 'user', 160),
      uid('Nhà Bình An (mẫu)', DEMO.hosts[1], '0900000002', 'user', 120),
      uid('Anh Tuấn Sài Gòn (mẫu)', DEMO.hosts[2], '0900000003', 'user', 90),
    ];
    const renter = uid('Minh Khách (mẫu)', DEMO.renter, '0900000004', 'user', 40);
    const renter2 = uid('Lan Khách (mẫu)', DEMO.renter2, '0900000005', 'user', 38);
    db.prepare('INSERT INTO settings(key,value) VALUES (?,?)').run('commission_rate', String(DEFAULT_COMMISSION_RATE));

    const addL = db.prepare(`INSERT INTO listings(owner_id,title,type,city,district,address,price,old_price,deposit,area,bedrooms,bathrooms,max_people,amenities,description,search,status,views,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const addI = db.prepare('INSERT INTO images(id,uploader_id,listing_id,file,pos,created_at) VALUES (?,?,?,?,?,?)');
    const ids = ROWS.map((row, n) => {
      const [h, title, type, city, district, address, price, old, area, bed, bath, ppl, am] = row;
      const amen = am.split(',');
      const label = TYPES.find((t) => t.id === type).label;
      const desc = `${title}.\n\n${NOTE[type]}\n\nDiện tích ${area} m², ở tối đa ${ppl} người. Có sẵn: ${amen.join(', ').toLowerCase()}.\n\n(Tin mẫu để bấm thử, không phải nhà thật.)`;
      const at = now - (n * 1.7 + 0.5) * DAY;
      const status = n >= 16 ? 'pending' : 'active';
      const id = Number(addL.run(hosts[h], title, type, city, district, address, tr(price), old ? tr(old) : null, tr(price), area, bed, bath, ppl,
        JSON.stringify(amen), desc, fold([title, label, city, district, address, am].join(' ')), status, status === 'active' ? 30 + (n * 53) % 340 : 0, Math.round(at)).lastInsertRowid);
      sceneSet(type, n).forEach((svg, i) => {
        const img = randomUUID(), file = `${img}.svg`;
        writeFileSync(join(dataDir, 'uploads', file), svg);
        addI.run(img, hosts[h], id, file, i, Math.round(at));
      });
      return id;
    });

    // Vài yêu cầu ở đủ trạng thái để trang quản trị có số liệu xem thử.
    const addR = db.prepare(`INSERT INTO requests(listing_id,renter_id,owner_id,viewing_at,move_in,note,status,renter_confirmed,owner_confirmed,price,rate,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const day = (d) => new Date(now + d * DAY).toISOString().slice(0, 10);
    const req = (i, who, st, rc, oc, ago, note, view = 2) => {
      const [h, , , , , , price] = ROWS[i];
      return Number(addR.run(ids[i], who, hosts[h], `${day(view)}T18:30`, day(view + 7), note, st, rc, oc, tr(price), DEFAULT_COMMISSION_RATE, now - ago * DAY, now - ago * DAY).lastInsertRowid);
    };
    const addC = db.prepare('INSERT INTO commissions(request_id,owner_id,listing_id,rent,rate,amount,status,created_at,paid_at) VALUES (?,?,?,?,?,?,?,?,?)');
    const addV = db.prepare('INSERT INTO reviews(request_id,listing_id,user_id,rating,body,created_at) VALUES (?,?,?,?,?,?)');
    const deal = (i, who, ago, paid, stars, body) => {
      const rid = req(i, who, 'signed', 1, 1, ago, '');
      const rent = tr(ROWS[i][6]);
      addC.run(rid, hosts[ROWS[i][0]], ids[i], rent, DEFAULT_COMMISSION_RATE, Math.round(rent * DEFAULT_COMMISSION_RATE / 100), paid ? 'paid' : 'due', now - ago * DAY, paid ? now - (ago - 3) * DAY : null);
      addV.run(rid, ids[i], who, stars, body, now - (ago - 5) * DAY);
      db.prepare("UPDATE listings SET status='rented' WHERE id=?").run(ids[i]);
    };
    deal(13, renter2, 26, true, 5, '(Đánh giá mẫu) Nhà đúng như hình, ngõ yên tĩnh, cô chủ dễ chịu.');
    deal(6, renter, 12, false, 4, '(Đánh giá mẫu) Phòng thoáng, hơi xa trạm xe buýt một chút.');
    req(0, renter2, 'pending', 0, 0, 0.3, 'Em đi làm về muộn, xin xem phòng sau 18h ạ.');
    const open = req(3, renter, 'accepted', 0, 0, 2, 'Mình ở hai người, có một xe máy.');
    const say = db.prepare('INSERT INTO messages(request_id,sender_id,body,created_at) VALUES (?,?,?,?)');
    say.run(open, renter, 'Chào cô, phòng còn trống không ạ?', now - 2 * DAY);
    say.run(open, hosts[0], 'Còn em nhé, tối mai qua xem được.', now - 1.9 * DAY);
    // Khách báo đã thuê nhưng chủ nhà chưa xác nhận: trường hợp sàn dễ mất hoa hồng nhất.
    req(11, renter2, 'accepted', 1, 0, 6, 'Em nuôi một bé mèo.', -5);
    // Đã qua lịch xem mà khách chưa trả lời: sàn sẽ tự hỏi lại.
    req(9, renter, 'accepted', 0, 0, 7, 'Mình muốn xem cả phòng gym.', -5);
    db.prepare('UPDATE requests SET cashback_rate=?').run(DEFAULT_CASHBACK_RATE);
    db.prepare("UPDATE requests SET accepted_at=updated_at WHERE status IN ('accepted','signed')").run();
    // Hai yêu cầu bị huỷ SAU khi đã trao số: một cái đến lúc hỏi lại, một cái có dấu hiệu ký riêng.
    const closed = (i, who, acc, end, why) => {
      const rid = req(i, who, 'cancelled', 0, 0, acc, '', -(end + 1));
      db.prepare("UPDATE requests SET cashback_rate=?, accepted_at=?, closed_at=?, closed_by='renter', cancel_reason=?, close_reason='Khách huỷ yêu cầu.', updated_at=? WHERE id=?")
        .run(DEFAULT_CASHBACK_RATE, now - acc * DAY, now - end * DAY, why, now - end * DAY, rid);
    };
    closed(10, renter2, 20, 16, 'gia');
    closed(12, renter, 9, 4, 'ngoai-san');
    db.prepare("UPDATE listings SET status='hidden', hidden_at=? WHERE id=?").run(now - 3 * DAY, ids[12]);
    // Nhà số 13 đã thu hoa hồng và đã hoàn tiền xong.
    const done = db.prepare('SELECT r.id, r.renter_id, c.amount FROM requests r JOIN commissions c ON c.request_id=r.id WHERE r.listing_id=?').get(ids[13]);
    db.prepare("INSERT INTO cashbacks(request_id,renter_id,amount,status,created_at,paid_at) VALUES (?,?,?,'paid',?,?)")
      .run(done.id, done.renter_id, Math.round(done.amount * DEFAULT_CASHBACK_RATE / 100), now - 25 * DAY, now - 22 * DAY);
    for (const [i, n] of [[5, 3], [14, 2]]) db.prepare('UPDATE listings SET slots=? WHERE id=?').run(n, ids[i]);
    // Hai nhóm thuê chung mẫu: một nhóm đang có 2/4 người, một nhóm có người xin vào.
    const crew = (i, who, size, util, note, rows) => {
      const id = Number(db.prepare("INSERT INTO crews(listing_id,leader_id,size,move_in,gender,schedule,smoke,pets,utilities,note,created_at) VALUES (?,?,?,?,'any','tu-do',0,1,?,?,?)").run(ids[i], who, size, day(20), util, note, now - 2 * DAY).lastInsertRowid);
      for (const [u, st, intro] of [[who, 'in', ''], ...rows]) db.prepare('INSERT INTO crew_members(crew_id,user_id,status,intro,created_at,joined_at) VALUES (?,?,?,?,?,?)').run(id, u, st, intro, now - DAY, st === 'in' ? now - DAY : null);
    };
    crew(4, renter2, 4, 1_600_000, '(Nhóm mẫu) Hai bạn đi làm, cần thêm hai người ở lâu dài, giữ nhà sạch.', [[renter, 'in', 'Mình đi làm giờ hành chính.']]);
    crew(1, renter, 2, 900_000, '(Nhóm mẫu) Tìm một bạn ở chung căn hộ, thích yên tĩnh.', [[renter2, 'pending', 'Mình làm văn phòng gần đó, không hút thuốc.']]);
    db.prepare('INSERT INTO favorites VALUES (?,?,?)').run(renter, ids[1], now);
    db.prepare('INSERT INTO favorites VALUES (?,?,?)').run(renter, ids[7], now);
  });
}
