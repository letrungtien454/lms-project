package lms_backend_core.repository;

import lms_backend_core.entity.LessonNote;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface LessonNoteRepository extends JpaRepository<LessonNote, Long> {

    @Query("""
        SELECT n
        FROM LessonNote n
        JOIN FETCH n.lesson l
        JOIN FETCH l.chapter c
        WHERE n.user.id = :userId AND c.course.id = :courseId
        ORDER BY n.createdAt DESC, n.id DESC
        """)
    List<LessonNote> findAllByUserIdAndCourseId(@Param("userId") Long userId, @Param("courseId") Long courseId);

    @Query("""
        SELECT n
        FROM LessonNote n
        JOIN FETCH n.lesson l
        JOIN FETCH l.chapter c
        WHERE n.user.id = :userId AND n.lesson.id = :lessonId
        ORDER BY n.videoTimestampSeconds ASC, n.createdAt DESC, n.id DESC
        """)
    List<LessonNote> findAllByUserIdAndLessonId(@Param("userId") Long userId, @Param("lessonId") Long lessonId);

    Optional<LessonNote> findByIdAndUserId(Long id, Long userId);

    Optional<LessonNote> findByIdAndUserIdAndLessonId(Long id, Long userId, Long lessonId);
}
