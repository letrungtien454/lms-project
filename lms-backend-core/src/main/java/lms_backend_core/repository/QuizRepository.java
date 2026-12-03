package lms_backend_core.repository;

import lms_backend_core.entity.Quiz;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface QuizRepository extends JpaRepository<Quiz, Long> {
    @EntityGraph(attributePaths = "questions")
    Optional<Quiz> findByLessonId(Long lessonId);

    @EntityGraph(attributePaths = "questions")
    @Query("""
            select quiz
            from Quiz quiz
            where quiz.lesson.chapter.course.teacher.id = :teacherId
            """)
    List<Quiz> findAllForTeacher(@Param("teacherId") Long teacherId);
}
