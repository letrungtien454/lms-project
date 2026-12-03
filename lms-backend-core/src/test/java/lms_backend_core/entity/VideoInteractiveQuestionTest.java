package lms_backend_core.entity;

import org.junit.jupiter.api.Test;

import java.time.OffsetDateTime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

class VideoInteractiveQuestionTest {

    @Test
    void onCreateSetsRequiredCreatedAtAndPreservesProvidedTimestamp() {
        VideoInteractiveQuestion question = new VideoInteractiveQuestion();

        question.onCreate();

        assertNotNull(question.getCreatedAt());

        OffsetDateTime createdAt = OffsetDateTime.parse("2026-01-01T10:00:00Z");
        question.setCreatedAt(createdAt);
        question.onCreate();

        assertEquals(createdAt, question.getCreatedAt());
    }
}
