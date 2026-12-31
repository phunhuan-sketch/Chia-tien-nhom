# Chia tiền nhóm

Ứng dụng web chia tiền khi đi du lịch, ăn uống cùng nhóm. Một người ghi các khoản chi, ứng dụng tính ai cần chuyển cho ai bao nhiêu.

Viết bằng HTML, CSS, JavaScript thuần. Dữ liệu lưu trên máy đang dùng (localStorage). Nếu bật đồng bộ và tạo **link nhóm**, dữ liệu được lưu thêm trên Firebase của bạn; ai mở link cũng thấy cùng chuyến đi, thành viên và số dư.

## Cách chạy

### Trên máy tính
Mở file `index.html` bằng Chrome, Edge hoặc Safari. Không cần cài đặt.

### Trên điện thoại
Cần đưa ứng dụng lên một đường link, ví dụ bằng GitHub Pages (miễn phí):

1. Đăng nhập github.com, bấm **New repository**, đặt tên (ví dụ `chia-tien-nhom`), chọn **Public**, bấm **Create repository**.
2. Bấm **uploading an existing file**, chọn `index.html`, `style.css`, `logic.js`, `app.js`, `icon.png`, `tai-khoan.js`, `qr-momo.png`, `sync.js`, `firebase-config.js`, `firebase-app-compat.js`, `firebase-firestore-compat.js`, rồi bấm **Commit changes**.
3. Vào **Settings → Pages**. Ở **Branch** chọn `main`, thư mục `/ (root)`, bấm **Save**.
4. Đợi vài phút, mở `https://<tên-tài-khoản>.github.io/chia-tien-nhom/`.
5. Thêm vào Màn hình chính **trước khi nhập liệu**:
   - iPhone: mở bằng Safari → Chia sẻ → Thêm vào MH chính.
   - Android: mở bằng Chrome → menu ⋮ → Thêm vào màn hình chính.

Trên iPhone, dữ liệu của ứng dụng ở Màn hình chính tách riêng với Safari, nên hãy luôn mở từ cùng một chỗ.

### Đồng bộ giữa các máy (không bắt buộc)
Xem [DONG-BO.md](DONG-BO.md).

## Chức năng
- **Link nhóm:** một link duy nhất cho mọi chuyến đi, cả nhóm cùng xem và ghi (cần bật đồng bộ).
- **Chuyến đi:** tạo, đổi tên, xóa. Ghi được nhiều chuyến.
- **Thành viên chung:** nhập một lần ở trang chủ, chuyến đi mới tự có sẵn. Đổi tên thì áp dụng cho mọi chuyến.
- **Thành viên của chuyến:** bớt người không đi, thêm lại từ danh sách chung. Không xóa được người đã có khoản chi hoặc lần chuyển tiền.
- **Khoản chi:** thêm, sửa, xóa. Mỗi khoản có một người trả, chia đều cho những người được chọn. Người trả có thể không nằm trong số đó.
- **Số dư:** bảng Đã trả, Phải chịu, Số dư của từng người, có dòng Tổng cộng để đối chiếu.
- **Cộng tiền riêng** (tab Số dư): mỗi người một ô, cho khoản chỉ người đó chịu và do người khác trả hộ. Được lưu thành khoản chi, sửa hoặc xóa ở tab Khoản chi.
- **Nhận tiền:** số tài khoản và mã QR, khai báo trong `tai-khoan.js`.
- **Cần chuyển:** gợi ý ai chuyển cho ai. Bấm **Đã chuyển** để ghi nhận, **Hoàn tác** nếu bấm nhầm.
- **Sao chép tóm tắt:** dán kết quả vào Zalo, Messenger.
- **Sao lưu:** xuất và nhập file `.json`.

## Công thức tính

1. **Phần mỗi người** = Số tiền ÷ Số người được chia, lấy phần nguyên. Phần lẻ còn lại cộng thêm 1 đồng cho từng người, theo thứ tự danh sách thành viên.
2. **Số dư** = Đã trả − Phải chịu
   - Dương: được nhận lại. Âm: còn phải trả.
   - Khi có lần chuyển tiền đã ghi nhận: Số dư = Đã trả − Phải chịu + Đã chuyển đi − Đã nhận về.
3. **Tổng số dư của cả nhóm luôn bằng 0.**
4. **Gợi ý chuyển tiền:** ghép người nợ nhiều nhất với người được nhận nhiều nhất, chuyển số nhỏ hơn trong hai số, lặp lại đến khi hết nợ. Nhóm N người cần tối đa N − 1 lần chuyển.

## Ví dụ minh họa

Nhóm có An, Bình, Chi (theo thứ tự này trong danh sách).

| Khoản chi | Người trả | Số tiền | Chia cho | Phần mỗi người |
|---|---|---:|---|---|
| Khách sạn | An | 900.000 | An, Bình, Chi | 300.000 |
| Lẩu | Bình | 200.000 | Bình, Chi | 100.000 |
| Cà phê | Chi | 100.000 | An, Bình, Chi | An 33.334; Bình 33.333; Chi 33.333 |

Khoản cà phê: 100.000 ÷ 3 = 33.333, dư 1 đồng, nên An (đứng đầu danh sách) chịu thêm 1 đồng.

| Người | Đã trả | Phải chịu | Số dư |
|---|---:|---:|---:|
| An | 900.000 | 300.000 + 33.334 = 333.334 | +566.666 |
| Bình | 200.000 | 300.000 + 100.000 + 33.333 = 433.333 | −233.333 |
| Chi | 100.000 | 300.000 + 100.000 + 33.333 = 433.333 | −333.333 |
| **Tổng cộng** | **1.200.000** | **1.200.000** | **0** |

Cần chuyển:
1. Chi → An: 333.333
2. Bình → An: 233.333

An nhận 333.333 + 233.333 = 566.666, đúng bằng số dư của An.

## Lưu ý
- Khi chưa dùng link nhóm, dữ liệu chỉ nằm trên máy đang dùng. Hãy **Xuất file** định kỳ và cuối mỗi chuyến đi.
- Trong nhóm, xóa chuyến đi là xóa với cả nhóm.
- Không tải file sao lưu `.json` lên GitHub, vì ai cũng xem được.
- Tên và mã QR ở tab Nhận tiền nằm trong mã nguồn, nên ai mở được trang đều xem được.
- Khi mở bằng link, cần có mạng để tải ứng dụng.
- Thành viên thêm sau không tự được chia vào khoản chi cũ. Muốn chia, mở khoản đó và tích thêm người.
- Nhập file: chuyến đi trùng mã sẽ được thay bằng bản trong file, chuyến đang dùng chung và các chuyến khác giữ nguyên.

## Các file

| File | Việc làm |
|---|---|
| `index.html` | Khung trang, nạp các file còn lại |
| `style.css` | Màu sắc, bố cục |
| `logic.js` | Tính tiền và kiểm tra nhập liệu |
| `app.js` | Hiển thị màn hình, xử lý nút bấm, lưu trữ |
| `sync.js` | Đồng bộ dữ liệu của nhóm |
| `tai-khoan.js`, `qr-momo.png` | Tài khoản và mã QR nhận tiền |
| `firebase-config.js` | Cấu hình Firebase của bạn |
| `firebase-app-compat.js`, `firebase-firestore-compat.js` | Thư viện của Google (13.5.1), không sửa |
| `firestore.rules` | Quy tắc bảo mật để dán vào Firebase |
| `DONG-BO.md` | Hướng dẫn bật đồng bộ |
| `logic.test.js`, `sync.test.js` | Kiểm thử |
| `icon.png` | Biểu tượng ứng dụng |
| `CLAUDE.md` | Quy tắc của dự án, dành cho Claude và người sửa mã |

## Kiểm thử (không bắt buộc)
Cài Node.js, mở cửa sổ lệnh trong thư mục dự án, chạy `node --test`.
