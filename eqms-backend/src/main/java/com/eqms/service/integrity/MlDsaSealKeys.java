package com.eqms.service.integrity;

import org.bouncycastle.jcajce.spec.MLDSAParameterSpec;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.Provider;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;

/**
 * The post-quantum signing key of the audit trail integrity seals: ML-DSA-65 (FIPS 204), from Bouncy Castle because Java 21 has
 * no ML-DSA (JDK 24 and later do; move to the JDK's own provider then, the file format is the standard PKCS#8 / X.509).
 *
 * <p>The private key lives only in a file under {@code app.integrity-seal.key-dir} (a volume, owner-only), never in the
 * database and never in a log. Only the public key is written to the database, so any seal can be checked without the private
 * key, and losing the private key never invalidates an earlier seal: the next run creates a new key and says so.
 */
@Component
class MlDsaSealKeys {

    static final String ALGORITHM = "ML-DSA-65";
    private static final Logger log = LoggerFactory.getLogger(MlDsaSealKeys.class);
    private static final String PRIVATE_FILE = "seal-ml-dsa-65.private.b64";
    private static final String PUBLIC_FILE = "seal-ml-dsa-65.public.b64";

    /** A key pair ready to sign with. */
    record SigningKey(String keyId, PrivateKey privateKey, byte[] publicKey) {
    }

    private final Provider provider = new BouncyCastleProvider();
    private final Path keyDir;
    private final boolean generateIfMissing;
    private volatile SigningKey cached;

    MlDsaSealKeys(@Value("${app.integrity-seal.key-dir:./data/integrity-seal}") String keyDir,
                  @Value("${app.integrity-seal.generate-key-if-missing:true}") boolean generateIfMissing) {
        this.keyDir = Path.of(keyDir);
        this.generateIfMissing = generateIfMissing;
    }

    /** The key to sign with: read from the key directory, or created there on the first run when that is allowed. */
    synchronized SigningKey signingKey() {
        if (cached != null) {
            return cached;
        }
        Path privateFile = keyDir.resolve(PRIVATE_FILE);
        Path publicFile = keyDir.resolve(PUBLIC_FILE);
        try {
            if (Files.isRegularFile(privateFile) && Files.isRegularFile(publicFile)) {
                cached = read(privateFile, publicFile);
                return cached;
            }
            if (!generateIfMissing) {
                throw new IllegalStateException("No integrity seal signing key in " + keyDir
                        + " and app.integrity-seal.generate-key-if-missing is false");
            }
            cached = generate(privateFile, publicFile);
            log.warn("Created a new integrity seal signing key {} in {}. Back the directory up with the other secrets.",
                    cached.keyId(), keyDir);
            return cached;
        } catch (IOException | GeneralSecurityException failure) {
            throw new IllegalStateException("Integrity seal signing key is not usable: " + failure.getMessage(), failure);
        }
    }

    byte[] sign(SigningKey key, byte[] message) {
        try {
            Signature signature = Signature.getInstance("ML-DSA", provider);
            signature.initSign(key.privateKey());
            signature.update(message);
            return signature.sign();
        } catch (GeneralSecurityException failure) {
            throw new IllegalStateException("Signing failed: " + failure.getMessage(), failure);
        }
    }

    /** True only for a valid signature; any malformed input is simply "not valid". */
    boolean verify(byte[] publicKeyEncoded, byte[] message, byte[] signature) {
        try {
            PublicKey publicKey = KeyFactory.getInstance("ML-DSA", provider).generatePublic(new X509EncodedKeySpec(publicKeyEncoded));
            Signature verifier = Signature.getInstance("ML-DSA", provider);
            verifier.initVerify(publicKey);
            verifier.update(message);
            return verifier.verify(signature);
        } catch (GeneralSecurityException | RuntimeException malformed) {
            return false;
        }
    }

    private SigningKey read(Path privateFile, Path publicFile) throws IOException, GeneralSecurityException {
        byte[] publicKey = Base64.getDecoder().decode(Files.readString(publicFile).trim());
        byte[] privateBytes = Base64.getDecoder().decode(Files.readString(privateFile).trim());
        PrivateKey privateKey = KeyFactory.getInstance("ML-DSA", provider).generatePrivate(new PKCS8EncodedKeySpec(privateBytes));
        return new SigningKey(SealCodec.hex(SealCodec.sha256(publicKey)), privateKey, publicKey);
    }

    private SigningKey generate(Path privateFile, Path publicFile) throws IOException, GeneralSecurityException {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("ML-DSA", provider);
        generator.initialize(MLDSAParameterSpec.ml_dsa_65, new SecureRandom());
        KeyPair pair = generator.generateKeyPair();
        byte[] publicKey = pair.getPublic().getEncoded();
        Files.createDirectories(keyDir);
        writeOwnerOnly(privateFile, Base64.getEncoder().encodeToString(pair.getPrivate().getEncoded()));
        writeOwnerOnly(publicFile, Base64.getEncoder().encodeToString(publicKey));
        return new SigningKey(SealCodec.hex(SealCodec.sha256(publicKey)), pair.getPrivate(), publicKey);
    }

    private static void writeOwnerOnly(Path file, String content) throws IOException {
        Files.writeString(file, content);
        try {
            Files.setPosixFilePermissions(file, PosixFilePermissions.fromString("rw-------"));
        } catch (UnsupportedOperationException notPosix) {
            // Windows development host: the folder permissions of the user apply.
        }
    }
}
