package lms_backend_core.service;

import lms_backend_core.dto.LessonNoteDtos;
import lms_backend_core.entity.Lesson;
import lms_backend_core.entity.LessonNote;
import lms_backend_core.entity.User;
import lms_backend_core.repository.CourseRepository;
import lms_backend_core.repository.EnrollmentRepository;
import lms_backend_core.repository.LessonNoteRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@Service
@RequiredArgsConstructor
public class LessonNoteService {

    private final LessonNoteRepository lessonNoteRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final CourseRepository courseRepository;
    private final LearningFlowService learningFlowService;

    @Transactional(readOnly = true)
    public List<LessonNoteDtos.Note> getNotesByCourse(Long courseId, Authentication authentication) {
        User student = learningFlowService.getStudent(authentication);
        if (!courseRepository.existsById(courseId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Course not found.");
        }
        if (!enrollmentRepository.existsByStudentIdAndCourseId(student.getId(), courseId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Enroll in this course to access notes.");
        }
        return lessonNoteRepository.findAllByUserIdAndCourseId(student.getId(), courseId)
                .stream()
                .map(LessonNoteDtos.Note::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<LessonNoteDtos.Note> getNotesByLesson(Long lessonId, Authentication authentication) {
        User student = learningFlowService.getStudent(authentication);
        learningFlowService.getAccessibleLesson(lessonId, authentication);
        return lessonNoteRepository.findAllByUserIdAndLessonId(student.getId(), lessonId)
                .stream()
                .map(LessonNoteDtos.Note::from)
                .toList();
    }

    @Transactional
    public LessonNoteDtos.Note createNote(Long lessonId, LessonNoteDtos.CreateRequest request, Authentication authentication) {
        User student = learningFlowService.getStudent(authentication);
        Lesson lesson = learningFlowService.getAccessibleLesson(lessonId, authentication);

        LessonNote note = new LessonNote();
        note.setLesson(lesson);
        note.setUser(student);
        apply(note, request.content(), request.videoTimestampSeconds());
        return LessonNoteDtos.Note.from(lessonNoteRepository.save(note));
    }

    @Transactional
    public LessonNoteDtos.Note updateNote(
            Long lessonId,
            Long noteId,
            LessonNoteDtos.UpdateRequest request,
            Authentication authentication) {
        User student = learningFlowService.getStudent(authentication);
        learningFlowService.getAccessibleLesson(lessonId, authentication);
        LessonNote note = lessonNoteRepository.findByIdAndUserIdAndLessonId(noteId, student.getId(), lessonId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Note not found."));
        apply(note, request.content(), request.videoTimestampSeconds());
        return LessonNoteDtos.Note.from(note);
    }

    @Transactional
    public void deleteNote(Long lessonId, Long noteId, Authentication authentication) {
        User student = learningFlowService.getStudent(authentication);
        learningFlowService.getAccessibleLesson(lessonId, authentication);
        LessonNote note = lessonNoteRepository.findByIdAndUserIdAndLessonId(noteId, student.getId(), lessonId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Note not found."));
        lessonNoteRepository.delete(note);
    }

    private void apply(LessonNote note, String content, Integer videoTimestampSeconds) {
        String normalized = content == null ? "" : content.trim();
        if (normalized.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Nội dung ghi chú không được để trống.");
        }
        note.setContent(normalized);
        note.setVideoTimestampSeconds(videoTimestampSeconds == null ? 0 : Math.max(0, videoTimestampSeconds));
    }
}
