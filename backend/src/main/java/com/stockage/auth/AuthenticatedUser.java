package com.stockage.auth;

import java.util.UUID;

public record AuthenticatedUser(
        UUID id,
        String email,
        String username
) {}
