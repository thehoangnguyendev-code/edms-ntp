package com.eqms.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.util.UUID;

/** A banner an administrator schedules; every signed-in user sees it while it is active, until they close it. */
@Entity
@Table(name = "system_announcements")
public class SystemAnnouncement {

    @Id
    private UUID id;

    /** The number of the announcement (ObjectNumberService, kind ANNOUNCEMENT); given once, never changed. */
    @Column(name = "announcement_number", length = 40, updatable = false)
    private String announcementNumber;

    @Column(nullable = false, length = 150)
    private String title;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String message;

    /** The Vietnamese wording, shown to users who chose Vietnamese; both null when there is none. */
    @Column(name = "title_vi", length = 150)
    private String titleVi;

    @Column(name = "message_vi", columnDefinition = "TEXT")
    private String messageVi;

    @Column(nullable = false, length = 20)
    private String severity;

    @Column(name = "starts_at", nullable = false)
    private Instant startsAt;

    @Column(name = "ends_at", nullable = false)
    private Instant endsAt;

    @Column(nullable = false)
    private boolean enabled = true;

    /** Optimistic lock: two administrators editing the same banner never silently overwrite each other. */
    @Version
    @Column(nullable = false)
    private long version;

    @Column(name = "created_by", length = 100)
    private String createdBy;

    @Column(name = "updated_by", length = 100)
    private String updatedBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at")
    private Instant updatedAt;

    @PrePersist
    protected void onCreate() {
        if (id == null) {
            id = UUID.randomUUID();
        }
        createdAt = Instant.now();
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = Instant.now();
    }

    /** True while the banner is switched on and the clock is inside its window (start inclusive, end exclusive). */
    public boolean isActiveAt(Instant now) {
        return enabled && !now.isBefore(startsAt) && now.isBefore(endsAt);
    }

    public UUID getId() { return id; }
    public String getAnnouncementNumber() { return announcementNumber; }
    public void setAnnouncementNumber(String announcementNumber) { this.announcementNumber = announcementNumber; }
    /** What the Audit Trail shows as the Object Code: the number (the title for an announcement made before numbers existed). */
    public String auditCode() { return announcementNumber != null ? announcementNumber : title; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getMessage() { return message; }
    public void setMessage(String message) { this.message = message; }
    public String getTitleVi() { return titleVi; }
    public void setTitleVi(String titleVi) { this.titleVi = titleVi; }
    public String getMessageVi() { return messageVi; }
    public void setMessageVi(String messageVi) { this.messageVi = messageVi; }
    public String getSeverity() { return severity; }
    public void setSeverity(String severity) { this.severity = severity; }
    public Instant getStartsAt() { return startsAt; }
    public void setStartsAt(Instant startsAt) { this.startsAt = startsAt; }
    public Instant getEndsAt() { return endsAt; }
    public void setEndsAt(Instant endsAt) { this.endsAt = endsAt; }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public long getVersion() { return version; }
    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
    public String getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(String updatedBy) { this.updatedBy = updatedBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
