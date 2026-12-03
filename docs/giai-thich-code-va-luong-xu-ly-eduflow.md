# EduFlow LMS — Giải thích mã nguồn và luồng xử lý

Tài liệu này là phần **giải thích kỹ thuật** bổ sung cho [Hướng dẫn luồng hoạt động và bảo vệ đồ án](./huong-dan-luong-hoat-dong-va-bao-ve-do-an.md). Trọng tâm là khi mở một đoạn code: dữ liệu đi vào từ đâu, method nào chạy tiếp, điều kiện nào được kiểm tra, database thay đổi ra sao và lỗi được trả về ở lớp nào.

## 1. Cách đọc codebase

### Backend

```text
HTTP request
  -> Controller method       nhận path/body/authentication
  -> Service method          xử lý nghiệp vụ và quyền truy cập
  -> Repository method       truy vấn entity
  -> PostgreSQL              đọc/ghi dữ liệu
  <- DTO/response            dữ liệu trả về frontend
```

- `controller/`: ánh xạ HTTP method + URL sang Java method.
- `service/`: điều phối nghiệp vụ; thường là nơi cần đọc đầu tiên để hiểu quy tắc.
- `repository/`: interface Spring Data JPA; tên method hoặc `@Query` mô tả truy vấn.
- `entity/`: ánh xạ bảng và quan hệ database.
- `dto/`: cấu trúc request/response; không nên nhầm DTO với entity.
- `config/`, `security/`: cấu hình filter, quyền, JWT và tích hợp.

### Frontend

```text
Người dùng bấm nút
  -> handler trong component/page
  -> apiRequest/fetch
  -> cập nhật React state bằng response
  -> React render lại giao diện
```

Khi trace một chức năng, tìm lần lượt tên handler ở giao diện, chuỗi URL của request, mapping endpoint ở controller, service được controller gọi, repository được service gọi và entity được thay đổi.

## 2. Xác thực: từ form đăng nhập tới request đã xác thực

### Call stack

```text
app/auth/page.tsx: handleSubmit
  -> POST /api/auth/login
  -> AuthController.login
  -> AuthService.login
  -> UserRepository.findByEmailIgnoreCase
  -> PasswordEncoder.matches
  -> JwtTokenProvider.generateToken
  -> AuthResponse
  -> saveAuthSession trong frontend
```

### Backend làm gì?

1. `AuthController` nhận `LoginRequest` và gọi `AuthService.login`.
2. Service chuẩn hóa email rồi tra user. Không tìm thấy user thì trả `401`.
3. Nếu tài khoản bị vô hiệu hóa hoặc mật khẩu không khớp BCrypt thì trả `401`; không phát token.
4. Khi hợp lệ, service gọi `JwtTokenProvider.generateToken(email, role)`.
5. Token được ký bằng secret cấu hình; claims có subject là email, role, thời gian phát hành và hết hạn.
6. `AuthResponse` trả token, email, tên và role; backend không trả password hash.

Đăng ký chạy theo `AuthController.register -> AuthService.register`: kiểm tra `allowRegistration`, email trùng, BCrypt encode mật khẩu, gán role `STUDENT` và lưu user. Role không lấy từ body đăng ký.

### Request kế tiếp đi qua JWT filter thế nào?

1. `lib/api.ts` thêm `Authorization: Bearer <token>` khi có token.
2. `JwtAuthenticationFilter.doFilterInternal` trích token từ header.
3. `JwtTokenProvider.validateToken` xác minh chữ ký và thời hạn.
4. Filter lấy email từ token, gọi `CustomUserDetailsService` để nạp tài khoản/quyền hiện tại.
5. Filter tạo `UsernamePasswordAuthenticationToken` rồi gắn vào `SecurityContextHolder`.
6. `SecurityConfig` kiểm tra rule endpoint; nếu không đủ role, request bị từ chối trước khi chạy controller.

Frontend `RoleGuard` chỉ điều khiển điều hướng/giao diện. Nó không thay cho bước 6 ở backend.

### Nếu được hỏi “vì sao lưu role trong sessionStorage mà backend vẫn an toàn?”

Frontend lưu role để điều hướng và giảm chớp giao diện, nhưng backend dựng Authentication từ token và thông tin user, rồi kiểm tra role trên request. Giá trị role do JavaScript lưu không phải bằng chứng phân quyền có thẩm quyền.

## 3. Tạo khóa học, chương và bài học

### Tạo/cập nhật khóa học

```text
Frontend teacher/courses
  -> POST hoặc PUT /api/teacher/courses
  -> TeacherController.createCourse / updateCourse
  -> currentTeacher(authentication)
  -> applyCourseInput(...)
  -> CourseRepository.save(...)
```

`currentTeacher` tìm tài khoản từ email trong Authentication, không nhận chủ sở hữu từ request. `applyCourseInput`:

- kiểm tra giá trả phí có thấp hơn `SystemSetting.minCoursePrice` không;
- gán tiêu đề, mô tả, yêu cầu, đầu ra, giá và level;
- xử lý category ID;
- đặt `isPublished/status` theo yêu cầu xuất bản và cấu hình tự duyệt.

Nếu sai category hoặc giá, controller ném `ResponseStatusException`; request không lưu khóa học như thành công.

### Tạo bài học

```text
lesson-manager.tsx: createLesson
  -> POST /api/teacher/chapters/{chapterId}/lessons
  -> TeacherContentController.createLesson
  -> requireOwnedChapter(...)
  -> applyLessonInput(...)
  -> LessonRepository.save(...)
```

- `requireOwnedChapter` đảm bảo chương thuộc khóa học của giảng viên hiện tại.
- `applyLessonInput` chuẩn hóa các trường kiểu bài học, thứ tự, nội dung, video và preview.
- Nếu là VIDEO và request có `interactiveQuestions`, backend lưu các mốc video tương ứng.
- Lesson được lưu trước; tài liệu đính kèm hoặc cấu hình quiz được gửi qua các request riêng ở frontend.
- Khi sửa VIDEO, nút **Lưu mốc câu hỏi** gửi riêng `PUT /api/teacher/lessons/{lessonId}/interactive-questions`; thao tác này không phụ thuộc việc lưu các trường khác của bài học.
- Mỗi mốc cần một câu `MULTIPLE_CHOICE` và thời gian phút:giây hợp lệ. Backend kiểm tra quyền sở hữu câu hỏi và khóa học trước khi lưu.
- `VideoInteractiveQuestion.onCreate` gán `createdAt` trước khi insert, khớp với cột `created_at NOT NULL` của bảng.

### Tạo quiz trong bước thêm bài học

Luồng này có hai request HTTP, không phải một request nguyên tử:

1. `createLesson` gửi POST tạo lesson loại `QUIZ`; backend trả lesson ID.
2. Frontend gửi `PUT /api/teacher/lessons/{lessonId}/quiz`.
3. `TeacherContentController.saveQuiz` kiểm tra lesson thuộc giảng viên, tải danh sách `questionIds`, kiểm tra từng câu thuộc đúng giáo viên/khóa học.
4. Backend quyết định `selectionMode`.
5. Nếu `MANUAL`, backend tự đặt `questionCount = questions.size()`; nếu không có câu nào, trả lỗi 400.
6. Nếu `RANDOM`, backend dùng `input.questionCount`, tra số câu khả dụng trong ngân hàng khóa học và từ chối nếu số yêu cầu vượt pool.
7. Service method của controller gán title, thời lượng, pass score, chế độ chọn, question count và danh sách câu; cuối cùng `quizRepository.save(quiz)`.
8. Chỉ khi PUT thành công frontend mới báo “đã tạo bài học và lưu cấu hình quiz”.

Ví dụ payload thủ công:

```json
{
  "title": "Kiểm tra chương 1",
  "timeLimitMinutes": 20,
  "passScore": 80,
  "questionCount": 3,
  "selectionMode": "MANUAL",
  "questionIds": [14, 18, 29]
}
```

Ở chế độ thủ công, backend vẫn lấy số lượng từ ba ID hợp lệ sau khi kiểm tra; `questionCount` do client gửi không được dùng làm nguồn quyết định.

Ví dụ payload rút ngẫu nhiên:

```json
{
  "title": "Kiểm tra chương 1",
  "timeLimitMinutes": 20,
  "passScore": 80,
  "questionCount": 10,
  "selectionMode": "RANDOM",
  "questionIds": []
}
```

Nếu request cấu hình lỗi sau khi POST lesson thành công, lesson vẫn tồn tại vì hai HTTP request nằm trong hai transaction khác nhau. Frontend giữ lỗi và mở bài vừa tạo để sửa cấu hình; đây là xử lý **partial success**, không phải rollback toàn bộ thao tác.

### Xóa câu hỏi khỏi ngân hàng

`DELETE /api/teacher/question-bank/{questionId}` tự gỡ câu hỏi khỏi quiz thủ công và mốc video trước khi xóa. Với quiz thủ công, số câu được cập nhật theo số câu còn lại; cấu hình quiz bị xóa nếu không còn câu nào. Với quiz ngẫu nhiên, số câu hỏi được giới hạn lại theo ngân hàng sau khi bỏ câu.

Nếu câu hỏi đã có đáp án trong `ChapterQuizAttempt` hoặc `VideoInteractiveQuestionAttempt`, API lưu trữ mềm câu hỏi (`is_archived = true`), ẩn khỏi ngân hàng và không cho dùng ở lượt học/thi mới; dữ liệu lịch sử vẫn giữ nguyên. Cần chạy `db/add_question_bank_archive.sql` một lần trên database hiện tại trước khi khởi động backend phiên bản này. Nếu database phát hiện một tham chiếu khác ngoài các quan hệ đã xử lý, lỗi ràng buộc được chuyển thành `409`.

Frontend hiển thị thông báo của backend; xóa nhiều câu thì thông báo kèm ID từng câu thất bại. Do đó HTTP `409` ở thao tác xóa là xung đột tham chiếu cần xử lý, không phải phản hồi “xóa thành công”.

## 4. Quiz của học viên: khôi phục, bắt đầu, tự lưu, nộp

### Khôi phục màn hình quiz

`ChapterSummaryQuiz.initializeQuiz` chạy khi component được mount:

1. Gọi `GET /api/chapters/{chapterId}/summary-quiz/attempts/active?lessonId=...`.
2. `ChapterQuizController.activeAttempt` gọi `ChapterQuizService.activeAttempt`.
3. Service kiểm tra user là STUDENT, có enrollment và quiz lesson thuộc đúng chapter.
4. Nếu có attempt chưa nộp và deadline còn hiệu lực, component dựng lại `attempt`, `answers`, `secondsLeft`; không gọi start để tạo đề mới.
5. Nếu không có attempt đang làm, gọi endpoint `/availability` lấy số câu khả dụng, số câu cấu hình, thời lượng, pass score.

### Bắt đầu lượt thi

```text
startAttempt()
  -> POST /api/chapters/{chapterId}/summary-quiz/attempts
     body: { lessonId }
  -> ChapterQuizController.start
  -> ChapterQuizService.start
  -> enrolledStudent(...)
  -> getQuizForChapter(...)
  -> questionsForQuiz(...)
  -> shuffle + chọn questionCount câu
  -> attemptRepository.save(attempt)
```

`questionsForQuiz` phân nhánh:

- `MANUAL`: lấy `quiz.getQuestions()`, tức danh sách giảng viên đã chọn.
- `RANDOM`: gọi `findAvailableForCourse(teacherId, courseId)` lấy pool câu thuộc giáo viên và dùng chung/thuộc khóa học.

Sau khi kiểm tra `questionCount <= available.size()`, backend xáo trộn pool, tạo `ChapterQuizAttempt` với student, quiz lesson, thời lượng và deadline. Mỗi câu được chọn tạo một `ChapterQuizAttemptQuestion` có `position`, rồi lưu cùng attempt. Vì câu hỏi đã chốt trong attempt nên việc thay đổi ngân hàng sau đó không làm đổi đề đang thi.

### Lưu câu trả lời

1. `chooseAnswer` cập nhật state để UI phản hồi ngay, rồi gọi `saveAnswer`.
2. `saveAnswer` gửi `PUT .../{attemptId}/answers/{questionId}` với `selectedOption`.
3. Component xếp tuần tự các lần lưu cùng câu hỏi qua `answerSaves` để tránh ghi đè response không đúng thứ tự.
4. Backend dùng `getForUpdate` lấy attempt thuộc đúng student/chapter; nếu đã nộp trả `409`.
5. Backend kiểm tra deadline, xác nhận question thuộc attempt và selected option có trong JSON options.
6. Giá trị được ghi vào `ChapterQuizAttemptQuestion.selectedOption`.

### Nộp bài và tính điểm

`submitAttempt` đợi các request auto-save còn đang chạy trước khi gửi POST submit. Backend:

1. Khóa/đọc attempt thuộc đúng student.
2. Từ chối nộp lần hai hoặc đáp án trỏ tới câu ngoài attempt.
3. Nếu đã hết deadline thì finalize theo nhánh auto-submit.
4. `finalizeAttempt` duyệt từng câu, so sánh `selectedOption` với `correctOption`; câu bỏ trống tính sai.
5. Tính `score = correct / questionCount * 100`, số đúng/sai, elapsed seconds, `submittedAt`, `autoSubmitted`.
6. Đọc pass score từ quiz; đạt thì set tiến độ lesson `COMPLETED`, chưa đạt thì `IN_PROGRESS` (không hạ trạng thái đã COMPLETED).
7. Response chứa kết quả và phần xem lại đáp án.

Timer ở React giúp cập nhật giao diện mỗi giây, nhưng deadline của attempt được lưu/kiểm tra ở backend. Vì vậy không thể gia hạn hợp lệ chỉ bằng cách sửa đồng hồ phía client.

### Test đang thể hiện quy tắc nào?

`ChapterQuizServiceTest` có các case kiểm tra số câu vượt pool bị từ chối, availability trả đúng count/config, attempt được phục hồi, nộp bài tính điểm, đạt điểm thì hoàn thành lesson và attempt hết hạn được auto-submit. Khi giải thích, mở test để chỉ ra hành vi kỳ vọng độc lập với UI.

## 5. Bảo vệ nội dung và cập nhật tiến độ

Các API học gọi `LearningFlowService.getAccessibleLesson` trước khi trả dữ liệu hoặc ghi tiến độ:

```text
lessonRepository.findById(lessonId)
  -> không có: 404
  -> khóa học chưa published: 404
  -> lesson.isPreview: cho qua
  -> lesson thường: xác định student từ Authentication
       -> không có enrollment(student, course): 403
       -> có enrollment: cho qua
```

`updateProgress` sau đó:

1. Lấy student từ Authentication.
2. Gọi `getAccessibleLesson`.
3. Kiểm tra playback time không vượt duration + 5 giây nếu duration hợp lệ.
4. Tìm progress theo student + lesson; nếu chưa có thì tạo `NOT_STARTED`, playback 0.
5. Cập nhật vị trí; request hoàn thành đặt `COMPLETED`, nếu chưa hoàn thành thì playback > 0 đặt `IN_PROGRESS`.
6. Lưu qua `LearningProgressRepository` và trả DTO.

Unique constraint `(student_id, lesson_id)` củng cố quy tắc một progress record cho mỗi user/bài học.

## 6. Thanh toán: order trước, enrollment sau xác minh

### Tạo order

```text
VnpayPaymentController.createPayment
  -> VnpayPaymentService.createPayment
  -> kiểm tra config + student + published course + price + enrollment
  -> PaymentOrderRepository.save(PENDING)
  -> tạo VNPay parameters
  -> VnpaySignature.buildQuery/sign
  -> trả paymentUrl + orderId
```

Giá trị order lấy từ `course.price` ở server, không tin amount do client gửi. `txnRef` được sinh mới; amount đổi sang đơn vị VNPay theo quy ước nhân 100.

### Callback/IPN

`processIpn` thực hiện các kiểm tra theo thứ tự:

1. Chỉ lấy các parameter `vnp_`, tách secure hash.
2. Kiểm tra cấu hình và chữ ký.
3. Kiểm tra merchant code.
4. Tìm order bằng transaction reference; query `findByTxnRefForUpdate` khóa order trong transaction.
5. So sánh amount callback với amount của order.
6. Nếu order đã `PAID`, trả thành công luôn để IPN lặp không nhân đôi ghi danh.
7. Nếu response/transaction code thất bại, đặt order `FAILED`.
8. Nếu thành công, cập nhật `PAID`, transaction number, bank code, paid time và tạo enrollment nếu enrollment chưa tồn tại.

**Điểm cần phân biệt:** frontend return page chỉ là nơi hiển thị sau chuyển hướng. Quyết định ghi danh nằm ở backend sau xác minh callback; không nên mô tả thao tác quay lại trang là bằng chứng thanh toán.

## 7. Video interactive question khác quiz attempt

### Tải câu hỏi

`VideoInteractiveQuestionController.getQuestions -> VideoInteractiveQuestionService.getQuestions`:

1. Kiểm tra lesson truy cập được.
2. Tìm các câu hỏi sắp theo timestamp.
3. Với student hiện tại, tra mỗi câu đã có attempt đúng chưa.
4. Tính `reviewMode`: lesson đã COMPLETED **và** tất cả câu đã trả lời đúng.
5. Chuyển entity/câu hỏi ngân hàng thành DTO gồm ID marker, question text, options, timestamp, `answeredCorrectly`.

### Trả lời câu hỏi

`submitAnswer` xác thực học viên, kiểm tra lesson access và câu hỏi thuộc lesson. Tiếp đó kiểm tra lựa chọn tồn tại trong options JSON, so với `correctOption`, rồi lưu hoặc cập nhật attempt theo cặp student + câu hỏi. Frontend dùng timestamp để pause video, hiện overlay và render marker; dữ liệu trạng thái đã trả lời lấy lại từ API nên marker không chỉ phụ thuộc state tạm trong trình duyệt.

**So sánh kỹ thuật:**

| Video interactive question | Quiz cuối bài |
|---|---|
| Có `videoTimestamp`; xử lý trong player. | Có attempt, deadline và đề thi đã chốt. |
| API lưu một câu trả lời theo student/question. | API lưu câu hỏi/đáp án theo từng attempt. |
| Trả phản hồi đúng/sai cho từng câu. | Tính kết quả tổng, pass score và progress. |
| Không có bộ đếm giờ bài thi. | Có timeout, auto-submit và resume. |

## 8. Ghi chú có timestamp

Luồng CRUD ghi chú có dạng:

```text
LessonNoteController
  -> LessonNoteService
  -> LearningFlowService.getStudent / getAccessibleLesson
  -> LessonNoteRepository
```

- Tạo note: xác thực user và quyền truy cập bài, trim nội dung, từ chối nội dung rỗng, lưu lesson/user/content/timestamp.
- Danh sách theo course: yêu cầu user đã ghi danh course; truy vấn giới hạn đúng user và course.
- Sửa/xóa: query note theo đồng thời `noteId + userId + lessonId`; không tìm được thì 404. Như vậy biết ID của note người khác không đủ để sửa/xóa.
- Frontend chuyển timestamp thành marker, và khi chọn note thì seek player đến thời điểm đã lưu.

## 9. Gia sư AI: indexing, retrieval, generation

```text
AiTutorController.askAiTutor
  -> LearningFlowService.getLessonContext
  -> GeminiService.askAiTutor
     -> LessonDocumentIndexService.indexLessonDocuments
        -> PDFBox extract text
        -> DocumentTextChunker.split
        -> GeminiEmbeddingService.getEmbeddings
        -> CourseDocumentVectorWriter ghi chunks/vector
     -> embedding câu hỏi
     -> CourseDocumentVectorRepository tìm top 5
     -> gọi Gemini generation
  -> AiTutorResponse
```

- `getLessonContext` bảo đảm lesson có thể truy cập trước khi gọi provider.
- File PDF được nhận diện theo loại/tên/URL; file thiếu trả 404, không có text trích xuất được trả lỗi nội dung không xử lý được.
- SHA-256 checksum được kiểm tra trước khi re-embedding attachment, tránh tính lại nếu file không đổi.
- Chunk được gửi embedding theo batch tối đa 100; vector được lưu kèm lesson/course/attachment.
- Khi hỏi, backend embedding câu hỏi, lấy 5 đoạn tương tự trong đúng lesson rồi đưa vào prompt cùng nội dung bài.
- Gemini trả candidate text; lỗi HTTP/network từ provider được ánh xạ thành lỗi gateway.

Khi bị hỏi về RAG: giải thích đây là pipeline retrieval + generation; embedding không phải “AI tự học” hay cập nhật trọng số mô hình. Nguồn context giới hạn theo bài học và các đoạn tài liệu đã index.

## 10. Cách lần theo lỗi từ trình duyệt xuống backend

1. Mở Network tab và chọn request lỗi: xem URL, method, status, body, Authorization có được gửi không.
2. So request với endpoint trong `Controller`; xác nhận đúng HTTP method và JSON shape.
3. Nếu `401`, kiểm tra token/hạn token/đăng nhập; nếu `403`, kiểm tra role, enrollment hoặc quyền sở hữu.
4. Nếu `400`, xem validation/nhánh `ResponseStatusException` trong controller/service; đọc message server.
5. Nếu `404`, kiểm tra ID tồn tại, khóa học xuất bản, lesson thuộc chapter/course hay không.
6. Nếu `409`, thường là trạng thái xung đột như email trùng, đã nộp quiz hoặc enrollment đã tồn tại.
7. Nếu 5xx, xem log backend và kiểm tra database/schema/provider; không quy lỗi chung cho React nếu server đã trả lỗi cụ thể.
8. Đối chiếu repository và constraint DB khi lỗi xảy ra lúc insert/update.

## 11. Những câu hỏi “chỉ vào code” và cách trả lời

### “Đoạn này kiểm tra quyền sở hữu khóa học ở đâu?”

Chỉ ra `TeacherContentController` gọi `requireOwnedCourse`, `requireOwnedChapter` hoặc `requireOwnedLesson`. Các helper truy vấn entity và so sánh teacher ID với user trong `Authentication`; nếu không khớp, backend trả 404 thay vì cho thao tác.

### “Đoạn này tránh học viên tự gửi đáp án đúng như thế nào?”

Ở `ChapterQuizService`, câu hỏi của attempt được lấy từ database. `saveAnswer` chỉ chấp nhận option có trong options JSON; `finalizeAttempt` mới so sánh selected option với `question.correctOption`. Client chỉ gửi lựa chọn, không gửi điểm hay cờ đúng.

### “Random question được chọn ở đâu?”

Trong `ChapterQuizService.questionsForQuiz`, nhánh RANDOM lấy pool từ `findAvailableForCourse`; `start` shuffle pool và lấy `questionCount` phần tử đầu. Các phần tử đó được lưu vào attempt trước khi trả đề.

### “Refresh trang có mất đề không?”

Không tạo đề lại nếu `activeAttempt` tìm thấy attempt chưa nộp và còn hạn. Frontend phục hồi saved answers và expiry từ response. Backend vẫn kiểm tra deadline khi lưu/nộp.

### “Tạo lesson thành công mà lưu quiz thất bại thì sao?”

Hai request là hai lần gọi API riêng, nên lesson đã tạo không tự rollback theo PUT config. Frontend bắt lỗi riêng, hiển thị thông báo và mở lesson đó để cấu hình lại. Đây là điểm cần giải thích rõ nếu được hỏi về tính nguyên tử.

### “Ghi chú của người A có bị người B sửa bằng cách đổi noteId không?”

Service tìm note bằng cả ID note, ID user hiện tại và lesson ID. Nếu một điều kiện không khớp thì không tìm thấy bản ghi để sửa/xóa.

### “Đoạn nào là server authoritative trong thanh toán?”

`VnpayPaymentService.processIpn`: xác minh signature, merchant, transaction reference, amount và status; chỉ nhánh xác nhận thành công mới đổi order sang PAID và tạo enrollment.

## 12. File và test nên mở khi giải thích trực tiếp

| Chủ đề được hỏi | File/method mở trước |
|---|---|
| Login/password/JWT | `AuthService.login`, `JwtTokenProvider.generateToken`, `JwtAuthenticationFilter.doFilterInternal` |
| Role / endpoint security | `SecurityConfig.securityFilterChain` |
| Tạo lesson + quiz config | `lesson-manager.tsx:createLesson`, `TeacherContentController.createLesson`, `saveQuiz` |
| Random/manual attempt | `ChapterQuizService.questionsForQuiz`, `start` |
| Lưu đáp án/chấm điểm | `ChapterQuizService.saveAnswer`, `submit`, `finalizeAttempt` |
| Quyền đọc nội dung / progress | `LearningFlowService.getAccessibleLesson`, `updateProgress` |
| VNPay callback | `VnpayPaymentService.createPayment`, `processIpn` |
| Video question persistence | `VideoInteractiveQuestionService.getQuestions`, `submitAnswer` |
| Note privacy | `LessonNoteService.updateNote`, `deleteNote` |
| AI retrieval | `LessonDocumentIndexService.indexAttachment`, `GeminiService.askAiTutor` |

Test mẫu:

- `AuthServiceTest`: đăng ký/đăng nhập và điều kiện xác thực.
- `ChapterQuizServiceTest`: pool câu hỏi, resume attempt, chấm điểm, timeout, cập nhật progress.
- `VnpayPaymentServiceTest`, `VnpaySignatureTest`: xác thực xử lý order và chữ ký.
- `RoadmapServiceTest`: quy tắc lộ trình.
- `TeacherControllerTest`: một số quy tắc API giảng viên.

Khi trình bày một test, nói đủ ba ý: **setup dữ liệu giả lập → hành động gọi method → assertion kiểm tra kết quả/side effect**. Không chỉ đọc tên test.

