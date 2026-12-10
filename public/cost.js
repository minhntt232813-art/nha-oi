// Ước tính tiền phải trả mỗi tháng. Máy chủ và trình duyệt cùng dùng file này.
// Số điện, số nước chỉ là mức tạm tính; khách sửa được ở trang chi tiết.
export const EST = { kwh: 100, kwhMore: 40, kwhShare: 40, m3: 4, evn: 2500 };

export const baseKwh = (people, share) => (share ? EST.kwhShare : EST.kwh + EST.kwhMore * (people - 1));

// c: { elecMode, elec, waterMode, water, service, parking }. Trả về null khi chủ nhà chưa ghi.
export function estimate(price, c, { people = 1, share = false, kwh = baseKwh(people, share), bikes = people } = {}) {
  if (!c) return null;
  const elec = c.elecMode === 'so' ? kwh * c.elec : c.elecMode === 'evn' ? kwh * EST.evn : 0;
  const water = c.waterMode === 'm3' ? EST.m3 * people * c.water : c.waterMode === 'nguoi' ? people * c.water : 0;
  const parking = bikes * c.parking;
  return { rent: price, elec, water, service: c.service, parking, total: price + elec + water + c.service + parking };
}
