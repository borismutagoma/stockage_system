package com.stockage.space;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class SpaceDtos {

    private SpaceDtos() {}

    public record SpaceDto(
            UUID id,
            String name,
            String color,
            boolean defaultSpace,
            long fileCount,
            long totalSizeBytes,
            Instant createdAt
    ) {}

    public record CreateSpaceRequest(
            @NotBlank(message = "Space name is required")
            @Size(min = 1, max = 60, message = "Space name must be between 1 and 60 characters")
            String name,
            @Size(max = 24)
            String color
    ) {}

    public record UpdateSpaceRequest(
            @Size(min = 1, max = 60, message = "Space name must be between 1 and 60 characters")
            String name,
            @Size(max = 24)
            String color
    ) {}
}
