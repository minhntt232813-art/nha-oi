// Điều khoản chủ nhà. Sửa câu chữ ở đây rồi đổi TERMS_VERSION trong config.js.
// Đổi dù chỉ một chữ thì mọi chủ nhà phải đồng ý lại trước khi đăng tin hoặc nhận lịch tiếp theo;
// bản cũ vẫn được lưu nguyên văn để biết ai đã đồng ý với nội dung nào.
import { createHash } from 'node:crypto';
import { BRAND, OPERATOR, TERMS_VERSION, REPORT_DAYS, COMMISSION_DUE_DAYS, RECHECK_DAYS, CONFIRM_DAYS, EXPIRE_DAYS, SALE_MIN_DAYS } from './config.js';

const blank = '(chưa điền)';

export function currentTerms() {
  const B = BRAND.name, o = OPERATOR;
  const sections = [
    ['Các bên và phạm vi', [
      `Điều khoản này là thoả thuận giữa bạn (chủ nhà hoặc người được quyền cho thuê) và đơn vị vận hành ${B}: ${o.name || blank}, mã số thuế ${o.taxCode || blank}, địa chỉ ${o.address || blank}, liên hệ ${o.contact || blank} (gọi tắt là "sàn").`,
      'Sàn giới thiệu khách và cung cấp công cụ đăng tin, hẹn xem, nhắn tin. Sàn không phải là một bên của hợp đồng thuê giữa bạn và khách, và không giữ tiền cọc hay tiền thuê.',
    ]],
    ['Đăng tin', [
      'Đăng tin miễn phí. Mỗi tin phải được duyệt trước khi hiển thị; sửa tin thì duyệt lại.',
      'Bạn cam kết có quyền cho thuê căn nhà, ảnh là ảnh thật của căn nhà đó, giá và thông tin là đúng.',
      `Bạn xác nhận nhà còn trống ít nhất ${CONFIRM_DAYS} ngày một lần. Quá ${EXPIRE_DAYS} ngày không xác nhận thì sàn tự ẩn tin; bạn hiện lại được bất cứ lúc nào.`,
      `Giá giảm chỉ được hiện khi giá cũ từng hiện trên sàn đủ ${SALE_MIN_DAYS} ngày. Bạn không tự ghi giá gốc.`,
      'Sàn có thể đề nghị tới xem nhà; bạn có quyền từ chối. Nếu bạn cho xem, sàn công bố trên tin ngày xem, những gì đã xem và những gì chưa kiểm tra được. Sàn chỉ xem, không chụp và không giữ giấy tờ của bạn. Bạn yêu cầu gỡ phần này bất cứ lúc nào.',
      'Nếu lần xem cho thấy tin không đúng hoặc có dấu hiệu rủi ro cho khách, sàn gỡ tin và báo lý do cho bạn.',
      'Không ghi số điện thoại, email, link mạng xã hội hay cách liên hệ khác trong tin, ảnh, tên hiển thị hoặc lý do từ chối. Sàn có thể ẩn phần đó hoặc từ chối tin.',
    ]],
    ['Hoa hồng', [
      'Hoa hồng phát sinh khi bạn ký hợp đồng thuê với khách do sàn giới thiệu. Không ký thì không phải trả gì.',
      'Hoa hồng tính theo phần trăm của một tháng tiền thuê. Với tin ở ghép, mỗi khách ký là một khoản riêng, tính trên tiền thuê của chỗ đó. Giá thuê và tỉ lệ phần trăm được chốt lúc khách gửi yêu cầu và hiện cho bạn trước khi bạn bấm nhận lịch; sàn đổi tỉ lệ sau đó không ảnh hưởng yêu cầu đã gửi.',
      'Chủ nhà trả hoa hồng. Bạn không thu khoản này của khách dưới bất kỳ hình thức nào.',
      `Hạn trả là ${COMMISSION_DUE_DAYS} ngày kể từ ngày hoa hồng được ghi trong Kênh Chủ Nhà. Khi còn khoản quá hạn, sàn có thể từ chối duyệt tin mới của bạn.`,
    ]],
    ['Khách do sàn giới thiệu', [
      'Khách được coi là do sàn giới thiệu kể từ lúc bạn bấm nhận lịch xem của khách đó, vì từ lúc này hai bên thấy số điện thoại của nhau.',
      `Nếu yêu cầu bị đóng (khách huỷ hoặc bạn từ chối) mà bạn vẫn ký hợp đồng cho chính khách đó thuê chính căn nhà trong tin trong vòng ${REPORT_DAYS} ngày kể từ ngày đóng, hoa hồng vẫn được tính như bình thường.`,
      'Quy định trên không áp dụng khi sàn đóng yêu cầu vì nhà đã ký với khách khác qua sàn, hoặc khi sàn đã bác bỏ báo cáo của khách.',
      'Khách đi theo nhóm thuê chung: mọi thành viên của nhóm lúc bạn nhận lịch hoặc vào nhóm sau đó đều là khách do sàn giới thiệu. Nhóm ký chung thì tính một khoản hoa hồng trên tiền thuê cả nhà.',
      'Nếu bạn đã quen và đang thoả thuận với khách từ trước, hãy từ chối yêu cầu và báo cho sàn trước khi nhận lịch.',
    ]],
    ['Xác nhận đã ký và khi hai bên nói khác nhau', [
      'Ký xong, bạn và khách cùng bấm xác nhận trên sàn. Bạn không đề nghị khách giấu việc ký hoặc ký ngoài sàn để tránh hoa hồng.',
      `Sàn có thể hỏi khách về kết quả sau lịch xem và hỏi lại sau khi yêu cầu đóng ${RECHECK_DAYS} ngày.`,
      'Nếu chỉ khách báo đã ký, bạn được xem thông báo và được trả lời là chưa ký kèm giải thích. Sàn liên hệ cả hai bên và xem xét hợp đồng hoặc bằng chứng khác trước khi quyết định ghi hoa hồng hay bác bỏ báo cáo.',
      'Không đồng ý với quyết định của sàn, bạn gửi khiếu nại qua thông tin liên hệ ở trên. Hai bên ưu tiên thương lượng; không thống nhất được thì giải quyết tại toà án có thẩm quyền theo pháp luật Việt Nam.',
    ]],
    ['Hoàn tiền cho khách', [
      'Sàn có thể trích một phần hoa hồng của mình để hoàn cho khách báo đã ký. Bạn không phải trả thêm khoản này.',
    ]],
    ['Thông tin cá nhân', [
      'Khi bạn nhận lịch, khách thấy họ tên, số điện thoại của bạn và địa chỉ căn nhà; bạn thấy họ tên, số điện thoại của khách; với nhóm thuê chung là số của trưởng nhóm và tên các thành viên. Bạn chỉ dùng thông tin của khách cho việc thuê căn nhà này.',
      'Để xác minh việc ký, khách có thể gửi cho sàn ảnh hợp đồng có thông tin của bạn. Chỉ người gửi ảnh và sàn xem được ảnh. Ảnh bị xoá khi sàn từ chối ảnh, bác bỏ báo cáo, hoặc hoàn tiền xong.',
    ]],
    ['Thay đổi điều khoản', [
      'Khi điều khoản thay đổi, sàn hỏi bạn đồng ý lại trước khi bạn đăng tin, sửa tin hoặc nhận lịch tiếp theo. Yêu cầu bạn đã nhận lịch vẫn theo bản bạn đồng ý lúc đó.',
      'Sàn lưu thời điểm bạn đồng ý và nguyên văn bản bạn đã đồng ý. Bạn xem lại được các bản đó trong trang Điều khoản.',
    ]],
  ].map(([title, items]) => ({ title, items }));
  const body = JSON.stringify(sections);
  return { version: TERMS_VERSION, hash: createHash('sha256').update(`${TERMS_VERSION}\n${body}`).digest('hex'), sections, body, reportDays: REPORT_DAYS, dueDays: COMMISSION_DUE_DAYS };
}

// Còn thiếu gì trước khi dùng với chủ nhà thật.
export function termsGaps(reviewed) {
  const gaps = [];
  if (!reviewed) gaps.push('chưa được luật sư duyệt');
  if (['name', 'taxCode', 'address', 'contact'].some((k) => !OPERATOR[k])) gaps.push('chưa điền đủ đơn vị vận hành');
  return gaps;
}
