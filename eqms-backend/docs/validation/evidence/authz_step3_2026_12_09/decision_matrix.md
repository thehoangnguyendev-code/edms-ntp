# Task 1 bước 3: ma trận quyết định `documents.workspace.manage` (09/12/2026)

Nguồn: DB DEV (chỉ đọc) và mã nguồn. Người giữ = người dùng Active giữ quyền qua hồ sơ truy cập (không tính cấp quyền có thời hạn). Đây là bằng chứng kỹ thuật; quyết định nghiệp vụ do chủ hệ thống và QA.

## Quyết định của chủ hệ thống (09/12/2026)

1. Người chỉ giữ quyền chi tiết (không giữ `workspace.manage`): chỉ được **hủy yêu cầu của chính mình**. Thu hồi, hết hạn, thay bản mất hỏng, Obsolete vẫn chỉ DCO.
2. Tên quyền mới cho "điều hành Document Control": **`documents.workspace.operate`**.

## Phân nhóm

| Nhóm | Nghĩa | Số luật |
| --- | --- | --- |
| A | `workspace.manage` là quan hệ duy nhất, quyền yêu cầu khác (ràng buộc ngầm thật) | 16 |
| B | `workspace.manage` cạnh quan hệ khác (OWNER, RECIPIENT, AUTHOR): "DCO làm thay" | 7 |
| S | Quyền yêu cầu chính là `documents.workspace.manage` | 2 |
| E | Không liên quan `workspace.manage` (quan hệ lặp quyền hoặc lựa chọn thay thế) | 7 |

## Bảng 32 luật

| Nhóm | Đối tượng | Hành động | Trạng thái | Quyền yêu cầu | Quan hệ | Người giữ quyền | Giữ quyền mà không giữ `workspace.manage` | Đề xuất |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A | CONTROLLED_COPY | CANCEL_REQUEST | READY_FOR_DISTRIBUTION | documents.controlled_copy.cancel_request | P_DOCUMENTS_WORKSPACE_MANAGE | 19 | 10 | **Theo quyết định 1:** thay bằng quan hệ OWNER (người nhận, nếu không có thì người yêu cầu) cạnh quan hệ điều hành; người giữ quyền hủy chỉ hủy được yêu cầu của chính mình. Mở thêm quyền cho tối đa 10 người. |
| B | CONTROLLED_COPY | DOWNLOAD_FILE | DISTRIBUTED | documents.controlled_copy.download_file | OWNER, P_DOCUMENTS_WORKSPACE_MANAGE, RECIPIENT | 12 | 3 | Giữ ý "DCO làm thay": đổi `PERMISSION_DOCUMENTS_WORKSPACE_MANAGE` thành `PERMISSION_DOCUMENTS_WORKSPACE_OPERATE` (Task 4). Không ai mất việc, không ai được thêm. |
| A | CONTROLLED_COPY | EXPIRE_COPY | DISTRIBUTED | documents.controlled_copy.expire | P_DOCUMENTS_WORKSPACE_MANAGE | 9 | 0 | **Theo quyết định 1 (chỉ DCO):** bỏ quan hệ; DCO-only được bảo đảm bằng việc chỉ hồ sơ DCO giữ quyền chi tiết. **0 người** được thêm quyền. |
| A | CONTROLLED_COPY | EXPIRE_COPY | READY_FOR_DISTRIBUTION | documents.controlled_copy.expire | P_DOCUMENTS_WORKSPACE_MANAGE | 9 | 0 | **Theo quyết định 1 (chỉ DCO):** bỏ quan hệ; DCO-only được bảo đảm bằng việc chỉ hồ sơ DCO giữ quyền chi tiết. **0 người** được thêm quyền. |
| B | CONTROLLED_COPY | PREVIEW_FILE | DISTRIBUTED | documents.controlled_copy.view_file | OWNER, P_DOCUMENTS_WORKSPACE_MANAGE, RECIPIENT | 13 | 4 | Giữ ý "DCO làm thay": đổi `PERMISSION_DOCUMENTS_WORKSPACE_MANAGE` thành `PERMISSION_DOCUMENTS_WORKSPACE_OPERATE` (Task 4). Không ai mất việc, không ai được thêm. |
| B | CONTROLLED_COPY | PREVIEW_FILE | READY_FOR_DISTRIBUTION | documents.controlled_copy.view_file | OWNER, P_DOCUMENTS_WORKSPACE_MANAGE, RECIPIENT | 13 | 4 | Giữ ý "DCO làm thay": đổi `PERMISSION_DOCUMENTS_WORKSPACE_MANAGE` thành `PERMISSION_DOCUMENTS_WORKSPACE_OPERATE` (Task 4). Không ai mất việc, không ai được thêm. |
| E | CONTROLLED_COPY | PRINT_COPY | DISTRIBUTED | documents.controlled_copy.print | P_DOCUMENTS_CONTROLLED_COPY_PRINT | 12 | 3 | Quan hệ lặp lại đúng quyền của luật: vô hại, giữ nguyên. |
| E | CONTROLLED_COPY | PRINT_COPY | READY_FOR_DISTRIBUTION | documents.controlled_copy.print | P_DOCUMENTS_CONTROLLED_COPY_PRINT | 12 | 3 | Quan hệ lặp lại đúng quyền của luật: vô hại, giữ nguyên. |
| A | CONTROLLED_COPY | RECALL_COPY | DISTRIBUTED | documents.controlled_copy.recall | P_DOCUMENTS_WORKSPACE_MANAGE | 9 | 0 | **Theo quyết định 1 (chỉ DCO):** bỏ quan hệ; DCO-only được bảo đảm bằng việc chỉ hồ sơ DCO giữ quyền chi tiết. **0 người** được thêm quyền. |
| A | CONTROLLED_COPY | RECALL_COPY | READY_FOR_DISTRIBUTION | documents.controlled_copy.recall | P_DOCUMENTS_WORKSPACE_MANAGE | 9 | 0 | **Theo quyết định 1 (chỉ DCO):** bỏ quan hệ; DCO-only được bảo đảm bằng việc chỉ hồ sơ DCO giữ quyền chi tiết. **0 người** được thêm quyền. |
| A | CONTROLLED_COPY | REPLACE_LOST_DAMAGED | OBSOLETED | documents.controlled_copy.replace_lost_damaged | P_DOCUMENTS_WORKSPACE_MANAGE | 9 | 0 | **Theo quyết định 1 (chỉ DCO):** bỏ quan hệ; DCO-only được bảo đảm bằng việc chỉ hồ sơ DCO giữ quyền chi tiết. **0 người** được thêm quyền. |
| E | CONTROLLED_COPY | REPORT_LOST_DAMAGED | DISTRIBUTED | documents.controlled_copy.report_lost_damaged | P_DOCUMENTS_CONTROLLED_COPY_REPORT_LOST_DAMAGED | 11 | 2 | Quan hệ lặp lại đúng quyền của luật: vô hại, giữ nguyên. |
| B | CONTROLLED_COPY | REQUEST_COPY | EFFECTIVE | documents.controlled_copy.request | P_DOCUMENTS_WORKSPACE_MANAGE, RECIPIENT | 27 | 18 | Giữ ý "DCO làm thay": đổi `PERMISSION_DOCUMENTS_WORKSPACE_MANAGE` thành `PERMISSION_DOCUMENTS_WORKSPACE_OPERATE` (Task 4). Không ai mất việc, không ai được thêm. |
| E | CONTROLLED_COPY | UPLOAD_EVIDENCE | OBSOLETED | documents.controlled_copy.upload_evidence | P_DOCUMENTS_CONTROLLED_COPY_UPLOAD_EVIDENCE | 10 | 1 | Quan hệ lặp lại đúng quyền của luật: vô hại, giữ nguyên. |
| B | CONTROLLED_COPY | VIEW_COPY | DISTRIBUTED | documents.controlled_copy.view | OWNER, P_DOCUMENTS_WORKSPACE_MANAGE, RECIPIENT | 20 | 11 | Giữ ý "DCO làm thay": đổi `PERMISSION_DOCUMENTS_WORKSPACE_MANAGE` thành `PERMISSION_DOCUMENTS_WORKSPACE_OPERATE` (Task 4). Không ai mất việc, không ai được thêm. |
| B | CONTROLLED_COPY | VIEW_COPY | READY_FOR_DISTRIBUTION | documents.controlled_copy.view | OWNER, P_DOCUMENTS_WORKSPACE_MANAGE, RECIPIENT | 20 | 11 | Giữ ý "DCO làm thay": đổi `PERMISSION_DOCUMENTS_WORKSPACE_MANAGE` thành `PERMISSION_DOCUMENTS_WORKSPACE_OPERATE` (Task 4). Không ai mất việc, không ai được thêm. |
| A | CONTROLLED_COPY_BATCH | CANCEL_REQUEST | READY_FOR_DISTRIBUTION | documents.controlled_copy.cancel_request | P_DOCUMENTS_WORKSPACE_MANAGE | 19 | 10 | **Chờ quyết định:** bỏ quan hệ sẽ mở thêm quyền cho 10 người. Đề xuất tạm: giữ DCO-only bằng quan hệ điều hành (Task 4), không ai được thêm. |
| A | CONTROLLED_COPY_BATCH | RECALL_BATCH | DISTRIBUTED | documents.controlled_copy.recall | P_DOCUMENTS_WORKSPACE_MANAGE | 9 | 0 | **Theo quyết định 1 (chỉ DCO):** bỏ quan hệ; DCO-only được bảo đảm bằng việc chỉ hồ sơ DCO giữ quyền chi tiết. **0 người** được thêm quyền. |
| A | REVISION | CANCEL | DRAFT | documents.revision.cancel | P_DOCUMENTS_WORKSPACE_MANAGE | 11 | 2 | **Chờ quyết định:** bỏ quan hệ sẽ mở thêm quyền cho 2 người. Đề xuất tạm: giữ DCO-only bằng quan hệ điều hành (Task 4), không ai được thêm. |
| S | REVISION | CANCEL | DRAFT | documents.workspace.manage | P_DOCUMENTS_WORKSPACE_MANAGE | 9 | 0 | Đổi quyền yêu cầu sang `documents.revision.cancel` (người giữ hiện nay: 11 và 9 giữ `workspace.manage`); bỏ quan hệ giả. |
| A | REVISION | CANCEL | PENDING_APPROVAL | documents.revision.cancel | P_DOCUMENTS_WORKSPACE_MANAGE | 11 | 2 | **Chờ quyết định:** bỏ quan hệ sẽ mở thêm quyền cho 2 người. Đề xuất tạm: giữ DCO-only bằng quan hệ điều hành (Task 4), không ai được thêm. |
| A | REVISION | CANCEL | PENDING_REVIEW | documents.revision.cancel | P_DOCUMENTS_WORKSPACE_MANAGE | 11 | 2 | **Chờ quyết định:** bỏ quan hệ sẽ mở thêm quyền cho 2 người. Đề xuất tạm: giữ DCO-only bằng quan hệ điều hành (Task 4), không ai được thêm. |
| A | REVISION | CANCEL | PENDING_TRAINING | documents.revision.cancel | P_DOCUMENTS_WORKSPACE_MANAGE | 11 | 2 | **Chờ quyết định:** bỏ quan hệ sẽ mở thêm quyền cho 2 người. Đề xuất tạm: giữ DCO-only bằng quan hệ điều hành (Task 4), không ai được thêm. |
| A | REVISION | CANCEL | READY_FOR_PUBLISHING | documents.revision.cancel | P_DOCUMENTS_WORKSPACE_MANAGE | 11 | 2 | **Chờ quyết định:** bỏ quan hệ sẽ mở thêm quyền cho 2 người. Đề xuất tạm: giữ DCO-only bằng quan hệ điều hành (Task 4), không ai được thêm. |
| E | REVISION | COMPLETE_TRAINING | PENDING_TRAINING | (không có) | P_DOCUMENTS_TRAINING_COMPLETE, P_DOCUMENTS_TRAINING_MANAGE, P_TRAINING_MATERIAL_MANAGE | - | - | Ba lựa chọn thay thế hợp lệ cho hoàn tất đào tạo: giữ nguyên. |
| A | REVISION | GENERATE_REVIEW_SNAPSHOT | DRAFT | documents.revision.submit_review | P_DOCUMENTS_WORKSPACE_MANAGE | 14 | 5 | **Chờ quyết định:** bỏ quan hệ sẽ mở thêm quyền cho 5 người. Đề xuất tạm: giữ DCO-only bằng quan hệ điều hành (Task 4), không ai được thêm. |
| A | REVISION | OBSOLETE | EFFECTIVE | documents.revision.obsolete | P_DOCUMENTS_WORKSPACE_MANAGE | 9 | 0 | **Theo quyết định 1 (chỉ DCO):** bỏ quan hệ; DCO-only được bảo đảm bằng việc chỉ hồ sơ DCO giữ quyền chi tiết. **0 người** được thêm quyền. |
| E | REVISION | OPEN_PUBLISHING_WORKSPACE | READY_FOR_PUBLISHING | documents.revision.open_publishing_workspace | P_DOCUMENTS_REVISION_OPEN_PUBLISHING_WORKSPACE | 9 | 0 | Quan hệ lặp lại đúng quyền của luật: vô hại, giữ nguyên. |
| S | REVISION | PUBLISH | READY_FOR_PUBLISHING | documents.workspace.manage | P_DOCUMENTS_WORKSPACE_MANAGE | 9 | 0 | Đổi quyền yêu cầu sang `documents.revision.publish` (người giữ hiện nay: 10 và 9 giữ `workspace.manage`); bỏ quan hệ giả. |
| A | REVISION | REGENERATE_SNAPSHOT | DRAFT | documents.revision.submit_review | P_DOCUMENTS_WORKSPACE_MANAGE | 14 | 5 | **Chờ quyết định:** bỏ quan hệ sẽ mở thêm quyền cho 5 người. Đề xuất tạm: giữ DCO-only bằng quan hệ điều hành (Task 4), không ai được thêm. |
| E | REVISION | UPDATE_DRAFT_METADATA | DRAFT | documents.revision.update_draft_metadata | P_DOCUMENTS_REVISION_UPDATE_DRAFT_METADATA | 10 | 1 | Quan hệ lặp lại đúng quyền của luật: vô hại, giữ nguyên. |
| B | REVISION | UPGRADE_REVISION | EFFECTIVE | documents.revision.upgrade | AUTHOR, P_DOCUMENTS_WORKSPACE_MANAGE | 11 | 2 | Giữ ý "DCO làm thay": đổi `PERMISSION_DOCUMENTS_WORKSPACE_MANAGE` thành `PERMISSION_DOCUMENTS_WORKSPACE_OPERATE` (Task 4). Không ai mất việc, không ai được thêm. |

## Điều cần chủ hệ thống quyết (phát hiện khi lập ma trận)

1. **Publish (nhóm S):** đổi quyền yêu cầu của `REVISION.PUBLISH` từ `documents.workspace.manage` sang `documents.revision.publish` sẽ **mở thêm quyền Publish cho 1 người**: `quality.lead1` (hồ sơ `QUALITY`) giữ `documents.revision.publish` nhưng không giữ `documents.workspace.manage`, nên hiện **không Publish được**. Hai cách: (a) gỡ `documents.revision.publish` khỏi hồ sơ `QUALITY` trước khi đổi (đề xuất, vì Publish là việc điều hành của DCO theo SOP.0001 và quyết định 07/11), hoặc (b) chấp nhận QA được Publish. Đổi quyền yêu cầu khi chưa quyết là không được phép.
2. **Nhóm A còn lại có người được thêm quyền nếu bỏ ràng buộc** (hủy bản sửa đổi: 2 người; ảnh chụp rà soát: 5 người; hủy yêu cầu theo lô: không có quan hệ chủ sở hữu). Đề xuất tạm: giữ DCO-only qua quan hệ điều hành (Task 4), không ai được thêm. Cần xác nhận hoặc chọn mở.
3. **Hủy yêu cầu theo lô** (`CONTROLLED_COPY_BATCH.CANCEL_REQUEST`): lô không có người yêu cầu để so khớp (`OWNER` chỉ áp cho bản sao đơn lẻ), nên theo quyết định 1 vẫn chỉ DCO.
