# Kế hoạch triển khai bước 3: gỡ ràng buộc ngầm và tách `documents.workspace.manage` (09/12/2026)

> **Cho người thực hiện:** dùng superpowers:executing-plans (hoặc subagent-driven-development), làm từng task một.

**Mục tiêu:** mỗi quyền chi tiết của Document Control đủ để làm đúng việc của nó, và `documents.workspace.manage` không còn là "quyền phụ ngầm" hay dấu hiệu nhận diện DCO rải trong code. Không ai mất việc đang làm được; ai được thêm quyền thì do chủ hệ thống quyết từng nhóm.

**Căn cứ:** D5 (tách `documents.workspace.manage`, bỏ điều kiện phụ) trên [trang kế hoạch](https://claude.ai/artifact/2sktVAt6wpLB5ePsrpMWfv); [kế hoạch bước 1](KE_HOACH_BUOC_1_VA_DON_QUYEN_2026_12_09.md) (đã làm).

## Điều đã đo trước khi lập kế hoạch (DB DEV, chỉ đọc; mã nguồn)

1. **Con số "30 dòng ràng buộc ngầm" trên trang kế hoạch không đúng.** Số liệu thật: 34 dòng quan hệ kiểu quyền (`PERMISSION_*`) trên 32 luật. Trong đó:
   - **16 luật** có `PERMISSION_DOCUMENTS_WORKSPACE_MANAGE` là quan hệ **duy nhất**. Luật đòi quyền chi tiết **và** `documents.workspace.manage`. Đó là ràng buộc ngầm đúng nghĩa. Gồm: hủy yêu cầu bản sao (bản sao và theo lô), hết hạn (2), thu hồi (2 và theo lô), thay bản mất hỏng, hủy bản sửa đổi (5 trạng thái), tạo và tạo lại ảnh chụp rà soát (2), Obsolete.
   - **7 luật** có `workspace.manage` cạnh quan hệ khác (OWNER, RECIPIENT, AUTHOR): xem, tải, xem trước, yêu cầu bản sao, nâng phiên bản. Đây là cách viết "DCO được làm thay", không phải lỗi.
   - **2 luật** (Publish, Cancel DRAFT) có chính `documents.workspace.manage` làm quyền yêu cầu.
   - **7 dòng còn lại** lặp lại đúng quyền của luật (in bản sao, báo mất hỏng, tải bằng chứng, mở workspace xuất bản, sửa metadata nháp) hoặc là ba lựa chọn thay thế của hoàn tất đào tạo. Vô hại.
2. **Hiện không ai bị chặn thật ở 8 quyền** (hết hạn, thu hồi, thay bản mất hỏng, Obsolete: 9 người giữ, 0 người thiếu `workspace.manage`). Ở các quyền khác có người giữ quyền chi tiết nhưng không giữ `workspace.manage`: hủy yêu cầu bản sao 10 trên 19, yêu cầu bản sao 18 trên 27, xem bản sao 11 trên 20, xem tệp bản sao 4 trên 13, tải 3 trên 12, hủy bản sửa đổi 2 trên 11, ảnh chụp rà soát 5 trên 14, nâng phiên bản 2 trên 11. Với luật chỉ có `workspace.manage`, những người này **hiện không làm được**. Gỡ ràng buộc sẽ **mở thêm quyền cho họ**; đó là quyết định nghiệp vụ, không phải dọn dẹp.
3. **`documents.workspace.manage` được dùng làm dấu hiệu "người này là DCO" ở 27 chỗ trong 19 file Java** (tìm người nhận thông báo, nhắc việc, hết hạn bản sao, nhắc Obsolete, tìm DCO để giao việc, yêu cầu thay người khác, đủ điều kiện làm người tham gia…), **và ở 8 chỗ trong `useDocumentPermissions.ts`** của frontend. Chỉ xóa hay đổi tên quyền sẽ làm các luồng thông báo và nhắc việc mất người nhận.
4. **Các quyền chi tiết đã có sẵn** và có chủ: `documents.revision.publish` (10 người giữ, trong đó 1 người không giữ `workspace.manage`), `documents.document.obsolete` (8), `documents.revision.obsolete` (7), `documents.revision.cancel`, `documents.controlled_copy.*`. Nên việc "tách" chủ yếu là **chuyển nơi kiểm tra sang quyền chi tiết đã có**, không phải tạo hàng loạt quyền mới.

## Ràng buộc chung

- Như bước 1: GitNexus `impact` trước mỗi lần sửa symbol, `detect_changes` trước commit, bản ghi thay đổi theo mẫu 08, test phủ định, không chạy test tích hợp vào DB DEV, không commit nếu chủ hệ thống chưa yêu cầu.
- **Không ai mất việc đang làm được.** Mỗi migration cấp quyền mới phải cấp cho **mọi** người đang giữ `documents.workspace.manage` trước khi bất kỳ chỗ kiểm tra nào đổi.
- **Không mở thêm quyền** cho người khác khi chưa có quyết định của chủ hệ thống ở Task 1.
- Thứ tự phải giữ: bổ sung (quyền mới, cấp cho người cũ) → chuyển nơi kiểm tra → mới gỡ ràng buộc → cuối cùng mới xét `workspace.manage`. Mỗi bước làm được độc lập và hoàn tác được.
- Chạy backend: xóa `eqms-backend/target/classes` trước khi biên dịch; mã thoát thật; Vitest từ PowerShell.

## Điểm cần chú ý khi xem lại (review focus)

1. DCO đang giữ `workspace.manage` vẫn làm được **mọi việc cũ** sau mỗi task (Publish, Obsolete, thu hồi, hết hạn, nhận thông báo). Kiểm bằng ma trận trước và sau.
2. Người giữ quyền chi tiết mà không giữ `workspace.manage` **không** được thêm quyền ngoài những nhóm chủ hệ thống đã chọn.
3. Thông báo và nhắc việc (Obsolete, hết hạn bản sao, nhắc việc DCO) vẫn đến đúng người sau khi đổi cách tìm người nhận.
4. Frontend hiện nút (`useDocumentPermissions`) khớp với server: không hiện nút mà server từ chối, và không giấu nút mà server cho phép.
5. Luật `DOWNLOAD_FILE`, `PREVIEW_FILE`, `VIEW_COPY`, `REQUEST_COPY`, `UPGRADE_REVISION` có quan hệ khác cạnh `workspace.manage`: bỏ nhầm quan hệ DCO ở đây làm DCO mất quyền làm thay.

---

## File map

| File | Việc |
| --- | --- |
| `eqms-backend/docs/validation/evidence/authz_step3_2026_12_09/decision_matrix.md` | Task 1 |
| `eqms-backend/src/test/java/com/eqms/WorkspaceManageMatrixTest.java` | Task 2: khóa hành vi hiện tại |
| `eqms-backend/src/main/resources/db/migration/V<tiếp theo>__...` | Task 3, 4, 6 |
| `eqms-backend/src/main/java/com/eqms/service/DocumentAuthorizationService.java` và 18 file khác (xem Task 5) | Task 5 |
| `eqms/src/features/documents/shared/useDocumentPermissions.ts` | Task 5 |
| `eqms-backend/src/main/java/com/eqms/service/WorkflowActionDefaultPolicyRegistry.java` | Task 3: bản mặc định của luật phải khớp DB |

---

### Task 1: Ma trận quyết định (chỉ đọc, kết thúc bằng quyết định của chủ hệ thống)

**Files:**
- Create: `eqms-backend/docs/validation/evidence/authz_step3_2026_12_09/decision_matrix.md`

**Interfaces:**
- Produces: bảng mỗi luật trong 34 dòng, với các cột: luật, quyền yêu cầu, quan hệ hiện có, số người giữ quyền, số người giữ quyền mà không giữ `workspace.manage`, **đề xuất**, **quyết định của chủ hệ thống**. Các task sau chỉ làm theo cột quyết định.

- [ ] **Step 1: Xuất 34 dòng** bằng truy vấn chỉ đọc (xem mục "Điều đã đo"), thêm số người giữ quyền theo mỗi quyền yêu cầu.
- [ ] **Step 2: Phân thành ba nhóm và đưa đề xuất từng nhóm:**
  - **Nhóm A (16 luật, quan hệ duy nhất là `workspace.manage`):** đề xuất bỏ quan hệ và để quyền chi tiết đủ cho việc đó, **nhưng chỉ khi chủ hệ thống chọn mở cho người giữ quyền chi tiết**. Với hủy yêu cầu bản sao (10 người sẽ được thêm), đề xuất thay bằng quan hệ "người yêu cầu" (RECIPIENT hoặc OWNER) để người chỉ hủy được yêu cầu của chính mình, và DCO giữ quyền qua Nhóm B.
  - **Nhóm B (7 luật, DCO làm thay):** giữ ý "DCO được làm thay", nhưng diễn đạt bằng **quyền có tên** thay vì `workspace.manage`; xem Task 4.
  - **Nhóm C (27 chỗ trong code và 8 chỗ ở frontend):** chuyển từng chỗ sang quyền có tên; xem Task 5.
- [ ] **Step 3: Gửi chủ hệ thống** bảng và hai câu hỏi cần quyết (xem "Điểm còn mở" cuối kế hoạch). **Chưa làm Task 3 trở đi khi chưa có câu trả lời.**

---

### Task 2: Khóa hành vi hiện tại bằng test đặc tả

**Files:**
- Create: `eqms-backend/src/test/java/com/eqms/WorkspaceManageMatrixTest.java`

**Interfaces:**
- Consumes: `AuthorizationEngineService` (đọc `eqms-backend/src/test/java/com/eqms/AuthorizationServiceTest.java` để lấy cách dựng engine và chuẩn bị luật mẫu).
- Produces: tên test dạng `<object>_<action>_<profile>`, với ba hồ sơ giả định: `holdsSpecificOnly`, `holdsWorkspaceOnly`, `holdsBoth`; kết quả mong đợi ghi theo hành vi **hiện tại** của DB DEV (ví dụ `RECALL_COPY_holdsSpecificOnly` bị từ chối, `RECALL_COPY_holdsBoth` được phép).

- [ ] **Step 1: Chạy `impact`** cho `AuthorizationEngineService`, ghi kết quả.
- [ ] **Step 2: Viết test cho 26 luật liên quan** (16 + 7 + 2, bỏ luật lặp quyền). Mỗi luật ít nhất ba ca: chỉ quyền chi tiết, chỉ `workspace.manage`, cả hai. Luật nhóm B thêm ca "chỉ quan hệ OWNER/RECIPIENT".
- [ ] **Step 3: Chạy test, xác nhận đạt trên hành vi hiện tại** (đây là test đặc tả, không phải RED; nếu một ca không khớp DB DEV thì ghi vào ma trận như phát hiện, không sửa test cho khớp).
- [ ] **Step 4: Giữ nguyên test này** làm lưới an toàn cho các task sau; mỗi task sau chỉ được sửa các ca đã được quyết định ở Task 1.

---

### Task 3: Gỡ ràng buộc ngầm ở Nhóm A (chỉ các luật chủ hệ thống đã chọn)

**Files:**
- Create: migration `V<tiếp theo>__drop_workspace_manage_coupling_group_a.sql`
- Modify: `eqms-backend/src/main/java/com/eqms/service/WorkflowActionDefaultPolicyRegistry.java` (bản mặc định phải khớp DB để seed lại không đưa ràng buộc về)
- Test: sửa các ca Nhóm A trong `WorkspaceManageMatrixTest` + `WorkflowPolicyRegistryParityTest` (tìm test parity hiện có bằng grep; nếu chưa có thì tạo)

**Interfaces:**
- Consumes: cột "quyết định" ở Task 1.
- Produces: các luật Nhóm A được chọn không còn dòng `workflow_action_policy_relations` trỏ tới `PERMISSION_DOCUMENTS_WORKSPACE_MANAGE`; luật đổi sang quan hệ chủ hệ thống chọn (nếu có).

- [ ] **Step 1: Viết test thất bại**: ca `holdsSpecificOnly` của luật được chọn phải **được phép** (hoặc được phép theo quan hệ đã chọn); ca `holdsWorkspaceOnly` không còn tự thành được phép nếu đã quyết như vậy; ca `holdsBoth` vẫn được phép.
- [ ] **Step 2: Chạy, xác nhận thất bại.**
- [ ] **Step 3: Viết migration** chỉ xóa hoặc đổi các dòng được chọn, `WHERE` theo `(object_type, action_code, from_status)` cụ thể; không xóa theo tên quan hệ chung.
- [ ] **Step 4: Cập nhật `WorkflowActionDefaultPolicyRegistry`** cho các luật đó; chạy test parity giữa bảng mặc định và DB.
- [ ] **Step 5: Chạy toàn bộ `WorkspaceManageMatrixTest`**; mọi ca ngoài Nhóm A phải còn nguyên kết quả.
- [ ] **Step 6: Bản ghi thay đổi**, ghi rõ **ai được thêm quyền** (số người theo bảng Task 1) và cách hoàn tác (migration đảo).

---

### Task 4: Nhóm B: thay `workspace.manage` bằng quyền có tên trong quan hệ "DCO làm thay"

**Files:**
- Create: migration thêm quyền mới và cấp quyền
- Modify: `eqms/src/config/permissions.ts` (mô tả quyền mới)
- Test: `WorkspaceManageMatrixTest` (ca nhóm B), `PermissionSeedTest` mới

**Interfaces:**
- Produces: quyền mới `documents.workspace.operate` (tên mã đề xuất; chốt ở Task 1) với mô tả "Điều hành Document Control: thao tác thay người khác trên bản sao và bản sửa đổi". Migration cấp quyền này vào **mọi Permission Set đang chứa `documents.workspace.manage`**, để không ai mất việc.
- Produces: quan hệ `PERMISSION_DOCUMENTS_WORKSPACE_OPERATE` (cùng cơ chế `PERMISSION_RESOLVER`) thay cho quan hệ cũ ở 7 luật nhóm B.

- [ ] **Step 1: Viết test thất bại**: sau migration, mọi hồ sơ trước đó giữ `workspace.manage` đều giữ `workspace.operate`; luật nhóm B chấp nhận quan hệ mới và **không còn** chấp nhận `workspace.manage` riêng (khi đã cấp song song thì không ai mất).
- [ ] **Step 2: Chạy, xác nhận thất bại.**
- [ ] **Step 3: Viết migration**: tạo quyền, cấp cho Permission Set cũ, tạo quan hệ mới, đổi 7 luật. Đây là bước bổ sung, vẫn không xóa gì.
- [ ] **Step 4: Chạy ma trận, xác nhận DCO cũ vẫn làm được mọi việc.**
- [ ] **Step 5: Bản ghi thay đổi.**

---

### Task 5: Nhóm C: chuyển từng chỗ trong code từ `workspace.manage` sang quyền có tên

27 chỗ trong 19 file Java và 8 chỗ ở frontend. Làm theo **nhóm mục đích**, mỗi nhóm một lần chạy riêng với test:

| Nhóm | Nơi dùng | Chuyển sang |
| --- | --- | --- |
| Tìm người nhận thông báo và nhắc việc | `DocumentDutyReminderService`, `DocumentExpiryNotifier`, `DocumentObsoleteNotificationService`, `ControlledCopyExpiryProcessingService`, `WorkflowReminderScheduler`, quy tắc đối tượng trong `NotificationPolicy` (JSON) | `documents.workspace.operate` (người điều hành) |
| Tìm DCO để giao việc, người đủ điều kiện tham gia | `DocumentService`, `RevisionService`, `DocumentParticipantEligibilityService`, `UserManagementService` | `documents.workspace.operate` |
| Yêu cầu thay người khác | `ControlledCopyService`, `UncontrolledCopyService` | `documents.workspace.operate` |
| Publish, Cancel, Obsolete, nâng phiên bản | `DocumentAuthorizationService`, `RevisionService`, `RevisionActionCapabilityService`, `RevisionUpgradeSessionService`, `TrainingDocumentIntegrationService`, `TrainingLegacyEvidenceService` | quyền chi tiết đã có (`documents.revision.publish`, `documents.document.obsolete`, `documents.revision.cancel`, `documents.revision.upgrade`) |
| Frontend | `useDocumentPermissions.ts` (8 chỗ), `ReplaceAssigneeBanner.tsx` | khớp với server theo hai nhóm trên |

**Files:** các file nêu trong bảng; test mới ở `eqms-backend/src/test/java/com/eqms/` theo từng nhóm (`<Nhóm>PermissionTest`).

**Interfaces:**
- Consumes: quyền `documents.workspace.operate` và các quyền chi tiết (Task 4).
- Produces: không còn chuỗi `"documents.workspace.manage"` trong mã nguồn ngoài migration lịch sử, `permissions.ts` và các test đặc tả của Task 2.

- [ ] **Step 1: Chạy `impact`** cho từng class trong bảng (đặc biệt `DocumentAuthorizationService`, `RevisionService`, `DocumentService`) và ghi kết quả; báo chủ hệ thống nếu mức HIGH hoặc CRITICAL.
- [ ] **Step 2 (mỗi nhóm): viết test thất bại** chứng minh người giữ quyền mới nhận thông báo hoặc làm được việc, người chỉ giữ quyền cũ (nếu đã cấp song song thì cùng giữ cả hai) cũng vậy, người không giữ gì thì không.
- [ ] **Step 3 (mỗi nhóm): đổi chuỗi quyền** ở các chỗ của nhóm; chạy test nhóm đó và `WorkspaceManageMatrixTest`.
- [ ] **Step 4: Frontend:** đổi `useDocumentPermissions.ts` để khóa và nhãn khớp server; chạy Vitest các test của `features/documents` từ PowerShell và `tsc --noEmit`.
- [ ] **Step 5: Kiểm bằng tay trên DEV với tài khoản DCO** (khi có): Publish một bản, thu hồi một bản sao, xem một thông báo hết hạn đến đúng người. Ghi kết quả vào bằng chứng; nếu không có tài khoản thì ghi rõ là chưa kiểm.

---

### Task 6: Gỡ hẳn `documents.workspace.manage` (chỉ sau khi Task 1 đến 5 xong và chủ hệ thống xác nhận)

**Files:**
- Create: migration `V<tiếp theo>__retire_workspace_manage.sql`
- Modify: `eqms/src/config/permissions.ts`, `RecordVisibilityModeTest` và các test nhắc tên quyền (xem bằng grep)
- Test: `RetireWorkspaceManageTest` (kiểu đọc văn bản như `RemoveUnusedPermissionsV947Test`)

**Interfaces:**
- Consumes: không còn nơi nào đọc `documents.workspace.manage` (kiểm bằng grep và test).
- Produces: quyền biến mất khỏi `permissions` và `permission_set_items`, hoặc được giữ lại như bí danh cũ nếu chủ hệ thống chọn giữ.

- [ ] **Step 1: Viết test thất bại**: không file nguồn (Java, TypeScript) nào chứa `"documents.workspace.manage"` ngoài migration lịch sử; migration xóa đúng một mã.
- [ ] **Step 2: Chạy, xác nhận thất bại.**
- [ ] **Step 3: Viết migration và sửa danh mục.**
- [ ] **Step 4: Chạy test, ma trận Task 2 (đã điều chỉnh) và các test liên quan.**
- [ ] **Step 5: Bản ghi thay đổi** gồm cách hoàn tác (tạo lại quyền và cấp lại cho các Permission Set trong danh sách lưu trước).

---

## Tự kiểm

- **Phủ yêu cầu:** D5 (tách quyền gộp, bỏ điều kiện phụ) gồm: bỏ điều kiện phụ (Task 3), thay bằng quyền có tên (Task 4, 5), gỡ quyền gộp (Task 6). Quyết định "ai được thêm quyền" ở Task 1.
- **An toàn:** Task 4 bổ sung và cấp trước khi Task 5 đổi nơi kiểm tra; không task nào xóa trước khi người dùng được cấp quyền mới.
- **Chưa kiểm:** ca nhóm B với quan hệ OWNER/RECIPIENT trên dữ liệu thật; tên mã `documents.workspace.operate`; danh sách đầy đủ 27 chỗ Java (đếm bằng grep, có thể còn chỗ dùng hằng số).

## Điểm còn mở cần chủ hệ thống quyết (trước Task 3)

1. **Người chỉ giữ quyền chi tiết, không giữ `workspace.manage`:** có được làm các việc ở Nhóm A không (ví dụ 10 người giữ quyền hủy yêu cầu bản sao hiện chưa hủy được)? Đề xuất: chỉ cho **hủy yêu cầu của chính mình** (quan hệ người yêu cầu); thu hồi, hết hạn, thay bản mất hỏng, Obsolete vẫn chỉ DCO (hiện 0 người bị ảnh hưởng).
2. **Tên quyền mới** cho "điều hành Document Control": đề xuất `documents.workspace.operate`, mô tả "Điều hành Document Control". Hoặc dùng tên khác theo thuật ngữ SOP.
