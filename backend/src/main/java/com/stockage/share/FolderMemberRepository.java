package com.stockage.share;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface FolderMemberRepository extends JpaRepository<FolderMember, UUID> {
    List<FolderMember> findByFolderIdAndOwnerIdOrderByCreatedAtDesc(UUID folderId, UUID ownerId);
    List<FolderMember> findByUserIdOrderByCreatedAtDesc(UUID userId);
    Optional<FolderMember> findByFolderIdAndUserId(UUID folderId, UUID userId);
    Optional<FolderMember> findByIdAndOwnerId(UUID id, UUID ownerId);
    void deleteByFolderId(UUID folderId);
}
