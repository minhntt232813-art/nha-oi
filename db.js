import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_CASHBACK_RATE } from './config.js';

export function openDb(dataDir) {
  mkdirSync(join(dataDir, 'uploads'), { recursive: true });
  mkdirSync(join(dataDir, 'private'), { recursive: true }); // ảnh hợp đồng, không bao giờ phát công khai
  const db = new DatabaseSync(join(dataDir, 'nha-oi.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      phone TEXT NOT NULL,
      pass TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS listings (
      id INTEGER PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      type TEXT NOT NULL,
      city TEXT NOT NULL,
      district TEXT NOT NULL,
      address TEXT NOT NULL,
      price INTEGER NOT NULL CHECK (price > 0),
      old_price INTEGER,
      deposit INTEGER NOT NULL DEFAULT 0,
      area REAL NOT NULL,
      bedrooms INTEGER NOT NULL DEFAULT 0,
      bathrooms INTEGER NOT NULL DEFAULT 1,
      max_people INTEGER NOT NULL DEFAULT 2,
      amenities TEXT NOT NULL DEFAULT '[]',
      description TEXT NOT NULL,
      search TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','active','rejected','hidden','rented')),
      reject_reason TEXT,
      views INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS listings_status ON listings(status, city, district);
    CREATE TABLE IF NOT EXISTS images (
      id TEXT PRIMARY KEY,
      uploader_id INTEGER NOT NULL REFERENCES users(id),
      listing_id INTEGER REFERENCES listings(id) ON DELETE CASCADE,
      file TEXT NOT NULL,
      pos INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS images_listing ON images(listing_id, pos);
    CREATE TABLE IF NOT EXISTS favorites (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, listing_id)
    );

    -- Yêu cầu thuê là "đơn hàng" của sàn. Giá và % hoa hồng được chốt lúc gửi.
    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY,
      listing_id INTEGER NOT NULL REFERENCES listings(id),
      renter_id INTEGER NOT NULL REFERENCES users(id),
      owner_id INTEGER NOT NULL REFERENCES users(id),
      viewing_at TEXT NOT NULL,
      move_in TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','accepted','signed','rejected','cancelled')),
      close_reason TEXT,
      renter_confirmed INTEGER NOT NULL DEFAULT 0,
      owner_confirmed INTEGER NOT NULL DEFAULT 0,
      price INTEGER NOT NULL,
      rate REAL NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS requests_renter ON requests(renter_id, status);
    CREATE INDEX IF NOT EXISTS requests_owner ON requests(owner_id, status);
    -- Mỗi khách chỉ có một yêu cầu đang mở cho một nhà.
    CREATE UNIQUE INDEX IF NOT EXISTS requests_open
      ON requests(listing_id, renter_id) WHERE status IN ('pending','accepted');

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY,
      request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id),
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS messages_request ON messages(request_id, id);
    CREATE TABLE IF NOT EXISTS commissions (
      id INTEGER PRIMARY KEY,
      request_id INTEGER NOT NULL UNIQUE REFERENCES requests(id),
      owner_id INTEGER NOT NULL REFERENCES users(id),
      listing_id INTEGER NOT NULL REFERENCES listings(id),
      rent INTEGER NOT NULL,
      rate REAL NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('due','paid')),
      created_at INTEGER NOT NULL,
      paid_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY,
      request_id INTEGER NOT NULL UNIQUE REFERENCES requests(id),
      listing_id INTEGER NOT NULL REFERENCES listings(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

    -- Hoàn tiền cho khách báo đã ký. Ảnh hợp đồng nằm ở data/private và bị xoá khi xong.
    CREATE TABLE IF NOT EXISTS cashbacks (
      id INTEGER PRIMARY KEY,
      request_id INTEGER NOT NULL UNIQUE REFERENCES requests(id),
      renter_id INTEGER NOT NULL REFERENCES users(id),
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('review','approved','rejected','paid')),
      reason TEXT,
      created_at INTEGER NOT NULL,
      paid_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS contracts (
      id INTEGER PRIMARY KEY,
      request_id INTEGER NOT NULL REFERENCES requests(id),
      file TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS contracts_request ON contracts(request_id);
    -- Nhóm thuê chung: nhiều khách cùng thuê một nhà.
    CREATE TABLE IF NOT EXISTS crews (
      id INTEGER PRIMARY KEY,
      listing_id INTEGER NOT NULL REFERENCES listings(id),
      leader_id INTEGER NOT NULL REFERENCES users(id),
      size INTEGER NOT NULL CHECK (size >= 2),
      move_in TEXT NOT NULL,
      gender TEXT NOT NULL,
      schedule TEXT NOT NULL,
      smoke INTEGER NOT NULL DEFAULT 0,
      pets INTEGER NOT NULL DEFAULT 0,
      utilities INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','closed','hidden')),
      close_reason TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS crews_listing ON crews(listing_id, status);
    CREATE TABLE IF NOT EXISTS crew_members (
      crew_id INTEGER NOT NULL REFERENCES crews(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK (status IN ('pending','in','rejected','left','removed')),
      intro TEXT NOT NULL DEFAULT '',
      recheck_done INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      joined_at INTEGER,
      PRIMARY KEY (crew_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS crew_members_user ON crew_members(user_id, status);
    CREATE TABLE IF NOT EXISTS crew_reports (
      id INTEGER PRIMARY KEY,
      crew_id INTEGER NOT NULL REFERENCES crews(id),
      reporter_id INTEGER NOT NULL REFERENCES users(id),
      reason TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
      created_at INTEGER NOT NULL
    );

    -- Mỗi lần chủ sàn tới xem tận nơi là một dòng. Không lưu ảnh hay số giấy tờ của ai.
    CREATE TABLE IF NOT EXISTS inspections (
      id INTEGER PRIMARY KEY,
      listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      admin_id INTEGER NOT NULL REFERENCES users(id),
      visited_on TEXT NOT NULL,
      items TEXT NOT NULL,
      flags TEXT NOT NULL DEFAULT '[]',
      measured REAL,
      fire_on TEXT,
      note TEXT NOT NULL DEFAULT '',
      snapshot TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      revoked_at INTEGER,
      revoke_reason TEXT
    );
    CREATE INDEX IF NOT EXISTS inspections_listing ON inspections(listing_id, id);

    -- Nguyên văn từng bản điều khoản, và ai đã đồng ý bản nào lúc nào. Không bao giờ sửa hay xoá.
    CREATE TABLE IF NOT EXISTS terms_texts (
      hash TEXT PRIMARY KEY,
      version TEXT NOT NULL,
      body TEXT NOT NULL,
      report_days INTEGER NOT NULL,
      due_days INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS terms_accepts (
      user_id INTEGER NOT NULL REFERENCES users(id),
      hash TEXT NOT NULL REFERENCES terms_texts(hash),
      accepted_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, hash)
    );
  `);

  // Nâng cấp cơ sở dữ liệu tạo từ bản cũ, giữ nguyên dữ liệu.
  const cols = db.prepare('PRAGMA table_info(requests)').all().map((c) => c.name);
  tx(db, () => {
    if (!cols.includes('cashback_rate')) {
      db.exec('ALTER TABLE requests ADD COLUMN cashback_rate REAL NOT NULL DEFAULT 0');
      // Yêu cầu đang mở được hưởng hoàn tiền; giao dịch đã xong thì không.
      db.prepare("UPDATE requests SET cashback_rate=? WHERE status IN ('pending','accepted')").run(DEFAULT_CASHBACK_RATE);
    }
    if (!cols.includes('followup_at')) db.exec('ALTER TABLE requests ADD COLUMN followup_at INTEGER');
    if (!cols.includes('followup_count')) db.exec('ALTER TABLE requests ADD COLUMN followup_count INTEGER NOT NULL DEFAULT 0');

    if (!cols.includes('accepted_at')) {
      db.exec('ALTER TABLE requests ADD COLUMN accepted_at INTEGER'); // lúc hai bên thấy số của nhau
      db.exec("UPDATE requests SET accepted_at=updated_at WHERE status IN ('accepted','signed')");
    }
    for (const [name, type] of [
      ['closed_at', 'INTEGER'], ['closed_by', 'TEXT'], ['cancel_reason', 'TEXT'],
      ['recheck_done', 'INTEGER NOT NULL DEFAULT 0'], ['reported_at', 'INTEGER'], ['report_blocked', 'INTEGER NOT NULL DEFAULT 0'],
      ['owner_denied', 'INTEGER NOT NULL DEFAULT 0'], ['deny_note', 'TEXT'], ['checked_at', 'INTEGER'],
    ]) if (!cols.includes(name)) db.exec(`ALTER TABLE requests ADD COLUMN ${name} ${type}`);
    if (!cols.includes('terms_hash')) db.exec('ALTER TABLE requests ADD COLUMN terms_hash TEXT'); // bản đang hiệu lực lúc nhận lịch
    if (!cols.includes('crew_id')) db.exec('ALTER TABLE requests ADD COLUMN crew_id INTEGER');
    if (!db.prepare('PRAGMA table_info(contracts)').all().some((c) => c.name === 'uploader_id')) db.exec('ALTER TABLE contracts ADD COLUMN uploader_id INTEGER');
    // Tin ở ghép cũ chưa ghi số chỗ: coi như còn 1, chủ nhà tự chỉnh trong Kênh Chủ Nhà.
    if (!db.prepare('PRAGMA table_info(listings)').all().some((c) => c.name === 'slots')) db.exec('ALTER TABLE listings ADD COLUMN slots INTEGER NOT NULL DEFAULT 1');
    if (!db.prepare('PRAGMA table_info(commissions)').all().some((c) => c.name === 'due_at')) db.exec('ALTER TABLE commissions ADD COLUMN due_at INTEGER');
    if (!db.prepare('PRAGMA table_info(listings)').all().some((c) => c.name === 'hidden_at')) db.exec('ALTER TABLE listings ADD COLUMN hidden_at INTEGER');
    const lc = db.prepare('PRAGMA table_info(listings)').all().map((c) => c.name);
    for (const [name, type] of [
      ['elec_mode', 'TEXT'], ['elec', 'INTEGER'], ['water_mode', 'TEXT'], ['water', 'INTEGER'], ['service', 'INTEGER'], ['parking', 'INTEGER'],
      ['old_at', 'INTEGER'], ['old_days', 'INTEGER'],                           // giá cũ là giá thật từng hiện trên sàn
      ['shown_from', 'INTEGER'], ['shown_ms', 'INTEGER NOT NULL DEFAULT 0'],     // giá hiện tại đã hiện bao lâu
      ['confirmed_at', 'INTEGER'], ['auto_hidden', 'INTEGER NOT NULL DEFAULT 0'],
      ['seen_at', 'INTEGER'], ['relisted_at', 'INTEGER'],
    ]) if (!lc.includes(name)) db.exec(`ALTER TABLE listings ADD COLUMN ${name} ${type}`);
    // Tin có từ trước: bắt đầu đếm từ lúc nâng cấp. Giá gốc chủ nhà tự gõ vẫn còn trong bảng nhưng không hiện nữa (old_at trống).
    if (!lc.includes('confirmed_at')) db.prepare("UPDATE listings SET confirmed_at=?, shown_from=? WHERE status='active'").run(Date.now(), Date.now());
    // Đổi trạng thái ở đâu cũng qua đây, nên thời gian hiện trên sàn luôn được đếm đúng.
    const NOW = "CAST(unixepoch('subsec')*1000 AS INTEGER)";
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS listings_born AFTER INSERT ON listings WHEN NEW.status='active'
      BEGIN UPDATE listings SET shown_from=NEW.created_at, confirmed_at=coalesce(NEW.confirmed_at, NEW.created_at) WHERE id=NEW.id; END;
      CREATE TRIGGER IF NOT EXISTS listings_on AFTER UPDATE OF status ON listings WHEN NEW.status='active' AND OLD.status<>'active'
      BEGIN UPDATE listings SET shown_from=${NOW}, confirmed_at=${NOW}, auto_hidden=0 WHERE id=NEW.id; END;
      CREATE TRIGGER IF NOT EXISTS listings_off AFTER UPDATE OF status ON listings WHEN OLD.status='active' AND NEW.status<>'active'
      BEGIN UPDATE listings SET shown_from=NULL, shown_ms=CASE WHEN NEW.price=OLD.price THEN NEW.shown_ms + ${NOW} - coalesce(OLD.shown_from, ${NOW}) ELSE 0 END WHERE id=NEW.id; END;
      CREATE TRIGGER IF NOT EXISTS listings_again AFTER UPDATE OF status ON listings WHEN OLD.status='rented' AND NEW.status<>'rented'
      BEGIN UPDATE listings SET relisted_at=${NOW}, seen_at=NULL WHERE id=NEW.id; END;
    `);
  });
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// "Cầu Giấy" -> "cau giay", để gõ không dấu vẫn tìm ra.
export function fold(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
}
