> Lưu ý: các ô chọn ở Mục 7 của file này **không dùng để quyết định**. Nhiều điểm đã được chốt trước đó.
> Tick tại [KE_HOACH_TRAINING_QUYET_DINH_2026_12_15.md](KE_HOACH_TRAINING_QUYET_DINH_2026_12_15.md).

# Kế hoạch kỹ thuật / Đặc tả yêu cầu — Module Đào tạo (eQMS)

Người lập: Agent 1 (Business Analyst và QA rà soát). Ngày: 15/12/2026.
Cơ sở: SOP.0003 v2.0.0 (hiệu lực 19/10/2026) và các biểu mẫu của SOP. Tài liệu này KHÔNG dựa trên mã nguồn.
Tài liệu này chưa phải phê duyệt GMP. Các điểm ở Mục 7 cần chủ sở hữu/QA quyết định.

## 0. Nguồn đọc, quy ước, chỗ chưa chắc

### 0.1 Đã đọc

| Tài liệu | Phiên bản | Cách đọc |
|---|---|---|
| SOP.0003 Đào tạo (`TRAINING_2.0.0.pdf`) | 2.0.0 | Toàn bộ bản text; kiểm lại bằng ảnh các trang 2, 7, 8, 10 (lưu đồ), 15, 16, 18 |
| APD.0009, 0014, 0024, 0108, 0117, 0118; FRM.0007 | theo file | Ảnh trang PDF |
| APD.0011 | 3.0.0 | Ảnh trang PDF |
| FRM.0044 | 1.0.0 | Ảnh trang 2–3, text trang 18–22 (các trang là cùng một bảng trống) |
| `annex-tokenized/*.docx` (0011, 0014, 0024, 0108, 0117, 0118) | — | Đọc cấu trúc từng ô. Đây là mẫu đã gắn token cho phần mềm, không phải file Word gốc. PDF là bản chuẩn |
| SOP.0001 (mục 5.3.1–5.3.3), SOP.0013 (mục 5.10–5.11) | 2.0.0 | Chỉ phần liên quan đào tạo |

### 0.2 Không dùng / không đọc được

- APD.0116: không áp dụng theo quyết định của chủ sở hữu.
- Thư mục `draft/` (bản nháp SOP.0003 v3.0.0, file chạy thử): không phải tài liệu hiệu lực, không đọc.
- SOP.0025 (Quản lý nhà cung cấp), RA/QA/2023/009 (đánh giá tần suất đào tạo): không có trong thư mục. **Chưa kiểm chứng được** nội dung về đào tạo bên ngoài và tần suất.
- Không có file Excel nào. SOP/APD.0014 nói hồ sơ cá nhân lập dạng Excel, nhưng chỉ có mẫu PDF/DOCX.

### 0.3 Cột "Mức"

| Ký hiệu | Nghĩa |
|---|---|
| **P** | SOP viết "phải", "bắt buộc", "shall/must" |
| **TN** | SOP giao trách nhiệm ("có trách nhiệm", "đảm bảo") |
| **M** | Câu mô tả, không có "phải" |
| **N** | SOP viết "nên" (khuyến nghị) |
| **BM** | Chỉ có trên biểu mẫu |

Phần mềm cần thực thi P, TN, BM. Với M: làm đúng theo mô tả, nhưng không nên tự thêm khoá cứng. Với N: cảnh báo, không chặn.

### 0.4 Điểm không thống nhất trong tài liệu (QA nên sửa ở lần cập nhật tài liệu)

| # | Nội dung | Nguồn |
|---|---|---|
| D1 | Người ký tên trên tài liệu: VN "được xem là đã đào tạo ban đầu"; EN "shall give initial training" (là người đào tạo). Hai nghĩa khác nhau (xem OP-01) | SOP 5.1 |
| D2 | Nội dung/bài kiểm tra: VN "xem xét và phê duyệt" bởi Trưởng đơn vị và Trưởng phòng QA; EN chỉ "conduct a review"; lưu đồ ghi "Departments, QM" duyệt | SOP 5.3.5, 5.2 |
| D3 | Đào tạo ban đầu: §3 giao Trưởng đơn vị; §5.3.3 giao QA cấp mã và tổ chức; §5.1.1 chia 3 phần HCNS / QA / ĐVLQ | SOP 3, 5.1.1, 5.3.3 |
| D4 | Điểm đạt: SOP "phải qua 70%"; APD.0009 "≥ 7 điểm (thang 10)". Đề nghị hiểu là ≥ 70% | SOP 5.3.7, APD.0009 |
| D5 | Chân trang APD.0118 (PDF) ghi "APD.0027 (version 2.0.0)"; mã đúng là APD.0118 v1.0.0 | APD.0118 |
| D6 | Ghi chú APD.0011: VN "TRN", EN "TRM" | APD.0011 |
| D7 | Xác nhận tự đọc: VN "Xác nhận bởi trưởng phòng"; EN "Verbally confirmation"; nhưng APD.0108 yêu cầu Trưởng phòng ký | SOP 5.1.2, APD.0108 |
| D8 | §3 dòng Trưởng phòng QA: VN "đào tạo định kỳ, tài liệu mới và tài liệu QA"; EN "Participate in training related to GMP and QA SOP" | SOP 3 |
| D9 | APD.0009 mục "Loại đào tạo" chỉ có 4 loại: lần đầu, lại, định kỳ, đột xuất. Không có "bên ngoài" và "tài liệu mới/nâng phiên bản" như lưu đồ | APD.0009, SOP 5.2 |
| D10 | SOP dùng lẫn "Trưởng đơn vị", "Trưởng bộ phận", "Trưởng phòng" cho người đứng đầu đơn vị | toàn SOP |

---

## 1. Yêu cầu

Viết tắt: AC = tiêu chí chấp nhận. Biên = trường hợp biên chính.

### 1.1 Nguyên tắc chung và phân loại

| ID | Nguồn | Yêu cầu | Mức | AC | Biên |
|---|---|---|---|---|---|
| REQ-TR-001 | 5.1 | Mọi nhân viên phải được đào tạo về lĩnh vực của mình trước khi bắt đầu công việc; theo vị trí công việc | P | Hệ thống chỉ ra được, cho từng người và từng vị trí, mục nào trong ma trận chưa đạt | Nhiều vị trí; vị trí chưa có ma trận; người mới chưa gán vị trí |
| REQ-TR-002 | 5.1; 5.3.8 | Trưởng đơn vị đảm bảo nhân viên được đào tạo phù hợp trước khi giao hoạt động độc lập | TN | Khi lập bản giao việc, thấy rõ mục còn thiếu | Giao việc tạm dưới giám sát |
| REQ-TR-003 | 5.1 | Giảng viên: đã được đào tạo GMP; được đào tạo đủ chuyên môn; là người soạn/rà soát/phê duyệt tài liệu, hoặc Trưởng bộ phận/giám sát viên đã được đào tạo SOP đó | P (yêu cầu) | Khi chọn giảng viên, hiện kết quả 3 điều kiện; lưu căn cứ | Giảng viên bên ngoài; tài liệu phiên bản 1 chưa ai "đã được đào tạo" |
| REQ-TR-004 | 5.1 (VN) | Người ký tên trên tài liệu được xem là đã đào tạo ban đầu về tài liệu (chờ OP-01) | M | Theo quyết định OP-01; nếu ghi nhận thì có bản ghi nguồn "người ký tài liệu" | Người ký đã nghỉ; phiên bản mới có người ký khác |
| REQ-TR-005 | 5.1.1; 4.2 | Phân loại: Nội bộ (Ban đầu, Định kỳ, Đột xuất) và Bên ngoài (chủ động, bị động). Đào tạo lại = lặp lại khi lần trước không đạt | M | Mỗi hoạt động có đúng một loại, lưu bằng mã máy | "Lại" vừa là loại, vừa là lần làm lại của một người |
| REQ-TR-006 | 5.1.1 | Đào tạo ban đầu gồm 3 phần: an toàn lao động + nội quy/chính sách (HCNS); nguyên tắc chung GMP (QA); chuyên môn công việc (ĐVLQ) | M | Người mới chỉ "xong đào tạo ban đầu" khi đủ 3 phần | Một đơn vị chưa tổ chức; người chuyển từ cơ sở khác |
| REQ-TR-007 | 5.1.1; 5.3.7 | Định kỳ theo Yêu cầu đào tạo, áp dụng cho nhân viên đang làm việc | M | Danh sách lấy từ nhân viên đang làm, gồm cả người nghỉ tạm (REQ-TR-034) | Người nghỉ việc giữa kỳ |
| REQ-TR-008 | 5.1.1 | Đột xuất khi: trách nhiệm/công việc/khu vực mới; kết quả đánh giá nội bộ/bên ngoài; ban hành/sửa SOP; CAPA/kiểm soát thay đổi; khách thăm quan; cần thiết hoặc vắng trên 6 tháng; cập nhật kiến thức, kỹ năng. Danh sách không giới hạn | M | Ghi được lý do phát sinh và số tham chiếu (CAPA, CC, đánh giá) | Nhiều lý do cho một hoạt động |
| REQ-TR-009 | 5.1.1 | Khách thăm quan: đơn vị hướng dẫn thay bảo hộ, hành vi phòng sạch, kiểm soát ra vào, giám sát | M | Ghi được lượt hướng dẫn khách (OP-18) | Khách không có tài khoản; nhà thầu tạm thời |
| REQ-TR-010 | 5.1.1; 5.3.3; APD.0117 | Đào tạo bên ngoài: người ngoài công ty thực hiện; chọn đơn vị theo SOP.0025; hồ sơ chỉ ghi tên đơn vị/cá nhân đào tạo | M | Trường giảng viên nhận tên ngoài hệ thống | Đơn vị không trong danh sách nhà cung cấp |

### 1.2 Hình thức và thời hạn

| ID | Nguồn | Yêu cầu | Mức | AC | Biên |
|---|---|---|---|---|---|
| REQ-TR-011 | 5.1.2 | 4 hình thức: Tự đọc (APD.0108); Tập trung (tự luận/trắc nghiệm, APD.0009); Kết hợp trực tuyến (như tập trung); Thực hành (checklist APD.0009 + quan sát thao tác thực, tại nơi làm việc) | M | Hình thức quyết định mẫu đánh giá mặc định | Một hoạt động nhiều hình thức theo buổi (APD.0117 có cột Hình thức theo dòng) |
| REQ-TR-012 | 5.1.2 | Gợi ý áp dụng: tự đọc cho chính sách, quy định đơn giản, nâng phiên bản thay đổi nhỏ, định kỳ SOP; tập trung/kết hợp cho GMP, CAPA/sai lệch, pháp lý, chủ đề hằng năm, SOP mới và phiên bản ảnh hưởng luồng quy trình; thực hành cho vận hành thiết bị, sản xuất | M | Gợi ý, không khoá | Thay đổi nhỏ nhưng ảnh hưởng luồng |
| REQ-TR-013 | 5.3.7 | Giảng viên chọn hình thức đánh giá theo loại và hình thức đào tạo | M | Chọn được: bài kiểm tra, checklist, tự đọc xác nhận | Đào tạo không kiểm tra (hướng dẫn khách, bên ngoài) |
| REQ-TR-014 | 5.1.3 | Tài liệu mới/nâng phiên bản: nên hoàn thành đào tạo trong 10 ngày từ ngày phê duyệt | N | Có hạn = ngày duyệt + 10; quá hạn thì cảnh báo, không chặn | Ngày nghỉ (OP-13); người vắng dài |

### 1.3 Mã đào tạo (FRM.0044)

| ID | Nguồn | Yêu cầu | Mức | AC | Biên |
|---|---|---|---|---|---|
| REQ-TR-015 | 5.1.4 | Trước mỗi hoạt động phải cấp mã `TRN/DC/YY-XXX` (DC = mã đơn vị tổ chức/quản lý; YY = 2 số cuối năm; XXX = số tăng dần) | P | Không hoạt động nào diễn ra không có mã; mã duy nhất, máy chủ cấp, không dùng lại | Cấp đồng thời; qua năm mới; quá 999 |
| REQ-TR-016 | 5.1.4; 4.2 | Một mã có thể: (a) nhiều chủ đề, nhiều ngày, cùng một đơn vị tổ chức; hoặc (b) một chủ đề, một/nhiều buổi | M | Hoạt động có 1..n buổi; buổi có chủ đề, giảng viên, nhóm học viên | Buổi khác đơn vị tổ chức thì phải mã khác |
| REQ-TR-017 | 5.1.4; 5.3.7 | Đào tạo bổ sung cho người vắng: giữ mã gốc + hậu tố a, b, c; mỗi đợt bổ sung là một dòng riêng trong sổ; một danh sách riêng | P | Bổ sung tạo dòng mới, liên kết mã gốc, chỉ gồm người vắng | Vắng cả đợt bổ sung (b, c...); quá z |
| REQ-TR-018 | 5.1.4; 5.3.3 | Mỗi bộ phận theo dõi việc cấp mã trong sổ (FRM.0044) | TN | Xem/xuất sổ theo bộ phận, đủ 6 cột | Mã đã cấp nhưng bị huỷ vẫn phải còn trong sổ |
| REQ-TR-019 | 5.3.3 | Ban đầu + định kỳ: QA cấp mã và tổ chức. Đột xuất + bên ngoài: bộ phận phát sinh nhu cầu (ví dụ bộ phận ban hành SOP) | TN | Quyền cấp mã theo loại và phạm vi đơn vị | Xem D3 (đào tạo ban đầu) |
| REQ-TR-020 | 5.3.3 | Hoãn/dời buổi: được dùng lại mã đã mở; lý do hoãn phải ghi vào mục Ghi chú của sổ | P (EN "shall be recorded") | Dời lịch bắt buộc nhập lý do; lý do hiện trong sổ; lịch cũ còn trong lịch sử | Dời nhiều lần |

### 1.4 Ma trận đào tạo (APD.0011)

| ID | Nguồn | Yêu cầu | Mức | AC | Biên |
|---|---|---|---|---|---|
| REQ-TR-021 | 3; 5.3.1 | Trưởng đơn vị lập ma trận cho các vị trí của đơn vị, dựa trên mô tả công việc, theo APD.0011, trình các cấp phê duyệt | TN | Ma trận theo đơn vị; không hiệu lực khi chưa duyệt | Đơn vị mới; vị trí không có mô tả công việc |
| REQ-TR-022 | 3 | Nhân viên QA được phân công chuẩn bị và rà soát ma trận của QA; Trưởng phòng QA phê duyệt ma trận toàn nhà máy | TN | Người duyệt có quyền phê duyệt ma trận; chữ ký điện tử | Trưởng phòng QA tự lập (Mục 6) |
| REQ-TR-023 | 5.3.1 | Ma trận cho quản lý cấp cao (QM, Giám đốc/Quản lý sản xuất) do QA lập | M | Chỉ người có quyền của QA sửa được phần này | Người vừa là vị trí cấp cao vừa là trưởng đơn vị |
| REQ-TR-024 | 5.3.1 | Phải cập nhật khi: đổi mô tả công việc; có yêu cầu sau rà soát hằng năm (trước khi lập yêu cầu đào tạo); ban hành mới tài liệu cấp 1, 2, 3 | P | Sự kiện tạo việc "cần cập nhật ma trận" cho đơn vị liên quan | Nâng phiên bản (SOP không nêu trong mục này) |
| REQ-TR-025 | 5.3.1 | Khi ban hành tài liệu cấp 1–3: bộ phận chịu trách nhiệm và bộ phận liên quan phải đánh giá tác động đào tạo, xác định vị trí, cập nhật ma trận TRƯỚC khi lập/triển khai yêu cầu đào tạo cho tài liệu | P | Có bản ghi đánh giá tác động (ai, khi nào, kết quả, vị trí) | Không vị trí nào cần đào tạo |
| REQ-TR-026 | 5.3.1 | Có thể không cần đào tạo: tài liệu cấp 4 (trừ khi quy định khác/đánh giá thấy cần); thay đổi biên tập theo đánh giá tác động trong Kiểm soát thay đổi | M | Chọn "không đào tạo" phải có lý do + tham chiếu | Cấp 4 nhưng cần đào tạo |
| REQ-TR-027 | 5.3.1; APD.0011 | Nội dung: đào tạo chung toàn nhà máy; chung theo bộ phận; SOP theo từng vị trí. Cột: STT, số SOP, chủ đề/tên SOP, các vị trí, "Đào tạo hằng năm (Có/Không)" | BM | Xuất đúng mẫu; "Tất cả nhân viên" và "Cấp quản lý" là đối tượng chọn được | Chủ đề không gắn SOP (PCCC, VSATTP) |
| REQ-TR-028 | APD.0011 ghi chú | Ma trận là tài liệu loại TRN, subtype Training matrix trong EDMS. Chuẩn bị/rà soát/phê duyệt theo §3 SOP.0003. Sửa đổi không gắn Kiểm soát thay đổi thì chỉ ghi trong lịch sử sửa đổi | BM | Ma trận có mã, phiên bản, lịch sử sửa đổi, chữ ký | Một đơn vị một ma trận hiệu lực tại một thời điểm |

### 1.5 Yêu cầu đào tạo (APD.0118)

| ID | Nguồn | Yêu cầu | Mức | AC | Biên |
|---|---|---|---|---|---|
| REQ-TR-029 | 5.3.2 | QA lập theo APD.0118; chỉ bắt buộc cho đào tạo định kỳ hằng năm và đào tạo tài liệu sau rà soát định kỳ. Loại khác không cần phiếu | M (quy tắc áp dụng) | Đột xuất/ban đầu/bên ngoài tạo được mà không cần phiếu | Một hoạt động vừa đột xuất vừa thuộc kế hoạch |
| REQ-TR-030 | 5.3.2; 3; APD.0118 | Người lập: Điều phối viên đào tạo (QA được phân công). Rà soát: Trưởng phòng QA. Phê duyệt: QM | BM/TN | 3 chữ ký theo thứ tự, 3 người khác nhau | Vắng mặt người duyệt (OP-09) |
| REQ-TR-031 | 5.3.2 | Nội dung hằng năm: GMP chung; toàn vẹn dữ liệu và kỹ thuật vô trùng; xu hướng lỗi từ đánh giá, khiếu nại, OOS, CAPA, quan sát tại xưởng | M | Phiếu mới gợi ý các nhóm này | Thiếu một nhóm: cảnh báo, không chặn |
| REQ-TR-032 | 5.3.2 | Phiếu năm sau phải được lập và phê duyệt trước 31/12 | P | Nhắc trước hạn; quá hạn hiển thị trễ | Duyệt đúng ngày 31/12; bị từ chối sát hạn |
| REQ-TR-033 | 5.3.2 | Tần suất đào tạo định kỳ tài liệu theo thời hạn rà soát. Sau rà soát xong, QA lập phiếu; lập và duyệt chậm nhất ngày cuối của tháng hoàn thành rà soát. Bản sao phiếu đã duyệt gửi bộ phận liên quan | P (hạn) / M (gửi) | Có hạn tự tính; duyệt xong thì gửi/cho xem bản sao | Rà soát xong ngày cuối tháng; tài liệu bị huỷ sau rà soát |

### 1.6 Danh sách, nội dung, thực hiện

| ID | Nguồn | Yêu cầu | Mức | AC | Biên |
|---|---|---|---|---|---|
| REQ-TR-034 | 5.3.4 | Danh sách phải gồm tất cả nhân viên thuộc phạm vi, kể cả người vắng (thai sản, nghỉ phép, lý do khác) | P | Danh sách sinh từ phạm vi; không loại người vì đang nghỉ; bỏ tên thủ công phải có lý do | Người đã nghỉ việc; tài khoản bị khoá |
| REQ-TR-035 | 5.3.4; 3 | Đơn vị tổ chức phối hợp đơn vị liên quan lập danh sách APD.0117; phải lập và thông báo cho người tham gia trước buổi | P | Không ghi được điểm danh khi danh sách chưa lập/chưa thông báo | Thêm người tại chỗ (OP-15) |
| REQ-TR-036 | 5.3.4; 5.1.2 | Tự đọc dùng danh sách APD.0108 | M | Hoạt động tự đọc in ra APD.0108, không phải 0117 | Hoạt động trộn tự đọc và lớp học |
| REQ-TR-037 | 5.3.5 | Giảng viên chuẩn bị tài liệu trước buổi; SOP đúng bản đã duyệt; nội dung CC/CAPA theo bản đã duyệt; nội dung trích hướng dẫn thì lưu cùng hồ sơ đào tạo | TN | Vật liệu gắn phiên bản tài liệu đã duyệt; lưu kèm hoạt động | Tài liệu đổi phiên bản trước buổi |
| REQ-TR-038 | 5.3.5 | Bài kiểm tra theo APD.0009; Trưởng đơn vị liên quan và Trưởng phòng QA rà soát và phê duyệt (SOP viết "xem xét và phê duyệt") | M (xem D2) | Không tổ chức khi nội dung/bài thi chưa duyệt | Giảng viên chính là người duyệt (OP-07) |
| REQ-TR-039 | 5.3.6 | Trước buổi: báo HCNS chuẩn bị địa điểm, phương tiện; báo bộ phận chuẩn bị thiết bị (thực hành); báo học viên và giảng viên thời gian, địa điểm, nội dung | M | Có thông báo cho 3 nhóm; dời lịch thì gửi lại | Không có địa điểm (tự đọc) |
| REQ-TR-040 | 5.3.6 | Giảng viên chỉ dùng nội dung đã duyệt; đào tạo theo nội dung trong yêu cầu đào tạo | TN | Chỉ chọn được vật liệu đã duyệt | Sửa vật liệu sau duyệt phải duyệt lại |
| REQ-TR-041 | 5.3.6 | Lần đầu ban hành (version 01): đơn vị soạn thảo đào tạo cho mình và các đơn vị liên quan. Định kỳ/nâng phiên bản: Trưởng đơn vị liên quan đào tạo cho đơn vị mình | TN | Đơn vị tổ chức mặc định theo quy tắc này | Tài liệu của QA; đơn vị soạn thảo bị giải thể |
| REQ-TR-042 | 5.3.6 | Sau đào tạo, đơn vị tổ chức gửi danh sách cho QA; SOP mới/nâng phiên bản phải gửi ngay trong ngày | P | Có nút/hành động "gửi QA" có mốc giờ; trễ trong ngày được đánh dấu | Buổi kết thúc khuya; nhiều buổi nhiều ngày |
| REQ-TR-043 | 5.3.6; SOP.0001 5.3.2–5.3.3 | QA cập nhật ngày hoàn thành đào tạo trên phần mềm trong ngày nhận danh sách; ngày hiệu lực tài liệu = ngày hoàn thành đào tạo thực tế; bản in đào tạo có watermark "For only information" | P/TN | Cập nhật có chữ ký; tài liệu chuyển Ready for publishing | Còn người vắng/trượt (OP-02) |
| REQ-TR-044 | 5.3.6 | Không xong trong tháng đã đăng ký thì bắt buộc dời sang tháng ngay sau | P | Dòng phiếu quá tháng được dời sang tháng kế, có lý do, giữ tháng gốc | Tháng 12; lại trễ tiếp (OP-11) |

### 1.7 Điểm danh, đánh giá

| ID | Nguồn | Yêu cầu | Mức | AC | Biên |
|---|---|---|---|---|---|
| REQ-TR-045 | 5.3.7 | Học viên trực tuyến (hình thức kết hợp): giảng viên ghi "Trực tuyến" vào cột Ký tên | M | Trạng thái điểm danh "Trực tuyến" riêng, do giảng viên ghi | Online rồi mất kết nối |
| REQ-TR-046 | 5.3.7 | Người có trong danh sách gốc mà vắng phải ghi rõ "Vắng mặt" trên danh sách gốc | P | Không đóng buổi khi còn người chưa có trạng thái | Đến muộn/về sớm |
| REQ-TR-047 | 5.3.7 | Phải bố trí đào tạo lại cho người vắng, bằng danh sách riêng, mã theo 5.1.4 | P | Mỗi người vắng có việc mở đến khi đã học bù hoặc được đóng có lý do | Nghỉ việc; nghỉ dài (OP-06) |
| REQ-TR-048 | 5.3.7 | Kiểm tra: giảng viên chấm cuối đợt theo bài đã chuẩn bị | M | Kết quả có người chấm, ngày, điểm | Nhiều giảng viên |
| REQ-TR-049 | 5.3.7; APD.0009 v2.0.0 | Học viên ký xác nhận tất cả các trang bài kiểm tra; chân trang có số đào tạo và chữ ký | M/BM | Bản ghi điện tử: chữ ký bao toàn bộ bài; bản in có chân trang mỗi trang trừ trang cuối | Bài giấy tải lên thiếu trang |
| REQ-TR-050 | 5.3.7; APD.0009 | Đạt khi ≥ 70% tổng điểm; không đạt phải đào tạo lại | P | 6,99 trượt; 7,00 đạt | Làm tròn; checklist (OP-03) |
| REQ-TR-051 | 5.3.7 | Trượt lần đầu: tạm ngừng việc; giảng viên sắp xếp huấn luyện lại; việc đào tạo lại ghi trong bài kiểm tra; kết quả tổng hợp theo APD.0009 | P (xử trí) | Người trượt bị đánh dấu "tạm ngừng" cho nội dung đó; Trưởng đơn vị được báo; giữ cả bài trượt và bài đạt | Trượt nhiều lần (OP-04) |
| REQ-TR-052 | 5.3.7 | Tự đọc: nhân viên xác nhận bằng ký APD.0108; QA phải ghi vào hồ sơ cá nhân dựa trên APD.0108 | P | Ký điện tử của chính người đọc; Trưởng phòng xác nhận; sau đó vào hồ sơ | Ký khi chưa mở tài liệu |
| REQ-TR-053 | 5.3.7 | Đơn vị tổ chức phải gửi kết quả cho QA để hoàn thiện hồ sơ và cập nhật hồ sơ cá nhân trong 7 ngày làm việc (APD.0014) | P | Hạn tự tính; nhắc và đánh dấu trễ | Lịch nghỉ lễ; học bù (OP-14) |
| REQ-TR-054 | APD.0117 mục 4–6 | Người lập xác nhận danh sách trước đào tạo; giảng viên xác nhận tham dự từng buổi; DCO-QA xác nhận hoàn thành sau khi đánh giá xong | BM | 3 chữ ký đúng thứ tự; DCO-QA không ký khi còn kết quả trống | Người vắng chuyển sang đợt bổ sung không được chặn đợt gốc |

### 1.8 Giao việc, chữ ký mẫu, hồ sơ, chuyển vị trí

| ID | Nguồn | Yêu cầu | Mức | AC | Biên |
|---|---|---|---|---|---|
| REQ-TR-055 | 5.3.8 | Trưởng đơn vị lập bản giao việc (APD.0024) khi nhân viên hoàn thành TẤT CẢ mục ma trận của vị trí | M (điều kiện rõ) | Kiểm tra đủ điều kiện; thiếu thì liệt kê | Ma trận đổi sau khi đã giao việc; nhiều vị trí |
| REQ-TR-056 | 5.3.8 | Phải cập nhật khi được giao việc mới | P (EN "must") | Đổi vị trí tạo việc lập bản mới; tăng "Lần ban hành"; bản cũ giữ lại | Kiêm nhiệm (bổ sung vị trí) |
| REQ-TR-057 | 5.3.8 | Bản giao việc phải chỉ rõ: mô tả vị trí, quyền hạn, trách nhiệm và mô tả công việc | P | Không trình ký khi thiếu một trong ba | — |
| REQ-TR-058 | 5.3.8; APD.0024 | Trưởng đơn vị và nhân viên ký. Người nhận là trưởng đơn vị/QM/QP thì ghi chức danh người giao | M/BM | 2 chữ ký điện tử; chức danh người giao hiển thị | Nhân viên từ chối ký |
| REQ-TR-059 | 5.3.9 | Nhân viên mới hoặc đổi chữ ký: đơn vị thu chữ ký mẫu (FRM.0007) | M | Người mới có việc mở "đăng ký chữ ký mẫu" | Chỉ dùng chữ ký điện tử (OP-16) |
| REQ-TR-060 | 5.3.9 | Chữ ký duy nhất cho mỗi người tại một thời điểm; không chỉ viết tên; thay đổi phải được phê duyệt trước khi áp dụng | P | Một mẫu hiệu lực/người; mẫu mới chỉ dùng sau duyệt; giữ mẫu cũ | Trùng nét; kiểm "không chỉ viết tên" là việc của người xác nhận |
| REQ-TR-061 | 5.3.9 | Trưởng đơn vị xác nhận chữ ký nhân sự của mình | M | Có xác nhận của Trưởng đơn vị trên mẫu | Chữ ký của chính Trưởng đơn vị (OP-08) |
| REQ-TR-062 | 5.3.10 | QA quản lý hồ sơ đào tạo từng người (APD.0014), cập nhật liên tục, gửi bản mềm cho đơn vị; in hằng năm hoặc khi yêu cầu | M/TN | Hồ sơ tự cập nhật; Trưởng đơn vị xem được người của mình; in được bản có chữ ký Người chuẩn bị + Trưởng phòng QA | Người chuyển đơn vị: ai được xem |
| REQ-TR-063 | 5.3.10 | Nơi lưu gốc là QA cho 0009, 0007, 0024, 0014, 0108, 0117, 0118; bản sao cho đơn vị: 0007, 0024, 0118 | M | Đơn vị xem/tải được 3 loại có bản sao | — |
| REQ-TR-064 | 5.3.10 | Giữ hồ sơ cũ cùng hồ sơ mới; lưu ít nhất 10 năm từ khi người đó không còn làm việc | P | Không xoá được hồ sơ; mốc 10 năm tính từ ngày nghỉ việc | Nghỉ rồi quay lại: tính lại từ lần nghỉ sau |
| REQ-TR-065 | 5.3.11 | Chuyển bộ phận: Trưởng bộ phận tiếp nhận và nhân viên được phân công rà soát hồ sơ để xác định đào tạo bổ sung; nhân viên được phân công tổ chức đào tạo công việc mới | M (EN "shall") | Đổi bộ phận tạo việc rà soát, có danh sách thiếu (ma trận mới trừ đã đạt) | Đổi vị trí trong cùng bộ phận; chuyển đi rồi chuyển lại |
| REQ-TR-066 | 5.3.11 | Chuyển địa điểm/cơ sở: trưởng bộ phận cũ gửi bản sao hồ sơ; tại cơ sở mới đào tạo như nhân viên mới | M (EN "shall") | Tạo lại bộ đào tạo ban đầu; hồ sơ cũ được chuyển/cho xem | Hai cơ sở cùng một hệ thống |

---

## 2. Trạng thái và chuyển trạng thái

Ký hiệu: **[SOP]** = SOP/biểu mẫu đòi hỏi. **[ĐX]** = đề xuất kỹ thuật, SOP không nói. Mã trạng thái dùng mã máy, không dùng chữ hiển thị.

Quy tắc chung [ĐX]: mọi từ chối/huỷ/dời/làm lại phải có lý do; không xoá bản ghi; huỷ chỉ khi chưa phát sinh bằng chứng đào tạo.

### 2.1 Ma trận đào tạo
`DRAFT → PENDING_REVIEW → PENDING_APPROVAL → EFFECTIVE → SUPERSEDED/OBSOLETE`

| Từ → đến | Ai | Ghi chú |
|---|---|---|
| (mới) → DRAFT | Trưởng đơn vị; QA được phân công (QA, cấp cao) | [SOP] |
| DRAFT → PENDING_REVIEW | Người soạn | [SOP] "trình các cấp phê duyệt" |
| PENDING_REVIEW → PENDING_APPROVAL | Người rà soát | [BM] APD.0011 có rà soát; ai rà soát: OP-10 |
| PENDING_APPROVAL → EFFECTIVE | Trưởng phòng QA | [SOP] |
| PENDING_* → DRAFT (từ chối) | Người rà soát/duyệt | [SOP.0001] bị từ chối quay về Draft |
| EFFECTIVE → (phiên bản mới DRAFT) | Người soạn | [SOP] khi có 1 trong 3 sự kiện; bản cũ còn hiệu lực đến khi bản mới hiệu lực |
| EFFECTIVE → SUPERSEDED | Hệ thống | [ĐX] |

### 2.2 Yêu cầu đào tạo
`DRAFT → PENDING_REVIEW (TP QA) → PENDING_APPROVAL (QM) → APPROVED → COMPLETED`

- [BM] 3 chữ ký. [SOP] APPROVED thì gửi bản sao cho bộ phận.
- Từ chối → DRAFT [ĐX].
- Dòng phiếu: `PLANNED → CODED → DONE`; `PLANNED → POSTPONED (sang tháng kế)` [SOP]; `CANCELLED` [ĐX, OP-11].
- Sau APPROVED, QA chỉ điền: Mã đào tạo, Ngày đào tạo, QA ký, Nhận xét QA [BM]. Sửa nội dung khác = phiên bản mới + duyệt lại [ĐX].

### 2.3 Hoạt động đào tạo / buổi
`PLANNING → LIST_CONFIRMED → CONTENT_PENDING_APPROVAL → READY (đã thông báo) → IN_PROGRESS → SUBMITTED_TO_QA → ASSESSMENT → PENDING_QA_CONFIRMATION → CLOSED`

| Chuyển | Điều kiện | Nguồn |
|---|---|---|
| tạo | cấp mã TRN | [SOP] 5.1.4 |
| → LIST_CONFIRMED | người lập ký APD.0117 mục 4 | [BM] |
| → READY | nội dung/bài thi đã duyệt; đã thông báo | [SOP] 5.3.4–5.3.6 |
| nội dung bị từ chối | về PLANNING/soạn lại | [ĐX] |
| → SUBMITTED_TO_QA | giảng viên ký mục 5; gửi danh sách (cùng ngày nếu SOP mới) | [SOP]+[BM] |
| → CLOSED | DCO-QA ký mục 6 | [BM] |
| Hoãn (POSTPONED) | giữ mã; lý do vào Ghi chú | [SOP] 5.3.3 |
| Huỷ (CANCELLED) | chỉ trước khi có điểm danh; mã giữ trong sổ | [ĐX] |
| Làm lại/bổ sung | hoạt động con hậu tố a, b, c | [SOP] 5.1.4 |

Thứ tự "lập danh sách" và "duyệt nội dung": lưu đồ 5.2 đi theo chiều: Yêu cầu → Cấp mã → Danh sách → Chuẩn bị nội dung → Duyệt nội dung → Đào tạo → Đánh giá → Giao việc → Lưu hồ sơ.

### 2.4 Điểm danh (từng người, từng buổi)
`INVITED → PRESENT | ONLINE | ABSENT`

- ONLINE, ABSENT: [SOP] 5.3.7.
- ABSENT → tạo yêu cầu học bù [SOP]. Trạng thái ABSENT ở danh sách gốc không bao giờ đổi [SOP "ghi nhận trên danh sách ban đầu"].
- Sửa sau khi giảng viên ký: chỉ qua đính chính có lý do, giữ giá trị cũ [ĐX, OP-17].

### 2.5 Đánh giá (từng người)
`NOT_TAKEN → PASSED | FAILED`; `FAILED → RETRAINING → (thi lại) PASSED | FAILED`

- [SOP] FAILED kèm tạm ngừng việc. Gỡ tạm ngừng khi PASSED [ĐX, OP-05].
- Mỗi lần thi là một bản ghi riêng, không ghi đè. APD.0117 có 2 cột: "Kết quả" và "Kết quả đào tạo lại" [BM].
- Tự đọc: `ASSIGNED → CONFIRMED_BY_READER → CONFIRMED_BY_HEAD → RECORDED (QA)` [SOP]+[BM]. Không đọc/vắng: học bù.
- Head từ chối xác nhận, có nhận xét → về ASSIGNED [ĐX]; APD.0108 chỉ có ô "Nhận xét".

### 2.6 Bản giao việc
`DRAFT → PENDING_ASSIGNOR → PENDING_RECEIVER → ACTIVE → SUPERSEDED`

- DRAFT chỉ tạo được khi đủ ma trận [SOP].
- Đổi/bổ sung vị trí → bản mới, "Lần ban hành" +1 [SOP]+[BM].
- Người nhận không đồng ý → về DRAFT kèm lý do [ĐX].
- Nhân viên nghỉ việc → ENDED, vẫn lưu [ĐX].

### 2.7 Chữ ký mẫu
`SUBMITTED → PENDING_CONFIRMATION (Trưởng đơn vị) → ACTIVE → SUPERSEDED`; từ chối → `REJECTED`.

- [SOP] mẫu mới phải được duyệt trước khi áp dụng; mẫu cũ còn hiệu lực đến lúc đó.

### 2.8 Hồ sơ đào tạo cá nhân
- Sổ liên tục, chỉ thêm, không sửa [SOP "cập nhật liên tục", "giữ lại hồ sơ cũ"].
- Dòng vào hồ sơ khi: ĐẠT (hoặc xác nhận tự đọc xong) và QA xác nhận hoàn thành [BM mục 6 APD.0117]. Có ghi dòng "không đạt" hay không: OP-20.
- Bản in: `DRAFT → PREPARED → APPROVED (TP QA)` [BM]. In lại tạo bản mới, không sửa bản đã ký [ĐX].

### 2.9 Chuyển vị trí
`OPENED → GAP_REVIEW → TRAINING → COMPLETED → (bản giao việc mới)`; huỷ quyết định chuyển → `CANCELLED` [ĐX].
- Liên cơ sở: thêm bước `RECORDS_HANDED_OVER`, đào tạo như nhân viên mới [SOP].
- Lưu đồ 5.2 có mũi tên "Điều chuyển" quay về đào tạo ban đầu [SOP].

---

## 3. Biểu mẫu (từng trường)

"Nguồn" = hệ thống tự điền được hay người nhập.

### 3.1 APD.0009 — Đánh giá đào tạo (một bài cho một người)

| Trường | Ai điền | Khi nào | Ghi chú |
|---|---|---|---|
| Đầu trang: logo, tiêu đề, Page x/y | Hệ thống | in | |
| Chân trang mỗi trang (trừ trang cuối): Sign, Date; dòng "complies with APD.0009 (2.0.0) – SOP.0003" | Học viên ký | khi làm xong | |
| Chủ đề đào tạo (liệt kê ĐẦY ĐỦ, 1..n) | Hệ thống/giảng viên | soạn đề | |
| Số đào tạo | Hệ thống | | |
| Tên người được đào tạo, Mã nhân viên, Đơn vị | Hệ thống | | |
| Ngày; Thời gian làm bài | Người thi/giảng viên | lúc thi | |
| Loại đào tạo (ô chọn): lần đầu / lại / định kỳ / đột xuất | Giảng viên | | xem D9 |
| Ghi chú sau khi đánh giá | Giảng viên | chấm | |
| Kết quả: (điểm); Đạt (≥ 7/10) / Không đạt, đào tạo lại | Giảng viên | chấm | |
| Người đánh giá (người đào tạo) | Giảng viên ký | chấm | |
| Nội dung câu hỏi: Mẫu 1 tự luận/trắc nghiệm | Giảng viên soạn; học viên trả lời | | |
| Mẫu 2 checklist: STT, Nội dung các bước, Đúng, Không đúng | Giảng viên soạn và tích | quan sát | |
| "Bài làm gồm ... câu hỏi" | Hệ thống | | |
| Chữ ký học viên; Ngày kiểm tra (trang cuối) | Học viên | sau thi | |

Lưu gốc: QA.

### 3.2 APD.0011 — Ma trận đào tạo (một file cho một bộ phận)

| Trường | Ai điền | Ghi chú |
|---|---|---|
| Tên tài liệu "Ma trận đào tạo – <bộ phận>"; Bộ phận | Người soạn | |
| Mã, phiên bản (bản token) | Hệ thống | theo EDMS |
| STT; SOP No; Tên chủ đề/SOP | Người soạn | |
| Các cột Tên vị trí công việc (số cột động) | Người soạn đánh dấu | QM, Production Manager có thể ghi "Cấp quản lý" |
| Đào tạo hằng năm (Có/Không) | Người soạn | theo từng dòng |
| Lịch sử sửa đổi: STT, Mã, Version, Mô tả thay đổi | Người soạn | bắt buộc dùng cho sửa đổi không qua CC |
| Chữ ký: Tác giả/Đồng tác giả, Người rà soát, Người phê duyệt (Họ tên, email, chức danh, ngày giờ) | theo EDMS | |

### 3.3 APD.0014 — Hồ sơ đào tạo cá nhân

| Trường | Ai điền | Khi nào |
|---|---|---|
| Đầu trang: Code = Mã nhân viên; Page | Hệ thống | |
| Họ và tên | Hệ thống | |
| Trình độ chuyên môn | QA/HCNS | khi tạo người, khi đổi |
| Ngày vào công ty | QA/HCNS | |
| Lịch sử: Nội dung đào tạo (SOP: được ghi chỉ mã + phiên bản); Ngày đào tạo; Mã đào tạo | Hệ thống | sau mỗi lần đạt |
| Ngày + Người chuẩn bị (ký) | QA được phân công | khi in |
| Ngày + Trưởng phòng QA (ký) | TP QA | khi in |
| Ghi chú: lưu trên máy QA; Trưởng đơn vị xem được | — | |

Không có cột vị trí công việc (đã bỏ ở 2.0.0). Không có cột điểm/kết quả.

### 3.4 APD.0024 — Bản giao việc

| Trường | Ai điền | Ghi chú |
|---|---|---|
| Đầu trang: Code = Mã nhân viên; Page | Hệ thống | |
| Họ tên; Mã nhân viên; Lần ban hành | Hệ thống | |
| Ô chọn: Bổ nhiệm lần đầu / Thay đổi hoặc bổ sung vị trí | Người lập | chọn một |
| "Đã hoàn thiện đào tạo theo ma trận (mã, phiên bản)" | Hệ thống | chụp tại thời điểm lập |
| Lần đầu: Bộ phận; Vị trí; Chức danh cấp trên trực tiếp; Chức danh cấp dưới; Người thay thế khi vắng | Trưởng đơn vị | |
| Thay đổi: Vị trí hiện tại (bộ phận); Lý do thay đổi; Vị trí mới (bộ phận); Cấp trên; Cấp dưới; Người thay thế | Trưởng đơn vị | |
| Quyền hạn | Trưởng đơn vị | bắt buộc |
| Bảng Trách nhiệm – Mô tả công việc (n dòng) | Trưởng đơn vị | bắt buộc |
| Người giao việc: ký, họ tên, ngày (kèm chức danh khi người nhận là trưởng đơn vị/QM/QP) | Trưởng đơn vị/cấp trên | |
| Người nhận: ký, họ tên, ngày | Nhân viên | sau người giao |

Lưu gốc QA, bản sao đơn vị.

### 3.5 APD.0108 — Danh sách tự đọc hiểu SOP

| Trường | Ai điền | Khi nào |
|---|---|---|
| Page; chân trang mẫu | Hệ thống | |
| Bộ phận | Hệ thống | |
| Mã, tên, phiên bản tài liệu (một tài liệu/danh sách) | Hệ thống | |
| Từng dòng: STT, Mã NV, Tên, Mã đào tạo | Hệ thống/người lập | trước khi đọc |
| Ngày đọc hiểu; Chữ ký | Chính người đọc | sau khi đọc |
| Trưởng phòng xác nhận: Họ tên, Chức vụ, Ngày, Ký | Trưởng phòng | sau khi mọi người ký |
| Nhận xét | Trưởng phòng | |

QA ghi vào APD.0014 dựa trên danh sách này.

### 3.6 APD.0117 — Danh sách tham gia đào tạo

| Trường | Ai điền | Khi nào |
|---|---|---|
| Đầu trang: Code = mã đào tạo; Page | Hệ thống | |
| Nội dung; Bộ phận; Loại đào tạo | Người lập | trước |
| Bảng chủ đề: Session; SOP/Doc No; Chủ đề; Hình thức; Người đào tạo; Ngày thực hiện | Người lập (ngày: sau buổi) | |
| Danh sách theo từng buổi (SS01...): STT, Mã NV, Tên, Bộ phận | Người lập | trước |
| Ký tên (hoặc "Trực tuyến"/"Vắng mặt") | Học viên; giảng viên ghi 2 trường hợp | tại buổi |
| Kết quả đào tạo | Giảng viên | chấm |
| Kết quả đào tạo lại (nếu có) | Giảng viên | sau học lại |
| Người chuẩn bị: tên, ký, ngày | Người lập danh sách | trước đào tạo |
| Người đào tạo từng buổi: Session, tên, ký, ngày | Giảng viên | sau buổi |
| DCO-QA phụ trách đào tạo: tên, ký, ngày | DCO-QA | sau khi đánh giá xong |
| Đào tạo bên ngoài: chỉ ghi tên đơn vị/cá nhân đào tạo | Người lập | |

### 3.7 APD.0118 — Yêu cầu đào tạo

| Trường | Ai điền | Khi nào |
|---|---|---|
| Đầu trang: Page; Year; Request No | Hệ thống | |
| Ô chọn: Định kỳ SOP / Định kỳ hằng năm | Điều phối viên | lập |
| STT; Tháng (dự kiến); Chủ đề | Điều phối viên | lập |
| Mã đào tạo*; Ngày đào tạo*; Sign by QA*; Comment from QA* | Điều phối viên QA | sau khi đào tạo xong |
| Prepared by: ký, ngày | Training coordinator | lập |
| Reviewed by: ký, ngày | QA manager | |
| Approved by: ký, ngày | QM | |

Số phiếu (Request No): SOP không định quy tắc đánh số (OP-21).

### 3.8 FRM.0007 — Chữ ký mẫu

| Trường | Ai điền |
|---|---|
| Họ tên; Mã nhân viên; Ngày vào công ty | Hệ thống/đơn vị |
| Chữ ký ban đầu: Ngày; Chữ ký lần 1; Chữ ký lần 2 | Nhân viên |
| Trưởng đơn vị (ký xác nhận) | Trưởng đơn vị |
| Thay đổi chữ ký lần ...: Ngày; chữ ký 1; chữ ký 2; Trưởng đơn vị (lặp lại) | Nhân viên; Trưởng đơn vị |

### 3.9 FRM.0044 — Sổ cấp mã đào tạo (theo bộ phận)

| Cột | Nguồn |
|---|---|
| Bộ phận (đầu trang) | Hệ thống |
| Ngày | ngày cấp mã |
| Mã đào tạo | hệ thống cấp |
| Mã SOP | theo chủ đề (có thể trống) |
| Chủ đề đào tạo | người tạo |
| Số lượng buổi | hệ thống đếm |
| Ghi chú | lý do hoãn (bắt buộc khi hoãn), ghi chú khác |

Không có ô ký.

---

## 4. Thông báo, hạn, và sự kiện Audit Trail

### 4.1 Hạn và thông báo

| ID | Sự kiện | Người nhận | Hạn | Nguồn | Loại |
|---|---|---|---|---|---|
| N-01 | Cần đánh giá tác động đào tạo (tài liệu cấp 1–3 ban hành) | Bộ phận chịu trách nhiệm và liên quan | trước khi lập/triển khai yêu cầu | 5.3.1 | SOP đòi hỏi việc; thông báo là ĐX |
| N-02 | Cần cập nhật ma trận (đổi JD, rà soát năm, tài liệu mới) | Trưởng đơn vị/QA | trước phiếu năm | 5.3.1 | ĐX |
| N-03 | Phiếu hằng năm chờ rà soát/duyệt; sắp đến 31/12 | Điều phối viên, TP QA, QM | 31/12 | 5.3.2 | hạn SOP |
| N-04 | Phiếu định kỳ SOP sau rà soát | như trên | cuối tháng hoàn thành rà soát | 5.3.2 | hạn SOP |
| N-05 | Gửi bản sao phiếu đã duyệt | Bộ phận liên quan | khi duyệt | 5.3.2 | SOP |
| N-06 | Danh sách/lịch đào tạo | Học viên, giảng viên | trước buổi | 5.3.4, 5.3.6 | SOP |
| N-07 | Chuẩn bị địa điểm, phương tiện | HCNS | trước buổi | 5.3.6 | SOP |
| N-08 | Chuẩn bị thiết bị (thực hành) | Bộ phận liên quan | trước buổi | 5.3.6 | SOP |
| N-09 | Nội dung/bài thi chờ duyệt | Trưởng đơn vị, TP QA | trước buổi | 5.3.5 | ĐX |
| N-10 | Hoãn/dời lịch | Học viên, giảng viên | ngay | 5.3.3, 5.3.6 | ĐX |
| N-11 | Gửi danh sách cho QA | Đơn vị tổ chức, DCO-QA | cùng ngày (SOP mới/nâng phiên bản); loại khác: SOP không nêu | 5.3.6 | hạn SOP |
| N-12 | Cập nhật ngày hoàn thành đào tạo | DCO-QA | trong ngày nhận danh sách | SOP.0001 5.3.3 | hạn SOP |
| N-13 | Đào tạo tài liệu mới/nâng phiên bản sắp/quá hạn | Đơn vị tổ chức, Trưởng đơn vị | 10 ngày từ ngày duyệt | 5.1.3 | khuyến nghị |
| N-14 | Đến hạn gửi kết quả, cập nhật hồ sơ | Đơn vị tổ chức, QA | 7 ngày làm việc | 5.3.7 | hạn SOP |
| N-15 | Người không đạt, tạm ngừng việc | Người học, Trưởng đơn vị, giảng viên | ngay | 5.3.7 | SOP đòi xử trí; thông báo ĐX |
| N-16 | Người vắng cần học bù | Đơn vị tổ chức, người học | "phù hợp" (OP-06) | 5.3.7 | ĐX |
| N-17 | Dòng phiếu không xong trong tháng | Điều phối viên | tháng kế | 5.3.6 | SOP |
| N-18 | Đủ điều kiện/cần cập nhật bản giao việc; chờ ký | Trưởng đơn vị, nhân viên | khi đủ/đổi việc | 5.3.8 | ĐX |
| N-19 | Cần chữ ký mẫu; chờ xác nhận | Nhân viên, Trưởng đơn vị | người mới/đổi | 5.3.9 | ĐX |
| N-20 | Hồ sơ cá nhân: bản mềm cho đơn vị; in hằng năm | Trưởng đơn vị, QA | hằng năm/khi yêu cầu | 5.3.10 | SOP |
| N-21 | Chuyển bộ phận/cơ sở: rà soát hồ sơ, bàn giao | Trưởng bộ phận cũ/mới, người được phân công | SOP không nêu | 5.3.11 | SOP việc; thông báo ĐX |
| N-22 | Vắng trên 6 tháng quay lại | QA, Trưởng đơn vị | trước khi làm việc (ĐX) | 5.1.1 | SOP nêu đào tạo lại |

Nguyên tắc [ĐX]: chỉ báo người phải hành động, báo một lần, nhắc theo cấu hình (OP-12).

### 4.2 Audit Trail

SOP.0003 không liệt kê sự kiện audit. Danh sách dưới đây suy ra từ nghĩa vụ ghi nhận và nguyên tắc ALCOA+ (cần QA đồng ý). Mỗi bản ghi: ai, lúc nào (giờ máy chủ), đối tượng (số nghiệp vụ, không UUID), hành động, giá trị cũ/mới, lý do; phân biệt người làm và hệ thống làm.

| Đối tượng | Sự kiện |
|---|---|
| Ma trận | tạo, sửa dòng/vị trí, trình, rà soát, duyệt, từ chối, hiệu lực, thay thế |
| Đánh giá tác động | ghi kết quả; chọn "không cần đào tạo" kèm lý do |
| Phiếu yêu cầu | tạo, sửa, trình, rà soát, duyệt, từ chối, điền cột QA, dời tháng, huỷ dòng |
| Hoạt động/buổi | cấp mã, đổi giảng viên, đổi lịch, hoãn (lý do), huỷ, tạo đợt bổ sung |
| Danh sách | thêm/bớt người (lý do), xác nhận, thông báo đã gửi |
| Vật liệu/bài thi | tải lên, sửa, duyệt, từ chối |
| Điểm danh/kết quả | ghi, đính chính, chấm, chấm lại, tạm ngừng/gỡ |
| Gửi QA/xác nhận | giảng viên ký, gửi QA, DCO-QA xác nhận, cập nhật ngày hoàn thành |
| Tự đọc | mở tài liệu, người đọc ký, Trưởng phòng xác nhận/từ chối |
| Giao việc | tạo, ký, thay thế |
| Chữ ký mẫu | nộp, xác nhận, từ chối, thay thế |
| Hồ sơ cá nhân | thêm dòng, in, ký bản in, tải xuống |
| Chuyển vị trí | mở, kết quả rà soát, bàn giao hồ sơ, đóng |
| Quyền | gán/thu quyền đào tạo; lần chặn do quy tắc tách quyền |

Chữ ký điện tử (tên, ý nghĩa, thời gian, xác thực lại) cho mọi ô ký ở Mục 3 [BM + SOP.0013].

---

## 5. Tác nhân và quyền

Tất cả là **quyền gán được**, không gắn cứng theo vai trò. Đề xuất tách quyền "làm" và quyền "duyệt", kèm phạm vi dữ liệu (đơn vị mình / toàn nhà máy). Tên quyền dưới đây là gợi ý.

| Tác nhân trong tài liệu | Nguồn | Việc làm | Quyền gợi ý |
|---|---|---|---|
| Trưởng ĐVLQ / Trưởng đơn vị / Trưởng bộ phận | 3, 5.1, 5.3.x | lập ma trận đơn vị; đào tạo đột xuất, ban đầu của đơn vị; đào tạo hoặc phân công đào tạo SOP; duyệt nội dung đơn vị; lập và ký bản giao việc; xác nhận chữ ký; xem hồ sơ nhân viên; rà soát hồ sơ người chuyển đến; gửi bản sao hồ sơ | matrix.edit(đơn vị); activity.create/organize; content.approve; jobassignment.prepare; jobassignment.sign; signature.confirm; record.view(đơn vị); transfer.review |
| Trưởng phòng | 5.1.2, APD.0108 | xác nhận danh sách tự đọc | selfreading.confirm |
| Phòng HCNS | 3, 5.1.1, 5.3.6 | đào tạo nội quy, ATLĐ, PCCC, sơ cứu; tham gia tổ chức; chuẩn bị địa điểm | activity.create/organize; venue.receive-notice |
| Nhân viên QA được phân công / Điều phối viên đào tạo | 3, APD.0118 | soạn, rà soát ma trận QA; lập phiếu yêu cầu; lập danh sách; cấp mã; quản lý hồ sơ; điền cột QA | matrix.edit(QA, cấp cao); requirement.prepare; list.prepare; code.issue; record.manage |
| DCO-QA | 5.2, APD.0117, SOP.0001 | in/phát tài liệu đào tạo; nhận danh sách; cập nhật ngày hoàn thành; xác nhận hoàn thành | activity.confirm-completion; document.training-completion |
| Phòng QA / QA | 5.3.2, 5.3.3, 5.3.10 | cấp mã ban đầu + định kỳ; lập phiếu; hồ sơ cá nhân; in hằng năm; lập ma trận cấp cao | record.manage, record.print |
| Trưởng phòng QA | 3, 5.3.5, APD.0014, 0118 | tổ chức đào tạo năm và đột xuất; báo cáo đột xuất của QA; duyệt ma trận; rà soát phiếu; duyệt nội dung/bài thi; ký hồ sơ cá nhân | matrix.approve; requirement.review; content.approve; record.approve |
| QM | 3, APD.0118, lưu đồ | duyệt phiếu yêu cầu; duyệt nội dung (theo lưu đồ) | requirement.approve |
| PM | 3 | tham gia đào tạo | (chỉ là học viên) |
| Giảng viên / Người đánh giá | 5.1, 5.3.5–5.3.7 | soạn tài liệu, bài thi; đào tạo; ghi Trực tuyến/Vắng mặt; chấm; xếp học lại; ký xác nhận buổi | training.deliver + được chỉ định trên buổi |
| Đơn vị tổ chức đào tạo | 5.3.3–5.3.7 | cấp mã, lập danh sách, thông báo, gửi QA | activity.organize (theo đơn vị) |
| Đơn vị soạn thảo SOP | 5.3.3, 5.3.6 | đào tạo SOP lần đầu | activity.organize |
| Người soạn/rà soát/phê duyệt tài liệu | 5.1 | đủ điều kiện làm giảng viên | (thuộc tính, không phải quyền) |
| Giám sát viên | 5.1 | có thể làm giảng viên | (thuộc tính) |
| Nhân viên được phân công (khi chuyển bộ phận) | 5.3.11 | rà soát hồ sơ; tổ chức đào tạo mới | transfer.review, activity.organize |
| Học viên / Nhân viên | 5.3.7–5.3.9 | ký điểm danh; làm và ký bài; ký tự đọc; ký nhận việc; nộp chữ ký mẫu | quyền bản thân (self) |
| Người chuẩn bị danh sách | APD.0117 | xác nhận danh sách | list.prepare |
| Đơn vị/cá nhân đào tạo bên ngoài, khách, nhà thầu | 5.1.1 | không nhất thiết có tài khoản | không |

---

## 6. Quy tắc mới: một người không vừa lập/sửa vừa phê duyệt cùng một đối tượng

Đề nghị cách thực thi [ĐX]: kiểm ở máy chủ **theo từng bản ghi** (người đã tạo/sửa phiên bản đó không được duyệt phiên bản đó), không chỉ theo việc gán quyền. Một người vẫn có thể giữ cả hai quyền trên các bản ghi khác nhau. Câu chữ của chủ sở hữu ("một user không được giữ cả hai quyền trên cùng một entity") có thể hiểu theo 2 cách: xem OP-22.

| Đối tượng | SOP nói gì | Đánh giá | Chỗ vướng |
|---|---|---|---|
| Ma trận của đơn vị thường | Trưởng đơn vị lập (3, 5.3.1); Trưởng phòng QA duyệt (3) | **Ủng hộ** | — |
| Ma trận của QA và cấp cao | QA được phân công chuẩn bị (3, 5.3.1); TP QA duyệt | **Ủng hộ** | TP QA cũng là "Trưởng đơn vị" của QA nên dòng 1 của §3 cho phép tự lập rồi tự duyệt → **mâu thuẫn tiềm ẩn** |
| Ma trận: "chuẩn bị và rà soát" | cùng một người (3, dòng 3) | Im lặng (rà soát không phải phê duyệt) | Người soạn tự rà soát: nên chặn? OP-10 |
| Phiếu yêu cầu đào tạo | Điều phối viên lập / TP QA rà soát / QM duyệt (APD.0118, §3) | **Ủng hộ rõ** | Nếu TP QA hoặc QM tự lập thì phải chặn. Cột QA điền sau duyệt không phải sửa nội dung được duyệt |
| Nội dung/bài thi | Giảng viên soạn; Trưởng đơn vị và TP QA duyệt (5.3.5) | **Mâu thuẫn** | §5.1 cho Trưởng bộ phận (và người phê duyệt SOP) làm giảng viên → họ tự duyệt bài của mình. TP QA làm giảng viên cũng vậy. OP-07 |
| Danh sách APD.0117 | Người lập xác nhận; giảng viên xác nhận; DCO-QA xác nhận hoàn thành | Im lặng | QA được phân công có thể vừa lập vừa là DCO-QA. "Xác nhận hoàn thành" có phải phê duyệt? OP-22 |
| Chấm bài | Giảng viên soạn đề và chấm (5.3.7); không có bước duyệt | Im lặng (không có phê duyệt) | Giảng viên có tên trong danh sách học viên thì tự chấm mình: đề nghị chặn |
| Tự đọc APD.0108 | Nhân viên ký; Trưởng phòng xác nhận | Im lặng | Trưởng phòng cũng phải đọc → tự xác nhận. OP-23 |
| Bản giao việc | Trưởng đơn vị lập (3, 5.3.8) VÀ ký là người giao | **Mâu thuẫn** nếu coi chữ ký người giao là phê duyệt | Mẫu chỉ có một chữ ký phía công ty. OP-24. Chữ ký người nhận là xác nhận nhận việc, không phải phê duyệt |
| Chữ ký mẫu | Đơn vị thu; Trưởng đơn vị xác nhận; thay đổi phải được duyệt (5.3.9) | Ủng hộ nếu "lập" = nhân viên ký mẫu | Trưởng đơn vị tự xác nhận chữ ký của mình. OP-08 |
| Hồ sơ cá nhân (bản in) | Người chuẩn bị / TP QA (APD.0014) | **Ủng hộ** | Hồ sơ của chính TP QA hoặc của người chuẩn bị. OP-23 |
| Đánh giá tác động đào tạo | Bộ phận đánh giá (5.3.1), không có duyệt | Im lặng | — |
| Sổ cấp mã | không có duyệt | Im lặng | — |
| Chuyển vị trí | Trưởng bộ phận tiếp nhận + người được phân công cùng rà soát | Im lặng | — |

Lưu ý: khối chữ ký Author/Reviewer/Approver trên trang 1 các APD là phê duyệt **biểu mẫu**, không phải phê duyệt bản ghi đào tạo.

---

## 7. Điểm SOP chưa quyết định

★ = đề xuất của Agent 1. Chưa mục nào được chọn.

### OP-01 Người ký tên trên tài liệu
SOP 5.1: "Người kí tên trên tài liệu được xem là lần đào tạo ban đầu về tài liệu" / EN "Any one of the signatories of SOP shall give initial training".
- [ ] A ★ Cả hai: người ký được ghi nhận đã đào tạo (tự vào hồ sơ) và đủ điều kiện làm giảng viên lần đầu — Vì bao được cả câu VN và EN, và phiên bản đầu luôn có người dạy.
- [ ] B Chỉ ghi nhận đã đào tạo.
- [ ] C Chỉ đủ điều kiện làm giảng viên; vẫn phải học.

### OP-02 Khi nào coi là "hoàn thành đào tạo" để tài liệu hiệu lực
SOP 5.3.6: gửi danh sách cho QA trong ngày để cập nhật ngày hoàn thành. SOP.0001 5.3.3: hiệu lực = ngày hoàn thành thực tế. Không nói người vắng/trượt.
- [ ] A ★ Ngày buổi chính; người vắng/trượt chưa được làm việc theo tài liệu cho đến khi đạt — Vì đúng hạn "trong ngày" và vẫn giữ nguyên tắc đào tạo trước khi làm.
- [ ] B Khi 100% người trong phạm vi đạt.
- [ ] C DCO-QA tự quyết ngày, phải ghi lý do khi còn người chưa đạt.

### OP-03 Ngưỡng đạt cho checklist thực hành
SOP: "qua 70% tổng điểm đối với bài kiểm tra". APD.0009 checklist chỉ có Đúng/Không đúng.
- [ ] A ★ 70% số bước đúng, và cho phép đánh dấu bước trọng yếu bắt buộc đúng — Vì giữ đúng SOP và không để sai bước an toàn vẫn đạt.
- [ ] B Chỉ 70% số bước.
- [ ] C 100% số bước (phải sửa SOP).

### OP-04 Số lần đào tạo lại tối đa
SOP: "Nếu không đạt phải đào tạo lại". Không nêu giới hạn.
- [ ] A ★ Cấu hình số lần (mặc định 2); vượt thì chuyển Trưởng đơn vị + TP QA quyết định, ghi lý do — Vì không chặn cứng nhưng không để lặp vô hạn.
- [ ] B Không giới hạn.
- [ ] C Giới hạn cứng 3 lần.

### OP-05 "Tạm ngừng việc" khi không đạt
SOP 5.3.7 nêu tạm ngừng việc; không nêu phạm vi, ai gỡ.
- [ ] A ★ Ngừng công việc liên quan nội dung trượt; tự gỡ khi đạt; báo Trưởng đơn vị — Vì tương xứng rủi ro và truy được.
- [ ] B Ngừng toàn bộ công việc.
- [ ] C Chỉ gắn cờ và thông báo; việc ngừng làm ngoài hệ thống.

### OP-06 Hạn học bù cho người vắng
SOP: "bố trí lại phù hợp".
- [ ] A ★ Hạn cấu hình (mặc định 30 ngày); người nghỉ dài giữ mở đến khi đi làm lại và phải xong trước khi làm việc — Vì có hạn theo dõi được mà không ép người đang nghỉ.
- [ ] B Trong tháng kế tiếp.
- [ ] C Không hạn, chỉ theo dõi danh sách mở.

### OP-07 Ai duyệt nội dung/bài thi khi giảng viên là người duyệt; TP QA hay QM
5.3.5: "Trưởng đơn vị liên quan và Trưởng phòng QA xem xét và phê duyệt". Lưu đồ: "Departments, QM".
- [ ] A ★ Trưởng đơn vị + TP QA; ai là người soạn thì chuyển người được uỷ quyền có quyền duyệt (TP QA soạn → QM) — Vì theo phần mô tả chi tiết và giữ tách quyền.
- [ ] B Luôn QM duyệt thay TP QA.
- [ ] C Một người duyệt là đủ, miễn không phải người soạn.

### OP-08 Ai duyệt chữ ký mẫu (và chữ ký của Trưởng đơn vị)
5.3.9: thay đổi "phải được phê duyệt"; "Trưởng đơn vị xác nhận chữ ký nhân sự của mình". Không nêu ai xác nhận cho chính Trưởng đơn vị.
- [ ] A ★ Trưởng đơn vị duyệt cho nhân viên; cấp trên trực tiếp (hoặc TP QA) duyệt cho Trưởng đơn vị — Vì không ai tự duyệt.
- [ ] B Thêm bước QA xác nhận cho mọi mẫu.
- [ ] C Trưởng đơn vị tự xác nhận.

### OP-09 Người duyệt vắng mặt
SOP không nói uỷ quyền. APD.0024 có "Người thay thế khi vắng mặt".
- [ ] A ★ Uỷ quyền có thời hạn, ghi rõ trong audit, vẫn áp quy tắc tách quyền — Vì không kẹt các hạn 31/12, cuối tháng.
- [ ] B Bất kỳ ai có quyền duyệt tương ứng.
- [ ] C Không uỷ quyền, chờ.

### OP-10 Cấp rà soát ma trận
5.3.1: "trình các cấp phê duyệt"; §3 chỉ nêu TP QA phê duyệt; APD.0011 nói "chuẩn bị, kiểm tra, phê duyệt theo Mục 3" nhưng Mục 3 không nêu người rà soát cho đơn vị khác.
- [ ] A ★ Người rà soát chọn theo từng ma trận (khác người soạn), người duyệt là người có quyền phê duyệt ma trận — Vì linh hoạt, không gắn cứng.
- [ ] B Không có bước rà soát, chỉ phê duyệt.
- [ ] C Bắt buộc QA được phân công rà soát mọi ma trận.

### OP-11 Hoãn nhiều lần và huỷ
5.3.6: "bắt buộc phải được dời và thực hiện vào tháng ngay sau đó". Không nói huỷ, không nói trễ lần hai.
- [ ] A ★ Trễ lần hai: cần TP QA chấp nhận kèm lý do; huỷ cần QM (người duyệt phiếu) — Vì thay đổi phiếu đã duyệt phải do cấp duyệt chấp nhận.
- [ ] B Dời tự động không giới hạn, chỉ ghi lý do.
- [ ] C Không cho huỷ.

### OP-12 Số ngày nhắc trước hạn
SOP chỉ nêu "trước buổi", 31/12, cuối tháng, 10 ngày, 7 ngày làm việc.
- [ ] A ★ Admin cấu hình theo từng loại thông báo, có mặc định — Vì SOP không cố định số nào.
- [ ] B Cố định 30/7/1 ngày.
- [ ] C Không nhắc, chỉ báo quá hạn.

### OP-13 "10 ngày" là ngày gì; quá thì sao
5.1.3: "nên được hoàn thành ... trong vòng 10 ngày kể từ ngày phê duyệt".
- [ ] A ★ Ngày lịch; quá hạn cảnh báo và yêu cầu ghi lý do, không chặn — Vì SOP viết "nên".
- [ ] B Ngày làm việc.
- [ ] C Chỉ hiển thị.

### OP-14 Mốc tính "7 ngày làm việc"
5.3.7: "Sau khi hoàn thành đánh giá ... gửi kết quả ... và cập nhật hồ sơ ... trong vòng 7 ngày làm việc". Không rõ 7 ngày cho việc gửi hay cả cập nhật; không nêu lịch nghỉ.
- [ ] A ★ Tính từ ngày chấm xong của từng đợt, cho cả gửi và cập nhật, theo lịch làm việc cấu hình được — Vì là cách chặt nhất và đo được.
- [ ] B 7 ngày chỉ cho việc gửi.
- [ ] C Tính từ ngày buổi đào tạo cuối.

### OP-15 Thêm người sau khi đã xác nhận danh sách
5.3.4 đòi lập và thông báo trước buổi. Không nói người đến thêm.
- [ ] A ★ Cho thêm với lý do, đánh dấu "thêm sau xác nhận" — Vì phản ánh đúng thực tế mà vẫn truy được.
- [ ] B Không cho; mở đợt bổ sung.
- [ ] C Thêm tự do.

### OP-16 Ký giấy hay điện tử, chữ ký mẫu
SOP viết theo giấy (ký mọi trang, cột Ký tên), nhưng cũng nói phần mềm; không nói chữ ký điện tử thay được không.
- [ ] A ★ Cho cả hai: chữ ký điện tử là chính; cho tải bản giấy đã ký làm bằng chứng; FRM.0007 vẫn giữ mẫu chữ ký tay — Vì đào tạo ở xưởng/phòng họp thường dùng giấy.
- [ ] B Chỉ điện tử.
- [ ] C Chỉ giấy, hệ thống ghi nhận.

### OP-17 Đính chính sau khi đã ký/đóng
SOP không nói.
- [ ] A ★ Đính chính có lý do, chữ ký của người có quyền (không phải người nhập sai tự duyệt), giữ giá trị cũ — Vì đúng ALCOA+.
- [ ] B Mở lại cả hoạt động và ký lại.
- [ ] C Không cho sửa, chỉ ghi chú.

### OP-18 Khách thăm quan, nhà thầu không có tài khoản
SOP 5.1.1 coi là đào tạo đột xuất; không nêu biểu mẫu.
- [ ] A ★ Ghi người ngoài (tên, đơn vị) vào hoạt động đột xuất, tải bản ký — Vì vẫn có mã và hồ sơ mà không cần tài khoản.
- [ ] B Ngoài phạm vi phần mềm.
- [ ] C Tạo tài khoản khách.

### OP-19 Đào tạo ban đầu: ai tổ chức, một mã hay ba
§3: Trưởng đơn vị "thực hiện đào tạo ban đầu của đơn vị mình". 5.3.3: "bộ phận QA chịu trách nhiệm cấp mã và tổ chức". 5.1.1: ba phần HCNS/QA/ĐVLQ. Không nêu hạn.
- [ ] A ★ Mỗi phần một hoạt động, mã do người có quyền của đơn vị tổ chức cấp; QA theo dõi tổng thể — Vì khớp §5.1.1 và quy tắc DC trong mã.
- [ ] B QA cấp một mã cho cả ba phần.
- [ ] C QA cấp mã cho cả ba, đơn vị chỉ giảng.

### OP-20 Hồ sơ cá nhân có ghi lần không đạt không; đào tạo lại dùng mã nào
APD.0014 chỉ có nội dung, ngày, mã. 5.3.7: "đào tạo lại được ghi lại trong bài kiểm tra". Hậu tố a, b, c chỉ nói cho người vắng.
- [ ] A ★ APD.0014 chỉ ghi lần đạt; lần trượt giữ trong bài kiểm tra/APD.0117; đào tạo lại dùng mã gốc — Vì đúng mẫu và đúng câu SOP.
- [ ] B Ghi cả lần trượt vào APD.0014.
- [ ] C Đào tạo lại cũng cấp hậu tố như học bù.

### OP-21 Đánh số mã đào tạo và phiếu
SOP: "XXX (số thứ tự tăng dần)"; không nói đếm theo đơn vị hay chung, có reset theo năm không; Request No không có quy tắc.
- [ ] A ★ Đếm riêng theo đơn vị và năm; phiếu `TR-YY-XXX`; định dạng cấu hình được — Vì sổ FRM.0044 lập theo bộ phận.
- [ ] B Đếm chung toàn nhà máy theo năm.
- [ ] C Đếm liên tục không reset.

### OP-22 Hiểu quy tắc tách quyền; chữ ký "xác nhận" có phải "phê duyệt"
Quy tắc của chủ sở hữu, SOP không có.
- [ ] A ★ Chặn theo bản ghi; "phê duyệt" gồm Phê duyệt, xác nhận của Trưởng đơn vị/Trưởng phòng, và xác nhận hoàn thành của DCO-QA — Vì chặn được tự duyệt mà vẫn cho một người làm việc khác nhau trên các bản ghi khác nhau.
- [ ] B Chặn theo bản ghi, chỉ tính bước ghi là "Phê duyệt".
- [ ] C Cấm gán đồng thời hai quyền cho một người trên cùng loại đối tượng.

### OP-23 Trưởng phòng/TP QA là đối tượng của chính bản ghi (tự đọc, hồ sơ in)
SOP không nói.
- [ ] A ★ Người khác xác nhận dòng của mình (cấp trên hoặc người được uỷ quyền) — Vì nhất quán với quy tắc tách quyền.
- [ ] B Cho tự xác nhận, đánh dấu rõ.
- [ ] C Trưởng phòng không nằm trong danh sách mình xác nhận; lập danh sách riêng.

### OP-24 Bản giao việc: người lập cũng là người giao
3 và 5.3.8: Trưởng đơn vị lập; Trưởng đơn vị và nhân viên ký.
- [ ] A ★ Người khác (nhân sự được phân công) soạn, Trưởng đơn vị ký giao; nếu Trưởng đơn vị tự soạn thì chữ ký giao là "ban hành", ngoại lệ được ghi trong Decision Log — Vì giữ đúng SOP mà không buộc thêm người khi đơn vị nhỏ.
- [ ] B Bắt buộc người soạn khác người ký (phải sửa cách làm theo §3).
- [ ] C Thêm bước phê duyệt của cấp trên Trưởng đơn vị (phải sửa mẫu APD.0024).

### OP-25 Chu kỳ đào tạo định kỳ tài liệu và đào tạo lại khi nâng phiên bản
5.3.2: "tần suất ... căn cứ dựa trên thời hạn rà soát". 5.1.2: gợi ý hình thức theo mức thay đổi. Không nói phiên bản mới có huỷ kết quả phiên bản cũ không.
- [ ] A ★ Chu kỳ = chu kỳ rà soát của tài liệu; phiên bản mới cần đào tạo lại trừ khi đánh giá tác động ghi "không cần" — Vì khớp 5.3.1.
- [ ] B Chỉ đào tạo lại khi thay đổi lớn.
- [ ] C Chu kỳ nhập riêng cho từng dòng ma trận.

### OP-26 Vắng mặt trên 6 tháng
5.1.1: "Đào tạo lại khi thấy cần thiết hoặc nhân viên vắng mặt lâu ngày (trên 6 tháng)". Không nói nội dung nào, ai phát hiện.
- [ ] A ★ Người có quyền ghi kỳ vắng; khi quay lại, QA + Trưởng đơn vị chọn nội dung (mặc định toàn bộ ma trận vị trí) — Vì có đề xuất sẵn nhưng vẫn theo đánh giá thực tế.
- [ ] B Tự giao lại toàn bộ.
- [ ] C Làm thủ công ngoài hệ thống.

### OP-27 Giảng viên không đủ điều kiện
5.1 nêu yêu cầu giảng viên; không nói xử lý khi thiếu.
- [ ] A ★ Cảnh báo, cho tiếp tục khi người có quyền chấp nhận kèm lý do — Vì tránh kẹt (phiên bản đầu, giảng viên ngoài) mà vẫn truy được.
- [ ] B Chặn cứng.
- [ ] C Chỉ hiển thị.

---

## 8. Gợi ý thứ tự đối chiếu cho Agent 2

1. Các hạn "P": REQ-TR-032, 033, 042, 044, 053; 7 ngày và trong ngày.
2. Nội dung bất biến: REQ-TR-015, 017, 020, 046, 050, 051, 064.
3. Chữ ký theo mẫu (Mục 3) và tách quyền (Mục 6), kiểm ở máy chủ.
4. Xuất biểu mẫu đúng từng trường (Mục 3).
5. Không tự quyết các OP ở Mục 7; ghi Decision Log.
