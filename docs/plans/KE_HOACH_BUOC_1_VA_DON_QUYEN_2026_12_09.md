# Kế hoạch triển khai bước 1: vá lỗ hổng và dọn quyền (09/12/2026)

> **Cho người thực hiện:** dùng superpowers:subagent-driven-development (khuyến nghị) hoặc superpowers:executing-plans, làm từng task một. Mỗi bước dùng ô `- [ ]`.

**Mục tiêu:** đóng ba lối lộ thông tin về người dùng và quyền, thêm kiểm tra tách nhiệm vụ cho việc sửa Permission Set, và dọn danh mục quyền chỉ theo bằng chứng đã kiểm.

**Cách làm:** mỗi lỗ hổng sửa bằng một kiểm tra quyền ở server (cùng kiểu `permissionEvaluationService.hasPermission` + `AccessDeniedException` như `AuthorizationController`), có test Mockito chứng minh bị từ chối. Việc xóa quyền đi sau một task thu thập bằng chứng; không xóa quyền nào chưa được chứng minh là không dùng.

**Công nghệ:** Spring Boot, JUnit 5 + Mockito, Flyway (`eqms-backend/src/main/resources/db/migration`), React + Vitest (`eqms/`).

**Căn cứ:** [kế hoạch phân quyền](https://claude.ai/artifact/2sktVAt6wpLB5ePsrpMWfv) mục 3, 7, 8 và 10 (D6, D8); [báo cáo](DE_XUAT_PHAN_QUYEN_TOAN_HE_THONG_2026_12_09.md) phát hiện 8 và 9; [rà soát 05/12](../../eqms-backend/docs/validation) F1, F2.

## Ràng buộc chung

- Không dùng chuỗi hiển thị đã dịch làm mã quyền, trạng thái hay giá trị API. Mã quyền giữ nguyên, chữ thường, dạng `module.đối_tượng.hành_động`.
- Trước khi sửa một symbol: chạy GitNexus `impact` (upstream) và ghi kết quả. Trước khi commit: `detect_changes`. Báo người dùng nếu mức HIGH hoặc CRITICAL.
- Mỗi task là một thay đổi có kiểm soát: một bản ghi theo mẫu `eqms-backend/docs/validation/08_ONE_CHANGE_RECORD_TEMPLATE.md`, kèm ít nhất một test phủ định.
- Chỉ chạy test không cần cơ sở dữ liệu DEV (Mockito) hoặc Testcontainers. **Không chạy test tích hợp vào DB DEV** và không đụng DB DEV bằng lệnh ghi.
- Biên dịch backend: xóa `eqms-backend/target/classes` trước, rồi `./mvnw -q test -Dtest=<Lớp>`; kiểm mã thoát thật vì "Nothing to compile" có thể che lỗi.
- Chạy Vitest từ PowerShell, không từ Git Bash (lỗi chữ ổ đĩa).
- Chỉ commit khi chủ hệ thống yêu cầu. Quyết định cấu hình thật (gán hồ sơ cho người) thuộc QA, không nằm trong kế hoạch này.

## Điểm cần chú ý khi xem lại (review focus)

1. Người dùng thường (không có quyền quản trị) gọi `GET /security/eligible-users?permissionCode=...` bằng một mã quyền bất kỳ, ví dụ `documents.revision.approve`, vẫn hỏi ra được ai giữ quyền đó. Phải bị từ chối.
2. Chọn người rà soát hoặc phê duyệt khi tạo tài liệu (các màn dùng `ParticipantRosterTab`) phải **vẫn chạy** cho DCO và tác giả sau khi khóa. Nếu quên, màn tạo tài liệu hỏng.
3. `/metadata/users` phải vẫn trả danh sách người cho các ô chọn người, nhưng không kèm danh sách hồ sơ truy cập cho người không có quyền xem hồ sơ.
4. Xóa nhầm một quyền còn được dùng qua menu hoặc cấu hình sẽ làm mất màn của người dùng. Mỗi quyền bị xóa phải có bằng chứng không dùng.
5. Luật mới chặn sửa Permission Set không được chặn quản trị viên sửa Permission Set **không chứa** quyền duyệt GMP.

---

## File map

| File | Việc |
| --- | --- |
| `eqms-backend/.../controller/PromptSpecificationController.java` | Task 2: thêm kiểm tra quyền (hoặc gỡ) |
| `eqms-backend/.../controller/SecurityEligibleUsersController.java` | Task 3: danh sách mã cho phép + kiểm người gọi |
| `eqms-backend/.../controller/MetadataController.java` (`/users`, `/users/paged`) | Task 4: ẩn `accessProfiles` khi không có quyền |
| `eqms-backend/.../service/SodConstraintService.java`, `SecurityPermissionSetController.java` | Task 5: kiểm tra tách nhiệm vụ khi sửa Permission Set |
| `eqms-backend/src/main/resources/db/migration/V<tiếp theo>__remove_unused_permissions.sql` | Task 6 |
| `eqms/src/config/permissions.ts` | Task 6, 7: bỏ mục đã xóa, đổi tên trùng |
| `eqms-backend/src/test/java/com/eqms/` | Test mới cho từng task, đặt theo kiểu `AuthorizationControllerSecurityTest` |
| `eqms-backend/docs/validation/evidence/authz_step1_2026_12_09/` | Bằng chứng Task 1 và bản ghi thay đổi |

---

### Task 1: Thu thập bằng chứng cho quyền "không dùng" và "chưa ai giữ"

Kết quả của task này quyết định Task 6. **Chưa xóa gì.**

**Files:**
- Create: `eqms-backend/docs/validation/evidence/authz_step1_2026_12_09/permission_usage.md`

**Interfaces:**
- Produces: bảng cho mỗi mã quyền: nơi tham chiếu (menu, FE, BE, luật, migration, test), kết luận `DÙNG` / `KHÔNG DÙNG`, người ký xác nhận. Task 6 chỉ xóa mã có kết luận `KHÔNG DÙNG`.

- [ ] **Step 1: Lập danh sách 10 mã nghi không dùng** (chủ hệ thống đã chốt D6: xóa sau khi kiểm từng cái): `settings.publishing_template.view`, `settings.publishing_template.manage`, `settings.controlled_copy_policy.view`, `settings.controlled_copy_policy.manage`, `documents.admin.manage`, `training.admin.curriculums.view`, `training.admin.quiz.view`, `training.admin.requirement_templates.view`, `training.assignment.manage`, `training.session.manage`.
- [ ] **Step 2: Với mỗi mã, tìm mọi tham chiếu**, gồm cả cấu hình menu (`eqms/src/config/menu.ts`, bảng menu trong migration), bảng phụ thuộc quyền (migration V403), luật `workflow_action_policies`, test. Đã biết trước: `training.admin.*.view` được cấp trong V462 và có `TrainingAdministrationPermissionTest` nhắc tới; **không được coi là không dùng** nếu menu hoặc test vẫn cần.
- [ ] **Step 3: Ghi kết luận từng mã** vào `permission_usage.md`, kèm lệnh đã chạy và số kết quả.
- [ ] **Step 4: Lập danh sách 9 quyền chưa ai giữ** và với mỗi quyền ghi hồ sơ truy cập nào nên giữ theo bảng ma trận ngày 09/12 (`ACCESS_PROFILE_MATRIX_PROPOSAL_2026_12_09.xlsx`). Không gán trong task này; việc gán là cấu hình do QA duyệt.
- [ ] **Step 5: Báo kết quả cho chủ hệ thống** (mã nào xóa được, mã nào giữ) trước khi qua Task 6.

---

### Task 2: Đóng `/prompt-specs`

Hiện không có kiểm tra quyền nào trên 4 route (`POST /prompt-specs`, `GET /prompt-specs`, `GET /prompt-specs/{id}`, `POST /prompt-specs/{id}/runs`), và FE không có màn nào gọi chúng.

**Cần chủ hệ thống chọn trước khi bắt đầu:** (a) gỡ hẳn controller, hoặc (b) giữ và đặt sau một quyền quản trị. Mặc định đề xuất: (b) cho đến khi chủ hệ thống xác nhận không dùng, vì gỡ là xóa code.

**Files:**
- Modify: `eqms-backend/src/main/java/com/eqms/controller/PromptSpecificationController.java`
- Test: `eqms-backend/src/test/java/com/eqms/PromptSpecificationControllerSecurityTest.java`

**Interfaces:**
- Consumes: `CurrentUserService`, `PermissionEvaluationService.hasPermission(UserAccount, String)`.
- Produces: mỗi route ném `AccessDeniedException` khi người gọi thiếu quyền đã chọn.

- [ ] **Step 1: Chạy GitNexus `impact`** cho `PromptSpecificationController` và ghi kết quả.
- [ ] **Step 2: Viết test thất bại** `listRejectsUserWithoutPermission`, `createRejectsUserWithoutPermission`, `getByIdRejectsUserWithoutPermission`, `createRunRejectsUserWithoutPermission`: mock `hasPermission` trả `false`, mong đợi `AccessDeniedException`; và `listAllowsUserWithPermission` trả danh sách.
- [ ] **Step 3: Chạy test, xác nhận thất bại** vì chưa có kiểm tra.
- [ ] **Step 4: Thêm kiểm tra** ở đầu cả bốn route: lấy người gọi từ `CurrentUserService`, ném `AccessDeniedException("Prompt specification permission required")` nếu thiếu quyền đã chọn.
- [ ] **Step 5: Chạy test, xác nhận đạt.**
- [ ] **Step 6: Ghi bản ghi thay đổi**; commit khi được yêu cầu.

---

### Task 3: Khóa `/security/eligible-users`

Hiện bất kỳ người đăng nhập nào cũng gọi được, với bất kỳ `permissionCode`, và nhận tên, email, chức danh, phòng ban của mọi người giữ quyền đó.

**Files:**
- Modify: `eqms-backend/src/main/java/com/eqms/controller/SecurityEligibleUsersController.java`
- Test: `eqms-backend/src/test/java/com/eqms/SecurityEligibleUsersControllerTest.java`

**Interfaces:**
- Produces: hằng `Map<String, Set<String>> ELIGIBLE_LOOKUP_REQUESTERS` trong controller: khóa là `permissionCode` được phép hỏi, giá trị là các quyền mà người gọi phải giữ **ít nhất một** (quyền của màn đang dùng bộ chọn).

- [ ] **Step 1: Chạy `impact`** cho `getEligibleUsers`; ghi các màn FE gọi (đã biết: `DetailDocumentView`, `NewDocumentView`, `useLegacyImportLookups`, `ParticipantRosterTab` trong màn tạo và màn workspace).
- [ ] **Step 2: Lập bản đồ**: với từng nơi gọi, ghi `permissionCode` truyền vào và quyền đang mở màn đó (đọc `eqms/src/config/menu.ts` và quyền của route). Điền `ELIGIBLE_LOOKUP_REQUESTERS` từ bản đồ này; **không đoán**.
- [ ] **Step 3: Viết test thất bại**:
  - `rejectsPermissionCodeNotInAllowList`: mã `documents.revision.approve` không có trong danh sách → `AccessDeniedException`.
  - `rejectsCallerWithoutRequesterPermission`: mã có trong danh sách nhưng người gọi không giữ quyền nào của màn → `AccessDeniedException`.
  - `returnsCandidatesForAllowedCallerAndCode`: người gọi hợp lệ nhận danh sách đúng như trước.
- [ ] **Step 4: Chạy test, xác nhận thất bại.**
- [ ] **Step 5: Thêm kiểm tra** trong `getEligibleUsers` trước khi truy vấn: mã phải nằm trong `ELIGIBLE_LOOKUP_REQUESTERS`, người gọi (qua `CurrentUserService`) phải giữ ít nhất một quyền của mã đó, ngược lại `AccessDeniedException`. Dùng cùng kiểu thông báo như `AuthorizationController`.
- [ ] **Step 6: Chạy test, xác nhận đạt.**
- [ ] **Step 7: Kiểm bằng tay trên DEV với hai tài khoản** (một DCO, một người dùng thường): DCO chọn được người rà soát khi tạo tài liệu; người thường nhận 403 khi gọi API trực tiếp. Lưu ảnh chụp và kết quả vào thư mục bằng chứng.
- [ ] **Step 8: Bản ghi thay đổi; commit khi được yêu cầu.**

---

### Task 4: `/metadata/users` không lộ hồ sơ truy cập

`UserLookupResponse.accessProfiles` hiện trả mã và tên hồ sơ của mọi người cho bất kỳ người đăng nhập nào.

**Files:**
- Modify: `eqms-backend/src/main/java/com/eqms/controller/MetadataController.java` (`getUsersLookup` và route `/users/paged`)
- Modify: `eqms/src/api/metadata.ts` và chỗ nào đọc `accessProfiles` trên FE (tìm bằng grep trước khi sửa)
- Test: `eqms-backend/src/test/java/com/eqms/MetadataUsersLookupTest.java`

**Interfaces:**
- Consumes: quyền xem hồ sơ truy cập hiện có trong `permissions` (xác nhận mã đúng từ bảng quyền; không tự đặt tên).
- Produces: `UserLookupResponse.accessProfiles` là danh sách rỗng khi người gọi không có quyền đó; các trường khác giữ nguyên.

- [ ] **Step 1: `impact`** cho `getUsersLookup`; grep mọi nơi FE đọc `accessProfiles` và ghi lại màn nào cần dữ liệu này.
- [ ] **Step 2: Viết test thất bại**: `omitsAccessProfilesForCallerWithoutPermission` (danh sách rỗng, `fullName` vẫn có) và `includesAccessProfilesForCallerWithPermission`.
- [ ] **Step 3: Chạy test, xác nhận thất bại.**
- [ ] **Step 4: Cài đặt** ở cả hai route: tính một lần `canSeeProfiles` cho người gọi, rồi trả `List.of()` khi sai. Không đổi các trường khác.
- [ ] **Step 5: Sửa FE** nơi cần dữ liệu hồ sơ để chịu được danh sách rỗng; chạy Vitest các test liên quan từ PowerShell.
- [ ] **Step 6: Chạy test backend và FE, xác nhận đạt; bản ghi thay đổi.**

---

### Task 5: Sửa Permission Set có kiểm tra tách nhiệm vụ (D8)

Quyết định D8: có. Cấm người sửa Permission Set hoặc gán hồ sơ đồng thời giữ quyền duyệt GMP. **QA xác nhận trước khi bật.**

**Files:**
- Modify: `eqms-backend/src/main/java/com/eqms/service/SodConstraintService.java` (hoặc chỗ gọi kiểm tra khi lưu Permission Set trong `SecurityPermissionSetController`/service tương ứng; xác định bằng `context` của GitNexus trước)
- Create: migration thêm một dòng vào bảng `sod_constraints` với trạng thái **tắt** và chế độ cảnh báo
- Test: `eqms-backend/src/test/java/com/eqms/PermissionSetSodTest.java`

**Interfaces:**
- Consumes: bảng `sod_constraints` (cặp quyền, mức BLOCK/WARN).
- Produces: một ràng buộc mới `SECURITY_PERMISSION_SET_EDIT_VS_GMP_APPROVE`, tắt mặc định; khi bật, lưu Permission Set bị từ chối với lý do tách nhiệm vụ nếu người lưu giữ quyền duyệt GMP trong danh sách đã xác định.

- [ ] **Step 1: Xác định danh sách "quyền duyệt GMP"** bằng QA (đề xuất: `documents.revision.approve`, `training.matrix.approve`, `training.content.approve`, `reports.definition.approve_gmp`) và ghi vào Decision Log. Không tự chốt.
- [ ] **Step 2: Tìm nơi Permission Set được lưu** và xem nó có gọi kiểm tra SoD không (rà soát 05/12 nói chưa).
- [ ] **Step 3: Viết test thất bại** `savePermissionSetRejectedWhenEditorHoldsGmpApprove` (khi ràng buộc bật) và `savePermissionSetAllowedWhenConstraintDisabled`.
- [ ] **Step 4: Chạy test, xác nhận thất bại.**
- [ ] **Step 5: Cài đặt** kiểm tra gọi cùng cơ chế với `SodConstraintService` hiện có; migration thêm dòng ràng buộc ở trạng thái tắt.
- [ ] **Step 6: Chạy test, xác nhận đạt.**
- [ ] **Step 7: Bàn giao cho QA** để quyết bật; ghi vào bản ghi thay đổi rằng ràng buộc đang tắt.

---

### Task 6: Xóa quyền đã chứng minh không dùng (D6)

Chỉ làm sau Task 1 và khi chủ hệ thống đã xác nhận danh sách.

**Files:**
- Create: `eqms-backend/src/main/resources/db/migration/V<số kế tiếp>__remove_unused_permissions.sql` (lấy số bằng `ls eqms-backend/src/main/resources/db/migration | sort -V | tail -1`)
- Modify: `eqms/src/config/permissions.ts` (bỏ các mục tương ứng)
- Test: `eqms-backend/src/test/java/com/eqms/UnusedPermissionRemovalTest.java`

**Interfaces:**
- Consumes: danh sách mã `KHÔNG DÙNG` từ Task 1.
- Produces: các mã đó biến mất khỏi bảng `permissions`, `permission_set_items` và `permission_dependency_catalog`.

- [ ] **Step 1: Viết test thất bại**: `removedPermissionsAbsentFromCatalog` (kiểm mã đã xóa không còn trong `permissions.ts` và migration không để lại tham chiếu) và `noProfileHoldsRemovedPermission` (không hồ sơ nào còn chứa chúng; nếu còn thì migration phải gỡ khỏi bộ quyền trước).
- [ ] **Step 2: Chạy test, xác nhận thất bại.**
- [ ] **Step 3: Viết migration**: gỡ khỏi `permission_set_items`, `permission_dependency_catalog`, rồi `permissions`; chỉ các mã đã xác nhận; bọc trong điều kiện `WHERE code IN (...)`. Không xóa mã nào ngoài danh sách.
- [ ] **Step 4: Cập nhật `permissions.ts`** bỏ các mã đó.
- [ ] **Step 5: Chạy test và chạy migration trên DB sao chép hoặc Testcontainers, không trên DEV.** Xác nhận menu và màn liên quan vẫn mở được bằng tài khoản có hồ sơ chứa các mã cũ.
- [ ] **Step 6: Bản ghi thay đổi, ghi rõ cách khôi phục** (migration đảo ngược hoặc sao lưu danh sách); commit khi được yêu cầu.

---

### Task 7: Sửa tên và mô tả quyền trùng

Chạy sau Task 6, vì xóa quyền sẽ làm một nửa số cặp trùng biến mất.

**Files:**
- Modify: `eqms/src/config/permissions.ts` và migration cập nhật `permissions.name`/`description`
- Test: `eqms/src/config/__tests__/permissionNames.test.ts`

**Interfaces:**
- Produces: mỗi tên quyền hiển thị là duy nhất trong cả danh mục; mô tả theo mẫu "ai làm việc gì trên bản ghi nào, khi nào".

- [ ] **Step 1: Viết test thất bại** `permissionNamesAreUnique` đọc danh mục và khẳng định không có hai quyền cùng tên.
- [ ] **Step 2: Chạy Vitest từ PowerShell, xác nhận thất bại** và ghi các cặp còn lại (đã biết: *Xem Nhật ký Kiểm toán*, *Xem Thuộc tính Đào tạo*).
- [ ] **Step 3: Đổi tên các cặp còn trùng** theo quy ước ở mục 3 của kế hoạch (động từ + đối tượng, theo tên menu). Không đổi mã quyền. Có chuỗi VI/EN thì sửa cả hai.
- [ ] **Step 4: Chạy test, xác nhận đạt.**
- [ ] **Step 5: Viết lại mô tả cho 244 quyền** theo đợt nhỏ theo module, mỗi đợt một commit riêng, bắt đầu từ Security-Authorization và Document Control. Không gộp vào một thay đổi lớn.

---

## Tự kiểm

- **Phủ yêu cầu:** bước 1 của lộ trình gồm: vá lỗ hổng (Task 2, 3, 4, và Permission Set ở Task 5), xóa quyền thừa (Task 1, 6), gán 9 quyền chưa ai giữ (chỉ chuẩn bị ở Task 1, gán là việc QA), sửa tên (Task 7). Thiếu: gỡ ràng buộc quyền phụ ngầm và tách `workspace.manage` thuộc bước 3, không nằm ở đây.
- **Tính nhất quán:** mã `ELIGIBLE_LOOKUP_REQUESTERS` chỉ xuất hiện ở Task 3; quyền xem hồ sơ truy cập ở Task 4 phải lấy từ bảng quyền thật, không đặt tên mới.
- **Điểm còn mở cần người quyết:** (1) Task 2: gỡ hay chặn bằng quyền nào; (2) Task 5: danh sách "quyền duyệt GMP" và thời điểm bật; (3) Task 3 và 4: bản đồ màn → quyền chỉ chốt sau khi đọc mã thật ở các bước đầu của task.
