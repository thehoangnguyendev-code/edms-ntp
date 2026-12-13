package com.eqms.service.integrity;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.List;

/**
 * The byte formats of the audit trail integrity seal. Everything here is deterministic and has no I/O, so the signer
 * (daily job) and the verifier (years later) build exactly the same bytes. Changing any byte layout is a new
 * {@link #VERSION}; an old seal is always checked with the layout it was made with.
 */
final class SealCodec {

    static final String VERSION = "EQMS-AUDIT-SEAL-V1";
    static final int HASH_LENGTH = 32;
    static final byte[] ZERO_HASH = new byte[HASH_LENGTH];
    private static final byte LEAF = 0x00;
    private static final byte NODE = 0x01;
    private static final byte NULL_FIELD = (byte) 0xFF;
    private static final byte VALUE_FIELD = 0x01;

    private SealCodec() {
    }

    /** Leaf hash of one audit row. Length-prefixed fields, so "ab","c" and "a","bc" can never produce the same bytes. */
    static byte[] leaf(List<String> fields) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(LEAF);
        for (String field : fields) {
            if (field == null) {
                out.write(NULL_FIELD);
                continue;
            }
            byte[] bytes = field.getBytes(StandardCharsets.UTF_8);
            out.write(VALUE_FIELD);
            out.writeBytes(ByteBuffer.allocate(4).putInt(bytes.length).array());
            out.writeBytes(bytes);
        }
        return sha256(out.toByteArray());
    }

    /** Merkle root (RFC 6962 style: leaves and inner nodes are hashed with different prefixes; an odd node moves up). */
    static byte[] merkleRoot(List<byte[]> leaves) {
        if (leaves.isEmpty()) {
            throw new IllegalArgumentException("A seal needs at least one audit row");
        }
        List<byte[]> level = new ArrayList<>(leaves);
        while (level.size() > 1) {
            List<byte[]> next = new ArrayList<>((level.size() + 1) / 2);
            for (int i = 0; i + 1 < level.size(); i += 2) {
                next.add(sha256(concat(new byte[]{NODE}, level.get(i), level.get(i + 1))));
            }
            if (level.size() % 2 == 1) {
                next.add(level.get(level.size() - 1));
            }
            level = next;
        }
        return level.get(0);
    }

    /** The exact bytes that are signed and hashed for a seal. */
    static byte[] message(long seq, byte[] previousHash, long periodStartUs, long periodEndUs, long rowCount,
                          byte[] merkleRoot, String keyId, String algorithm) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        writeText(out, VERSION);
        out.writeBytes(ByteBuffer.allocate(8).putLong(seq).array());
        out.writeBytes(previousHash);
        out.writeBytes(ByteBuffer.allocate(8).putLong(periodStartUs).array());
        out.writeBytes(ByteBuffer.allocate(8).putLong(periodEndUs).array());
        out.writeBytes(ByteBuffer.allocate(8).putLong(rowCount).array());
        out.writeBytes(merkleRoot);
        writeText(out, keyId);
        writeText(out, algorithm);
        return out.toByteArray();
    }

    static byte[] sha256(byte[] data) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(data);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    static String hex(byte[] data) {
        StringBuilder text = new StringBuilder(data.length * 2);
        for (byte b : data) {
            text.append(String.format("%02x", b));
        }
        return text.toString();
    }

    private static void writeText(ByteArrayOutputStream out, String text) {
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        out.writeBytes(ByteBuffer.allocate(4).putInt(bytes.length).array());
        out.writeBytes(bytes);
    }

    private static byte[] concat(byte[]... parts) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] part : parts) {
            out.writeBytes(part);
        }
        return out.toByteArray();
    }
}
