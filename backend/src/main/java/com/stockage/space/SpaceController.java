package com.stockage.space;

import com.stockage.auth.AuthenticatedUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/spaces")
public class SpaceController {

    private final SpaceService spaceService;

    public SpaceController(SpaceService spaceService) {
        this.spaceService = spaceService;
    }

    @GetMapping
    public ResponseEntity<List<SpaceDtos.SpaceDto>> listSpaces(
            @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(spaceService.listSpaces(user.id()));
    }

    @PostMapping
    public ResponseEntity<SpaceDtos.SpaceDto> createSpace(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Valid @RequestBody SpaceDtos.CreateSpaceRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(spaceService.createSpace(user.id(), request));
    }

    @PatchMapping("/{id}")
    public ResponseEntity<SpaceDtos.SpaceDto> updateSpace(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @Valid @RequestBody SpaceDtos.UpdateSpaceRequest request
    ) {
        return ResponseEntity.ok(spaceService.updateSpace(user.id(), id, request));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteSpace(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id
    ) {
        spaceService.deleteSpace(user.id(), id);
        return ResponseEntity.noContent().build();
    }
}
