package com.eqms.repository;

import com.eqms.entity.DocumentRevisionRecord;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.Collection;

public interface DocumentRevisionRepository extends JpaRepository<DocumentRevisionRecord, UUID>, JpaSpecificationExecutor<DocumentRevisionRecord> {
    /** The revisions that take part in a training (SOP.0001 5.3.3: they are completed when Document Control confirms it). */
    java.util.List<DocumentRevisionRecord> findAllByTrainingActivityId(UUID trainingActivityId);


    /** Navigation: the user is the Author of at least one Revision. */
    boolean existsByAuthor_Id(UUID userId);
    List<DocumentRevisionRecord> findAllByDocument_IdOrderByCreatedAtDesc(UUID documentId);
    List<DocumentRevisionRecord> findAllByDocument_IdOrderByCreatedAtAsc(UUID documentId);

    Optional<DocumentRevisionRecord> findByIdAndDocument_Id(UUID id, UUID documentId);

    /** Row-locked lookup for the narrow window where "Complete Editing" (locks the source +
     *  revokes Office Online edit access) races a concurrent "grant me Office Online edit access"
     *  call for a different Co-Author -- both otherwise read/decide on an unlocked snapshot of
     *  the same row via plain findById. Deliberately NOT used for requireRevision()'s many other
     *  read call sites, which have no such race and would only pay unnecessary lock contention. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from DocumentRevisionRecord r where r.id = :id")
    Optional<DocumentRevisionRecord> findByIdForUpdate(@Param("id") UUID id);
    Optional<DocumentRevisionRecord> findFirstByDocument_IdOrderByCreatedAtDesc(UUID documentId);
    Optional<DocumentRevisionRecord> findFirstByDocument_IdAndStatus_CodeOrderByCreatedAtDesc(UUID documentId, String statusCode);
    List<DocumentRevisionRecord> findAllByDocument_IdAndStatus_Code(UUID documentId, String statusCode);
    boolean existsByDocument_Id(UUID documentId);
    boolean existsByDocumentType_Id(UUID documentTypeId);
    boolean existsByBusinessUnit_Id(UUID businessUnitId);
    boolean existsByDepartment_Id(UUID departmentId);

    Optional<DocumentRevisionRecord> findFirstByDocument_IdAndStatus_CodeInOrderByCreatedAtDesc(UUID documentId, Collection<String> statusCodes);
    boolean existsByDocument_IdAndStatus_CodeIn(UUID documentId, Collection<String> statusCodes);
    boolean existsByDocument_IdAndStatus_CodeInAndIdNot(UUID documentId, Collection<String> statusCodes, UUID id);
    long countByDocument_Id(UUID documentId);
    long countByStatus_Code(String statusCode);
    List<DocumentRevisionRecord> findAllByDocument_IdInAndStatus_CodeInOrderByDocument_IdAscCreatedAtDesc(
            Collection<UUID> documentIds,
            Collection<String> statusCodes
    );

    @Query("""
            SELECT r FROM DocumentRevisionRecord r
            WHERE r.status.code IN :statusCodes
            AND EXISTS (
                SELECT p FROM DocumentWorkflowParticipant p
                WHERE p.document.id = r.document.id
                AND p.user.id = :userId
                AND p.participantType IN :participantTypes
            )
            ORDER BY r.createdAt DESC
            """)
    List<DocumentRevisionRecord> findMyPendingTasks(
            @Param("userId") UUID userId,
            @Param("statusCodes") Collection<String> statusCodes,
            @Param("participantTypes") Collection<String> participantTypes
    );

    @Query("""
            SELECT r FROM DocumentRevisionRecord r
            WHERE r.status.code IN :statusCodes
            AND EXISTS (SELECT p FROM DocumentWorkflowParticipant p WHERE p.document.id = r.document.id
                AND p.user.id = :userId AND p.participantType IN :participantTypes)
            AND (:search = '' OR cast(function('eqms_fold', r.document.documentName) as string) like cast(function('eqms_fold', CONCAT('%', :search, '%')) as string) ESCAPE '!'
                OR cast(function('eqms_fold', r.document.documentNumber) as string) like cast(function('eqms_fold', CONCAT('%', :search, '%')) as string) ESCAPE '!')
            ORDER BY r.createdAt DESC, r.id ASC
            """)
    List<DocumentRevisionRecord> findMyPendingTasksMatching(@Param("userId") UUID userId,
            @Param("statusCodes") Collection<String> statusCodes,
            @Param("participantTypes") Collection<String> participantTypes,
            @Param("search") String search, org.springframework.data.domain.Pageable pageable);

    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @org.springframework.data.jpa.repository.Query("""
            update DocumentRevisionRecord r
               set r.previewFilePath = :path, r.storagePdfUrl = :path, r.lockVersion = r.lockVersion + 1
             where r.id = :id
            """)
    int updatePreviewPath(@Param("id") UUID id, @Param("path") String path);
}
