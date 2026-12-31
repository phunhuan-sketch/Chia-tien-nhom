# Chia tiền nhóm

## Mục tiêu
Ứng dụng web giúp nhóm bạn chia tiền khi đi du lịch, ăn uống: tạo chuyến đi, thêm thành viên, ghi khoản chi, xem số dư, gợi ý chuyển tiền. Một người ghi chép, sau đó sao chép tóm tắt gửi cho cả nhóm.

## Công nghệ
- HTML, CSS, JavaScript thuần. Không framework, không bước build. Thư viện ngoài duy nhất là Firebase (để sẵn trong thư mục), chỉ nạp khi `firebase-config.js` có cấu hình.
- Mở trực tiếp `index.html` (`file://`) là chạy, nên dùng thẻ `<script>` thường, không dùng ES modules hay `fetch`.
- Dữ liệu lưu bằng localStorage, khóa `chia-tien-nhom`. Khi có nhóm, đồng bộ thêm qua Firestore: `groups/<mã>` (thành viên chung, danh sách chuyến) và `trips/<mã>` (từng chuyến); localStorage vẫn là bản làm việc.
- Màu chủ đạo hồng cam, khai báo bằng biến ở đầu `style.css`; chữ giữ tương phản từ 4,5:1.
- Giao diện tiếng Việt, ưu tiên màn hình điện thoại (iPhone và Android), rộng tối thiểu 320px.

## Cấu trúc thư mục
```
chia-tien-nhom/
├── index.html     Khung trang, nạp logic.js trước app.js
├── style.css      Giao diện, có nền sáng và tối
├── logic.js       Logic tính toán và kiểm tra dữ liệu
├── app.js         Giao diện, điều hướng, lưu trữ, sao lưu
├── sync.js        Đồng bộ qua Firestore, hàng chờ gửi khi mất mạng
├── tai-khoan.js   Tài khoản ở tab Nhận tiền (window.TAI_KHOAN)
├── qr-momo.png    Ảnh mã QR nhận tiền
├── firebase-config.js   Cấu hình Firebase, null là tắt đồng bộ
├── firebase-*-compat.js Thư viện Firebase, không sửa
├── firestore.rules      Quy tắc bảo mật Firestore
├── DONG-BO.md     Hướng dẫn bật đồng bộ
├── logic.test.js  Kiểm thử logic.js
├── sync.test.js   Kiểm thử phần dữ liệu của sync.js
├── icon.png       Biểu tượng ứng dụng
├── README.md      Hướng dẫn sử dụng và đưa lên GitHub Pages
└── CLAUDE.md      File này
```

## Quy tắc bắt buộc
1. **Tiền là số nguyên VND.** Không lưu hay tính bằng số thập phân. Hiển thị dạng `1.000.000 đ`.
2. **Số dư = Đã trả − Phần phải chịu.** Dương là được nhận lại, âm là còn phải trả.
   - Khi có lần chuyển tiền được đánh dấu "Đã chuyển", cộng thêm: + Đã chuyển đi − Đã nhận về.
3. **Tổng số dư của cả nhóm luôn bằng 0**, kể cả sau khi ghi nhận chuyển tiền.
4. **Phần lẻ khi chia:** cộng thêm 1 đồng cho từng người theo thứ tự danh sách thành viên, trong số những người được chia, đến khi hết phần lẻ. Ví dụ 100.000 / 3 = 33.334 + 33.333 + 33.333.
5. **Logic tính toán tách riêng khỏi giao diện.** Mọi phép tính tiền nằm trong `logic.js`; file này không truy cập DOM hay localStorage. `app.js` chỉ gọi hàm và hiển thị kết quả.
6. **Kiểm tra nhập liệu cũng nằm trong `logic.js`.** Số tiền không hợp lệ thì báo lỗi, không tự đoán hay sửa thành số khác.
7. **Đồng bộ theo từng mục, không gửi đè cả chuyến.** Xóa thành viên, xóa chuyến khỏi nhóm chỉ đánh dấu `deleted`. Thay đổi chưa gửi nằm trong `trip.cloud.outbox` và `state.group.outbox`, chỉ bỏ khi máy chủ đã nhận. Đổi cấu trúc dữ liệu thì phải sửa cả `firestore.rules`.
8. **Thành viên dùng chung nằm ở `state.members`**, đồng bộ trong tài liệu nhóm. Mỗi chuyến giữ bản sao `{ id, name }`; tìm cùng một người theo mã rồi theo tên. Đưa người vào chuyến bằng `Logic.joinMembers` để giữ thứ tự theo mã, giống nhau trên mọi máy.
9. **Tiền riêng là khoản chi bình thường** có `sharedBy` một người khác người trả, không phải trường dữ liệu mới, nhờ vậy tổng số dư vẫn bằng 0.

## Kiểm thử
Chạy `node --test` trong thư mục dự án. Khi sửa `logic.js`, phải chạy lại và bổ sung ca kiểm thử cho quy tắc bị ảnh hưởng.
