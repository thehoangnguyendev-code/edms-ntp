package com.eqms.service.ai;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class AiBalanceTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void onlyTheCommandCodeHostIsAskedForABalance() {
        assertThat(AiBalance.offeredBy("https://api.commandcode.ai/provider/v1")).isTrue();
        assertThat(AiBalance.offeredBy("https://api.commandcode.ai.attacker.example/provider/v1")).isFalse();
        assertThat(AiBalance.offeredBy("http://api.commandcode.ai/provider/v1")).isFalse();
        assertThat(AiBalance.offeredBy("https://api.openai.com/v1")).isFalse();
    }

    @Test
    void theCreditsAndTheWindowsAreRead_andTheResetTimeInAnyOfItsForms() throws Exception {
        AiBalance balance = AiBalance.read(mapper.readTree("""
                {"credits":{"monthlyCredits":12.5,"purchasedCredits":"3","freeCredits":0,
                 "windowLimits":{"fiveHour":{"used":1.5,"cap":6,"resetAt":1796900000000},"weekly":{"used":4,"cap":14,"resetAt":"2026-12-14T00:00:00Z"}}}}
                """));

        assertThat(balance.status()).isEqualTo(AiBalance.OK);
        assertThat(balance.monthlyCredits()).isEqualByComparingTo("12.5");
        assertThat(balance.purchasedCredits()).isEqualByComparingTo("3");
        assertThat(balance.freeCredits()).isEqualByComparingTo("0");
        assertThat(balance.fiveHour().used()).isEqualByComparingTo("1.5");
        assertThat(balance.fiveHour().resetAt()).isEqualTo(Instant.ofEpochMilli(1796900000000L));
        assertThat(balance.weekly().cap()).isEqualByComparingTo("14");
        assertThat(balance.weekly().resetAt()).isEqualTo(Instant.parse("2026-12-14T00:00:00Z"));
    }

    @Test
    void theMonthlyLimitIsWhatIsLeftPlusWhatThePeriodUsed() throws Exception {
        AiBalance balance = AiBalance.read(mapper.readTree("{\"credits\":{\"monthlyCredits\":40.86}}"))
                .withAccount(mapper.readTree("{\"totalTokens\":2100,\"totalTokensIn\":2000,\"totalTokensOut\":100,\"totalCount\":7,\"totalMonthlyCredits\":29.14,"
                        + "\"periodStart\":\"2026-11-21T15:59:20.000Z\"}"), Instant.parse("2026-12-21T15:59:20Z"), java.util.List.of());

        assertThat(balance.monthly().cap()).isEqualByComparingTo("70");
        assertThat(balance.monthly().used()).isEqualByComparingTo("29.14");
        assertThat(balance.account().totalTokens()).isEqualTo(2100);
        assertThat(balance.account().runs()).isEqualTo(7);
    }

    @Test
    void anAnswerWithoutCredits_isAFailure_notZero() throws Exception {
        for (String body : new String[] {"{}", "{\"credits\":{}}", "{\"success\":false}"}) {
            AiBalance balance = AiBalance.read(mapper.readTree(body));
            assertThat(balance.status()).as(body).isEqualTo(AiBalance.FAILED);
            assertThat(balance.monthlyCredits()).isNull();
        }
    }
}
