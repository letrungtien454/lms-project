package lms_backend_core.controller;

import lms_backend_core.entity.Role;
import lms_backend_core.repository.CategoryRepository;
import lms_backend_core.repository.CourseRepository;
import lms_backend_core.repository.EnrollmentRepository;
import lms_backend_core.repository.LessonCommentRepository;
import lms_backend_core.repository.NotificationRepository;
import lms_backend_core.repository.ReviewRepository;
import lms_backend_core.repository.UserRepository;
import lms_backend_core.service.AuditLogService;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AdminControllerTest {

    @Test
    void analyticsCountsStudentsSeparatelyFromAdmins() {
        UserRepository users = mock(UserRepository.class);
        CourseRepository courses = mock(CourseRepository.class);
        EnrollmentRepository enrollments = mock(EnrollmentRepository.class);

        when(users.count()).thenReturn(8L);
        when(users.countByRole(Role.STUDENT)).thenReturn(5L);
        when(users.countByRole(Role.TEACHER)).thenReturn(2L);
        when(courses.count()).thenReturn(13L);
        when(enrollments.count()).thenReturn(15L);
        when(enrollments.sumRevenue()).thenReturn(BigDecimal.ZERO);
        when(enrollments.findTopCourses(any(PageRequest.class))).thenReturn(List.of());

        AdminController controller = new AdminController(
                users,
                courses,
                enrollments,
                mock(CategoryRepository.class),
                mock(NotificationRepository.class),
                mock(ReviewRepository.class),
                mock(LessonCommentRepository.class),
                mock(PasswordEncoder.class),
                mock(AuditLogService.class));

        var analytics = controller.analytics(0);

        assertEquals(8L, analytics.totalUsers());
        assertEquals(5L, analytics.totalStudents());
        assertEquals(2L, analytics.totalTeachers());
    }
}
