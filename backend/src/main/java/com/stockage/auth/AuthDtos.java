package com.stockage.auth;

import com.stockage.user.UserProfileDto;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class AuthDtos {

    private AuthDtos() {}

    public record RegisterRequest(
            @NotBlank(message = "Email is required")
            @Email(message = "Must be a valid email address")
            String email,

            @NotBlank(message = "Username is required")
            @Size(min = 2, max = 60, message = "Username must be between 2 and 60 characters")
            String username,

            @NotBlank(message = "Password is required")
            @Size(min = 6, max = 128, message = "Password must be at least 6 characters")
            String password
    ) {}

    public record LoginRequest(
            @NotBlank(message = "Email is required")
            @Email(message = "Must be a valid email address")
            String email,

            @NotBlank(message = "Password is required")
            String password
    ) {}

    public record AuthResponse(
            String accessToken,
            String tokenType,
            UserProfileDto user
    ) {
        public static AuthResponse bearer(String token, UserProfileDto user) {
            return new AuthResponse(token, "Bearer", user);
        }
    }
}
