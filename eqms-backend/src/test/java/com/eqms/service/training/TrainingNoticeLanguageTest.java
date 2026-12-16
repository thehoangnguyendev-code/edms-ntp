package com.eqms.service.training;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

/** A notice of Training Management is written in the language of its reader (owner 2026-12-16). */
class TrainingNoticeLanguageTest {
    /** `send` carries no sentences: a notice is sent with `sendKeyed` or `sendWith`, which carry the Vietnamese ones. */
    @Test
    void noNoticeIsSentWithoutAPlaceForItsVietnameseSentences() throws IOException {
        List<String> found = new ArrayList<>();
        Pattern plain = Pattern.compile("notifier\\.send\\(");
        try (Stream<Path> files = Files.list(Path.of("src/main/java/com/eqms/service/training"))) {
            for (Path file : files.filter(f -> f.toString().endsWith(".java")).toList()) {
                if (plain.matcher(Files.readString(file, StandardCharsets.UTF_8)).find()) found.add(file.getFileName().toString());
            }
        }
        assertEquals(List.of(), found);
    }

    @Test
    void everyStepAndPreparationItemHasAVietnameseName() {
        for (String step : List.of("CONTENT_REVIEW", "CONTENT_APPROVE_FIRST", "CONTENT_APPROVE", "ACTIVITY_COMPLETE", "MATRIX_REVIEW", "MATRIX_APPROVE", "JOB_ASSIGN_EXCEPTION",
                "SPECIMEN_CONFIRM", "RECORD_EXPORT_APPROVE", "LEGACY_EVIDENCE_VERIFY", "TRAINER_EXCEPTION", "REQUIREMENT_REVIEW", "REQUIREMENT_APPROVE", "REVIEW_CLOSE")) {
            assertNotEquals(TrainingVi.step("unknown"), TrainingVi.step(step), step);
            assertNotEquals(TrainingNotifier.stepText("unknown"), TrainingNotifier.stepText(step), step);
        }
        for (String item : List.of("VENUE", "EQUIPMENT", "MATERIALS", "NOTICE")) assertNotEquals(TrainingVi.item("unknown"), TrainingVi.item(item), item);
    }
}
