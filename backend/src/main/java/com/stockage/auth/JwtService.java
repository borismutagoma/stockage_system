package com.stockage.auth;

import com.stockage.user.User;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.UUID;

@Service
public class JwtService {

    public record ShareAccessClaims(UUID shareLinkId, UUID folderId, String token) {}

    private static final long SHARE_SESSION_EXPIRATION_MS = 4L * 60 * 60 * 1000; // 4 hours

    private final SecretKey signingKey;
    private final long accessExpirationMs;

    public JwtService(
            @Value("${app.jwt.secret}") String secret,
            @Value("${app.jwt.access-expiration-ms:86400000}") long accessExpirationMs
    ) {
        this.signingKey = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.accessExpirationMs = accessExpirationMs;
    }

    public String generateAccessToken(User user) {
        Date now = new Date();
        Date expiry = new Date(now.getTime() + accessExpirationMs);

        return Jwts.builder()
                .subject(user.getId().toString())
                .claim("type", "user_access")
                .claim("email", user.getEmail())
                .claim("username", user.getUsername())
                .issuedAt(now)
                .expiration(expiry)
                .signWith(signingKey)
                .compact();
    }

    public AuthenticatedUser parseToken(String token) {
        Claims claims = Jwts.parser()
                .verifyWith(signingKey)
                .build()
                .parseSignedClaims(token)
                .getPayload();

        String type = claims.get("type", String.class);
        if (type != null && !"user_access".equals(type)) {
            throw new JwtException("Invalid token type");
        }

        UUID id = UUID.fromString(claims.getSubject());
        String email = claims.get("email", String.class);
        String username = claims.get("username", String.class);
        return new AuthenticatedUser(id, email, username);
    }

    public String generateShareAccessToken(UUID shareLinkId, UUID folderId, String shareToken) {
        Date now = new Date();
        Date expiry = new Date(now.getTime() + SHARE_SESSION_EXPIRATION_MS);

        return Jwts.builder()
                .subject(shareLinkId.toString())
                .claim("type", "share_access")
                .claim("folderId", folderId.toString())
                .claim("shareToken", shareToken)
                .issuedAt(now)
                .expiration(expiry)
                .signWith(signingKey)
                .compact();
    }

    public ShareAccessClaims parseShareAccessToken(String jwt) {
        Claims claims = Jwts.parser()
                .verifyWith(signingKey)
                .build()
                .parseSignedClaims(jwt)
                .getPayload();

        if (!"share_access".equals(claims.get("type", String.class))) {
            throw new JwtException("Invalid share access token");
        }

        UUID linkId = UUID.fromString(claims.getSubject());
        UUID folderId = UUID.fromString(claims.get("folderId", String.class));
        String shareToken = claims.get("shareToken", String.class);
        return new ShareAccessClaims(linkId, folderId, shareToken);
    }
}
