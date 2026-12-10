// Mọi thứ bạn có thể muốn đổi về thương hiệu và danh mục nằm ở đây.
export const BRAND = { name: 'Nhà Ơi', tagline: 'Chọn nhà thuê dễ như đi chợ' };

// Hoa hồng mặc định: % của MỘT tháng tiền thuê, chủ nhà trả khi hai bên xác nhận đã ký.
// Đổi được trong trang Quản trị; yêu cầu thuê đã gửi vẫn giữ mức cũ.
export const DEFAULT_COMMISSION_RATE = 30;

// Hoàn cho khách báo đã ký: % của khoản HOA HỒNG (không phải của tiền thuê). Đặt 0 để tắt.
// Chỉ trả sau khi sàn duyệt ảnh hợp đồng VÀ đã thu được hoa hồng từ chủ nhà.
export const DEFAULT_CASHBACK_RATE = 20;

// Sau lịch xem bao nhiêu ngày thì hỏi khách "Bạn đã thuê chưa?", và khách được hoãn trả lời mấy lần.
export const FOLLOWUP_DAYS = 3;
export const FOLLOWUP_SNOOZES = 2;

// Chống "bấm Không thuê rồi ký riêng". Tính từ lúc yêu cầu đóng SAU KHI hai bên đã thấy số của nhau:
export const RECHECK_DAYS = 14; // hỏi khách thêm một lần: "Cuối cùng bạn có thuê không?"
export const REPORT_DAYS = 60;  // khách còn được báo "tôi đã thuê", hoa hồng vẫn tính
// Chủ nhà có từ chừng này yêu cầu bị đóng như vậy trong 90 ngày mà chưa ký ai thì bị đánh dấu.
export const HOST_PATTERN = 3;

// Điều khoản chủ nhà (nội dung ở terms.js). Điền đơn vị vận hành thật trước khi mở cho người ngoài.
export const OPERATOR = { name: '', taxCode: '', address: '', contact: '' };
export const TERMS_VERSION = '24/11/2026 (2)'; // đổi mỗi khi sửa terms.js
export const TERMS_REVIEWED = false;       // chuyển thành true khi luật sư đã duyệt
export const COMMISSION_DUE_DAYS = 7;      // hạn trả hoa hồng kể từ ngày ghi

// Nhóm thuê chung
export const CREW_GENDERS = [['any', 'Không giới hạn'], ['nu', 'Nhóm nữ'], ['nam', 'Nhóm nam']];
export const CREW_SCHEDULES = [['tu-do', 'Giờ giấc tự do'], ['som', 'Ngủ sớm, yên tĩnh'], ['muon', 'Hay thức khuya']];
export const CREW_REPORTS = [['lua-coc', 'Đòi chuyển tiền, nghi lừa cọc'], ['quay-roi', 'Quấy rối, đe doạ'], ['gia-mao', 'Thông tin giả'], ['khac', 'Lý do khác']];

// Lý do khách chọn khi huỷ sau khi đã nhận lịch. Chỉ chủ sàn thấy, chủ nhà không thấy.
export const CANCEL_REASONS = [
  ['khong-hop', 'Nhà không hợp'],
  ['gia', 'Giá hoặc cọc cao'],
  ['khac-hinh', 'Nhà khác với hình'],
  ['noi-khac', 'Tôi thuê nơi khác'],
  ['ngoai-san', 'Chủ nhà rủ ký ngoài sàn'],
  ['khac', 'Lý do khác'],
];

// Xem tận nơi. Nhãn chỉ ghi việc đã làm, không hứa "an toàn" hay "đảm bảo".
export const INSPECT_DAYS = 90;  // quá chừng này ngày thì nhãn thôi hiện
export const INSPECT_BACK = 30;  // chỉ ghi được lần xem trong chừng này ngày gần đây
// need: thiếu mục này thì không được ghi "Đã xem tận nơi".
export const INSPECT_ITEMS = [
  { key: 'danh-tinh', label: 'Giấy tờ tuỳ thân khớp người cho thuê', need: true },
  { key: 'quyen', label: 'Giấy tờ chứng minh quyền cho thuê', need: true },
  { key: 'anh', label: 'Ảnh trong tin khớp căn phòng', need: true },
  { key: 'gia', label: 'Giá, cọc, điện, nước, phí khớp lời chủ nhà', need: true },
  { key: 'hoa-don', label: 'Hoá đơn điện hoặc nước đúng địa chỉ' },
  { key: 'hang-xom', label: 'Người đang thuê hoặc hàng xóm xác nhận ai là chủ' },
  { key: 'dien-tich', label: 'Đo diện tích' },
  { key: 'thiet-bi', label: 'Điện, nước, khoá, cửa sổ dùng được lúc xem' },
  { key: 'loi-thoat', label: 'Nhìn thấy lối thoát thứ hai, bình chữa cháy, chỗ sạc xe' },
  { key: 'pccc', label: 'Thấy biên bản kiểm tra phòng cháy' },
  { key: 'thu-hoi', label: 'Đã hỏi chủ nhà về thu hồi đất' },
];
// Có một cờ đỏ thì không đăng. Chỉ chủ sàn thấy.
export const RED_FLAGS = [
  ['moi-nhan', 'Người cho thuê mới nhận nhà vài ngày'],
  ['giau-hang-xom', 'Không cho gặp hàng xóm'],
  ['tra-truoc', 'Đòi trả trước nhiều tháng'],
  ['gia-thap', 'Giá thấp hẳn xung quanh'],
  ['thuc-ky', 'Thúc ký ngay'],
  ['dung-pccc', 'Đang bị yêu cầu dừng vì phòng cháy'],
  ['thu-hoi', 'Trong diện thu hồi đất'],
  ['hop-ngu', 'Hộp ngủ'],
];

// Giảm giá: giá cũ chỉ hiện khi nó từng hiện trên sàn đủ SALE_MIN_DAYS ngày, và hiện trong SALE_DAYS ngày.
export const SALE_MIN_DAYS = 7;
export const SALE_DAYS = 30;

// Còn trống: CONFIRM_DAYS ngày chưa xác nhận thì nhắc chủ nhà, EXPIRE_DAYS ngày thì tự ẩn tin.
export const CONFIRM_DAYS = 7;
export const EXPIRE_DAYS = 14;

export const ELEC_MODES = [['so', 'Theo số (đồng/kWh)'], ['evn', 'Theo giá nhà nước'], ['gom', 'Đã gồm trong giá thuê']];
export const WATER_MODES = [['m3', 'Theo khối (đồng/m³)'], ['nguoi', 'Theo người (đồng/người/tháng)'], ['gom', 'Đã gồm trong giá thuê']];

export const TYPES = [
  { id: 'phong-tro', label: 'Phòng trọ' },
  { id: 'chung-cu-mini', label: 'Chung cư mini' },
  { id: 'can-ho', label: 'Căn hộ' },
  { id: 'nha-nguyen-can', label: 'Nhà nguyên căn' },
  { id: 'o-ghep', label: 'Ở ghép' },
  { id: 'studio', label: 'Studio' },
  { id: 'homestay', label: 'Homestay' },
  { id: 'mat-bang', label: 'Mặt bằng' },
];

export const CITIES = {
  'Hà Nội': ['Cầu Giấy', 'Đống Đa', 'Hai Bà Trưng', 'Thanh Xuân', 'Nam Từ Liêm', 'Hoàng Mai', 'Tây Hồ', 'Hà Đông'],
  'TP. Hồ Chí Minh': ['Quận 1', 'Quận 3', 'Quận 7', 'Quận 10', 'Bình Thạnh', 'Gò Vấp', 'Tân Bình', 'Thủ Đức'],
  'Đà Nẵng': ['Hải Châu', 'Thanh Khê', 'Sơn Trà', 'Ngũ Hành Sơn', 'Liên Chiểu'],
};

export const AMENITIES = [
  'Điều hoà', 'Nóng lạnh', 'Máy giặt', 'Tủ lạnh', 'Giường', 'Tủ quần áo',
  'Bếp riêng', 'WC khép kín', 'Ban công', 'Thang máy', 'Chỗ để xe', 'Wifi',
  'Giờ tự do', 'Không chung chủ', 'Nuôi thú cưng', 'Bảo vệ 24/7',
];
