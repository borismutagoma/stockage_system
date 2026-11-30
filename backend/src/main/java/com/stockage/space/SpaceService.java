package com.stockage.space;

import com.stockage.common.ApiException;
import com.stockage.file.StoredFileRepository;
import com.stockage.folder.FolderRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class SpaceService {

    private static final Set<String> ALLOWED_COLORS = Set.of(
            "indigo", "emerald", "amber", "rose", "sky", "violet", "slate"
    );

    private final ConcurrentHashMap<UUID, Object> userLocks = new ConcurrentHashMap<>();
    private final SpaceRepository spaceRepository;
    private final FolderRepository folderRepository;
    private final StoredFileRepository fileRepository;

    public SpaceService(
            SpaceRepository spaceRepository,
            FolderRepository folderRepository,
            StoredFileRepository fileRepository
    ) {
        this.spaceRepository = spaceRepository;
        this.folderRepository = folderRepository;
        this.fileRepository = fileRepository;
    }

    /**
     * Guarantees every user has exactly one default "Home" space, deduplicates any
     * accidentally created duplicate default spaces, and migrates any legacy items
     * with null spaceId cleanly into Home.
     */
    @Transactional
    public Space ensureDefaultSpace(UUID ownerId) {
        Object lock = userLocks.computeIfAbsent(ownerId, k -> new Object());
        synchronized (lock) {
            List<Space> defaults = spaceRepository.findByOwnerIdAndDefaultSpaceTrueOrderByCreatedAtAsc(ownerId);
            Space home;

            if (defaults.isEmpty()) {
                Space created = new Space();
                created.setOwnerId(ownerId);
                created.setName("Home");
                created.setColor("indigo");
                created.setDefaultSpace(true);
                home = spaceRepository.saveAndFlush(created);
            } else {
                home = defaults.get(0);
                // Self-heal if concurrent requests previously created extra default Home spaces
                if (defaults.size() > 1) {
                    for (int i = 1; i < defaults.size(); i++) {
                        Space duplicate = defaults.get(i);
                        folderRepository.reassignSpace(ownerId, duplicate.getId(), home.getId());
                        fileRepository.reassignSpace(ownerId, duplicate.getId(), home.getId());
                        spaceRepository.delete(duplicate);
                    }
                    spaceRepository.flush();
                }
            }

            folderRepository.assignDefaultSpaceWhereNull(ownerId, home.getId());
            fileRepository.assignDefaultSpaceWhereNull(ownerId, home.getId());
            return home;
        }
    }

    @Transactional
    public Space resolveSpaceOrDefault(UUID ownerId, UUID requestedSpaceId) {
        Space home = ensureDefaultSpace(ownerId);
        if (requestedSpaceId == null) {
            return home;
        }
        return spaceRepository.findByIdAndOwnerId(requestedSpaceId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Space not found"));
    }

    @Transactional
    public List<SpaceDtos.SpaceDto> listSpaces(UUID ownerId) {
        ensureDefaultSpace(ownerId);
        return spaceRepository.findByOwnerIdOrderByDefaultSpaceDescCreatedAtAsc(ownerId)
                .stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional
    public SpaceDtos.SpaceDto createSpace(UUID ownerId, SpaceDtos.CreateSpaceRequest request) {
        ensureDefaultSpace(ownerId);
        String cleanName = request.name().trim();
        if (cleanName.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Space name cannot be empty");
        }
        if (spaceRepository.existsByOwnerIdAndNameIgnoreCase(ownerId, cleanName)) {
            throw new ApiException(HttpStatus.CONFLICT, "You already have a space named \"" + cleanName + "\"");
        }

        Space space = new Space();
        space.setOwnerId(ownerId);
        space.setName(cleanName);
        space.setColor(normalizeColor(request.color()));
        space.setDefaultSpace(false);

        return toDto(spaceRepository.save(space));
    }

    @Transactional
    public SpaceDtos.SpaceDto updateSpace(UUID ownerId, UUID spaceId, SpaceDtos.UpdateSpaceRequest request) {
        Space space = spaceRepository.findByIdAndOwnerId(spaceId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Space not found"));

        if (request.name() != null && !request.name().isBlank()) {
            String cleanName = request.name().trim();
            if (!cleanName.equalsIgnoreCase(space.getName())
                    && spaceRepository.existsByOwnerIdAndNameIgnoreCase(ownerId, cleanName)) {
                throw new ApiException(HttpStatus.CONFLICT, "You already have a space named \"" + cleanName + "\"");
            }
            space.setName(cleanName);
        }

        if (request.color() != null && !request.color().isBlank()) {
            space.setColor(normalizeColor(request.color()));
        }

        return toDto(spaceRepository.save(space));
    }

    @Transactional
    public void deleteSpace(UUID ownerId, UUID spaceId) {
        Space space = spaceRepository.findByIdAndOwnerId(spaceId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Space not found"));

        if (space.isDefaultSpace()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "The default Home space cannot be deleted");
        }

        Space home = ensureDefaultSpace(ownerId);
        Instant now = Instant.now();

        fileRepository.softDeleteAndReassignSpace(ownerId, spaceId, home.getId(), now);
        folderRepository.softDeleteAndReassignSpace(ownerId, spaceId, home.getId(), now);

        spaceRepository.delete(space);
    }

    private SpaceDtos.SpaceDto toDto(Space s) {
        long count = fileRepository.countByOwnerIdAndSpaceIdAndDeletedAtIsNull(s.getOwnerId(), s.getId());
        long bytes = fileRepository.sumSizeByOwnerIdAndSpaceIdAndDeletedAtIsNull(s.getOwnerId(), s.getId());
        return new SpaceDtos.SpaceDto(
                s.getId(),
                s.getName(),
                s.getColor(),
                s.isDefaultSpace(),
                count,
                bytes,
                s.getCreatedAt()
        );
    }

    private String normalizeColor(String raw) {
        if (raw == null || raw.isBlank()) return "indigo";
        String lower = raw.trim().toLowerCase();
        return ALLOWED_COLORS.contains(lower) ? lower : "indigo";
    }
}
