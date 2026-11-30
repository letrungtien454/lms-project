package lms_backend_core.controller;

import jakarta.validation.Valid;
import lms_backend_core.dto.LessonNoteDtos;
import lms_backend_core.service.LessonNoteService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequiredArgsConstructor
public class LessonNoteController {

    private final LessonNoteService lessonNoteService;

    @GetMapping("/api/courses/{courseId}/notes")
    public List<LessonNoteDtos.Note> getCourseNotes(
            @PathVariable Long courseId,
            Authentication authentication) {
        return lessonNoteService.getNotesByCourse(courseId, authentication);
    }

    @GetMapping("/api/lessons/{lessonId}/notes")
    public List<LessonNoteDtos.Note> getLessonNotes(
            @PathVariable Long lessonId,
            Authentication authentication) {
        return lessonNoteService.getNotesByLesson(lessonId, authentication);
    }

    @PostMapping("/api/lessons/{lessonId}/notes")
    @ResponseStatus(HttpStatus.CREATED)
    public LessonNoteDtos.Note createNote(
            @PathVariable Long lessonId,
            @Valid @RequestBody LessonNoteDtos.CreateRequest request,
            Authentication authentication) {
        return lessonNoteService.createNote(lessonId, request, authentication);
    }

    @PutMapping("/api/lessons/{lessonId}/notes/{noteId}")
    public LessonNoteDtos.Note updateNote(
            @PathVariable Long lessonId,
            @PathVariable Long noteId,
            @Valid @RequestBody LessonNoteDtos.UpdateRequest request,
            Authentication authentication) {
        return lessonNoteService.updateNote(lessonId, noteId, request, authentication);
    }

    @DeleteMapping("/api/lessons/{lessonId}/notes/{noteId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteNote(
            @PathVariable Long lessonId,
            @PathVariable Long noteId,
            Authentication authentication) {
        lessonNoteService.deleteNote(lessonId, noteId, authentication);
    }
}
