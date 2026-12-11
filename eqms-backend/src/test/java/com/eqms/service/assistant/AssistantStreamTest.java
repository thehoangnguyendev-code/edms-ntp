package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class AssistantStreamTest {

    private static String passedOn(String... parts) {
        List<String> out = new ArrayList<>();
        AssistantStream stream = new AssistantStream(out::add);
        for (String part : parts) stream.accept(part);
        return String.join("", out);
    }

    @Test
    void theLineNamingTheActionsIsNotShown_howeverItIsCut() {
        assertThat(passedOn("ACT", "IONS: 3, 4", "\nBước 1.", " Mở màn hình.")).isEqualTo("Bước 1. Mở màn hình.");
    }

    @Test
    void anAnswerWithoutThatLine_isShownFromItsFirstWord() {
        assertThat(passedOn("A", "pproval ", "needs a signature")).isEqualTo("Approval needs a signature");
    }

    @Test
    void theMarkForAnotherSubjectIsNeverShown() {
        assertThat(passedOn("OUT_", "OF_SCOPE")).isEmpty();
    }
}
