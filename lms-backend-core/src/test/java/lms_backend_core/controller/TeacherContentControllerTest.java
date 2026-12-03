package lms_backend_core.controller;

import jakarta.servlet.http.HttpServletRequest;
import lms_backend_core.config.UploadResourceConfig;
import lms_backend_core.entity.*;
import lms_backend_core.repository.*;
import lms_backend_core.service.AuditLogService;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.Authentication;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

class TeacherContentControllerTest {

    private static final String TEACHER_EMAIL = "teacher@example.test";

    private final UserRepository userRepository = mock(UserRepository.class);
    private final ChapterQuizQuestionRepository questionRepository = mock(ChapterQuizQuestionRepository.class);
    private final QuizRepository quizRepository = mock(QuizRepository.class);
    private final VideoInteractiveQuestionRepository videoQuestionRepository =
            mock(VideoInteractiveQuestionRepository.class);
    private final VideoInteractiveQuestionAttemptRepository videoQuestionAttemptRepository =
            mock(VideoInteractiveQuestionAttemptRepository.class);
    private final ChapterQuizAttemptRepository quizAttemptRepository = mock(ChapterQuizAttemptRepository.class);
    private final TeacherContentController controller = new TeacherContentController(
            userRepository,
            mock(CourseRepository.class),
            mock(ChapterRepository.class),
            mock(LessonRepository.class),
            mock(LessonAttachmentRepository.class),
            questionRepository,
            quizRepository,
            videoQuestionRepository,
            videoQuestionAttemptRepository,
            quizAttemptRepository,
            mock(UploadResourceConfig.class),
            mock(AuditLogService.class));

    @Test
    void deletingQuestionUnlinksQuizAndVideoReferencesFirst() {
        User teacher = new User();
        teacher.setId(8L);
        teacher.setEmail(TEACHER_EMAIL);
        QuestionBank question = question(6L, teacher.getId());
        Quiz quiz = manualQuizWithQuestion(question);
        when(userRepository.findByEmail(TEACHER_EMAIL)).thenReturn(Optional.of(teacher));
        when(questionRepository.findById(question.getId())).thenReturn(Optional.of(question));
        when(quizRepository.findAllForTeacher(teacher.getId())).thenReturn(List.of(quiz));
        when(quizAttemptRepository.existsByQuestionId(question.getId())).thenReturn(false);

        controller.deleteQuestion(question.getId(), authentication(), mock(HttpServletRequest.class));

        verify(quizRepository).delete(quiz);
        verify(videoQuestionRepository).deleteAllByQuestion_Id(question.getId());
        verify(questionRepository).delete(question);
        verify(questionRepository).flush();
    }

    @Test
    void deletingQuestionUsedInHistoricalAttemptArchivesItInsteadOfDeleting() {
        User teacher = new User();
        teacher.setId(8L);
        teacher.setEmail(TEACHER_EMAIL);
        QuestionBank question = question(6L, teacher.getId());
        when(userRepository.findByEmail(TEACHER_EMAIL)).thenReturn(Optional.of(teacher));
        when(questionRepository.findById(question.getId())).thenReturn(Optional.of(question));
        when(quizAttemptRepository.existsByQuestionId(question.getId())).thenReturn(true);

        controller.deleteQuestion(question.getId(), authentication(), mock(HttpServletRequest.class));

        verify(questionRepository).save(argThat(QuestionBank::isArchived));
        verify(questionRepository, never()).delete(any());
        verify(videoQuestionRepository).deleteAllByQuestion_Id(question.getId());
    }

    @Test
    void deletingQuestionUsedInVideoAnswerHistoryArchivesItAndPreservesMarkers() {
        User teacher = new User();
        teacher.setId(8L);
        teacher.setEmail(TEACHER_EMAIL);
        QuestionBank question = question(6L, teacher.getId());
        when(userRepository.findByEmail(TEACHER_EMAIL)).thenReturn(Optional.of(teacher));
        when(questionRepository.findById(question.getId())).thenReturn(Optional.of(question));
        when(quizAttemptRepository.existsByQuestionId(question.getId())).thenReturn(false);
        when(videoQuestionAttemptRepository.existsByInteractiveQuestion_Question_Id(question.getId()))
                .thenReturn(true);

        controller.deleteQuestion(question.getId(), authentication(), mock(HttpServletRequest.class));

        verify(questionRepository).save(argThat(QuestionBank::isArchived));
        verify(questionRepository, never()).delete(any());
        verify(videoQuestionRepository, never()).deleteAllByQuestion_Id(any());
    }

    @Test
    void deletingQuestionReducesRandomQuizQuestionCountToRemainingBankSize() {
        User teacher = new User();
        teacher.setId(8L);
        teacher.setEmail(TEACHER_EMAIL);
        QuestionBank question = question(6L, teacher.getId());
        Quiz quiz = randomQuizForCourse(question.getCourseId(), teacher.getId());
        when(userRepository.findByEmail(TEACHER_EMAIL)).thenReturn(Optional.of(teacher));
        when(questionRepository.findById(question.getId())).thenReturn(Optional.of(question));
        when(quizRepository.findAllForTeacher(teacher.getId())).thenReturn(List.of(quiz));
        when(quizAttemptRepository.existsByQuestionId(question.getId())).thenReturn(false);
        when(questionRepository.findAvailableForCourse(teacher.getId(), question.getCourseId()))
                .thenReturn(List.of(question, question(7L, teacher.getId()), question(8L, teacher.getId())));

        controller.deleteQuestion(question.getId(), authentication(), mock(HttpServletRequest.class));

        assertEquals(2, quiz.getQuestionCount());
        verify(quizRepository).save(quiz);
        verify(videoQuestionRepository).deleteAllByQuestion_Id(question.getId());
        verify(questionRepository).delete(question);
    }

    private static QuestionBank question(Long id, Long teacherId) {
        QuestionBank question = new QuestionBank();
        question.setId(id);
        question.setTeacherId(teacherId);
        question.setCourseId(10L);
        return question;
    }

    private static Quiz manualQuizWithQuestion(QuestionBank question) {
        Quiz quiz = quizForCourse(question.getCourseId(), question.getTeacherId());
        quiz.setSelectionMode(Quiz.QuestionSelectionMode.MANUAL);
        quiz.setQuestions(new ArrayList<>(List.of(question)));
        quiz.setQuestionCount(1);
        return quiz;
    }

    private static Quiz randomQuizForCourse(Long courseId, Long teacherId) {
        Quiz quiz = quizForCourse(courseId, teacherId);
        quiz.setSelectionMode(Quiz.QuestionSelectionMode.RANDOM);
        quiz.setQuestions(new ArrayList<>());
        quiz.setQuestionCount(3);
        return quiz;
    }

    private static Quiz quizForCourse(Long courseId, Long teacherId) {
        Course course = new Course();
        course.setId(courseId);
        User teacher = new User();
        teacher.setId(teacherId);
        course.setTeacher(teacher);
        Chapter chapter = new Chapter();
        chapter.setCourse(course);
        Lesson lesson = new Lesson();
        lesson.setChapter(chapter);
        Quiz quiz = new Quiz();
        quiz.setLesson(lesson);
        return quiz;
    }

    private static Authentication authentication() {
        Authentication authentication = mock(Authentication.class);
        when(authentication.getName()).thenReturn(TEACHER_EMAIL);
        return authentication;
    }
}
