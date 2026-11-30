package lms_backend_core.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lms_backend_core.entity.LessonNote;

import java.time.OffsetDateTime;

public final class LessonNoteDtos {

    private LessonNoteDtos() {
    }

    public record CreateRequest(
            @NotBlank @Size(max = 2000) String content,
            @Min(0) @Max(864000) Integer videoTimestampSeconds) {
    }

    public record UpdateRequest(
            @NotBlank @Size(max = 2000) String content,
            @Min(0) @Max(864000) Integer videoTimestampSeconds) {
    }

    public record Note(
            Long id,
            Long lessonId,
            String lessonName,
            Long chapterId,
            String chapterTitle,
            Integer chapterOrderIndex,
            Integer lessonOrderIndex,
            String content,
            Integer videoTimestampSeconds,
            OffsetDateTime createdAt,
            OffsetDateTime updatedAt) {

        public static Note from(LessonNote note) {
            var lesson = note.getLesson();
            var chapter = lesson.getChapter();
            return new Note(
                    note.getId(),
                    lesson.getId(),
                    lesson.getName(),
                    chapter.getId(),
                    chapter.getTitle(),
                    chapter.getOrderIndex(),
                    lesson.getOrderIndex(),
                    note.getContent(),
                    note.getVideoTimestampSeconds(),
                    note.getCreatedAt(),
                    note.getCreatedAt());
        }
    }
}
