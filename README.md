# Nhà Ơi, sàn cho thuê nhà

Chủ nhà đăng ảnh, khách thuê chọn và đặt lịch xem, sàn thu hoa hồng khi hai bên ký và hoàn một phần cho khách báo đã ký.

Bản thử nghiệm, dự án cá nhân làm cùng Claude Code (11/2026). Viết bằng Node.js và SQLite có sẵn trong Node, không dùng thư viện ngoài, có 33 test. Điểm mình quan tâm nhất là làm sao để hai bên không ký riêng ngoài sàn: khách báo đã ký thì được hoàn tiền, và sàn có danh sách các trường hợp cần gọi xác minh.

## Chạy thử

Cần Node.js 22.13 trở lên, không phải cài thêm gì.

```powershell
npm start
```

Mở http://localhost:3100. Đổi cổng bằng biến `PORT`, đổi nơi lưu dữ liệu bằng biến `DATA_DIR`.

| Lệnh | Việc |
| --- | --- |
| `npm start` | Chạy sàn |
| `npm test` | Kiểm tra tự động luồng thuê, hoa hồng, hoàn tiền, phân quyền, xem tận nơi |
| `npm run reset` | Xoá hết dữ liệu (tắt sàn trước), lần chạy sau nạp lại dữ liệu mẫu |

## Tài khoản thử

Chỉ dùng cho dữ liệu mẫu khi chạy trên máy. Mật khẩu chung nằm ở `DEMO.password` trong `seed.js`.

| Vai | Email |
| --- | --- |
| Chủ sàn | admin@nhaoi.test |
| Chủ nhà | chunha@nhaoi.test, chunha2@nhaoi.test, chunha3@nhaoi.test |
| Khách thuê | khach@nhaoi.test, khach2@nhaoi.test |

## Xem tận nơi

1. Chủ sàn tới xem, mở tin rồi bấm "Ghi lần xem" (hoặc vào từ trang Quản trị). Phiếu dùng được trên điện thoại.
2. Đủ bốn mục bắt buộc mới ghi được nhãn "Đã xem tận nơi" kèm ngày. Mục không tích sẽ hiện công khai là "Chưa kiểm tra".
3. Nhãn tự mất khi quá 90 ngày, khi chủ nhà tăng giá, tăng cọc, đổi điện nước, đổi địa chỉ hay diện tích, thêm ảnh hoặc thêm tiện ích, và khi nhà đã có người thuê rồi cho thuê lại. Giảm giá thì nhãn còn.
4. Tích một cờ đỏ thì tin bị gỡ, yêu cầu chưa nhận lịch bị đóng, khách đã có lịch thấy cảnh báo đừng chuyển tiền. Chủ nhà thấy lý do bạn viết, không thấy cờ.
5. Chủ nhà đổi ý thì bấm "Gỡ kết quả này" ở trang tin.

Sàn không lưu ảnh hay số giấy tờ của ai. Không ghi "an toàn" hay "đảm bảo" vào ghi chú.

## Giá thật và phòng trống

- **Giảm giá:** chủ nhà không tự ghi giá gốc. Hạ giá thuê thì sàn lấy giá cũ, nếu giá đó đã hiện trên sàn đủ 7 ngày (lúc ẩn tin không tính). Nâng giá rồi hạ ngay thì không hiện giảm. Nhãn giảm giá hiện 30 ngày.
- **Điện, nước, phí:** bắt buộc với nhà để ở. Tin hiện tổng tiền mỗi tháng, khách tự sửa số người, số điện, số xe. Mức tạm tính (100 số điện, 4 khối nước, giá điện nhà nước 2.500đ/số) nằm ở `EST` trong `public/cost.js`; đây là số giả định, nên chỉnh theo thực tế.
- **Còn trống:** 7 ngày chưa xác nhận thì nhắc chủ nhà, 14 ngày thì tự ẩn. Trang Quản trị có danh sách kèm số điện thoại để bạn gọi và bấm thay.

Tin có từ trước: giá gốc tự gõ thôi hiện, điện nước để trống tới khi chủ nhà sửa tin, và bắt đầu đếm ngày từ lúc nâng cấp.

## Hoa hồng hoạt động thế nào

1. Chủ nhà đăng tin miễn phí, chủ sàn duyệt.
2. Khách đặt lịch xem. Giá, % hoa hồng và % hoàn tiền được chốt ngay lúc này.
3. Chủ nhà nhận lịch: hai bên mới thấy số điện thoại và địa chỉ của nhau.
4. Cả hai bấm "Đã ký hợp đồng": sàn ghi hoa hồng (mặc định 30% một tháng tiền thuê, chủ nhà trả), gỡ tin, đóng các yêu cầu còn lại.
5. Mới một bên báo đã ký: hiện ở mục "Cần kiểm tra" trong trang Quản trị để chủ sàn gọi xác minh rồi chốt thay, hoặc bác bỏ nếu khách báo sai.
6. Tiền về thì chủ sàn bấm "Đánh dấu đã thu".

## Hoàn tiền cho khách

1. Khách bấm "Đã ký hợp đồng" rồi gửi 1 đến 5 ảnh hợp đồng. Chủ nhà chưa xác nhận thì khách vẫn gửi được, ảnh là bằng chứng cho chủ sàn.
2. Chủ sàn duyệt hoặc từ chối ảnh. Bị từ chối thì khách gửi lại.
3. Chỉ hoàn được khi đã thu hoa hồng của chính giao dịch đó, để không ai ký khống rút tiền hoàn.
4. Chủ sàn tự chuyển tiền cho khách rồi bấm "Đánh dấu đã hoàn". Sàn không lưu số tài khoản ngân hàng.

Mặc định hoàn 20% của khoản hoa hồng. Ảnh hợp đồng nằm ở `data/private`, chỉ khách gửi và chủ sàn xem được, và bị xoá khi từ chối hoặc khi hoàn xong.

## Hỏi lại sau lịch xem

Sau lịch xem 3 ngày mà khách chưa báo kết quả, sàn hiện câu hỏi mỗi khi khách mở web. Khách hoãn được 2 lần. Những yêu cầu chưa có câu trả lời nằm ở mục "Qua lịch xem, chưa rõ kết quả" trong trang Quản trị, có đánh dấu nếu chủ nhà đang ẩn tin.

## Chống ký riêng sau khi đóng yêu cầu

Áp dụng cho yêu cầu bị huỷ hoặc từ chối **sau khi** hai bên đã thấy số của nhau:

- Khách huỷ phải chọn lý do (có "Chủ nhà rủ ký ngoài sàn"). Chủ nhà không thấy lý do này.
- Trong 60 ngày, khách vẫn báo được "Tôi đã thuê nhà này" để gửi hợp đồng và nhận hoàn tiền. Chủ nhà được báo trước quy định này khi nhận lịch.
- Sau 14 ngày, sàn hỏi khách thêm một lần.
- Chủ nhà trả lời được "Không đúng, chưa ký". Chủ sàn quyết định chốt hay bác bỏ; đã bác bỏ thì khách không báo lại được.
- Mục "Có thể đã ký riêng" trong trang Quản trị nêu các trường hợp có dấu hiệu: khách báo bị rủ, chủ nhà ẩn tin sau khi nhận khách, hoặc chủ nhà có từ 3 khách đóng kiểu này trong 90 ngày mà chưa ký ai. Đây là gợi ý để gọi hỏi, sàn không tự phạt ai.

## Nhóm thuê chung

1. Ở trang một căn nhà (không phải ở ghép hay mặt bằng), khách bấm "Lập nhóm": số người, ngày dọn vào, dành cho ai, giờ giấc, điện nước ước tính.
2. Người khác xin vào, trưởng nhóm duyệt. Chỉ thành viên thấy số điện thoại của nhau; người ngoài và người đang chờ thì không.
3. Sàn tính mỗi người trả bao nhiêu (tiền nhà, điện nước, cọc), làm tròn lên nghìn. Sàn không thu hộ.
4. Đủ người thì trưởng nhóm đặt lịch xem. Chủ nhà thấy tên cả nhóm và số của trưởng nhóm.
5. Bất kỳ thành viên nào cũng báo được "Đã ký", kể cả khi trưởng nhóm đã huỷ. Có người báo ký thì danh sách khoá lại. Tiền hoàn chia đều, phần lẻ về trưởng nhóm.
6. Ai cũng báo cáo được nhóm; chủ sàn xem ở trang Quản trị và ẩn nhóm được.

Giới hạn: mỗi người mở 3 nhóm, chờ duyệt 5 nhóm, một nhóm cho mỗi nhà.

## Tin ở ghép

Giá là giá mỗi người. Mỗi khách ký thì trừ một chỗ, hết chỗ mới gỡ tin và đóng các yêu cầu còn lại. Chủ nhà đổi số chỗ trống trong Kênh Chủ Nhà, không cần duyệt lại. Tin ở ghép có từ trước được coi là còn 1 chỗ.

## Điều khoản chủ nhà

- Chủ nhà phải tích đồng ý trước khi đăng tin, sửa tin hoặc nhận lịch xem. Máy chủ chặn, không chỉ giao diện.
- Sàn lưu ai đồng ý, lúc nào, và nguyên văn bản đã đồng ý. Mỗi yêu cầu ghi lại bản đang hiệu lực lúc nhận lịch; sổ hoa hồng có link tới đúng bản đó.
- Sửa dù một chữ trong `terms.js` thì chủ nhà phải đồng ý lại. Thời hạn 60 ngày và hạn trả 7 ngày của yêu cầu cũ vẫn theo bản cũ.
- Giao dịch nhận lịch từ trước khi có điều khoản được đánh dấu "Chưa đồng ý điều khoản" và không có hạn trả.

Trước khi mở cho người thật: điền `OPERATOR` trong `config.js`, nhờ luật sư duyệt `terms.js`, rồi đặt `TERMS_REVIEWED = true`. Chưa làm đủ thì trang Điều khoản và trang Quản trị vẫn hiện "bản nháp".

## Sửa ở đâu

| Muốn đổi | File |
| --- | --- |
| Tên sàn, loại nhà, thành phố, tiện ích, % mặc định, số ngày hỏi lại và báo lại, lý do huỷ | `config.js` |
| Mục kiểm tra, cờ đỏ, số ngày của nhãn, giảm giá, còn trống | `config.js` |
| Xem tận nơi: nhãn, phiếu ghi, trang giải thích | `public/visit.js` |
| Cách ước tính tiền tháng | `public/cost.js` |
| Nhóm thuê chung | `crews.js` (luật), `public/crews.js` (giao diện) |
| Nội dung điều khoản chủ nhà | `terms.js`, sau đó đổi `TERMS_VERSION` trong `config.js` |
| Màu sắc | nhóm biến đầu file `public/styles.css` |
| Trang chủ, tìm kiếm, chi tiết | `public/market.js` |
| Yêu cầu thuê, hoàn tiền, trò chuyện | `public/deal.js` |
| Kênh Chủ Nhà, Quản trị | `public/manage.js` |
| Máy chủ, luật hoa hồng | `server.js` (hàm `settle`) |

## Chưa có, cần làm trước khi mở cho người thật

- Thu và hoàn tiền tự động (VNPay, MoMo, chuyển khoản). Hiện chủ sàn đánh dấu tay.
- Nhắc qua Zalo, SMS hoặc email. Hiện câu hỏi chỉ hiện khi khách mở web.
- Trường hợp khách và chủ nhà cùng thoả thuận giấu: sàn không có cách nào biết chắc.
- **Xác minh danh tính trước khi mở nhóm thuê chung cho người thật**: người lạ ở chung mà sàn chưa biết họ là ai.
- Chặn người dùng, khoá tài khoản; nhóm chat riêng; ghép người tự động.
- Xác minh số điện thoại (hiện một số đăng ký được nhiều tài khoản), email; quên mật khẩu.
- Giới hạn đăng ký tính theo địa chỉ mạng: chạy sau proxy phải nhận đúng địa chỉ từng người, nếu không cả sàn dùng chung 10 lượt mỗi 10 phút.
- Nút báo cáo tin sai giá hoặc lừa đảo; tìm theo phường.
- Đưa lên máy chủ có HTTPS, sao lưu dữ liệu. Chạy với `NODE_ENV=production`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` để không nạp dữ liệu mẫu.
- Luật sư duyệt điều khoản chủ nhà (nhất là mục 60 ngày và hạn trả 7 ngày), điền đơn vị vận hành.
- Điều khoản và chính sách dữ liệu cá nhân cho khách thuê (khách gửi ảnh hợp đồng, nhận hoàn tiền).
- Phần pháp lý: hỏi luật sư, kế toán về đăng ký sàn thương mại điện tử, môi giới bất động sản, thuế, và quy định bảo vệ dữ liệu cá nhân khi nhận ảnh hợp đồng.
