package lms_backend_core.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.OffsetDateTime;

@Entity
@Table(name = "lesson_notes", indexes = {
        @Index(name = "idx_lesson_notes_user_lesson", columnList = "student_id, lesson_id"),
        @Index(name = "idx_lesson_notes_user_created", columnList = "student_id, created_at")
})
@Getter
@Setter
@NoArgsConstructor
public class LessonNote {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "lesson_id", nullable = false)
    private Lesson lesson;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "student_id", nullable = false)
    private User user;

    @Column(name = "note_text", nullable = false, columnDefinition = "TEXT")
    private String content;

    @Column(name = "video_timestamp", nullable = false)
    private Integer videoTimestampSeconds = 0;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = OffsetDateTime.now();
        }
    }
}
