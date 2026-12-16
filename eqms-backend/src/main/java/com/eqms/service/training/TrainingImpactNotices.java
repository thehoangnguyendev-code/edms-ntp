package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The e-mails that tell a department that a document is distributed to it and waits for the assessment of its impact on the training matrix (SOP.0003 5.3.1; owner decisions 2026-11-28).
 * <ul>
 *   <li>{@code required}: once for each line of the Distribution List, to the Department Head (and to the people who hold the permission when the head cannot assess), at the first moment the
 *       document is being prepared: the second save of the draft document, or, when no save came, the creation of the revision; and to a department added later.</li>
 *   <li>{@code blocking}: once, when the revision waits for its approval and a department has still not assessed, because the approval cannot be completed without it.</li>
 * </ul>
 * Both go by e-mail only (the default channel of the two events) and carry a key, so that the same person is never told twice about the same line. Nothing here decides who may assess: that is
 * {@link TrainingImpactService}.
 */
@Component
public class TrainingImpactNotices {
    /** Opens the Document Impact Assessment screen. */
    private static final String SCREEN = TrainingNotifier.IMPACT_LINE;

    private final JdbcTemplate jdbc;
    private final TrainingRecipients recipients;
    private final TrainingNotifier notifier;

    public TrainingImpactNotices(JdbcTemplate jdbc, TrainingRecipients recipients, TrainingNotifier notifier) {
        this.jdbc = jdbc;
        this.recipients = recipients;
        this.notifier = notifier;
    }

    /** Tells the assessors of each line that the document waits for the assessment. Returns how many people were handed a notice (a person already told is skipped by the key). */
    public int required(Collection<UUID> lines) {
        return tell(lines, false);
    }

    /** Tells the assessors of each line that has not assessed that the approval of the revision cannot be completed without it. */
    public int blocking(Collection<UUID> lines) {
        return tell(lines, true);
    }

    private int tell(Collection<UUID> lines, boolean blocking) {
        if (lines == null || lines.isEmpty()) return 0;
        int told = 0;
        for (UUID line : lines) {
            List<Map<String, Object>> rows = jdbc.queryForList("""
                select dd.department_id, d.name as department_name, doc.document_number, doc.document_name, rev.revision_number
                  from document_distribution dd join documents doc on doc.id = dd.document_id join departments d on d.id = dd.department_id left join document_revisions rev on rev.id = dd.revision_id
                 where dd.id = ? and not doc.is_template
                """, line);
            if (rows.isEmpty()) continue;
            Map<String, Object> row = rows.getFirst();
            String number = text(row.get("document_number"));
            String document = number + (row.get("document_name") == null ? "" : " - " + text(row.get("document_name"))) + (row.get("revision_number") == null ? "" : " (revision " + text(row.get("revision_number")) + ")");
            String name = text(row.get("department_name"));
            for (UserAccount person : recipients.impactAssessors((UUID) row.get("department_id"))) {
                if (blocking) {
                    notifier.sendKeyed("TRAINING_IMPACT_ASSESSMENT_OVERDUE", person, null, "Training: assessment overdue",
                            "The approval of " + document + " cannot be completed: " + name + " has still not assessed its impact on the training matrix. The department is asked to assess it now and, when training is needed, "
                                    + "to send Document Control the list of the people to be trained (SOP.0003 5.3.1, 5.3.4).",
                            SCREEN, line, "impact-overdue:" + line, null, null, TrainingVi.of("Đào tạo: quá hạn đánh giá tác động", "Chưa thể hoàn tất phê duyệt " + document.replace(" (revision ", " (phiên bản ") + ": " + name + " vẫn chưa đánh giá tác động đến ma trận đào tạo. Đề nghị đánh giá ngay và, nếu cần đào tạo, gửi Kiểm soát Tài liệu danh sách người cần được đào tạo (SOP.0003 5.3.1, 5.3.4)."));
                } else {
                    notifier.sendKeyed("TRAINING_IMPACT_ASSESSMENT_REQUIRED", person, null, "Training: assess impact",
                            "The document " + document + " is distributed to " + name + ". The department is asked to assess its impact on the training matrix, name the Work Positions that must be trained on it and update the matrix, "
                                    + "before the training is developed and implemented (SOP.0003 5.3.1). When training is needed, send Document Control the list of the people to be trained (SOP.0003 5.3.4).",
                            SCREEN, line, "impact-required:" + line, null, null, TrainingVi.of("Đào tạo: đề nghị đánh giá tác động", "Tài liệu " + document.replace(" (revision ", " (phiên bản ") + " được phân phối đến " + name + ". Đề nghị đánh giá tác động đến ma trận đào tạo, nêu các Vị trí làm việc phải được đào tạo và cập nhật ma trận trước khi soạn và triển khai đào tạo (SOP.0003 5.3.1). Nếu cần đào tạo, gửi Kiểm soát Tài liệu danh sách người cần được đào tạo (SOP.0003 5.3.4)."));
                }
                told++;
            }
        }
        return told;
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value);
    }
}
