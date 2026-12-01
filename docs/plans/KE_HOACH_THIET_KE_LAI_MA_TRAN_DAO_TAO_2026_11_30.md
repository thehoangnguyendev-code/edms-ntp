# Thiết kế lại Ma trận Đào tạo theo toàn bộ mục 5 của SOP.0003 (đề xuất, chưa sửa code)

Ngày: 2026-11-30. Phiên bản 2: thay bản đầu cùng ngày, vì bản đầu chỉ dựa vào mục 5.3.1.
Nguồn đã đọc: toàn bộ mục 3, 4 và 5 của `SOP.0003.02 Training_261014.md`; **lưu đồ mục 5.2** (`SOP.0003.02 Flowchart (muc 5.2).png`, GAP-TR-007 ghi là chưa đọc ảnh này); `APD.0011.02`; GAP-TR-007; DECISION_LOG (DEC-TRAINING-2026-11-27-01 đến -04); code và DB DEV.
Mức bằng chứng: đọc code và truy vấn DB DEV. Chưa xem trình duyệt. Đây không phải phê duyệt GMP; các điểm cần chủ sở hữu quyết định ở mục 6.

## 1. SOP mục 5 nói gì về ma trận

### 1.1 Lưu đồ 5.2: ma trận là điểm xuất phát của mọi luồng đào tạo

```
                 MA TRẬN ĐÀO TẠO (APD.0011, làm ở từng bộ phận)
        ┌──────────────┬───────────────┬──────────────┬────────────────┐
  Đào tạo đột xuất,  Đào tạo định kỳ   Ban hành SOP   Đào tạo ban đầu
  bên ngoài          └→ QA: Yêu cầu    mới            (nhân viên mới;
        │               đào tạo APD.0118    │          điều chuyển quay lại)
        └──────────────┴───────────────┴──────────────┘
   → Cấp mã đào tạo (FRM.0044) → Danh sách tham gia (APD.0117) → Soạn nội dung
   → Duyệt nội dung (bộ phận, QM) → Thực hiện → Đánh giá (APD.0009, 0117, 0108)
   → Bản giao việc (APD.0024, bộ phận) → Lưu hồ sơ (QA)
```

Hệ quả cho thiết kế: **ma trận phải là nguồn duy nhất mà bốn luồng đọc**; một thay đổi ở ma trận phải đi tiếp tới yêu cầu đào tạo, danh sách người, bản giao việc. Nếu hai nơi cùng nói "ai phải học gì" thì dữ liệu sẽ lệch nhau.

### 1.2 Các điều khoản của mục 5 có liên quan tới ma trận

| Mục | SOP | Ma trận phải làm được gì |
| --- | --- | --- |
| 5.1 nguyên tắc | Mọi nhân viên phải được đào tạo trước khi bắt đầu công việc, tuỳ vị trí công việc | Dòng ma trận gắn với **vị trí công việc**; người chưa đủ dòng của vị trí thì chưa được giao việc |
| 5.1.1 đào tạo ban đầu | Ba phần: an toàn và nội quy (HCNS), nguyên tắc chung GMP (QA), chuyên môn (đơn vị liên quan) | Mỗi dòng có **đơn vị đào tạo** (HCNS, QA, đơn vị) để lớp ban đầu chia buổi đúng |
| 5.1.2 hình thức | Tự đọc, tập trung, trực tuyến, thực hành; mỗi loại nội dung có hình thức gợi ý | Ma trận không bắt buộc ghi hình thức (APD.0011 không có cột này); hình thức chọn ở hoạt động đào tạo |
| 5.1.3 thời hạn | Tài liệu mới hoặc nâng phiên bản: nên đào tạo xong trong 10 ngày kể từ ngày phê duyệt | Ma trận cho biết ai phải học để tính hạn |
| 5.3.1 xây dựng | Trưởng đơn vị lập ma trận cho các vị trí theo APD.0011, trình các cấp phê duyệt; vị trí quản lý cấp cao do QA lập | Soạn, rà soát, duyệt có chữ ký; cột vị trí quản lý cấp cao chỉ QA sửa |
| 5.3.1 cập nhật | Khi: đổi mô tả công việc; đề nghị thay đổi sau rà soát hằng năm và **trước khi lập yêu cầu đào tạo hằng năm**; ban hành tài liệu cấp 1, 2, 3 (đánh giá tác động trước khi đào tạo) | Có đường vào từ ba nguồn này; nhắc rà soát hằng năm |
| 5.3.1 không cần đào tạo | Tài liệu cấp 4 (trừ khi quy định khác); thay đổi biên tập qua kiểm soát thay đổi | Ma trận chỉ chứa tài liệu cần đào tạo; tài liệu cấp 4 là ngoại lệ |
| 5.3.1 cấu trúc | Ba nhóm: chung cả nhà máy; chung từng bộ phận; danh mục quy trình theo vị trí | Ba khối rõ ràng, cùng một biểu mẫu APD.0011 |
| 5.3.2 yêu cầu đào tạo | QA lập; định kỳ theo thời hạn rà soát tài liệu; có ba nội dung bắt buộc hằng năm (GMP chung; toàn vẹn dữ liệu và vô trùng; xu hướng lỗi) | Cột **Annual training required** của dòng ma trận là đầu vào |
| 5.3.4 danh sách | Gồm tất cả nhân viên trong phạm vi đào tạo, kể cả người đang vắng | Phạm vi lấy từ ma trận |
| 5.3.8 bản giao việc | Lập khi nhân viên hoàn thành **tất cả** nội dung trong ma trận cho vị trí; cập nhật khi giao việc mới | Ma trận là điều kiện của bản giao việc |
| 5.3.10 hồ sơ | QA quản lý hồ sơ cá nhân APD.0014 | Hồ sơ đối chiếu với ma trận |
| 5.3.11 chuyển vị trí | Chuyển bộ phận: trưởng bộ phận tiếp nhận rà soát hồ sơ và xác định nội dung bổ sung; chuyển cơ sở: học như nhân viên mới | Khi đổi vị trí/bộ phận, hệ thống so hồ sơ với ma trận mới |
| Mục 3 | Trưởng ĐVLQ lập ma trận bộ phận mình; nhân viên QA được phân công chuẩn bị, rà soát ma trận của QA; **Trưởng phòng QA phê duyệt "ma trận đào tạo của toàn nhà máy"** | Xem điểm mơ hồ ở 1.3 |
| APD.0011.02 | Ghi chú: tệp được tạo trên hệ thống điện tử, loại Training, sub-type Training matrix, trách nhiệm theo mục 3 của SOP; một tệp cho mỗi bộ phận; có cột Annual (Yes/No); vị trí quản lý có thể ghi "các cấp quản lý" | Xem D5 |

### 1.3 Chỗ SOP mơ hồ (cần QA làm rõ, không tự suy diễn)

1. Mục 3: "ma trận đào tạo của toàn nhà máy" là (a) một **danh sách chung cho cả nhà máy**, hay (b) **tập hợp các ma trận bộ phận** do Trưởng phòng QA duyệt hết? Ví dụ trong 5.3.1 là một bảng duy nhất (chủ đề × vị trí, có dòng "Tất cả nhân viên"), nên SOP không bắt buộc một danh sách riêng. Danh sách chung riêng là **quyết định của chủ sở hữu ngày 2026-11-27 (C-a)**, không phải điều SOP viết.
2. Ai soạn phần chung cả nhà máy: SOP không nêu. Mục 3 chỉ nêu nhân viên QA được phân công lập yêu cầu đào tạo chung hằng năm.
3. "Trình các cấp phê duyệt" ở 5.3.1: những cấp nào.

## 2. Phần mềm hiện có đối chiếu với mục 5

Phần đã làm đúng (theo GAP-TR-007 và DEC-TRAINING-2026-11-27-03, nay đọc lại code): ba nhóm dòng; cột Annual; đơn vị đào tạo của dòng (V901); QA khoá cột vị trí quản lý cấp cao; soạn, rà soát, duyệt với ba người khác nhau và chữ ký; cập nhật từ màn Đánh giá tác động tài liệu; nhắc rà soát ma trận; yêu cầu đào tạo, lớp ban đầu và bản giao việc đọc ma trận hiệu lực qua một view duy nhất (`training_effective_requirements`); bản in APD.0011 từ mẫu Word.

Chỗ lệch hoặc khó dùng (đã kiểm trên code và DB DEV):

| # | Vấn đề | Bằng chứng |
| --- | --- | --- |
| P1 | Danh sách chung phải thuộc một bộ phận do người tạo chọn, hộp thoại tạo dùng chung với ma trận thường ("Mỗi bộ phận có một ma trận") | TM-FACTORY do **Injection WS** giữ |
| P2 | Danh sách chung không sửa được khi bộ phận giữ không có vị trí: màn hình hiện cảnh báo và không vẽ bảng | Injection WS có 0 vị trí; TM-FACTORY bản 1 Draft, 0 dòng. **Lỗi thật** |
| P3 | Danh sách chung hiện cột vị trí của bộ phận giữ dù áp cho mọi người | Màn hình phiên bản |
| P4 | **Ba cách nói "mọi người phải học"** chồng nhau: danh sách chung; dòng "khoá" của QA đẩy sang từng bộ phận; nhóm FACTORY_GENERAL và ô "Tất cả nhân viên" trong ma trận bộ phận | QC có 33 dòng nhóm FACTORY_GENERAL, RA 8, QA 1, chép vào từng ma trận |
| P5 | Người duyệt danh sách chung chọn tự do theo quyền; không gắn với Trưởng phòng QA (mục 3) | Không có ràng buộc riêng cho scope FACTORY ở bước duyệt |
| P6 | Danh sách ma trận chỉ hiện ma trận đã có; bộ phận chưa có ma trận không hiện | 3 trong 8 bộ phận chưa có |
| P7 | Nút "Tạo danh sách chung toàn nhà máy" không giải thích, lẫn với ma trận bộ phận trong một bảng | Ảnh màn hình |
| P8 | Màn ma trận bộ phận **đã có** dải cảnh báo vàng "N tài liệu đang chờ ma trận ... Mở Đánh giá tác động tài liệu" (ảnh 03 của tài liệu hướng dẫn), nhưng chưa có liên kết sang bước sau (yêu cầu đào tạo, lớp) và khối "chung toàn nhà máy" chỉ là chữ, không có đường dẫn sang danh sách chung | `TrainingMatrixVersionPage.tsx`; ảnh chụp DEV 2026-11-30 |
| P9 | Hộp thoại "Thêm SOP" của ma trận **không thấy** lọc hay cảnh báo theo cấp tài liệu (SOP: cấp 4 thường không cần đào tạo) | Không thấy mã xử lý cấp tài liệu ở trang ma trận; chưa kiểm hết các thành phần phụ |
| P10 | APD.0011.02 ghi tệp tạo trên hệ thống điện tử "loại Training, sub-type Training matrix"; phần mềm tạo tệp APD.0011 từ mẫu Word trong Quản lý Đào tạo, không thấy đăng ký thành tài liệu của Kiểm soát Tài liệu | `TrainingMatrixFormService`; chưa tìm thấy liên kết sang Document Control |

## 3. Đề xuất thiết kế

Nguyên tắc: (1) mỗi ý của SOP có đúng một chỗ trong phần mềm; (2) ba nhóm của 5.3.1 hiện thành ba khối; (3) ma trận được nối rõ với bước trước (đánh giá tác động, rà soát hằng năm) và bước sau (yêu cầu đào tạo, lớp, bản giao việc); (4) bốn luồng của lưu đồ đọc cùng một nguồn.

### 3.1 Cấu trúc nội dung (giữ, làm gọn)

- Giữ ba nhóm, cột Annual và đơn vị đào tạo.
- **Phần chung cả nhà máy**: một danh sách chung (theo quyết định C-a) thuộc phòng QA. Mỗi dòng: chủ đề hoặc SOP, đơn vị đào tạo, GMP, Annual, ghi chú. Không có cột vị trí. Nếu D1 chọn cách (b) thì thay bằng dòng "Tất cả nhân viên" trong từng ma trận (xem D1).
- **Phần chung của bộ phận** và **Quy trình theo vị trí**: giữ như hiện nay.

### 3.2 Vai trò và duyệt (theo mục 3)

| Bước | Ma trận bộ phận | Danh sách chung |
| --- | --- | --- |
| Soạn | Trưởng đơn vị (hoặc người được phân công); cột quản lý cấp cao do QA | Nhân viên QA được phân công |
| Rà soát | Người quản lý ma trận khác với người soạn (như hiện nay) | Người QA khác với người soạn |
| Duyệt | Như hiện nay; xem D1 | **Trưởng phòng QA** |

### 3.3 Màn hình

**Danh sách Ma trận**

```
Ma trận Đào tạo                                           [+ Ma trận bộ phận]
┌ Đào tạo chung cả nhà máy (SOP.0003 5.3.1) ─────────────────────────────┐
│ TM-FACTORY  ·  Phòng QA  ·  Hiệu lực: bản 3 (27/11)  ·  Nháp: không     │
│ 12 nội dung · áp dụng cho 214 người                  [Mở]  [Bản mới]    │
└─────────────────────────────────────────────────────────────────────────┘
Tìm [________]  Phiên bản [Tất cả v]  Tình trạng [Có / Chưa có ma trận v]
 STT  Ma trận  Bộ phận     Hiệu lực        Bản nháp     Thao tác
  1   TM-QA    QA          v5 (16/10)      v6 Draft     ⋮
  2   —        Production  Chưa có ma trận              ⋮  Tạo ma trận
```

**Một ma trận** (đường dẫn trên cùng cho thấy vị trí trong luồng 5.3.1)

```
Đánh giá tác động (2 đang chờ) → [MA TRẬN TM-QA v6 Draft] → Yêu cầu đào tạo → Hoạt động
Áp dụng cho 31 người · chưa đạt 4  ·  Bản hiệu lực: v5            [Quay lại] [Lưu] [Gửi duyệt]
▸ 1. Đào tạo chung cả nhà máy  (12 dòng, chỉ đọc, từ TM-FACTORY v3)        [Mở danh sách chung]
▾ 2. Đào tạo chung của bộ phận (applies to all positions)     [+ Thêm chủ đề]
     chủ đề | đơn vị đào tạo | hằng năm | GMP
▾ 3. Quy trình theo vị trí                                    [+ Thêm SOP]
     lưới SOP × vị trí (cột quản lý cấp cao khoá với người không phải QA)
```

Thứ tự nút ở đầu trang và cuối trang giống nhau (như đã làm ở chi tiết tài liệu).

### 3.4 Liên kết

- **Trước ma trận**: Đánh giá tác động (tài liệu mới cấp 1, 2, 3); nhắc rà soát hằng năm trước khi lập yêu cầu; đổi mô tả công việc (vị trí mới hoặc sửa). Mỗi nguồn dẫn thẳng vào đúng ma trận.
- **Sau ma trận**: bản hiệu lực cập nhật yêu cầu đào tạo (cột Annual), danh sách người của lớp và buổi (theo đơn vị), điều kiện bản giao việc, so sánh hồ sơ khi chuyển vị trí. Mỗi ma trận hiện số người áp dụng và số người chưa đạt.
- **Tài liệu cấp 4**: khi thêm SOP vào ma trận, nếu tài liệu là cấp 4 thì hiện cảnh báo "SOP.0003 5.3.1: thường không cần đào tạo", không chặn (cần D6).

### 3.5 Bỏ các cơ chế trùng (P4)

- Bỏ nút "Áp dụng dòng khoá cho mọi bộ phận" và cột Khoá của ma trận bộ phận.
- Bỏ lựa chọn nhóm "Đào tạo chung toàn nhà máy" trong hộp thoại thêm chủ đề của ma trận bộ phận.
- Dữ liệu cũ: các dòng nhóm FACTORY_GENERAL đã chép vào ma trận bộ phận chuyển vào danh sách chung bản nháp (gộp trùng theo chủ đề hoặc SOP) để QA rà soát và duyệt. Không xoá bản đã hiệu lực; dòng trùng chỉ gỡ ở bản kế tiếp của bộ phận sau khi danh sách chung có hiệu lực.

## 4. Thứ tự làm đề xuất

1. **Sửa P2, P3** (danh sách chung sửa được; ẩn cột vị trí). Nhỏ, không đổi nghiệp vụ; không phụ thuộc quyết định nào.
2. P1, P5 (QA giữ cố định, Trưởng phòng QA duyệt) sau D1, D2.
3. Giao diện 3.3 và liên kết 3.4 (P6, P7, P8).
4. P4 (bỏ cơ chế trùng, chuyển dữ liệu) sau D3, kèm kịch bản so sánh yêu cầu của từng người trước và sau.
5. P9, P10 sau D5, D6.
Mỗi bước có bản ghi thay đổi theo `08_ONE_CHANGE_RECORD_TEMPLATE.md`, kiểm tra API/DB trên DEV và test giao diện, ghi rõ điều chưa kiểm.

## 5. Không đề xuất (và lý do)

- Ghi hình thức đào tạo (tự đọc, tập trung...) vào dòng ma trận: SOP 5.1.2 gợi ý theo loại nội dung nhưng APD.0011 không có cột này; để người tổ chức chọn ở hoạt động.
- Làm riêng "đào tạo chung của bộ phận" bằng một ma trận khác: SOP xếp nó chung bảng với phần còn lại.

## 6. Quyết định cần chủ sở hữu (dòng đầu là đề xuất)

- **D1. Cách hiểu "ma trận toàn nhà máy" ở mục 3.**
  (a) Danh sách chung cho cả nhà máy, do Trưởng phòng QA duyệt; ma trận bộ phận duyệt như hiện nay (đề xuất, khớp quyết định C-a ngày 27/11).
  (b) Không có danh sách riêng; phần chung là dòng "Tất cả nhân viên" trong từng ma trận; mọi ma trận bộ phận đều do Trưởng phòng QA duyệt (đọc sát chữ mục 3).
  (c) Giữ nguyên hiện trạng, chỉ sửa lỗi.
- **D2.** (nếu chọn D1-a) Bộ phận giữ danh sách chung: cố định phòng QA (đề xuất) / vẫn cho chọn.
- **D3.** Bỏ cơ chế "dòng khoá đẩy sang mọi bộ phận" và nhóm toàn nhà máy trong ma trận bộ phận, chuyển dữ liệu theo 3.5 (đề xuất) / giữ cả hai.
- **D4.** Danh sách Ma trận hiện cả bộ phận chưa có ma trận (đề xuất) / chỉ ma trận đã có.
- **D5.** Tệp APD.0011: giữ như hiện nay, tạo từ mẫu Word trong Quản lý Đào tạo và lưu làm hồ sơ (đề xuất, chờ QA xác nhận đáp ứng ghi chú của APD.0011.02) / đăng ký thêm thành tài liệu loại Training, sub-type Training matrix trong Kiểm soát Tài liệu khi ma trận có hiệu lực.
- **D6.** Cấp tài liệu trong ma trận: chỉ cảnh báo cho tài liệu cấp 4 (đề xuất) / chặn / không làm. Cần kiểm tra trước dữ liệu cấp tài liệu có sẵn trong phần mềm hay không.
- **D7 (gửi QA sửa SOP).** Mục 3: làm rõ "ma trận toàn nhà máy"; ai soạn phần chung; các cấp phê duyệt ma trận.
