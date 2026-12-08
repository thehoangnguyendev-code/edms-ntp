package com.eqms.service;

import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.exception.RevisionLifecycleConflictException;
import com.eqms.util.SourceChecksum;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.CALLS_REAL_METHODS;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** A revision source file that is not the one recorded for the revision is refused wherever it is read. */
class RevisionSourceIntegrityTest {

    private static final byte[] RECORDED = "the approved text".getBytes(StandardCharsets.UTF_8);
    private static final byte[] CHANGED = "the approved text, altered in storage".getBytes(StandardCharsets.UTF_8);

    private static DocumentRevisionRecord revision() throws Exception {
        DocumentRevisionRecord revision = mock(DocumentRevisionRecord.class);
        when(revision.getFilePath()).thenReturn("minio://bucket/source.docx");
        when(revision.getRevisionNumber()).thenReturn("1.0.0");
        when(revision.getSourceFileChecksum()).thenReturn(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(RECORDED)));
        return revision;
    }

    private static RevisionService serviceReading(byte[] stored) throws Exception {
        RevisionService service = mock(RevisionService.class, CALLS_REAL_METHODS);
        FileStorageService files = mock(FileStorageService.class);
        when(files.readFile("minio://bucket/source.docx")).thenReturn(stored);
        ReflectionTestUtils.setField(service, "fileStorageService", files);
        return service;
    }

    @Test
    void theEditorGetsTheRecordedFile() throws Exception {
        assertArrayEquals(RECORDED, serviceReading(RECORDED).readCurrentSourceFileBytes(revision()));
    }

    @Test
    void theEditorIsRefusedAFileThatWasChangedInStorage() throws Exception {
        RevisionService service = serviceReading(CHANGED);
        DocumentRevisionRecord revision = revision();
        RevisionLifecycleConflictException refused = assertThrows(RevisionLifecycleConflictException.class, () -> service.readCurrentSourceFileBytes(revision));
        org.junit.jupiter.api.Assertions.assertTrue(refused.getMessage().contains("does not match its recorded checksum"));
    }

    @Test
    void aFileOnDiskIsHeldToTheSameRecord(@TempDir Path folder) throws Exception {
        DocumentRevisionRecord revision = revision();
        Path recorded = Files.write(folder.resolve("recorded.docx"), RECORDED);
        Path changed = Files.write(folder.resolve("changed.docx"), CHANGED);
        assertDoesNotThrow(() -> SourceChecksum.require(revision, recorded));
        assertThrows(RevisionLifecycleConflictException.class, () -> SourceChecksum.require(revision, changed));
    }

    @Test
    void aRevisionWithNothingRecordedIsNotRefused() {
        DocumentRevisionRecord revision = mock(DocumentRevisionRecord.class);
        assertArrayEquals(CHANGED, SourceChecksum.require(revision, CHANGED));
    }
}
