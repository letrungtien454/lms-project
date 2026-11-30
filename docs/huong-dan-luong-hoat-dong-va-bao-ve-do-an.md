# EduFlow LMS — Hướng dẫn luồng hoạt động và bảo vệ đồ án

> Tài liệu này giải thích hệ thống theo mã nguồn hiện tại, phục vụ việc tự học, demo và trả lời câu hỏi khi bảo vệ. Một số tích hợp cần cấu hình môi trường thật (VNPay, Google Sign-In, Gemini); không nên trình bày chúng như đã chạy production nếu chưa kiểm thử trên môi trường đó.

Nếu cần giải thích ở mức **code đang chạy qua method nào, kiểm tra điều kiện gì và ghi dữ liệu ở đâu**, xem thêm [Giải thích mã nguồn và luồng xử lý](./giai-thich-code-va-luong-xu-ly-eduflow.md).

## 1. Tóm tắt hệ thống

EduFlow là hệ thống quản lý và học trực tuyến (LMS) gồm ba nhóm người dùng:

- **Học viên (STUDENT):** duyệt khóa học, đăng ký/mua khóa học, học bài, làm quiz, theo dõi tiến độ, ghi chú, đánh giá và sử dụng lộ trình học.
- **Giảng viên (TEACHER):** tạo khóa học, chương/chủ đề, bài học, ngân hàng câu hỏi; quản lý học viên và theo dõi thống kê khóa học.
- **Quản trị viên (ADMIN):** quản lý tài khoản, khóa học, danh mục, thiết lập hệ thống, nội dung kiểm duyệt và số liệu tổng quan.

Hệ thống hiện có hai ứng dụng:

1. **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS.
2. **Backend:** Java 21, Spring Boot 4, Spring MVC, Spring Security, Spring Data JPA/Hibernate.

Backend lưu dữ liệu trong PostgreSQL. Các tích hợp ngoài gồm VNPay cho thanh toán, Google ID Token cho đăng nhập Google và Gemini cho gia sư AI/embedding tài liệu.

## 2. Kiến trúc tổng thể

```mermaid
flowchart LR
    Browser["Trình duyệt<br/>Next.js / React"] -->|"HTTP + JSON<br/>Authorization: Bearer JWT"| API["Spring Boot API"]
    API --> Security["JWT filter<br/>Spring Security / role"]
    Security --> Controller["Controller<br/>nhận request, kiểm tra đầu vào"]
    Controller --> Service["Service<br/>nghiệp vụ, quyền truy cập, transaction"]
    Service --> Repo["Repository<br/>Spring Data JPA"]
    Repo --> DB[("PostgreSQL")]
    Service --> VNPay["VNPay<br/>tạo giao dịch / IPN"]
    Service --> Gemini["Gemini<br/>generation / embeddings"]
```

### Một request thường đi qua các bước

1. Frontend gọi API bằng `apiRequest` hoặc `fetch`, thường đính kèm JWT trong header `Authorization`.
2. `JwtAuthenticationFilter` đọc token, xác thực chữ ký và thời hạn, rồi nạp danh tính/quyền của người dùng vào Spring Security.
3. `SecurityConfig` cho phép endpoint công khai hoặc yêu cầu đăng nhập/role thích hợp.
4. Controller nhận dữ liệu và gọi Service.
5. Service kiểm tra quyền sở hữu, ghi danh, trạng thái khóa học và quy tắc nghiệp vụ.
6. Repository đọc/ghi dữ liệu qua JPA vào PostgreSQL.
7. Controller trả JSON/trạng thái HTTP để frontend cập nhật giao diện.

**Phân biệt quan trọng:** ẩn nút trên frontend chỉ là trải nghiệm người dùng; quyền thật phải được backend kiểm tra. Ví dụ, API `/api/admin/**` yêu cầu `ADMIN`, `/api/teacher/**` yêu cầu `TEACHER`, và các service còn kiểm tra dữ liệu thuộc đúng giáo viên/học viên.

## 3. Mô hình dữ liệu chính

| Nhóm dữ liệu | Vai trò |
|---|---|
| `users` | Tài khoản, email, mật khẩu đã băm, vai trò `STUDENT`/`TEACHER`/`ADMIN`, trạng thái hoạt động. |
| `categories` | Danh mục khóa học. |
| `courses` | Khóa học; thuộc một giảng viên, có thể thuộc danh mục, có giá, trạng thái và trạng thái xuất bản. |
| `chapters` | Chương của khóa học; sắp xếp theo thứ tự. |
| `lessons` | Bài học trong chương; loại như video, bài đọc/tài liệu, thực hành hoặc quiz. |
| `lesson_attachments` | Tệp hoặc URL tài liệu gắn với bài học. |
| `question_bank` | Câu hỏi trắc nghiệm, đáp án, giải thích; có thể dùng chung hoặc gắn với khóa học. |
| `quizzes`, `quiz_questions` | Cấu hình quiz và các câu hỏi được chọn thủ công. |
| `chapter_quiz_attempts`, các bảng câu hỏi/đáp án của attempt | Lưu đề thực tế của từng lượt thi, thời hạn, lựa chọn đã lưu và kết quả. |
| `enrollments` | Quan hệ học viên–khóa học, số tiền ghi nhận và thời điểm ghi danh; cặp học viên/khóa học là duy nhất. |
| `learning_progress` | Tiến độ của một học viên trên một bài học: trạng thái và vị trí video gần nhất. |
| `payment_orders` | Đơn thanh toán, mã giao dịch, số tiền, trạng thái và mã giao dịch từ VNPay. |
| `lesson_notes` | Ghi chú riêng của học viên theo bài học và mốc thời gian video. |
| `video_interactive_questions`, bảng attempt | Câu hỏi gắn với thời điểm trong video và kết quả trả lời của từng học viên. |
| `reviews`, `lesson_comments` | Đánh giá khóa học, phản hồi/thảo luận và các lượt hữu ích. |
| `roadmaps`, `roadmap_stages`, `user_roadmaps` | Lộ trình học, các chặng và quan hệ học viên tham gia. |
| `system_settings` | Thiết lập hệ thống: đăng ký, tự duyệt khóa học, bảo trì, phần trăm chiết khấu, giá tối thiểu. |

Một số quan hệ đáng nhớ:

```text
User (giảng viên) 1 --- N Course 1 --- N Chapter 1 --- N Lesson
User (học viên)   N --- N Course thông qua Enrollment
User (học viên)   1 --- N LearningProgress --- 1 Lesson
Lesson            1 --- 0..1 Quiz N --- N QuestionBank
QuizAttempt       N --- 1 User; attempt lưu các câu hỏi và đáp án của chính lượt đó
```

## 4. Đăng ký, đăng nhập và phân quyền

### Đăng ký / đăng nhập thường

1. Người dùng gửi email và mật khẩu đến `/api/auth/register` hoặc `/api/auth/login`.
2. Backend chuẩn hóa email; đăng ký mới luôn gán role `STUDENT`.
3. Mật khẩu được băm bằng BCrypt, không lưu mật khẩu rõ.
4. Đăng nhập kiểm tra tài khoản đang hoạt động và so khớp BCrypt.
5. Backend phát JWT chứa subject (email), role, thời điểm phát hành và thời điểm hết hạn.
6. Frontend lưu token và thông tin phiên trong `sessionStorage`; `apiRequest` thêm Bearer token vào các request tiếp theo.

Đăng ký có thể bị khóa qua thiết lập `allowRegistration`. Tài khoản Google cũng được kiểm tra ID Token và email đã xác minh; tài khoản mới qua Google được tạo với role `STUDENT`.

### Tài khoản quản trị và giảng viên

- Tài khoản ADMIN đầu tiên được khởi tạo bằng cấu hình bootstrap khi chưa có admin; không dùng thông tin bí mật mặc định trong tài liệu hoặc khi demo.
- Trang quản trị có thể tạo/cập nhật tài khoản và đổi role; chỉ ADMIN gọi được các API quản trị.
- Người tự đăng ký không thể tự chọn role giảng viên. Theo luồng hiện tại, quyền TEACHER được cấp/quản lý từ phía admin; luồng tự gửi đơn đăng ký giảng viên đã bị gỡ.

### Vì sao có `RoleGuard` ở frontend và Security ở backend?

- `RoleGuard` giúp điều hướng giao diện: thiếu token thì về đăng nhập, sai role thì chuyển về trang phù hợp.
- Backend vẫn kiểm tra token và role trên mỗi API được bảo vệ. Người dùng sửa JavaScript hoặc gọi API trực tiếp không thể dùng guard phía trình duyệt để vượt quyền.
- Frontend có thể dùng role cache trong `sessionStorage` để tránh nhấp nháy giao diện, nhưng vẫn xác minh `/api/users/me`.

## 5. Luồng giảng viên tạo và xuất bản khóa học

1. Giảng viên tạo khóa học với tiêu đề, mô tả, danh mục, mức độ, giá, yêu cầu và kết quả đầu ra.
2. Backend gắn khóa học với tài khoản giảng viên hiện tại; không nhận `teacherId` tùy ý từ giao diện.
3. Giá khóa học trả phí được kiểm tra với `minCoursePrice` trong cài đặt hệ thống. Khóa miễn phí có thể có giá 0.
4. Khóa học có thể ở trạng thái `PENDING`/chưa xuất bản. Cài đặt tự duyệt khóa học hoặc trạng thái xuất bản trong yêu cầu có thể làm khóa học được công khai; admin cũng có API đổi trạng thái.
5. Giảng viên tạo chương rồi tạo bài học trong chương. Các thao tác cập nhật/xóa đều kiểm tra khóa học/chương/bài học thuộc đúng giảng viên.
6. Giảng viên thêm tài liệu bằng URL hoặc upload tệp. Upload có giới hạn kích thước, tên lưu trên máy chủ được tạo riêng, còn metadata được lưu ở database.
7. Nội dung công khai chỉ được cung cấp nếu khóa học đã xuất bản. Bài học preview có thể xem theo chính sách preview; bài học còn lại cần ghi danh.

### Loại bài học

- **Video:** URL video, thời lượng, tiến độ xem, có thể gắn câu hỏi tương tác tại các mốc thời gian.
- **Bài đọc/tài liệu:** nội dung bài học và các tệp/URL liên quan.
- **Tài liệu và thực hành:** hướng dẫn/tài liệu cùng workspace thực hành mã.
- **Quiz:** bài kiểm tra trắc nghiệm cấu hình thời lượng, điểm đạt và cách chọn câu hỏi.

UI gom một số loại legacy vào bốn nhóm dễ hiểu; enum backend vẫn giữ các giá trị cũ như `DOCUMENT` hoặc `CODE_PRACTICE` để tương thích dữ liệu.

## 6. Luồng học viên ghi danh và mua khóa học

### Khóa học miễn phí

1. Học viên đăng nhập và chọn ghi danh.
2. `POST /api/enrollments/{courseId}` xác nhận người dùng, khóa học đã công khai, khóa học miễn phí và chưa ghi danh trước đó.
3. Backend tạo một `Enrollment` duy nhất; giá trị `amountPaid` là giá khóa học tại thời điểm ghi danh (đối với miễn phí là 0).
4. Frontend cập nhật danh sách khóa học đã tham gia.

### Khóa học trả phí qua VNPay

1. Frontend gọi `POST /api/payments/vnpay/courses/{courseId}`.
2. Backend xác nhận cấu hình VNPay, tài khoản, khóa học đã xuất bản, giá > 0 và người dùng chưa ghi danh.
3. Tạo `PaymentOrder` ở trạng thái `PENDING`, sinh mã giao dịch và tạo URL thanh toán có chữ ký.
4. Học viên được chuyển sang VNPay.
5. VNPay gửi IPN/return; backend kiểm tra chữ ký, mã merchant, mã giao dịch và số tiền khớp order.
6. Khi thanh toán thành công, order chuyển `PAID` và backend tạo enrollment nếu chưa tồn tại.
7. Nếu IPN đến lặp lại, order `PAID` được nhận diện để tránh tạo ghi danh lặp.
8. Trang return hiển thị kết quả; trạng thái thật nên lấy từ backend, không chỉ dựa vào query string trình duyệt.

**Điểm cần nói đúng khi bảo vệ:** VNPay chỉ hoạt động khi các biến cấu hình merchant, secret, pay URL và return URL được điền hợp lệ; không đưa secret vào source code. Nếu không cấu hình, backend trả lỗi dịch vụ chưa sẵn sàng.

## 7. Luồng học và lưu tiến độ

1. Học viên mở khóa học đã ghi danh; frontend tải cấu trúc chương/bài và tiến độ theo khóa.
2. Backend kiểm tra khóa học đã xuất bản. Bài preview có thể truy cập không cần enrollment; bài thường cần enrollment tương ứng.
3. Khi video đổi vị trí hoặc học viên hoàn thành bài, frontend gửi `PUT /api/lessons/{lessonId}/progress`.
4. Backend chỉ cho phép ghi tiến độ của người dùng hiện tại; vị trí không được vượt thời lượng bài học quá ngưỡng cho phép.
5. Mỗi cặp học viên–bài học có một bản ghi tiến độ; trạng thái gồm `NOT_STARTED`, `IN_PROGRESS`, `COMPLETED`.
6. Frontend dùng thời điểm đã lưu để tiếp tục xem và tính phần trăm hoàn thành khóa học.

Việc mở/đổi bài học không tạo một phiên đăng nhập mới. JWT là thông tin xác thực gửi trong request; dữ liệu tiến độ và quyền truy cập được backend tra cứu theo user/course/lesson.

## 8. Hai kiểu câu hỏi không nên nhầm lẫn

### A. Câu hỏi tương tác nằm giữa video

- Giảng viên chọn câu hỏi trong ngân hàng và gắn mốc video.
- API tải câu hỏi theo bài; frontend tạm dừng video tại mốc để hiện câu hỏi đè lên video.
- Học viên chọn đáp án; backend xác minh đáp án hợp lệ, lưu lần trả lời của học viên và trả phản hồi/giải thích.
- Kết quả trả lời đúng được lưu để marker có thể xem lại.
- Chế độ xem lại được bật khi bài học đã hoàn thành và học viên đã trả lời đúng tất cả câu hỏi tương tác của video.

Luồng này nhằm kiểm tra nhanh trong lúc học video; nó không phải bài thi có đồng hồ đếm ngược.

### B. Quiz cuối bài/chương

**Cấu hình của giảng viên**

1. Tạo bài học có loại `QUIZ`.
2. Nhập tên quiz, thời lượng, điểm đạt và chọn cách lấy câu hỏi.
3. **Chọn thủ công:** số câu bài thi bằng chính xác số câu đã tích; danh sách ID câu hỏi được lưu vào quan hệ `quiz_questions`.
4. **Rút ngẫu nhiên:** giảng viên chọn số lượng cần rút; ở mỗi lượt thi backend lấy ngân hàng câu hỏi phù hợp của khóa học, xáo trộn và chọn đủ số câu.
5. Khi tạo bài học mới, frontend gọi API lưu cấu hình quiz ngay sau khi tạo lesson. Nếu bước cấu hình lỗi, giao diện báo lỗi và mở bài vừa tạo để sửa/hoàn tất.

**Lượt thi của học viên**

1. `ChapterSummaryQuiz` tải trạng thái attempt đang làm dở trước; nếu có, khôi phục câu hỏi, đáp án đã lưu và thời gian còn lại.
2. Nếu chưa có attempt, tải số câu khả dụng, số câu cấu hình, thời lượng và điểm đạt.
3. Khi bắt đầu, backend kiểm tra role STUDENT, enrollment, chương/bài quiz hợp lệ và số lượng câu.
4. Backend tạo attempt, chốt danh sách câu hỏi cho lượt đó và lưu deadline. Cách này giúp refresh trang không đổi đề.
5. Mỗi câu trả lời được tự động lưu; backend xác minh lựa chọn thuộc danh sách đáp án của câu.
6. Khi học viên nộp hoặc hết giờ, backend tính điểm, ghi kết quả và đánh dấu attempt đã nộp. Hết giờ sẽ tự nộp.
7. Nếu đạt điểm yêu cầu, bài quiz được đánh dấu hoàn thành trong tiến độ.

**Ý nghĩa thiết kế:** cấu hình quiz là mẫu đề; attempt là một lần thi cụ thể. Không nên chỉ lưu số câu trả lời ở frontend vì refresh hoặc sửa request có thể làm mất/tác động sai kết quả.

## 9. Ghi chú, trao đổi và đánh giá

- **Ghi chú video:** mỗi ghi chú thuộc học viên, bài học, nội dung và giây video. Có thể tạo/sửa/xóa, lọc theo chương/thời gian và bấm ghi chú để nhảy tới mốc.
- **Bình luận bài học:** API kiểm tra quyền truy cập bài học; hỗ trợ đăng nội dung, đánh dấu hữu ích và gỡ lượt hữu ích.
- **Đánh giá khóa học:** học viên đánh giá khóa học, trả lời/thảo luận và đánh dấu nội dung hữu ích; admin có công cụ kiểm duyệt.
- Ghi chú và tiến độ là dữ liệu cá nhân theo học viên; người khác không được đọc/sửa ghi chú của họ qua API.

## 10. Lộ trình học và gia sư AI

### Lộ trình

- Admin tạo lộ trình, các stage, thứ tự, thời lượng và có thể gắn một khóa học vào stage.
- Học viên đăng ký lộ trình đã xuất bản.
- Tiến độ stage được tính từ số bài hoàn tất / tổng bài của khóa học được gắn; trạng thái ghi danh khóa học được hiển thị riêng.
- Lộ trình không tự động ghi danh học viên vào các khóa học trong từng stage.

### AI Tutor

1. Frontend gửi câu hỏi kèm `lessonId`.
2. Backend dùng cùng kiểm tra truy cập bài học như các luồng học khác; nếu request có `courseId`, phải trùng khóa của bài.
3. Tài liệu PDF được trích xuất text, chia đoạn và tạo embedding; checksum giúp tránh lập chỉ mục lại nếu nội dung file không đổi.
4. Khi hỏi, backend lấy tối đa 5 đoạn liên quan trong đúng bài học và gửi nội dung bài + các đoạn tìm được đến Gemini.
5. Gemini tạo câu trả lời; lỗi từ provider/quota/mạng được trả thành lỗi API thay vì giả lập câu trả lời thành công.

Đây là kiểu truy xuất tài liệu liên quan rồi sinh câu trả lời (RAG đơn giản), không phải mô hình được huấn luyện lại trên dữ liệu khóa học. Câu trả lời AI vẫn có thể sai; cần nói rõ phạm vi dựa trên nội dung tài liệu và cấu hình provider.

## 11. Quản trị, cài đặt và số liệu

- Admin có thể tạo/sửa/khóa/xóa tài khoản, đổi role, quản lý danh mục và thay đổi trạng thái khóa học.
- Cài đặt hệ thống có thể khóa đăng ký, bật chế độ bảo trì, cho phép tự duyệt khóa học, thiết lập phần trăm chiết khấu sàn và giá khóa học tối thiểu.
- Giá tối thiểu được dùng khi giảng viên tạo/cập nhật khóa học trả phí.
- Tổng doanh thu trong API quản trị được tổng hợp từ amount ghi nhận trên các lượt enrollment/giao dịch đã hoàn tất. Giao diện analytics tính **thu nhập sàn ước tính = tổng doanh thu × tỷ lệ chiết khấu / 100**.
- Vì vậy nên giải thích đây là số liệu tổng hợp theo enrollment hiện có; không nên gọi nó là báo cáo kế toán/đối soát VNPay nếu chưa xây dựng và kiểm chứng luồng đối soát đầy đủ.
- Dashboard giảng viên thể hiện số khóa học, học viên, đánh giá, lượt ghi danh và doanh thu liên quan đến khóa học của giảng viên.
- Các thay đổi nhạy cảm như quản lý tài khoản, thay đổi cấu hình hoặc kiểm duyệt có thể được ghi vào audit log.

## 12. Bản đồ mã nguồn để tra cứu

### Frontend

| Khu vực | Đường dẫn |
|---|---|
| Trang học, player, tiến độ, note và câu hỏi video | `lms-frontend/app/(home)/learning/[courseId]/page.tsx` |
| Quản lý chương/bài học/cấu hình quiz của giảng viên | `lms-frontend/app/teacher/lessons/lesson-manager.tsx` |
| Ngân hàng câu hỏi | `lms-frontend/app/teacher/question_bank/page.tsx` |
| Thành phần thi quiz có attempt, đồng hồ và tự lưu | `lms-frontend/components/chapter-summary-quiz.tsx` |
| Kiểm tra trang quản trị/giảng viên | `lms-frontend/components/role-guard.tsx` |
| Gọi API và đính kèm token | `lms-frontend/lib/api.ts` |
| Lưu/đọc JWT phiên trình duyệt | `lms-frontend/lib/auth-session.ts` |
| Cấu hình analytics quản trị | `lms-frontend/app/admin/analytics/page.tsx` |

### Backend

| Khu vực | Đường dẫn |
|---|---|
| Quy tắc endpoint/role/CORS | `lms-backend-core/src/main/java/lms_backend_core/config/SecurityConfig.java` |
| JWT filter và phát token | `lms-backend-core/src/main/java/lms_backend_core/security/JwtAuthenticationFilter.java`, `JwtTokenProvider.java` |
| Đăng ký/đăng nhập | `lms-backend-core/src/main/java/lms_backend_core/service/AuthService.java` |
| Quản lý khóa học phía giảng viên | `lms-backend-core/src/main/java/lms_backend_core/controller/TeacherController.java` |
| Chương, bài, tệp, ngân hàng câu hỏi, quiz config | `lms-backend-core/src/main/java/lms_backend_core/controller/TeacherContentController.java` |
| Ghi danh, bảo vệ nội dung và tiến độ | `lms-backend-core/src/main/java/lms_backend_core/service/LearningFlowService.java` |
| Bắt đầu/lưu/nộp lượt quiz | `lms-backend-core/src/main/java/lms_backend_core/service/ChapterQuizService.java` |
| Tạo order và xử lý callback VNPay | `lms-backend-core/src/main/java/lms_backend_core/service/VnpayPaymentService.java` |
| Câu hỏi tương tác video | `lms-backend-core/src/main/java/lms_backend_core/service/VideoInteractiveQuestionService.java` |
| Note theo mốc video | `lms-backend-core/src/main/java/lms_backend_core/service/LessonNoteService.java` |
| Lộ trình học | `lms-backend-core/src/main/java/lms_backend_core/service/RoadmapService.java` |
| AI Tutor / lập chỉ mục tài liệu | `lms-backend-core/src/main/java/lms_backend_core/service/GeminiService.java`, `LessonDocumentIndexService.java` |
| Thiết lập và số liệu admin | `lms-backend-core/src/main/java/lms_backend_core/controller/AdminController.java`, `AdminSettingsController.java` |
| Các script SQL bổ sung schema/dữ liệu | `lms-backend-core/src/main/resources/db/` |

## 13. Kịch bản demo khi bảo vệ (khoảng 7–10 phút)

1. **Nêu bài toán và vai trò (30–45 giây):** một nền tảng tập trung cho người dạy tạo nội dung, người học học và admin vận hành.
2. **Đăng nhập/phân quyền (1 phút):** cho thấy STUDENT, TEACHER, ADMIN có trang và quyền khác nhau.
3. **Luồng giảng viên (1–2 phút):** tạo hoặc mở khóa học, thêm chương và bài; giải thích trạng thái xuất bản.
4. **Luồng quiz (1–2 phút):** mở ngân hàng câu hỏi, tạo quiz chọn thủ công (đếm số câu đã chọn) hoặc random; chuyển sang màn hình học và bắt đầu attempt.
5. **Luồng học (1–2 phút):** mở bài video, tua đến câu hỏi tương tác, trả lời; tạo note theo mốc; cho thấy tiến độ được lưu.
6. **Luồng học viên/mua khóa (1 phút):** ghi danh khóa miễn phí hoặc giải thích demo VNPay cần môi trường sandbox và cấu hình hợp lệ.
7. **Admin (1 phút):** đổi trạng thái khóa học, xem số liệu/thiết lập; giải thích vai trò của giá tối thiểu và chiết khấu.
8. **Kết luận (30 giây):** nhấn mạnh kiểm tra quyền ở backend, lưu dữ liệu quan hệ và các hướng mở rộng.

**Mẹo demo:** chuẩn bị sẵn một khóa học đã xuất bản, một tài khoản học viên đã ghi danh, một quiz có đủ câu hỏi, và một bài video có mốc tương tác. Không nên dành thời gian tạo hết dữ liệu ngay trong lúc bảo vệ.

## 14. Trọng tâm hội đồng thường hỏi và gợi ý trả lời

### 1. Vì sao tách frontend và backend?

Frontend tập trung giao diện và trải nghiệm; backend tập trung nghiệp vụ, phân quyền và dữ liệu. Có thể thay giao diện hoặc thêm client khác mà vẫn sử dụng cùng API. Quan trọng hơn, quy tắc bảo mật không phụ thuộc vào JavaScript phía trình duyệt.

### 2. JWT hoạt động như thế nào? Vì sao chọn JWT?

Sau khi xác thực, backend ký token có subject/role/thời hạn. Frontend gửi token trong Bearer header. Backend xác minh chữ ký và dựng SecurityContext cho request; ứng dụng dùng session stateless, không phải lưu session đăng nhập ở server. Token cần có hạn dùng và secret phải được giữ ngoài source.

### 3. Vì sao không cho người dùng chọn role khi đăng ký?

Nếu client tự gửi role `ADMIN` hoặc `TEACHER`, người dùng có thể giả mạo quyền. Vì vậy đăng ký công khai chỉ tạo STUDENT; role đặc quyền chỉ do quy trình admin quản lý.

### 4. Làm sao ngăn học viên truy cập khóa học chưa mua?

Backend kiểm tra course đã xuất bản và quan hệ enrollment trước khi trả nội dung bài học không phải preview. Kiểm tra nằm trong service, nên gọi endpoint trực tiếp cũng phải qua điều kiện đó.

### 5. Làm sao tránh ghi danh trùng?

Có kiểm tra enrollment trước khi tạo và ràng buộc duy nhất trên cặp `student_id`/`course_id` ở database. Với IPN VNPay lặp, order đã `PAID` được nhận diện và enrollment chỉ tạo nếu chưa có.

### 6. Làm sao xác nhận thanh toán thành công?

Không tin nút quay về hoặc thông báo từ trình duyệt. Backend xác minh secure hash, merchant, transaction reference, số tiền và trạng thái từ VNPay; chỉ sau đó mới đổi order sang `PAID` và tạo enrollment. Cần demo qua sandbox đã cấu hình.

### 7. Quiz random khác chọn thủ công ra sao?

Chọn thủ công lưu danh sách ID cụ thể và số câu bằng độ dài danh sách. Random lưu số lượng; khi tạo attempt, backend lấy pool phù hợp, trộn và chốt câu hỏi cho lượt thi. Dữ liệu attempt giúp đề không đổi khi tải lại trang.

### 8. Nếu học viên tải lại trang trong lúc làm quiz?

Frontend hỏi attempt đang mở; backend trả danh sách câu hỏi đã chốt, đáp án lưu và deadline. Giao diện phục hồi lượt thi thay vì tạo đề mới. Deadline được kiểm tra ở backend, không phụ thuộc đồng hồ trình duyệt.

### 9. Điểm quiz được tính ở đâu?

Backend so sánh lựa chọn với đáp án đúng và tính `số câu đúng / tổng số câu × 100`; kết quả đạt hay không đạt dựa trên pass score đã cấu hình. Client không được quyết định đáp án đúng.

### 10. Tiến độ học được lưu ra sao?

Một bản ghi theo cặp học viên–bài học lưu trạng thái và playback time. API xác thực người dùng, bài học có thể truy cập và vị trí không vượt quá thời lượng bài quá mức cho phép.

### 11. AI Tutor có tự biết toàn bộ internet không?

Không. Luồng được thiết kế để dùng nội dung bài học và đoạn PDF liên quan truy xuất từ database, rồi gửi đến Gemini để tạo câu trả lời. Embedding hỗ trợ tìm đoạn liên quan; đây là RAG, không phải huấn luyện mô hình. Vẫn cần cảnh báo rằng AI có thể trả lời sai.

### 12. Các giới hạn/phần cần mở rộng tiếp theo?

Trả lời theo những gì đã kiểm thử được. Ví dụ: cần chạy VNPay sandbox thật để kiểm chứng thanh toán đầu-cuối; cần thêm giám sát/lập lịch migration và backup database; cần test tải, bảo vệ file upload và đánh giá chất lượng AI; cần thêm tích hợp tự động cho các luồng quan trọng. Không khẳng định đã có HA, tải lớn, bảo mật production hoặc đối soát kế toán nếu chưa triển khai.

## 15. Những con số/quy tắc nên nhớ khi trình bày

- Đăng ký công khai: role mặc định là `STUDENT`.
- Một học viên chỉ có một enrollment cho mỗi khóa học.
- Khóa học trả phí đi qua `PaymentOrder`; không ghi danh chỉ vì người dùng mở trang return.
- Quiz attempt lưu câu hỏi, câu trả lời và deadline ở backend.
- Quiz thủ công: số câu thi bằng số câu được chọn.
- Quiz random: số câu do giảng viên cấu hình, đề được chốt theo từng attempt.
- Video inline question khác quiz tổng kết.
- Tiến độ là theo cặp học viên–bài học; giá trị hoàn thành không chỉ là phần trăm do frontend tự đặt.
- Thu nhập sàn trên giao diện là tổng doanh thu enrollment nhân tỷ lệ commission đang cấu hình; giá tối thiểu chỉ ràng buộc giá khóa học.

## 16. Checklist chuẩn bị trước buổi bảo vệ

- [ ] Đăng nhập được một tài khoản cho từng vai trò; không đưa mật khẩu/secret vào slide hoặc tài liệu.
- [ ] Có khóa học đã xuất bản, enrollment mẫu, bài video, tài liệu và câu hỏi quiz.
- [ ] Xác nhận PostgreSQL đang dùng đúng schema; chạy các script migration cần thiết cho database hiện tại.
- [ ] Nếu demo thanh toán/Google/Gemini, kiểm tra sandbox/API key/quota trước; nếu không, mô tả luồng và nêu rõ chưa bật tích hợp.
- [ ] Nắm sơ đồ `Browser → Controller → Service → Repository → Database`.
- [ ] Mở sẵn các file quan trọng trong mục 12 để giải thích mã nguồn.
- [ ] Phân biệt dữ liệu thật đã lưu với dữ liệu demo và các phép tính hiển thị.
- [ ] Chuẩn bị câu trả lời trung thực cho giới hạn, hướng phát triển và các chức năng chưa kiểm thử trên môi trường production.

## 17. Kiểm thử và chuẩn bị kỹ thuật

Backend hiện có các test tập trung vào xác thực, quiz, chữ ký/thanh toán VNPay, lộ trình học, xử lý tài liệu và một số controller. Có thể chạy từ thư mục `lms-backend-core`:

```powershell
.\mvnw.cmd test
```

Frontend hiện không khai báo script test riêng trong `package.json`; có thể chạy TypeScript check từ `lms-frontend`:

```powershell
pnpm exec tsc --noEmit --project tsconfig.json
```

Khi báo cáo kết quả, chỉ ghi những test thực sự đã chạy và pass trên môi trường của mình.

## 18. Các lệnh chạy cơ bản

Chạy backend trong thư mục `lms-backend-core`:

```powershell
.\mvnw.cmd spring-boot:run
```

Chạy frontend trong thư mục `lms-frontend`:

```powershell
pnpm dev
```

Frontend thường mở tại `http://localhost:3000`, backend tại `http://localhost:8080`. PostgreSQL và các cấu hình tích hợp phải sẵn sàng trước khi chạy. Dùng `.env.example` làm danh sách biến cần cấu hình; không chép secret thật vào tài liệu này hoặc commit vào repository.

