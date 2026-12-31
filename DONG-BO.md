# Bật đồng bộ giữa các máy

Đồng bộ dùng Firestore, cơ sở dữ liệu của Google Firebase. Chỉ **một người** (chủ ứng dụng) cần làm các bước dưới đây, một lần duy nhất. Cả nhóm chỉ cần bấm link nhóm.

Tên nút trong Firebase có thể thay đổi đôi chút theo thời gian. Nếu tạo được bằng gói miễn phí **Spark** thì cứ giữ gói đó, không cần nâng cấp.

## Bước 1. Tạo dự án Firebase
1. Mở https://console.firebase.google.com, đăng nhập bằng tài khoản Google.
2. Tạo dự án mới, đặt tên `chia-tien-nhom`. Tắt Google Analytics vì không cần.

## Bước 2. Tạo cơ sở dữ liệu
1. Ở menu trái, vào **Databases & Storage → Firestore** (bản cũ: **Build → Firestore Database**), bấm **Create database**.
2. Nếu được hỏi phiên bản, chọn **Standard**.
3. Vị trí: chọn nơi gần Việt Nam, ví dụ Singapore (`asia-southeast1`). Sau này không đổi được.
4. Chọn **Production mode**, bấm **Create**.

## Bước 3. Dán quy tắc bảo mật
1. Trong Firestore, mở thẻ **Rules**.
2. Xóa hết nội dung cũ, dán toàn bộ nội dung file `firestore.rules`, bấm **Publish**.

Không chọn "Test mode" và không bỏ qua bước này: thiếu quy tắc thì hoặc không ghi được, hoặc ai cũng đọc được.

## Bước 4. Lấy cấu hình
1. Bấm bánh răng → **Project settings** → phần **Your apps** → biểu tượng web `</>`.
2. Đặt tên bất kỳ, không cần chọn Firebase Hosting, bấm **Register app**.
3. Sao chép đoạn trong ngoặc nhọn sau `const firebaseConfig =`.

## Bước 5. Điền cấu hình
Mở `firebase-config.js`, thay dòng cuối `window.FIREBASE_CONFIG = null;` bằng:

```js
window.FIREBASE_CONFIG = {
  apiKey: "...",
  authDomain: "...",
  projectId: "...",
  storageBucket: "...",
  messagingSenderId: "...",
  appId: "..."
};
```

Các giá trị này không phải mật khẩu, web nào dùng Firebase cũng để lộ chúng. Dữ liệu được bảo vệ bằng quy tắc ở Bước 3 và mã bí mật trong link nhóm. GitHub có thể gửi cảnh báo về `apiKey`, đó là chuyện bình thường.

## Bước 6. Tải lên GitHub
Tải các file sau vào **đúng thư mục đang chứa `index.html`**, file trùng tên sẽ được thay: `index.html`, `style.css`, `logic.js`, `app.js`, `icon.png`, `tai-khoan.js`, `qr-momo.png`, `sync.js`, `firebase-config.js`, `firebase-app-compat.js`, `firebase-firestore-compat.js`.

Dữ liệu đã nhập trên các máy vẫn còn, vì địa chỉ trang không đổi.

## Sử dụng
- **Người tạo (chỉ một người, một lần):** ở trang chủ bấm **Tạo link nhóm**, rồi **Sao chép link nhóm** gửi cho mọi người. Mọi chuyến đi và thành viên trên máy đó được đưa lên cùng.
- **Người khác:** bấm link là thấy hết, chuyến tạo sau cũng tự hiện. Không bấm **Tạo link nhóm** nữa, vì như vậy sẽ thành một nhóm khác.
- **Thêm vào Màn hình chính:** mở link nhóm bằng Safari hoặc Chrome trước, đứng ở trang chủ rồi mới thêm. Nếu đã có biểu tượng cũ: mở ứng dụng → **Vào nhóm** → dán link.
- **Máy đã có dữ liệu riêng:** khi vào nhóm, ứng dụng hỏi đưa lên nhóm hay để riêng trên máy đó.
- **Mất mạng khi đang mở ứng dụng:** vẫn ghi được, có mạng sẽ tự gửi.

## Cần biết
- Phải mở đúng **link nhóm** (có `#/nhom/...`). Mở địa chỉ trang không có mã trên máy mới thì chỉ thấy trang trống.
- Ai có link nhóm đều **xem và sửa** được mọi chuyến đi, và không thu hồi được link. Không đăng link công khai.
- Hai người cùng sửa **một** khoản chi: bản lưu sau được giữ. Sửa hai khoản khác nhau thì giữ cả hai.
- **Rời nhóm** chỉ gỡ dữ liệu trên máy đó. **Xóa chuyến đi** trong nhóm là xóa với mọi người.
- Khôi phục chuyến bị xóa nhầm: Firestore → thẻ **Data** → `groups` → mã nhóm → `trips` → mở mục có `deleted: true`, xóa trường `deleted`. Dữ liệu chuyến đó vẫn nằm trong `trips`.
- Hạn mức miễn phí khoảng 50.000 lượt đọc và 20.000 lượt ghi mỗi ngày, thừa cho nhóm bạn. Xem mức hiện hành tại https://firebase.google.com/pricing.
