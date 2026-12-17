package jp.calomate;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import com.fasterxml.jackson.databind.ObjectMapper;

final class LedgerAuthFixture {
    private static final Base64.Encoder URL = Base64.getUrlEncoder().withoutPadding();
    private static final ObjectMapper JSON = new ObjectMapper();
    static final String ISSUER = "calomate-bff";
    static final String AUDIENCE = "calomate-ledger";
    static final KeyPair TRUSTED = keys();
    static final Path PUBLIC = publicKey();
    private static final KeyPair OTHER = keys();

    private LedgerAuthFixture() {}

    static String token(String subject) throws Exception {
        long now = Instant.now().getEpochSecond();
        return token(subject, ISSUER, AUDIENCE, now, now + 30, true);
    }

    static String token(String subject, String issuer, String audience, long iat, Long exp, boolean trusted)
            throws Exception {
        Map<String, Object> claims = new java.util.HashMap<>(
                Map.of("sub",subject,"iss",issuer,"aud",audience,"iat",iat));
        if (exp != null) claims.put("exp",exp);
        String encoded = URL.encodeToString(JSON.writeValueAsBytes(Map.of("typ","JWT","alg","RS256")))
                + "." + URL.encodeToString(JSON.writeValueAsBytes(claims));
        Signature signing = Signature.getInstance("SHA256withRSA");
        signing.initSign((trusted ? TRUSTED : OTHER).getPrivate());
        signing.update(encoded.getBytes(StandardCharsets.US_ASCII));
        return encoded + "." + URL.encodeToString(signing.sign());
    }

    private static KeyPair keys() {
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
            generator.initialize(2048);
            return generator.generateKeyPair();
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    private static Path publicKey() {
        try {
            Path path = Files.createTempFile("calomate-test-key", ".pem");
            path.toFile().deleteOnExit();
            String encoded = Base64.getMimeEncoder(64, new byte[] {'\n'})
                    .encodeToString(TRUSTED.getPublic().getEncoded());
            return Files.writeString(path, "-----BEGIN PUBLIC KEY-----\n" + encoded + "\n-----END PUBLIC KEY-----\n");
        } catch (Exception e) { throw new IllegalStateException(e); }
    }
}
