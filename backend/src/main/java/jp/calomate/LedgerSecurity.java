package jp.calomate;

import jakarta.servlet.DispatcherType;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.interfaces.RSAPublicKey;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.converter.RsaKeyConverters;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.SecurityFilterChain;

@Configuration(proxyBeanMethods = false)
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class LedgerSecurity {
    private static final String ISSUER = "calomate-bff";
    private static final String AUDIENCE = "calomate-ledger";
    private static final Duration MAX_LIFETIME = Duration.ofSeconds(30);
    private static final Duration CLOCK_SKEW = Duration.ofSeconds(5);

    @Bean
    SecurityFilterChain api(HttpSecurity http) throws Exception {
        return http
                // This API accepts only explicit Authorization headers, never browser cookies.
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(AbstractHttpConfigurer::disable)
                .authorizeHttpRequests(routes -> routes
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/nutrition/totals").permitAll()
                        .requestMatchers("/internal/v1/**").authenticated()
                        .anyRequest().denyAll())
                .oauth2ResourceServer(server -> server.jwt(Customizer.withDefaults()))
                .build();
    }

    @Bean
    JwtDecoder ledgerJwtDecoder(@Value("${calomate.auth.public-key-path:}") String path) throws IOException {
        if (path.isBlank()) return token -> { throw new BadJwtException("Ledger authentication is not configured"); };
        RSAPublicKey key;
        try (InputStream input = Files.newInputStream(Path.of(path))) {
            key = RsaKeyConverters.x509().convert(input);
        }
        if (key == null || key.getModulus().bitLength() < 2048) {
            throw new IllegalArgumentException("A ledger RSA public key of at least 2048 bits is required");
        }
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withPublicKey(key)
                .signatureAlgorithm(SignatureAlgorithm.RS256)
                .build();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                new JwtIssuerValidator(ISSUER), new JwtTimestampValidator(CLOCK_SKEW), LedgerSecurity::checkClaims));
        return decoder;
    }

    private static OAuth2TokenValidatorResult checkClaims(Jwt jwt) {
        String subject = jwt.getSubject();
        Instant issued = jwt.getIssuedAt();
        Instant expires = jwt.getExpiresAt();
        if (List.of(AUDIENCE).equals(jwt.getAudience())
                && subject != null && !subject.isBlank() && subject.length() <= 255 && !subject.equals("dev-user")
                && issued != null && expires != null && expires.isAfter(issued)
                && !issued.isAfter(Instant.now().plus(CLOCK_SKEW))
                && !expires.isAfter(issued.plus(MAX_LIFETIME))) {
            return OAuth2TokenValidatorResult.success();
        }
        return OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "Invalid ledger token claims", null));
    }
}
