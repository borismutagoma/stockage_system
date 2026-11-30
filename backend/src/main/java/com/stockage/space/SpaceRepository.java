package com.stockage.space;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SpaceRepository extends JpaRepository<Space, UUID> {
    List<Space> findByOwnerIdOrderByDefaultSpaceDescCreatedAtAsc(UUID ownerId);
    Optional<Space> findByIdAndOwnerId(UUID id, UUID ownerId);
    List<Space> findByOwnerIdAndDefaultSpaceTrueOrderByCreatedAtAsc(UUID ownerId);
    boolean existsByOwnerIdAndNameIgnoreCase(UUID ownerId, String name);
}
