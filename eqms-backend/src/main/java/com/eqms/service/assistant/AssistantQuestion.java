package com.eqms.service.assistant;

import java.text.Normalizer;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Reads a question into the words of the catalogue (plain code, no AI): lower case, no accents, Vietnamese words mapped to the English words the
 * catalogue is written in. The same question always gives the same words.
 */
final class AssistantQuestion {

    /** Vietnamese (without accents) to the words of the catalogue. Longer phrases first. */
    private static final Map<String, List<String>> SYNONYMS = new java.util.LinkedHashMap<>();
    static {
        put("phe duyet", "approve approval");
        put("ra soat", "review");
        put("tao tai lieu", "create document");
        put("soan", "submit upload author");
        put("trinh", "submit");
        put("xuat ban", "publish");
        put("duyet", "approve approval");
        put("noi dung", "content");
        put("tai len", "upload");
        put("file nguon", "source");
        put("tep nguon", "source");
        put("ho so truy cap", "access profiles");
        put("ho so", "profile");
        put("gan", "assign");
        put("ma tran", "matrix");
        put("ban hanh", "publish");
        put("phat hanh", "publish");
        put("nguoi dung", "user");
        put("tai khoan", "user account");
        put("ban nhap", "draft revision");
        put("huy", "cancel");
        put("thu hoi", "recall");
        put("phan phoi", "distribute");
        put("ban sao", "copy");
        put("tai lieu", "document revision");
        put("dao tao", "training");
        put("bao cao", "report");
        put("mau", "template");
        
        put("ket qua", "assessment record");
        put("bai kiem tra", "assessment");
        put("hoan tat", "complete confirm");
        put("xac nhan", "confirm");
        put("tu choi", "reject");
        put("tra lai", "reject");
        put("tai xuong", "download");
        put("xem", "view preview");
        put("in", "print");
        put("het hieu luc", "obsolete expire");
        put("diem danh", "attendance");
        put("hoat dong", "activity");
        put("yeu cau", "request requirement");
        put("hoc vien", "participant");
        put("giang vien", "trainer session");
        put("kiem toan", "audit");
        put("nhat ky", "audit");
        put("tao", "create");
        put("sua", "update");
        put("xoa", "delete");
    }

    private static void put(String vi, String en) {
        SYNONYMS.put(vi, List.of(en.split(" ")));
    }

    private static final Set<String> STOP = Set.of("toi", "muon", "can", "lam", "the", "nao", "de", "an", "to", "want", "how", "do", "what", "need", "and", "of", "cho", "va", "la", "co", "khong", "duoc", "vi", "sao", "gi", "cua", "mot", "nhung", "cac");

    /** The words that name an action. A question that names one only gets entries whose action, permission code or permission name has it. */
    static final Set<String> VERBS = Set.of("create", "approve", "review", "submit", "publish", "cancel", "recall", "distribute", "obsolete", "expire", "download", "print",
            "reject", "confirm", "complete", "update", "delete", "view", "preview", "upload", "record", "assign", "attendance", "request");

    private static final List<String> ALLOWED_PHRASES = List.of("lam duoc gi", "duoc lam gi", "co quyen gi", "quyen gi", "cho phep gi", "what can", "what does", "gives", "allows");
    private static final List<String> WHY_PHRASES = List.of("vi sao", "tai sao", "sao khong", "why", "khong lam duoc", "khong duoc");

    private static final List<String> SETUP_PHRASES = List.of("cau hinh", "thiet lap", "chuan bi", "can gi", "truoc", "lam the nao", "lam sao", "set up", "setup", "configur", "how do", "how to", "before", "first");

    /** "How do I", "what must be set up first": the setup steps are shown open. */
    static boolean asksSetup(String folded) {
        return SETUP_PHRASES.stream().anyMatch(folded::contains);
    }

    static boolean asksWhatIsAllowed(String folded) {
        return ALLOWED_PHRASES.stream().anyMatch(folded::contains);
    }

    static boolean asksWhy(String folded) {
        return WHY_PHRASES.stream().anyMatch(folded::contains);
    }

    static boolean asksAboutSelf(String folded) {
        return (" " + folded + " ").contains(" toi ") || (" " + folded + " ").contains(" i ") || folded.contains("cua toi") || folded.contains("my ");
    }

    private AssistantQuestion() {
    }

    static String fold(String text) {
        String normalised = Normalizer.normalize(text == null ? "" : text, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").replace('đ', 'd').replace('Đ', 'D');
        return normalised.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9 ]", " ").replaceAll("\\s+", " ").trim();
    }

    /** The catalogue words a question asks for, in the order they were found. */
    static Set<String> words(String question) {
        String folded = " " + fold(question) + " ";
        Set<String> out = new LinkedHashSet<>();
        for (Map.Entry<String, List<String>> synonym : SYNONYMS.entrySet()) {
            String phrase = " " + synonym.getKey() + " ";
            if (folded.contains(phrase)) {
                out.addAll(synonym.getValue());
                folded = folded.replace(phrase, " ");
            }
        }
        for (String word : folded.trim().split(" ")) {
            if (word.length() > 1 && !STOP.contains(word)) out.add(word);
        }
        return out;
    }
}
