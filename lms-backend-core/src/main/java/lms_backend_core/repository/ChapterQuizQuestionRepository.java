package lms_backend_core.repository;

import lms_backend_core.entity.QuestionBank;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface ChapterQuizQuestionRepository extends JpaRepository<QuestionBank, Long> {

    List<QuestionBank> findAllByTeacherIdOrderByCreatedAtDesc(Long teacherId);

    List<QuestionBank> findAllByTeacherIdAndCourseIdOrderByCreatedAtDesc(Long teacherId, Long courseId);

    @Query("""
            SELECT question
            FROM QuestionBank question
            WHERE question.teacherId = :teacherId
              AND question.archived = false
              AND (question.courseId IS NULL OR question.courseId = :courseId)
            ORDER BY question.createdAt DESC
            """)
    List<QuestionBank> findAvailableForCourse(
            @Param("teacherId") Long teacherId,
            @Param("courseId") Long courseId);

    @Query("""
            select distinct question
            from Quiz quiz join quiz.questions question
            where quiz.lesson.chapter.id = :chapterId
              and question.archived = false
            """)
    List<QuestionBank> findDistinctQuestionsInChapter(@Param("chapterId") Long chapterId);
}
