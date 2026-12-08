package com.eqms.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "document_types")
public class DocumentType {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "short_code", nullable = false, unique = true, length = 20)
    private String shortCode;

    @Column(nullable = false, unique = true, length = 120)
    private String name;

    @Column(name = "current_sequence", nullable = false)
    private int currentSequence;

    @Column(length = 512)
    private String description;

    @Column(name = "is_active", nullable = false)
    private boolean active = true;

    /**
     * The Document Name Format used to generate this type's document numbers (Phase 2 of the
     * Document Name Formats feature). Nullable for safety (generateDocumentNumber() falls back to
     * the legacy hardcoded "TYPE.NNNN" shape if this is somehow unset), but every row is defaulted
     * to the seeded "Standard" format by migration V416.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "name_format_id")
    private DocumentNameFormat nameFormat;

    /** The text on the band of the Knowledge Base icon; the Short Code when empty. */
    @Column(name = "icon_label", length = 6)
    private String iconLabel;

    /** The colour of the Knowledge Base icon as #rrggbb; a colour from the palette when empty. */
    @Column(name = "icon_color", length = 7)
    private String iconColor;

    /** Months between two periodic reviews of a document of this type (SOP of Document Control); null when the type has no fixed cycle, and the Document Control Officer fills it in. */
    @Column(name = "periodic_review_cycle_months")
    private Integer periodicReviewCycleMonths;

    /** The stages of the life of a document that the type skips (Document Type > Review, Approval, Training): see DocumentTypeFlow. */
    @Column(name = "skip_review", nullable = false)
    private boolean skipReview;

    @Column(name = "skip_approval", nullable = false)
    private boolean skipApproval;

    @Column(name = "skip_training", nullable = false)
    private boolean skipTraining;

    /** Whether the documents of this type may be used to make online records (DEC-DOC-2026-12-06-07). */
    @Column(name = "allows_online_records", nullable = false)
    private boolean allowsOnlineRecords;

    public boolean isAllowsOnlineRecords() { return allowsOnlineRecords; }
    public void setAllowsOnlineRecords(boolean allowsOnlineRecords) { this.allowsOnlineRecords = allowsOnlineRecords; }
    public boolean isSkipReview() { return skipReview; }
    public void setSkipReview(boolean skipReview) { this.skipReview = skipReview; }
    public boolean isSkipApproval() { return skipApproval; }
    public void setSkipApproval(boolean skipApproval) { this.skipApproval = skipApproval; }
    public boolean isSkipTraining() { return skipTraining; }
    public void setSkipTraining(boolean skipTraining) { this.skipTraining = skipTraining; }

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) {
            createdAt = now;
        }
        if (updatedAt == null) {
            updatedAt = now;
        }
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public String getShortCode() {
        return shortCode;
    }

    public void setShortCode(String shortCode) {
        this.shortCode = shortCode;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public int getCurrentSequence() {
        return currentSequence;
    }

    public void setCurrentSequence(int currentSequence) {
        this.currentSequence = currentSequence;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public DocumentNameFormat getNameFormat() {
        return nameFormat;
    }

    public void setNameFormat(DocumentNameFormat nameFormat) {
        this.nameFormat = nameFormat;
    }

    public String getIconLabel() {
        return iconLabel;
    }

    public void setIconLabel(String iconLabel) {
        this.iconLabel = iconLabel;
    }

    public String getIconColor() {
        return iconColor;
    }

    public void setIconColor(String iconColor) {
        this.iconColor = iconColor;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }

    public Integer getPeriodicReviewCycleMonths() {
        return periodicReviewCycleMonths;
    }

    public void setPeriodicReviewCycleMonths(Integer periodicReviewCycleMonths) {
        this.periodicReviewCycleMonths = periodicReviewCycleMonths;
    }
}
