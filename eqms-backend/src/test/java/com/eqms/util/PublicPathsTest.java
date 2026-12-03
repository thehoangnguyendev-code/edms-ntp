package com.eqms.util;

import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PublicPathsTest {

    @Test
    void theLinksOfAMailUseTheAddressOfTheMenu() {
        assertEquals("/system-administration/configuration/general", PublicPaths.toPublic("/settings/configuration/general"));
        assertEquals("/security-authorization/user-administration/users/profile/42", PublicPaths.toPublic("/settings/users/profile/42"));
        assertEquals("/document-control/documents/abc", PublicPaths.toPublic("/documents/abc"));
        assertEquals("/document-control/controlled-copies/batches/b1/dco-zip", PublicPaths.toPublic("/documents/controlled-copies/batches/b1/dco-zip"));
        assertEquals("/audit-trail/all-records", PublicPaths.toPublic("/audit-trail"));
        assertEquals("/audit-trail/periodic-review/7", PublicPaths.toPublic("/audit-trail/reviews/7"));
    }

    @Test
    void aWholeSegmentIsMatchedAndTheQueryAndFragmentStay() {
        assertEquals("/security-authorization/sod-violation-review", PublicPaths.toPublic("/security/sod-violation-review"));
        assertEquals("/security-authorization/advanced/segregation-of-duties", PublicPaths.toPublic("/security/sod"));
        assertEquals("/reports/library/R1?tab=runs#top", PublicPaths.toPublic("/report/templates/R1?tab=runs#top"));
        assertEquals("/verify-email?token=x", PublicPaths.toPublic("/verify-email?token=x"));
        assertEquals("/controlled-copy-preview/1#token=t", PublicPaths.toPublic("/controlled-copy-preview/1#token=t"));
        assertEquals("https://x/documents/1", PublicPaths.toPublic("https://x/documents/1"));
        assertEquals("//x/documents/1", PublicPaths.toPublic("//x/documents/1"));
    }

    @Test
    void absoluteMakesTheLinkCompleteAndPublic() {
        var out = EmailLinks.absolute(java.util.Map.of("actionUrl", "/settings/users/profile/9", "name", "/settings/users"), "https://eqms.example/");
        assertEquals("https://eqms.example/security-authorization/user-administration/users/profile/9", out.get("actionUrl"));
        assertEquals("/settings/users", out.get("name"));
    }

    /** The pairs are the ones of the web application, in the same order; checked when the web sources are next to the backend (not in the backend image build). */
    @Test
    void thePairsAreTheSameAsTheWebApplication() throws Exception {
        Path ts = Path.of("..", "eqms", "src", "app", "navigation", "publicPaths.ts");
        Assumptions.assumeTrue(Files.exists(ts), "web sources not present");
        Matcher m = Pattern.compile("\\[\"([^\"]+)\", \"([^\"]+)\"(, \"exact\")?\\]").matcher(Files.readString(ts));
        List<PublicPaths.Alias> web = new ArrayList<>();
        while (m.find()) web.add(new PublicPaths.Alias(m.group(1), m.group(2), m.group(3) != null));
        assertEquals(web, PublicPaths.ALIASES);
    }
}
