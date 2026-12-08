package com.eqms.util;

import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.exception.RevisionLifecycleConflictException;
import org.slf4j.LoggerFactory;
import org.springframework.util.StringUtils;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.function.BiConsumer;

/**
 * Whether a stored revision file is the one recorded for the revision. Records are SHA-256 (64 hexadecimal characters); a few written by an earlier version hold the MD5 of
 * the object (32 characters, the storage ETag), which is compared as MD5 rather than reported as a changed file. A record of any other shape matches nothing.
 */
public final class SourceChecksum {
    private SourceChecksum() {
    }

    private static volatile BiConsumer<DocumentRevisionRecord, String> refusalListener = (revision, storedChecksum) -> { };

    /** Who is told of each refused file: the Audit Trail writer registers itself here. */
    public static void onRefusal(BiConsumer<DocumentRevisionRecord, String> listener) {
        refusalListener = listener;
    }

    /** Tells the listener that this content was refused for the revision. A record that cannot be written never lets the file through. */
    public static void recordRefusal(DocumentRevisionRecord revision, byte[] content) {
        LoggerFactory.getLogger(SourceChecksum.class).error("The stored file of revision {} does not match its recorded checksum", revision.getId());
        try {
            String algorithm = revision.getSourceFileChecksum() != null && revision.getSourceFileChecksum().trim().length() == 32 ? "MD5" : "SHA-256";
            refusalListener.accept(revision, HexFormat.of().formatHex(MessageDigest.getInstance(algorithm).digest(content)));
        } catch (NoSuchAlgorithmException | RuntimeException ex) {
            LoggerFactory.getLogger(SourceChecksum.class).error("The refusal of revision {} could not be written to the Audit Trail", revision.getId(), ex);
        }
    }

    /** The content, refused when it is not the file recorded for this revision. Every use of a revision source file goes through this check or {@link #matches}. */
    public static byte[] require(DocumentRevisionRecord revision, byte[] content) {
        if (revision != null && !matches(revision.getSourceFileChecksum(), content)) {
            recordRefusal(revision, content);
            throw new RevisionLifecycleConflictException("REVISION_FILE_INTEGRITY_MISMATCH",
                    "The stored file of revision " + revision.getRevisionNumber() + " does not match its recorded checksum. Contact an administrator.");
        }
        return content;
    }

    /** {@link #require(DocumentRevisionRecord, byte[])} for a file already on disk. */
    public static void require(DocumentRevisionRecord revision, Path file) {
        try {
            require(revision, Files.readAllBytes(file));
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to read the file of revision " + (revision == null ? "" : revision.getRevisionNumber()), ex);
        }
    }

    /** True when there is nothing recorded to compare with, or the content matches the record. */
    public static boolean matches(String recorded, byte[] content) {
        if (!StringUtils.hasText(recorded)) {
            return true;
        }
        String value = recorded.trim();
        String algorithm = value.length() == 64 ? "SHA-256" : value.length() == 32 ? "MD5" : null;
        if (algorithm == null) {
            return false;
        }
        try {
            return value.equalsIgnoreCase(HexFormat.of().formatHex(MessageDigest.getInstance(algorithm).digest(content)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
