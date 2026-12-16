package com.eqms.service.training;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The Vietnamese sentences of the notices a learner has to act on (owner 2026-12-16). They travel with the English ones; {@link TrainingNotifier} uses them for a
 * recipient whose account language is Vietnamese.
 */
final class TrainingVi {
    static final String TITLE = "localTitle";
    static final String MESSAGE = "localMessage";

    private TrainingVi() {
    }

    static Map<String, String> of(String title, String message) {
        return Map.of(TITLE, title, MESSAGE, message);
    }

    /** The other placeholders of a notice, with the Vietnamese sentences added. */
    static Map<String, String> with(Map<String, String> vars, String title, String message) {
        Map<String, String> out = new LinkedHashMap<>();
        if (vars != null) out.putAll(vars);
        out.put(TITLE, title);
        out.put(MESSAGE, message);
        return out;
    }

    /** What a step of a training process asks for, after "đề nghị bạn". */
    static String step(String stepCode) {
        return switch (stepCode == null ? "" : stepCode) {
            case "CONTENT_REVIEW" -> "rà soát nội dung và bài kiểm tra đào tạo";
            case "CONTENT_APPROVE_FIRST" -> "phê duyệt nội dung và bài kiểm tra đào tạo (lần một)";
            case "CONTENT_APPROVE" -> "phê duyệt nội dung và bài kiểm tra đào tạo (lần hai)";
            case "ACTIVITY_COMPLETE" -> "xác nhận đào tạo đã hoàn thành";
            case "MATRIX_REVIEW", "MATRIX_APPROVE" -> "rà soát ma trận đào tạo";
            case "JOB_ASSIGN_EXCEPTION" -> "phê duyệt ngoại lệ cho bản giao việc";
            case "SPECIMEN_CONFIRM" -> "xác nhận chữ ký mẫu";
            case "RECORD_EXPORT_APPROVE" -> "phê duyệt việc xuất hồ sơ đào tạo";
            case "LEGACY_EVIDENCE_VERIFY" -> "xác minh bằng chứng đào tạo của tài liệu nhập từ giấy";
            case "TRAINER_EXCEPTION" -> "phê duyệt ngoại lệ cho giảng viên chưa đủ điều kiện";
            case "REQUIREMENT_REVIEW" -> "rà soát yêu cầu đào tạo";
            case "REQUIREMENT_APPROVE" -> "phê duyệt yêu cầu đào tạo";
            case "REVIEW_CLOSE" -> "đóng rà soát đào tạo";
            default -> "xử lý một bước đào tạo";
        };
    }

    /** A preparation item of a session. */
    static String item(Object itemCode) {
        return switch (String.valueOf(itemCode)) {
            case "VENUE" -> "phòng đào tạo";
            case "EQUIPMENT" -> "thiết bị";
            case "MATERIALS" -> "tài liệu";
            case "NOTICE" -> "thông báo";
            default -> "nội dung chuẩn bị";
        };
    }

    static String method(Object method) {
        return switch (String.valueOf(method)) {
            case "CLASSROOM" -> "đào tạo tập trung";
            case "SELF_READING" -> "tự đọc";
            case "HYBRID" -> "đào tạo tập trung kết hợp trực tuyến";
            case "PRACTICAL" -> "đào tạo thực hành";
            default -> "đào tạo";
        };
    }
}
