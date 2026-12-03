"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Code2,
  ExternalLink,
  FileText,
  HelpCircle,
  Layers,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
  Video,
  X,
  MousePointerClick,
} from "lucide-react";
import { API_BASE_URL, apiRequest } from "@/lib/api";

type Course = { id: number; title: string };
type Attachment = {
  id: number;
  fileName: string;
  fileUrl: string;
  fileType: "PDF" | "CODE" | "ZIP" | "DOCUMENT";
  fileSizeBytes: number | null;
};
type LessonType = "VIDEO" | "ARTICLE" | "CODE_PRACTICE" | "QUIZ" | "DOCUMENT" | "DOCUMENT_AND_CODING";
type UiLessonType = "VIDEO" | "ARTICLE" | "DOCUMENT_AND_CODING" | "QUIZ";

type Lesson = {
  id: number;
  chapterId: number;
  title: string;
  lessonType: LessonType;
  videoUrl: string | null;
  contentText: string | null;
  durationSeconds: number;
  orderIndex: number;
  isFreePreview: boolean;
  attachments: Attachment[];
};
type Chapter = {
  id: number;
  courseId: number;
  title: string;
  orderIndex: number;
  lessons: Lesson[];
};
type Question = {
  id: number;
  questionText: string;
  courseId: number | null;
  questionType: "MULTIPLE_CHOICE" | "ESSAY" | "CODE";
};
type VideoQuestionDraft = { questionId: number | null; minutes: string; seconds: string };

type PendingNewLessonAttachment =
  | { id: string; kind: "file"; file: File; fileName: string; fileType: Attachment["fileType"] }
  | { id: string; kind: "url"; fileName: string; fileUrl: string; fileType: Attachment["fileType"] };

type QuizConfig = {
  title: string;
  timeLimitMinutes: number;
  passScore: number;
  questionCount: number;
  selectionMode: "RANDOM" | "MANUAL";
  questionIds: number[];
};

type LessonForm = {
  title: string;
  lessonType: LessonType;
  videoUrl: string;
  contentText: string;
  durationSeconds: string;
  orderIndex: string;
  isFreePreview: boolean;
};

const emptyLessonForm: LessonForm = {
  title: "",
  lessonType: "VIDEO",
  videoUrl: "",
  contentText: "",
  durationSeconds: "0",
  orderIndex: "1",
  isFreePreview: false,
};

const emptyVideoQuestion: VideoQuestionDraft = { questionId: null, minutes: "0", seconds: "0" };

const emptyQuizConfig: QuizConfig = {
  title: "",
  timeLimitMinutes: 15,
  passScore: 80,
  questionCount: 10,
  selectionMode: "RANDOM",
  questionIds: [],
};

const uiLessonTypeOptions: Array<{ value: UiLessonType; label: string; icon: typeof Video }> = [
  { value: "VIDEO", label: "Video", icon: Video },
  { value: "ARTICLE", label: "Bài đọc và tài liệu", icon: BookOpen },
  { value: "DOCUMENT_AND_CODING", label: "Tài liệu và thực hành", icon: Code2 },
  { value: "QUIZ", label: "Quiz", icon: HelpCircle },
];

const legacyLessonTypeLabels: Record<LessonType, string> = {
  VIDEO: "Video",
  ARTICLE: "Bài đọc và tài liệu",
  DOCUMENT: "Bài đọc và tài liệu",
  CODE_PRACTICE: "Tài liệu và thực hành",
  DOCUMENT_AND_CODING: "Tài liệu và thực hành",
  QUIZ: "Quiz",
};

function normalizeLessonTypeForUi(type: LessonType | string | null | undefined): UiLessonType {
  if (type === "VIDEO") return "VIDEO";
  if (type === "QUIZ") return "QUIZ";
  if (type === "DOCUMENT_AND_CODING" || type === "CODE_PRACTICE") return "DOCUMENT_AND_CODING";
  return "ARTICLE";
}

function lessonIcon(type: LessonType | string | null | undefined) {
  const normalized = normalizeLessonTypeForUi(type);
  if (normalized === "VIDEO") return Video;
  if (normalized === "ARTICLE") return BookOpen;
  if (normalized === "DOCUMENT_AND_CODING") return Code2;
  return HelpCircle;
}

function lessonTypeLabel(type: LessonType | string | null | undefined) {
  const normalized = normalizeLessonTypeForUi(type);
  return uiLessonTypeOptions.find((option) => option.value === normalized)?.label ?? legacyLessonTypeLabels[normalized as LessonType] ?? "Bài học";
}

function formatFileSize(bytes: number | null) {
  if (!bytes) return "";
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildVideoQuestionPayload(drafts: VideoQuestionDraft[]) {
  const seenQuestionIds = new Set<number>();
  return drafts.map((draft) => {
    const minutes = Number(draft.minutes);
    const seconds = Number(draft.seconds);
    if (draft.questionId === null) throw new Error("Hãy chọn câu hỏi cho từng mốc video đã thêm.");
    if (!Number.isInteger(minutes) || minutes < 0 || !Number.isInteger(seconds) || seconds < 0 || seconds > 59) {
      throw new Error("Thời gian video cần có phút hợp lệ và giây từ 0 đến 59.");
    }
    if (seenQuestionIds.has(draft.questionId)) throw new Error("Không thể thêm trùng một câu hỏi vào video.");
    seenQuestionIds.add(draft.questionId);
    return { questionId: draft.questionId, videoTimestamp: minutes * 60 + seconds };
  });
}

export default function LessonManager() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState(""); // Rỗng mặc định (Chưa chọn khóa học)
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null);
  const [expandedChapters, setExpandedChapters] = useState<number[]>([]);
  const [lessonForm, setLessonForm] = useState<LessonForm>(emptyLessonForm);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [videoQuestionsLoading, setVideoQuestionsLoading] = useState(false);
  const [videoQuestionsLoadError, setVideoQuestionsLoadError] = useState(false);
  const [videoQuestionsSaving, setVideoQuestionsSaving] = useState(false);
  
  const [quizConfig, setQuizConfig] = useState<QuizConfig>({
    title: "",
    timeLimitMinutes: 15,
    passScore: 80,
    questionCount: 10,
    selectionMode: "RANDOM",
    questionIds: [],
  });

  const [newChapterTitle, setNewChapterTitle] = useState("");
  const [newLessonTitle, setNewLessonTitle] = useState("");
  const [newLessonType, setNewLessonType] = useState<UiLessonType>("VIDEO");
  const [newLessonChapterId, setNewLessonChapterId] = useState<number | null>(null);
  const [newLessonStep, setNewLessonStep] = useState<1 | 2>(1);
  const [newLessonDetails, setNewLessonDetails] = useState<LessonForm>(emptyLessonForm);
  const [videoQuestionDrafts, setVideoQuestionDrafts] = useState<VideoQuestionDraft[]>([]);
  const [newPendingAttachments, setNewPendingAttachments] = useState<PendingNewLessonAttachment[]>([]);
  const [newAttachmentFile, setNewAttachmentFile] = useState<File | null>(null);
  const [newAttachmentName, setNewAttachmentName] = useState("");
  const [newAttachmentUrl, setNewAttachmentUrl] = useState("");
  const [newAttachmentType, setNewAttachmentType] = useState<Attachment["fileType"]>("DOCUMENT");
  const [newQuizConfig, setNewQuizConfig] = useState<QuizConfig>(emptyQuizConfig);
  const [editingChapterId, setEditingChapterId] = useState<number | null>(null);
  const [editingChapterTitle, setEditingChapterTitle] = useState("");
  const [editingChapterOrder, setEditingChapterOrder] = useState("1");
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [attachmentName, setAttachmentName] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [attachmentType, setAttachmentType] = useState<Attachment["fileType"]>("DOCUMENT");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [contentLoading, setContentLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const selectedLessonIdRef = useRef<number | null>(null);

  const selectedLesson = useMemo(
    () => chapters.flatMap((chapter) => chapter.lessons).find((lesson) => lesson.id === selectedLessonId) ?? null,
    [chapters, selectedLessonId]
  );
  const lessonCount = chapters.reduce((total, chapter) => total + chapter.lessons.length, 0);
  const questionIds = useMemo(() => new Set(quizConfig.questionIds), [quizConfig.questionIds]);
  const newQuizQuestionIds = useMemo(() => new Set(newQuizConfig.questionIds), [newQuizConfig.questionIds]);
  const videoQuestions = useMemo(
    () => questions.filter((question) => question.questionType === "MULTIPLE_CHOICE"),
    [questions],
  );

  const loadCurriculum = useCallback(async (id: string, preferredLessonId?: number) => {
    if (!id) {
      setChapters([]);
      setSelectedLessonId(null);
      selectedLessonIdRef.current = null;
      return;
    }
    setContentLoading(true);
    setError("");
    try {
      const data = await apiRequest<Chapter[]>(`/api/teacher/courses/${id}/content`);
      const ordered = [...data]
        .sort((left, right) => left.orderIndex - right.orderIndex || left.id - right.id)
        .map((chapter) => ({
          ...chapter,
          lessons: [...chapter.lessons].sort(
            (left, right) => left.orderIndex - right.orderIndex || left.id - right.id
          ),
        }));
      setChapters(ordered);
      setExpandedChapters(ordered.map((chapter) => chapter.id));
      const availableIds = ordered.flatMap((chapter) => chapter.lessons.map((lesson) => lesson.id));
      const nextLessonId =
        preferredLessonId != null && availableIds.includes(preferredLessonId) ? preferredLessonId : null;
      selectedLessonIdRef.current = nextLessonId;
      setSelectedLessonId(nextLessonId);
    } catch (cause) {
      setChapters([]);
      setSelectedLessonId(null);
      selectedLessonIdRef.current = null;
      setError(cause instanceof Error ? cause.message : "Không tải được nội dung khóa học.");
    } finally {
      setContentLoading(false);
    }
  }, []);

  // Lấy danh sách khóa học - CHỈ ĐẶT courseId NẾU CÓ TRÊN URL, NẾU KHÔNG THÌ ĐỂ RỖNG
  useEffect(() => {
    let active = true;
    apiRequest<Course[]>("/api/teacher/courses")
      .then((data) => {
        if (!active) return;
        setCourses(data);
        const requestedId = new URLSearchParams(window.location.search).get("courseId");
        const requestedCourse = data.find((course) => String(course.id) === requestedId);
        // Nếu có courseId chỉ định từ URL thì mới tự động chọn, không thì để rỗng ""
        setCourseId(requestedCourse ? String(requestedCourse.id) : "");
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Không tải được danh sách khóa học.");
      })
      .finally(() => {
        if (active) setCoursesLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (courseId) {
      void loadCurriculum(courseId);
    } else {
      setChapters([]);
    }
  }, [courseId, loadCurriculum]);

  useEffect(() => {
    if (!selectedLesson) {
      setLessonForm(emptyLessonForm);
      setQuizConfig({
        title: "",
        timeLimitMinutes: 15,
        passScore: 80,
        questionCount: 10,
        selectionMode: "RANDOM",
        questionIds: [],
      });
      return;
    }
    setLessonForm({
      title: selectedLesson.title ?? "",
      lessonType: normalizeLessonTypeForUi(selectedLesson.lessonType),
      videoUrl: selectedLesson.videoUrl ?? "",
      contentText: selectedLesson.contentText ?? "",
      durationSeconds: String(selectedLesson.durationSeconds ?? 0),
      orderIndex: String(selectedLesson.orderIndex ?? 0),
      isFreePreview: Boolean(selectedLesson.isFreePreview),
    });
  }, [selectedLesson]);

  useEffect(() => {
    let active = true;
    if (!courseId) {
      setQuestions([]);
      setQuestionsLoading(false);
      return;
    }
    setQuestionsLoading(true);
    apiRequest<Question[]>(`/api/teacher/question-bank?courseId=${courseId}`)
      .then((data) => {
        if (active) setQuestions(data);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Không tải được ngân hàng câu hỏi.");
      })
      .finally(() => {
        if (active) setQuestionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [courseId]);

  useEffect(() => {
    let active = true;
    if (!selectedLesson || selectedLesson.lessonType !== "VIDEO") {
      setVideoQuestionsLoading(false);
      setVideoQuestionsLoadError(false);
      setVideoQuestionDrafts([]);
      return;
    }
    setVideoQuestionsLoading(true);
    setVideoQuestionsLoadError(false);
    setVideoQuestionDrafts([]);
    apiRequest<Array<{ questionId: number; videoTimestamp: number }>>(
      `/api/teacher/lessons/${selectedLesson.id}/interactive-questions`
    )
      .then((items) => {
        if (!active) return;
        setVideoQuestionDrafts(
          items.map((item) => ({
            questionId: item.questionId,
            minutes: String(Math.floor(item.videoTimestamp / 60)),
            seconds: String(item.videoTimestamp % 60),
          }))
        );
      })
      .catch((cause: unknown) => {
        if (active) {
          setVideoQuestionsLoadError(true);
          setError(cause instanceof Error ? cause.message : "Không tải được câu hỏi tương tác của video.");
        }
      })
      .finally(() => {
        if (active) setVideoQuestionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedLesson]);

  useEffect(() => {
    let active = true;
    if (!selectedLesson || selectedLesson.lessonType !== "QUIZ") {
      setQuizConfig({
        title: "",
        timeLimitMinutes: 15,
        passScore: 80,
        questionCount: 10,
        selectionMode: "RANDOM",
        questionIds: [],
      });
      return;
    }
    setQuizConfig({
      title: selectedLesson.title,
      timeLimitMinutes: 15,
      passScore: 80,
      questionCount: 10,
      selectionMode: "RANDOM",
      questionIds: [],
    });
    apiRequest<{
      id: number;
      title: string;
      timeLimitMinutes: number;
      passScore: number;
      questionCount: number;
      selectionMode: "RANDOM" | "MANUAL";
      questionIds: number[];
    }>(`/api/teacher/lessons/${selectedLesson.id}/quiz`)
      .then((quiz) => {
        if (active && quiz.id !== null) {
          setQuizConfig({
            title: quiz.title,
            timeLimitMinutes: quiz.timeLimitMinutes,
            passScore: quiz.passScore,
            questionCount: quiz.questionCount,
            selectionMode: quiz.selectionMode,
            questionIds: quiz.questionIds ?? [],
          });
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Không tải được cấu hình quiz.");
      });
    return () => {
      active = false;
    };
  }, [selectedLesson]);

  function selectLesson(lesson: Lesson) {
    selectedLessonIdRef.current = lesson.id;
    setSelectedLessonId(lesson.id);
    setNotice("");
    setError("");
  }

  async function createChapter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!courseId || !newChapterTitle.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const nextOrderIndex = chapters.reduce((maximum, chapter) => Math.max(maximum, chapter.orderIndex), 0) + 1;
      await apiRequest(`/api/teacher/courses/${courseId}/chapters`, {
        method: "POST",
        body: JSON.stringify({ title: newChapterTitle.trim(), orderIndex: nextOrderIndex }),
      });
      setNewChapterTitle("");
      await loadCurriculum(courseId);
      setNotice("Đã thêm chương vào khóa học.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thêm được chương.");
    } finally {
      setBusy(false);
    }
  }

  async function saveChapter(chapter: Chapter) {
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/teacher/chapters/${chapter.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: editingChapterTitle.trim(),
          orderIndex: Number(editingChapterOrder),
        }),
      });
      setEditingChapterId(null);
      await loadCurriculum(courseId);
      setNotice("Đã cập nhật chương.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được chương.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteChapter(chapter: Chapter) {
    if (!window.confirm(`Xóa chương "${chapter.title}" và toàn bộ bài học trong chương?`)) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/teacher/chapters/${chapter.id}`, { method: "DELETE" });
      await loadCurriculum(courseId);
      setNotice("Đã xóa chương.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không xóa được chương.");
    } finally {
      setBusy(false);
    }
  }

  function continueLessonCreation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newLessonChapterId) return;
    const title = newLessonTitle.trim();
    if (!title) return;
    setNewLessonDetails({
      ...emptyLessonForm,
      title,
      lessonType: newLessonType,
      orderIndex: String(
        (chapters.find((chapter) => chapter.id === newLessonChapterId)?.lessons ?? []).reduce(
          (maximum, lesson) => Math.max(maximum, lesson.orderIndex),
          0
        ) + 1
      ),
    });
    setNewQuizConfig({
      ...emptyQuizConfig,
      title,
    });
    setVideoQuestionDrafts([]);
    setNewPendingAttachments([]);
    setNewAttachmentFile(null);
    setNewAttachmentName("");
    setNewAttachmentUrl("");
    setNewAttachmentType("DOCUMENT");
    setError("");
    setNewLessonStep(2);
  }

  async function createLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newLessonChapterId || !newLessonTitle.trim()) return;

    const trimmedTitle = newLessonTitle.trim();
    if (newLessonType === "QUIZ") {
      const availableQuestionCount =
        newQuizConfig.selectionMode === "MANUAL" ? newQuizConfig.questionIds.length : questions.length;
      const desiredQuestionCount =
        newQuizConfig.selectionMode === "MANUAL"
          ? newQuizConfig.questionIds.length
          : Number(newQuizConfig.questionCount);
      if (availableQuestionCount < 1) {
        setError(
          newQuizConfig.selectionMode === "MANUAL"
            ? "Vui lòng chọn ít nhất 1 câu hỏi trong chế độ chọn thủ công trước khi tạo bài quiz."
            : "Ngân hàng câu hỏi của khóa học chưa có câu hỏi. Vui lòng tạo câu hỏi trước khi tạo bài quiz."
        );
        return;
      }
      if (!Number.isInteger(desiredQuestionCount) || desiredQuestionCount < 1) {
        setError(
          "Số câu hỏi rút ngẫu nhiên phải là một số nguyên lớn hơn 0.",
        );
        return;
      }
      if (newQuizConfig.selectionMode === "RANDOM" && desiredQuestionCount > questions.length) {
        setError(`Ngân hàng câu hỏi hiện chỉ có ${questions.length} câu.`);
        return;
      }
    }

    setBusy(true);
    setError("");
    setNotice("");
    let createdLessonId: number | null = null;
    try {
      const created = await apiRequest<{ id: number }>(`/api/teacher/chapters/${newLessonChapterId}/lessons`, {
        method: "POST",
        body: JSON.stringify({
          title: trimmedTitle,
          lessonType: newLessonType,
          videoUrl: newLessonType === "VIDEO" ? newLessonDetails.videoUrl.trim() || null : null,
          contentText: newLessonType === "QUIZ" ? null : newLessonDetails.contentText.trim() || null,
          durationSeconds: newLessonType === "VIDEO" ? Number(newLessonDetails.durationSeconds) || 0 : 0,
          orderIndex: Number(newLessonDetails.orderIndex),
          isFreePreview: newLessonDetails.isFreePreview,
          interactiveQuestions: newLessonType === "VIDEO" ? buildVideoQuestionPayload(videoQuestionDrafts) : null,
        }),
      });

      if (!created?.id) {
        throw new Error("Không nhận được mã bài học sau khi tạo.");
      }
      createdLessonId = created.id;

      let attachmentFailures: string[] = [];
      let quizConfigSaved = false;
      let quizConfigError = "";
      if (newLessonType === "QUIZ") {
        const questionCount =
          newQuizConfig.selectionMode === "MANUAL"
            ? newQuizConfig.questionIds.length
            : Number(newQuizConfig.questionCount);
        try {
          await apiRequest(`/api/teacher/lessons/${created.id}/quiz`, {
            method: "PUT",
            body: JSON.stringify({
              title: newQuizConfig.title.trim() || trimmedTitle,
              timeLimitMinutes: Math.min(120, Math.max(1, Number(newQuizConfig.timeLimitMinutes) || 15)),
              passScore: Math.min(100, Math.max(1, Number(newQuizConfig.passScore) || 80)),
              questionCount,
              selectionMode: newQuizConfig.selectionMode,
              questionIds: newQuizConfig.selectionMode === "MANUAL" ? newQuizConfig.questionIds : [],
            }),
          });
          quizConfigSaved = true;
        } catch (cause) {
          quizConfigError = cause instanceof Error ? cause.message : "Không lưu được cấu hình quiz.";
        }
      } else if (newPendingAttachments.length > 0) {
        attachmentFailures = await uploadPendingAttachments(created.id);
      }

      const hadPendingAttachments = newLessonType !== "QUIZ" && newPendingAttachments.length > 0;

      setNewLessonTitle("");
      setNewLessonChapterId(null);
      setNewLessonStep(1);
      setNewLessonDetails(emptyLessonForm);
      setNewQuizConfig(emptyQuizConfig);
      setVideoQuestionDrafts([]);
      setNewPendingAttachments([]);
      setNewAttachmentFile(null);
      setNewAttachmentName("");
      setNewAttachmentUrl("");
      setNewAttachmentType("DOCUMENT");
      await loadCurriculum(courseId, quizConfigError ? created.id : undefined);

      if (newLessonType === "QUIZ" && quizConfigError) {
        setNotice("Đã tạo bài học quiz nhưng chưa lưu được cấu hình. Bài học đã mở để bạn kiểm tra và lưu lại.");
        setError(quizConfigError);
      } else if (attachmentFailures.length > 0) {
        setNotice("Đã thêm bài học, nhưng một số tài liệu đính kèm chưa được tải lên.");
        setError(`Không tải/thêm được ${attachmentFailures.length} tài liệu: ${attachmentFailures.slice(0, 2).join(" | ")}${attachmentFailures.length > 2 ? "..." : ""}`);
      } else if (quizConfigSaved) {
        setNotice("Đã thêm bài học và lưu cấu hình quiz.");
      } else {
        setNotice(hadPendingAttachments ? "Đã thêm bài học và tài liệu đính kèm." : "Đã thêm bài học vào chương.");
      }
    } catch (cause) {
      if (createdLessonId != null) {
        await loadCurriculum(courseId);
        setNewLessonTitle("");
        setNewLessonChapterId(null);
        setNewLessonStep(1);
        setNewLessonDetails(emptyLessonForm);
        setNewQuizConfig(emptyQuizConfig);
        setVideoQuestionDrafts([]);
        setNewPendingAttachments([]);
        setNewAttachmentFile(null);
        setNewAttachmentName("");
        setNewAttachmentUrl("");
        setNewAttachmentType("DOCUMENT");
        setNotice("Đã tạo bài học, nhưng có lỗi khi hoàn tất cấu hình.");
      }
      setError(cause instanceof Error ? cause.message : "Không thêm được bài học.");
    } finally {
      setBusy(false);
    }
  }

  async function saveLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedLesson) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/teacher/lessons/${selectedLesson.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: lessonForm.title.trim(),
          lessonType: lessonForm.lessonType,
          videoUrl: lessonForm.videoUrl.trim() || null,
          contentText: lessonForm.contentText.trim() || null,
          durationSeconds: Number(lessonForm.durationSeconds),
          orderIndex: Number(lessonForm.orderIndex),
          isFreePreview: lessonForm.isFreePreview,
          interactiveQuestions:
            lessonForm.lessonType === "VIDEO" ? buildVideoQuestionPayload(videoQuestionDrafts) : null,
        }),
      });
      selectedLessonIdRef.current = null;
      setSelectedLessonId(null);
      await loadCurriculum(courseId);
      setNotice("Đã lưu thông tin bài học.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được bài học.");
    } finally {
      setBusy(false);
    }
  }

  async function saveVideoQuestionMarkers() {
    if (!selectedLesson || lessonForm.lessonType !== "VIDEO") return;
    setError("");
    setNotice("");
    let payload: ReturnType<typeof buildVideoQuestionPayload>;
    try {
      payload = buildVideoQuestionPayload(videoQuestionDrafts);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Thông tin mốc câu hỏi không hợp lệ.");
      return;
    }

    setVideoQuestionsSaving(true);
    try {
      await apiRequest(`/api/teacher/lessons/${selectedLesson.id}/interactive-questions`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setNotice("Đã lưu các câu hỏi và mốc thời gian video.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được câu hỏi giữa video.");
    } finally {
      setVideoQuestionsSaving(false);
    }
  }

  async function deleteLesson(lesson: Lesson) {
    if (!window.confirm(`Xóa bài học "${lesson.title}"?`)) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/teacher/lessons/${lesson.id}`, { method: "DELETE" });
      selectedLessonIdRef.current = null;
      await loadCurriculum(courseId);
      setNotice("Đã xóa bài học.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không xóa được bài học.");
    } finally {
      setBusy(false);
    }
  }

  async function saveQuiz(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedLesson) return;
    const questionCount =
      quizConfig.selectionMode === "MANUAL"
        ? quizConfig.questionIds.length
        : Number(quizConfig.questionCount);
    if (!Number.isInteger(questionCount) || questionCount < 1) {
      setError(
        quizConfig.selectionMode === "MANUAL"
          ? "Chọn ít nhất một câu hỏi cho bài quiz."
          : "Số câu hỏi rút ngẫu nhiên phải ít nhất là 1.",
      );
      return;
    }
    if (quizConfig.selectionMode === "RANDOM" && questionCount > questions.length) {
      setError(`Ngân hàng câu hỏi hiện chỉ có ${questions.length} câu.`);
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/teacher/lessons/${selectedLesson.id}/quiz`, {
        method: "PUT",
        body: JSON.stringify({
          title: quizConfig.title.trim() || selectedLesson.title,
          timeLimitMinutes: quizConfig.timeLimitMinutes,
          passScore: quizConfig.passScore,
          questionCount,
          selectionMode: quizConfig.selectionMode,
          questionIds: quizConfig.selectionMode === "MANUAL" ? quizConfig.questionIds : [],
        }),
      });
      setNotice("Đã lưu cấu hình quiz.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được quiz.");
    } finally {
      setBusy(false);
    }
  }

  function addPendingAttachmentFile() {
    if (!newAttachmentFile) return;
    const file = newAttachmentFile;
    setNewPendingAttachments((current) => [
      ...current,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        kind: "file",
        file,
        fileName: file.name,
        fileType: newAttachmentType,
      },
    ]);
    setNewAttachmentFile(null);
  }

  function addPendingAttachmentUrl() {
    const fileName = newAttachmentName.trim();
    const fileUrl = newAttachmentUrl.trim();
    if (!fileName || !fileUrl) {
      setError("Vui lòng nhập tên tài liệu và đường dẫn URL.");
      return;
    }
    setError("");
    setNewPendingAttachments((current) => [
      ...current,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        kind: "url",
        fileName,
        fileUrl,
        fileType: newAttachmentType,
      },
    ]);
    setNewAttachmentName("");
    setNewAttachmentUrl("");
  }

  function removePendingAttachment(id: string) {
    setNewPendingAttachments((current) => current.filter((item) => item.id !== id));
  }

  async function uploadPendingAttachments(lessonId: number) {
    const failures: string[] = [];
    for (const item of newPendingAttachments) {
      try {
        if (item.kind === "file") {
          const body = new FormData();
          body.set("file", item.file);
          body.set("fileType", item.fileType);
          await apiRequest(`/api/teacher/lessons/${lessonId}/attachments/upload`, {
            method: "POST",
            body,
          });
        } else {
          await apiRequest(`/api/teacher/lessons/${lessonId}/attachments`, {
            method: "POST",
            body: JSON.stringify({
              fileName: item.fileName,
              fileUrl: item.fileUrl,
              fileType: item.fileType,
            }),
          });
        }
      } catch (cause) {
        failures.push(
          `${item.fileName}: ${cause instanceof Error ? cause.message : "Không tải/thêm được tài liệu."}`
        );
      }
    }
    return failures;
  }

  async function addAttachment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedLesson) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (attachmentFile) {
        const body = new FormData();
        body.set("file", attachmentFile);
        body.set("fileType", attachmentType);
        await apiRequest(`/api/teacher/lessons/${selectedLesson.id}/attachments/upload`, {
          method: "POST",
          body,
        });
        setAttachmentFile(null);
      } else {
        await apiRequest(`/api/teacher/lessons/${selectedLesson.id}/attachments`, {
          method: "POST",
          body: JSON.stringify({
            fileName: attachmentName.trim(),
            fileUrl: attachmentUrl.trim(),
            fileType: attachmentType,
          }),
        });
        setAttachmentName("");
        setAttachmentUrl("");
      }
      await loadCurriculum(courseId, selectedLesson.id);
      setNotice("Đã thêm tài liệu.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thêm được tài liệu.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteAttachment(attachment: Attachment) {
    if (!selectedLesson || !window.confirm(`Xóa tài liệu "${attachment.fileName}"?`)) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/teacher/lessons/${selectedLesson.id}/attachments/${attachment.id}`, {
        method: "DELETE",
      });
      await loadCurriculum(courseId, selectedLesson.id);
      setNotice("Đã xóa tài liệu.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không xóa được tài liệu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-[calc(100vh-70px)] bg-[#f6f9fd] p-4 text-slate-800 sm:p-6 lg:p-7">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div>
            <h1 className="text-2xl font-bold text-[#17305f]">Chương trình học</h1>
            <p className="mt-1 text-sm text-slate-500">
              Chọn khóa học cần quản lý, sau đó thêm/sửa chương, bài học và tài liệu.
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <select
              aria-label="Chọn khóa học"
              value={courseId}
              disabled={coursesLoading || courses.length === 0}
              onChange={(event) => {
                setCourseId(event.target.value);
                selectedLessonIdRef.current = null;
                setSelectedLessonId(null);
                setError("");
                setNotice("");
              }}
              className="h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:w-72 sm:flex-none cursor-pointer shadow-2xs"
            >
              <option value="">-- Chọn khóa học cần sửa --</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </select>
            <Link
              href="/teacher/courses"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              <BookOpen size={16} /> Quản lý Khóa học
            </Link>
          </div>
        </header>

        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {notice}
          </p>
        )}

        {/* 1. MÀN HÌNH CHỜ CHỌN KHÓA HỌC KHI MỚI VÀO TRANG (EMPTY STATE) */}
        {!courseId && !coursesLoading && (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-2xs">
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
              <MousePointerClick size={28} />
            </div>
            <h2 className="mt-4 text-lg font-bold text-[#17305f]">Vui lòng chọn khóa học</h2>
            <p className="mx-auto mt-2 text-sm leading-relaxed text-slate-500 max-w-none sm:whitespace-nowrap">
              Hãy chọn khóa học ở góc trên bên phải để tải danh sách chương và bài học.
            </p>
          </section>
        )}

        {/* 2. HIỂN THỊ NẾU CHƯA CÓ KHÓA HỌC NÀO TRONG TÀI KHOẢN GIẢNG VIÊN */}
        {courses.length === 0 && !coursesLoading ? (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <BookOpen className="mx-auto size-10 text-slate-300" />
            <h2 className="mt-3 text-base font-bold text-[#17305f]">Chưa có khóa học nào</h2>
            <p className="mt-1 text-sm text-slate-500">Tạo khóa học trước để có thể xây dựng chương trình học.</p>
            <Link
              href="/teacher/courses"
              className="mt-4 inline-flex rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Tạo khóa học ngay
            </Link>
          </section>
        ) : null}

        {/* 3. MÀN HÌNH QUẢN LÝ NỘI DUNG KHI ĐÃ CHỌN KHÓA HỌC */}
        {courseId && (
          <div className="w-full">
            <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-[#17305f]">
                    <Layers size={18} /> Nội dung khóa học: <span className="text-blue-600">{courses.find((c) => String(c.id) === courseId)?.title}</span>
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {chapters.length} chương · {lessonCount} bài học
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!courseId || busy}
                  onClick={() => {
                    setError("");
                    setNotice("");
                    document.getElementById("new-chapter-title")?.focus();
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  <Plus size={15} /> Thêm chương
                </button>
              </div>
              <form onSubmit={createChapter} className="flex gap-2 border-b border-slate-100 bg-slate-50/70 p-4">
                <input
                  id="new-chapter-title"
                  required
                  maxLength={255}
                  value={newChapterTitle}
                  onChange={(event) => setNewChapterTitle(event.target.value)}
                  placeholder="Tên chương mới"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-sm outline-none focus:border-blue-400"
                />
                <button
                  disabled={busy || !courseId}
                  className="h-10 rounded-xl bg-slate-800 px-4 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  {busy ? <LoaderCircle size={16} className="animate-spin" /> : "Tạo"}
                </button>
              </form>

              {contentLoading ? (
                <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
                  <LoaderCircle size={18} className="animate-spin" /> Đang tải nội dung khóa học...
                </div>
              ) : chapters.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">
                  Khóa học này chưa có chương. Thêm chương ở phía trên.
                </p>
              ) : (
                <div className="space-y-3 p-4">
                  {chapters.map((chapter) => {
                    const expanded = expandedChapters.includes(chapter.id);
                    const editing = editingChapterId === chapter.id;
                    return (
                      <article key={chapter.id} className="overflow-hidden rounded-xl border border-slate-200">
                        <div className="flex items-center gap-2 bg-slate-50 px-4 py-3">
                          <button
                            type="button"
                            aria-label={expanded ? "Thu gọn chương" : "Mở chương"}
                            onClick={() =>
                              setExpandedChapters((current) =>
                                expanded ? current.filter((id) => id !== chapter.id) : [...current, chapter.id]
                              )
                            }
                            className="text-slate-500 cursor-pointer"
                          >
                            {expanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                          </button>
                          {editing ? (
                            <div className="grid min-w-0 flex-1 grid-cols-[1fr_60px_auto_auto] gap-2">
                              <input
                                value={editingChapterTitle}
                                onChange={(event) => setEditingChapterTitle(event.target.value)}
                                className="min-w-0 rounded-lg border px-3 py-1.5 text-sm"
                                aria-label="Tên chương"
                              />
                              <input
                                type="number"
                                min="0"
                                value={editingChapterOrder}
                                onChange={(event) => setEditingChapterOrder(event.target.value)}
                                className="w-full rounded-lg border px-2 py-1.5 text-sm"
                                aria-label="Thứ tự chương"
                              />
                              <button
                                type="button"
                                onClick={() => void saveChapter(chapter)}
                                disabled={busy}
                                className="rounded-lg bg-blue-600 px-2.5 text-white cursor-pointer"
                              >
                                <Save size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingChapterId(null)}
                                className="rounded-lg border px-2.5 text-slate-500 cursor-pointer"
                              >
                                <X size={15} />
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedChapters((current) =>
                                    expanded ? current.filter((id) => id !== chapter.id) : [...current, chapter.id]
                                  )
                                }
                                className="min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <span className="block truncate text-sm font-bold text-slate-800">
                                  {chapter.orderIndex}. {chapter.title}
                                </span>
                                <span className="text-xs text-slate-500">{chapter.lessons.length} bài học</span>
                              </button>
                              <button
                                type="button"
                                title="Sửa chương và thứ tự"
                                onClick={() => {
                                  setEditingChapterId(chapter.id);
                                  setEditingChapterTitle(chapter.title);
                                  setEditingChapterOrder(String(chapter.orderIndex));
                                }}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-blue-600 cursor-pointer"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                type="button"
                                title="Xóa chương"
                                onClick={() => void deleteChapter(chapter)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 size={15} />
                              </button>
                            </>
                          )}
                        </div>
                        {expanded && (
                          <div className="divide-y divide-slate-100">
                            {chapter.lessons.map((lesson) => {
                              const Icon = lessonIcon(lesson.lessonType);
                              return (
                                <div
                                  key={lesson.id}
                                  className="flex items-center gap-3 px-4 py-2.5 bg-white hover:bg-slate-50 transition cursor-pointer"
                                >
                                  <button
                                    type="button"
                                    onClick={() => selectLesson(lesson)}
                                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                                  >
                                    <Icon size={16} className="shrink-0 text-slate-400" />
                                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700">
                                      {lesson.orderIndex}. {lesson.title}
                                    </span>
                                    {lesson.isFreePreview && (
                                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                        Học thử
                                      </span>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    title="Sửa bài học"
                                    aria-label={`Sửa bài học ${lesson.title}`}
                                    onClick={() => selectLesson(lesson)}
                                    className="rounded p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-600 cursor-pointer"
                                  >
                                    <Pencil size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    title="Xóa bài học"
                                    onClick={() => void deleteLesson(lesson)}
                                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </div>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => {
                                setNewLessonChapterId(chapter.id);
                                setNewLessonTitle("");
                                setNewLessonType("VIDEO");
                                setNewLessonDetails(emptyLessonForm);
                                setNewQuizConfig(emptyQuizConfig);
                                setNewLessonStep(1);
                                setVideoQuestionDrafts([]);
                                setNewPendingAttachments([]);
                                setNewAttachmentFile(null);
                                setNewAttachmentName("");
                                setNewAttachmentUrl("");
                                setNewAttachmentType("DOCUMENT");
                                setError("");
                                setNotice("");
                              }}
                              className="flex w-full items-center gap-2 px-4 py-3 text-xs font-semibold text-blue-600 hover:bg-blue-50 cursor-pointer"
                            >
                              <Plus size={15} /> Thêm bài học vào chương
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* MODAL POP-UP CHỈNH SỬA BÀI HỌC KHI ĐƯỢC CHỌN */}
        {selectedLesson && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setSelectedLessonId(null);
            }}
          >
            <div className="max-h-[90vh] w-full max-w-4xl space-y-5 overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">
                    {chapters.find((chapter) => chapter.id === selectedLesson.chapterId)?.title} ·{" "}
                    {lessonTypeLabel(selectedLesson.lessonType)}
                  </p>
                  <h2 className="mt-1 truncate text-lg font-bold text-[#17305f]">{selectedLesson.title}</h2>
                </div>
                <div className="flex items-center gap-2">
                  {(selectedLesson.lessonType === "QUIZ" || selectedLesson.lessonType === "VIDEO") && (
                    <Link
                      href="/teacher/question_bank"
                      className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Ngân hàng câu hỏi <ExternalLink size={14} />
                    </Link>
                  )}
                  <button
                    type="button"
                    title="Đóng phần chỉnh sửa"
                    onClick={() => {
                      selectedLessonIdRef.current = null;
                      setSelectedLessonId(null);
                    }}
                    className="rounded-lg border p-2 text-slate-500 hover:bg-slate-50 cursor-pointer"
                  >
                    <X size={17} />
                  </button>
                </div>
              </div>

              <form onSubmit={saveLesson} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_90px]">
                  <label className="text-xs font-semibold text-slate-700">
                    Tên bài học
                    <input
                      required
                      maxLength={255}
                      value={lessonForm.title}
                      onChange={(event) => setLessonForm({ ...lessonForm, title: event.target.value })}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-400"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Loại bài
                    <select
                      value={normalizeLessonTypeForUi(lessonForm.lessonType)}
                      onChange={(event) =>
                        setLessonForm({ ...lessonForm, lessonType: event.target.value as LessonType })
                      }
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal cursor-pointer"
                    >
                      {uiLessonTypeOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Thứ tự
                    <input
                      required
                      type="number"
                      min="0"
                      value={lessonForm.orderIndex}
                      onChange={(event) => setLessonForm({ ...lessonForm, orderIndex: event.target.value })}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal"
                    />
                  </label>
                </div>

                {lessonForm.lessonType === "VIDEO" && (
                  <>
                    <label className="block text-xs font-semibold text-slate-700">
                      Đường dẫn video
                      <input
                        type="url"
                        value={lessonForm.videoUrl}
                        onChange={(event) => setLessonForm({ ...lessonForm, videoUrl: event.target.value })}
                        placeholder="https://..."
                        className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3.5 text-sm font-normal outline-none focus:border-blue-400"
                      />
                    </label>
                    {lessonForm.videoUrl && (
                      <video src={lessonForm.videoUrl} controls className="max-h-64 w-full rounded-xl bg-slate-950" />
                    )}
                  </>
                )}

                <label className="block text-xs font-semibold text-slate-700">
                  Nội dung bài học
                  <textarea
                    rows={6}
                    value={lessonForm.contentText}
                    onChange={(event) => setLessonForm({ ...lessonForm, contentText: event.target.value })}
                    placeholder="Nhập hướng dẫn, ghi chú hoặc nội dung bài đọc..."
                    className="mt-1.5 w-full rounded-lg border border-slate-200 p-3.5 text-sm font-normal leading-6 outline-none focus:border-blue-400"
                  />
                </label>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <div className="flex items-center gap-5">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lessonForm.isFreePreview}
                        onChange={(event) =>
                          setLessonForm({ ...lessonForm, isFreePreview: event.target.checked })
                        }
                      />{" "}
                      Cho phép học thử
                    </label>
                    {lessonForm.lessonType === "VIDEO" && (
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                        Thời lượng (giây)
                        <input
                          type="number"
                          min="0"
                          value={lessonForm.durationSeconds}
                          onChange={(event) => setLessonForm({ ...lessonForm, durationSeconds: event.target.value })}
                          className="h-9 w-24 rounded-lg border px-2.5 text-sm font-normal"
                        />
                      </label>
                    )}
                  </div>
                  <button
                    disabled={busy || videoQuestionsSaving || videoQuestionsLoading || videoQuestionsLoadError}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    <Save size={16} /> {videoQuestionsLoading ? "Đang tải câu hỏi..." : "Lưu bài học"}
                  </button>
                </div>
              </form>

              {lessonForm.lessonType === "VIDEO" && (
                <section className="mt-6 space-y-4 border-t border-slate-100 pt-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">Câu hỏi xuất hiện trong video</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        Chọn câu trắc nghiệm và thời điểm video tạm dừng. Lưu mốc riêng, không cần lưu lại thông tin bài học.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={videoQuestionsSaving || videoQuestionsLoading || videoQuestionsLoadError}
                        onClick={() => setVideoQuestionDrafts((current) => [...current, { ...emptyVideoQuestion }])}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
                      >
                        <Plus size={15} /> Thêm mốc câu hỏi
                      </button>
                      <button
                        type="button"
                        disabled={busy || videoQuestionsSaving || videoQuestionsLoading || videoQuestionsLoadError || questionsLoading}
                        onClick={() => void saveVideoQuestionMarkers()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                      >
                        <Save size={14} /> {videoQuestionsSaving ? "Đang lưu mốc..." : "Lưu mốc câu hỏi"}
                      </button>
                    </div>
                  </div>
                  {videoQuestionDrafts.map((draft, index) => {
                    const usedQuestionIds = new Set(
                      videoQuestionDrafts
                        .filter((_, draftIndex) => draftIndex !== index)
                        .map((item) => item.questionId)
                        .filter((id): id is number => id !== null)
                    );
                    return (
                      <div
                        key={`${selectedLesson.id}-video-question-${index}`}
                        className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-[minmax(0,1fr)_90px_90px_auto]"
                      >
                        <select
                          aria-label={`Câu hỏi tại mốc ${index + 1}`}
                          value={draft.questionId ?? ""}
                          onChange={(event) =>
                            setVideoQuestionDrafts((current) =>
                              current.map((item, itemIndex) =>
                                itemIndex === index
                                  ? { ...item, questionId: event.target.value ? Number(event.target.value) : null }
                                  : item
                              )
                            )
                          }
                          className="h-10 min-w-0 rounded-lg border bg-white px-3 text-xs cursor-pointer"
                        >
                          <option value="">Chọn câu hỏi</option>
                          {videoQuestions
                            .filter((question) => !usedQuestionIds.has(question.id))
                            .map((question) => (
                              <option key={question.id} value={question.id}>
                                {question.questionText}
                              </option>
                            ))}
                        </select>
                        <label className="text-xs font-medium text-slate-600">
                          Phút
                          <input
                            aria-label={`Phút tại mốc ${index + 1}`}
                            type="number"
                            min="0"
                            value={draft.minutes}
                            onChange={(event) =>
                              setVideoQuestionDrafts((current) =>
                                current.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, minutes: event.target.value } : item
                                )
                              )
                            }
                            className="mt-1 h-9 w-full rounded-lg border px-2.5 text-xs text-slate-800"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-600">
                          Giây
                          <input
                            aria-label={`Giây tại mốc ${index + 1}`}
                            type="number"
                            min="0"
                            max="59"
                            value={draft.seconds}
                            onChange={(event) =>
                              setVideoQuestionDrafts((current) =>
                                current.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, seconds: event.target.value } : item
                                )
                              )
                            }
                            className="mt-1 h-9 w-full rounded-lg border px-2.5 text-xs text-slate-800"
                          />
                        </label>
                        <button
                          type="button"
                          title="Bỏ mốc câu hỏi"
                          onClick={() =>
                            setVideoQuestionDrafts((current) =>
                              current.filter((_, itemIndex) => itemIndex !== index)
                            )
                          }
                          className="self-end rounded-lg p-2.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    );
                  })}
                  {videoQuestionsLoading && (
                    <p role="status" className="rounded-lg bg-slate-50 p-3.5 text-xs text-slate-500">
                      Đang tải câu hỏi video đã lưu...
                    </p>
                  )}
                  {videoQuestionsLoadError && (
                    <p role="alert" className="rounded-lg bg-red-50 p-3.5 text-xs text-red-700">
                      Không lưu bài học khi chưa tải được câu hỏi hiện có, để tránh ghi đè dữ liệu. Hãy tải lại trang và thử lại.
                    </p>
                  )}
                  {questionsLoading && (
                    <p role="status" className="rounded-lg bg-slate-50 p-3.5 text-xs text-slate-500">
                      Đang tải ngân hàng câu hỏi...
                    </p>
                  )}
                  {!questionsLoading && videoQuestions.length === 0 && (
                    <p className="rounded-lg bg-amber-50 p-3.5 text-xs text-amber-800">
                      Chưa có câu hỏi trắc nghiệm trong ngân hàng. Tạo câu hỏi trắc nghiệm trước tại{" "}
                      <Link href="/teacher/question_bank" className="font-semibold underline">
                        Ngân hàng câu hỏi
                      </Link>
                      , rồi quay lại thêm mốc video.
                    </p>
                  )}
                  {videoQuestionDrafts.length === 0 && (
                    <p className="rounded-lg bg-slate-50 p-3.5 text-xs text-slate-500">
                      Chưa có mốc câu hỏi. Bấm “Thêm mốc câu hỏi”, chọn câu trắc nghiệm và thời điểm, rồi bấm “Lưu mốc câu hỏi”.
                    </p>
                  )}
                </section>
              )}

              {/* KHỐI CẤU HÌNH QUIZ */}
              {lessonForm.lessonType === "QUIZ" && (
                <form onSubmit={saveQuiz} className="mt-6 space-y-4 border-t border-slate-100 pt-5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800">Cấu hình bài Quiz tổng kết</h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Các thông số này sẽ được áp dụng cố định cho học viên khi bắt đầu bài tổng kết.
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {quizConfig.selectionMode === "MANUAL"
                        ? `Đã chọn ${quizConfig.questionIds.length} câu hỏi; số câu thi sẽ tự động bằng số câu đã chọn.`
                        : `Ngân hàng câu hỏi hiện có ${questions.length} câu.`}
                    </p>
                  </div>

                  <label className="block text-xs font-semibold text-slate-700">
                    Tên bài quiz
                    <input
                      required
                      value={quizConfig.title}
                      onChange={(event) => setQuizConfig({ ...quizConfig, title: event.target.value })}
                      className="mt-1.5 h-10 w-full rounded-lg border px-3 text-sm font-normal outline-none focus:border-blue-400"
                    />
                  </label>

                  <div className={`grid grid-cols-1 gap-4 ${quizConfig.selectionMode === "RANDOM" ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                    <label className="text-xs font-semibold text-slate-700">
                      Thời gian làm bài (phút)
                      <input
                        type="number"
                        min="1"
                        value={quizConfig.timeLimitMinutes}
                        onChange={(event) =>
                          setQuizConfig({ ...quizConfig, timeLimitMinutes: Number(event.target.value) })
                        }
                        className="mt-1.5 h-10 w-full rounded-lg border px-3 text-sm font-normal"
                      />
                    </label>

                    <label className="text-xs font-semibold text-slate-700">
                      Điểm đạt (%)
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={quizConfig.passScore}
                        onChange={(event) =>
                          setQuizConfig({ ...quizConfig, passScore: Number(event.target.value) })
                        }
                        className="mt-1.5 h-10 w-full rounded-lg border px-3 text-sm font-normal"
                      />
                    </label>

                    {quizConfig.selectionMode === "RANDOM" ? (
                      <label className="text-xs font-semibold text-slate-700">
                        Số câu hỏi rút ngẫu nhiên
                        <input
                          type="number"
                          min="1"
                          max={Math.max(questions.length, 1)}
                          value={quizConfig.questionCount}
                          onChange={(event) =>
                            setQuizConfig({ ...quizConfig, questionCount: Number(event.target.value) })
                          }
                          className="mt-1.5 h-10 w-full rounded-lg border px-3 text-sm font-normal"
                        />
                      </label>
                    ) : (
                      <div className="flex items-center rounded-lg border border-blue-100 bg-blue-50 px-3 text-xs text-blue-800">
                        Số câu trong bài kiểm tra: <strong className="ml-1">{quizConfig.questionIds.length}</strong>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-700">Hình thức lấy câu hỏi</p>
                    <div className="flex flex-wrap gap-4">
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="radio"
                          name="selectionMode"
                          checked={quizConfig.selectionMode === "RANDOM"}
                          onChange={() => setQuizConfig({ ...quizConfig, selectionMode: "RANDOM" })}
                        />
                        Rút ngẫu nhiên từ ngân hàng câu hỏi của khóa học
                      </label>
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="radio"
                          name="selectionMode"
                          checked={quizConfig.selectionMode === "MANUAL"}
                          onChange={() => setQuizConfig({ ...quizConfig, selectionMode: "MANUAL" })}
                        />
                        Chọn thủ công từng câu hỏi
                      </label>
                    </div>
                  </div>

                  {quizConfig.selectionMode === "MANUAL" && (
                    <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2.5">
                      {questions.map((question) => (
                        <label
                          key={question.id}
                          className="flex cursor-pointer items-start gap-2.5 rounded-lg p-2.5 text-xs hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            checked={questionIds.has(question.id)}
                            onChange={(event) =>
                              setQuizConfig((current) => ({
                                ...current,
                                questionIds: event.target.checked
                                  ? [...current.questionIds, question.id]
                                  : current.questionIds.filter((id) => id !== question.id),
                              }))
                            }
                          />
                          <span>{question.questionText}</span>
                        </label>
                      ))}
                      {questions.length === 0 && (
                        <p className="p-4 text-center text-xs text-slate-500">
                          Chưa có câu hỏi phù hợp trong ngân hàng câu hỏi.
                        </p>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    Lưu cấu hình Quiz
                  </button>
                </form>
              )}

              <section className="mt-6 border-t border-slate-100 pt-5">
                <div className="mb-3">
                  <h3 className="text-sm font-bold text-slate-800">Tài liệu đính kèm</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Tải tệp lên máy chủ hoặc gắn URL tài liệu cho học viên.
                  </p>
                </div>
                <div className="space-y-2">
                  {selectedLesson.attachments.map((attachment) => (
                    <div key={attachment.id} className="flex items-center gap-3 rounded-xl border border-slate-100 px-4 py-2.5">
                      <FileText size={16} className="shrink-0 text-blue-500" />
                      <a
                        href={
                          attachment.fileUrl.startsWith("/")
                            ? `${API_BASE_URL}${attachment.fileUrl}`
                            : attachment.fileUrl
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="min-w-0 flex-1 truncate text-xs font-medium text-blue-700 hover:underline"
                      >
                        {attachment.fileName}
                      </a>
                      <span className="text-xs text-slate-400">
                        {attachment.fileType} {formatFileSize(attachment.fileSizeBytes)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void deleteAttachment(attachment)}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        title="Xóa tài liệu"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                  {selectedLesson.attachments.length === 0 && (
                    <p className="rounded-lg bg-slate-50 p-3.5 text-xs text-slate-500">Chưa có tài liệu đính kèm.</p>
                  )}
                </div>
                <form
                  onSubmit={addAttachment}
                  className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-[1fr_130px_auto]"
                >
                  <div className="min-w-0">
                    <input
                      type="file"
                      onChange={(event) => setAttachmentFile(event.target.files?.[0] ?? null)}
                      className="min-w-0 max-w-full text-xs"
                    />
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {attachmentFile
                        ? `${attachmentFile.name} · ${formatFileSize(attachmentFile.size)}`
                        : "Chọn tệp để tải lên (tối đa 10 MB)."}
                    </p>
                  </div>
                  <select
                    value={attachmentType}
                    onChange={(event) => setAttachmentType(event.target.value as Attachment["fileType"])}
                    className="h-10 rounded-lg border bg-white px-3 text-xs cursor-pointer"
                  >
                    <option value="DOCUMENT">Tài liệu</option>
                    <option value="PDF">PDF</option>
                    <option value="CODE">Mã nguồn</option>
                    <option value="ZIP">ZIP</option>
                  </select>
                  <button
                    type="submit"
                    disabled={busy || !attachmentFile}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-4 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? <LoaderCircle size={15} className="animate-spin" /> : <Upload size={15} />}{" "}
                    {busy ? "Đang tải..." : "Tải lên"}
                  </button>
                </form>
                <form onSubmit={addAttachment} className="mt-3 grid gap-3 sm:grid-cols-[1fr_minmax(0,1.5fr)_130px_auto]">
                  <input
                    required
                    value={attachmentName}
                    onChange={(event) => setAttachmentName(event.target.value)}
                    placeholder="Tên tài liệu"
                    className="h-10 min-w-0 rounded-lg border px-3 text-xs"
                  />
                  <input
                    required
                    type="url"
                    value={attachmentUrl}
                    onChange={(event) => setAttachmentUrl(event.target.value)}
                    placeholder="https://đường-dẫn-tài-liệu"
                    className="h-10 min-w-0 rounded-lg border px-3 text-xs"
                  />
                  <select
                    value={attachmentType}
                    onChange={(event) => setAttachmentType(event.target.value as Attachment["fileType"])}
                    className="h-10 rounded-lg border bg-white px-3 text-xs cursor-pointer"
                  >
                    <option value="DOCUMENT">Tài liệu</option>
                    <option value="PDF">PDF</option>
                    <option value="CODE">Mã nguồn</option>
                    <option value="ZIP">ZIP</option>
                  </select>
                  <button
                    disabled={busy}
                    className="h-10 rounded-lg border px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    Lưu URL
                  </button>
                </form>
              </section>
            </div>
          </div>
        )}

        {/* MODAL THÊM BÀI HỌC MỚI */}
        {newLessonChapterId !== null && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setNewLessonChapterId(null);
            }}
          >
            {newLessonStep === 1 ? (
              <form onSubmit={continueLessonCreation} className="w-full max-w-xl space-y-5 rounded-2xl bg-white p-6 shadow-xl">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-[#17305f]">Thêm bài học mới</h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Bước 1/2 · {chapters.find((chapter) => chapter.id === newLessonChapterId)?.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewLessonChapterId(null)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>

                <label className="block text-xs font-semibold text-slate-700">
                  Tên bài học
                  <input
                    required
                    maxLength={255}
                    autoFocus
                    value={newLessonTitle}
                    onChange={(event) => setNewLessonTitle(event.target.value)}
                    placeholder="Nhập tên bài học"
                    className="mt-1.5 h-10 w-full rounded-lg border px-3 text-sm font-normal"
                  />
                </label>

                <fieldset className="space-y-2">
                  <legend className="block text-xs font-semibold text-slate-700">Kiểu bài học</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {uiLessonTypeOptions.map((option) => {
                      const Icon = option.icon;
                      const selected = newLessonType === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => setNewLessonType(option.value)}
                          className={`flex items-center gap-3 rounded-xl border px-3 py-3 text-left transition cursor-pointer ${
                            selected
                              ? "border-blue-500 bg-blue-50 text-blue-700"
                              : "border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <span
                            className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                              selected ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            <Icon size={18} />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold">{option.label}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="flex justify-end gap-2 border-t pt-4">
                  <button
                    type="button"
                    onClick={() => setNewLessonChapterId(null)}
                    className="rounded-xl border px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button type="submit" className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white cursor-pointer">
                    Tiếp tục
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={createLesson} className="max-h-[90vh] w-full max-w-2xl space-y-5 overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-[#17305f]">Chi tiết bài học</h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Bước 2/2 · {chapters.find((chapter) => chapter.id === newLessonChapterId)?.title} · {lessonTypeLabel(newLessonType)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewLessonChapterId(null)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_220px_120px]">
                  <label className="text-xs font-semibold text-slate-700">
                    Tên bài học
                    <input
                      required
                      maxLength={255}
                      value={newLessonTitle}
                      onChange={(event) => {
                        const value = event.target.value;
                        setNewLessonTitle(value);
                        setNewLessonDetails((current) => ({ ...current, title: value }));
                      }}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-400"
                    />
                  </label>
                  <div className="text-xs font-semibold text-slate-700">
                    Loại bài học
                    <div className="mt-1.5 flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-700">
                      {(() => {
                        const Icon = lessonIcon(newLessonType);
                        return <Icon size={16} className="text-blue-600" />;
                      })()}
                      <span className="truncate">{lessonTypeLabel(newLessonType)}</span>
                    </div>
                  </div>
                  <label className="text-xs font-semibold text-slate-700">
                    Thứ tự
                    <input
                      type="number"
                      min="0"
                      value={newLessonDetails.orderIndex}
                      onChange={(event) =>
                        setNewLessonDetails({ ...newLessonDetails, orderIndex: event.target.value })
                      }
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-400"
                    />
                  </label>
                </div>

                {newLessonType === "QUIZ" ? (
                  <>
                    <div className="flex flex-wrap items-center gap-5 border-t border-slate-100 pt-4">
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newLessonDetails.isFreePreview}
                          onChange={(event) =>
                            setNewLessonDetails({ ...newLessonDetails, isFreePreview: event.target.checked })
                          }
                        />
                        Cho phép học thử
                      </label>
                    </div>

                    <section className="space-y-4 border-t border-slate-100 pt-5">
                      <div>
                        <h3 className="text-sm font-bold text-slate-800">Cấu hình bài Quiz tổng kết</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          Các thông số này sẽ được áp dụng cố định cho học viên khi bắt đầu bài tổng kết.
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {newQuizConfig.selectionMode === "MANUAL"
                            ? `Đã chọn ${newQuizConfig.questionIds.length} câu hỏi; số câu thi sẽ tự động bằng số câu đã chọn.`
                            : `Ngân hàng câu hỏi hiện có ${questions.length} câu.`}
                        </p>
                      </div>

                      <label className="block text-xs font-semibold text-slate-700">
                        Tên bài quiz
                        <input
                          required
                          value={newQuizConfig.title}
                          onChange={(event) => setNewQuizConfig({ ...newQuizConfig, title: event.target.value })}
                          className="mt-1.5 h-10 w-full rounded-lg border px-3 text-sm font-normal outline-none focus:border-blue-400"
                        />
                      </label>

                      <div className={`grid grid-cols-1 gap-4 ${newQuizConfig.selectionMode === "RANDOM" ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                        <label className="text-xs font-semibold text-slate-700">
                          Thời gian làm bài (phút)
                          <input
                            type="number"
                            min="1"
                            value={newQuizConfig.timeLimitMinutes}
                            onChange={(event) =>
                              setNewQuizConfig({ ...newQuizConfig, timeLimitMinutes: Number(event.target.value) })
                            }
                            className="mt-1.5 h-10 w-full rounded-lg border px-3 text-sm font-normal"
                          />
                        </label>

                        <label className="text-xs font-semibold text-slate-700">
                          Điểm đạt (%)
                          <input
                            type="number"
                            min="1"
                            max="100"
                            value={newQuizConfig.passScore}
                            onChange={(event) =>
                              setNewQuizConfig({ ...newQuizConfig, passScore: Number(event.target.value) })
                            }
                            className="mt-1.5 h-10 w-full rounded-lg border px-3 text-sm font-normal"
                          />
                        </label>

                        {newQuizConfig.selectionMode === "RANDOM" ? (
                          <label className="text-xs font-semibold text-slate-700">
                            Số câu hỏi rút ngẫu nhiên
                            <input
                              type="number"
                              min="1"
                              max={Math.max(questions.length, 1)}
                              value={newQuizConfig.questionCount}
                              onChange={(event) =>
                                setNewQuizConfig({ ...newQuizConfig, questionCount: Number(event.target.value) })
                              }
                              className="mt-1.5 h-10 w-full rounded-lg border px-3 text-sm font-normal"
                            />
                          </label>
                        ) : (
                          <div className="flex items-center rounded-lg border border-blue-100 bg-blue-50 px-3 text-xs text-blue-800">
                            Số câu trong bài kiểm tra: <strong className="ml-1">{newQuizConfig.questionIds.length}</strong>
                          </div>
                        )}
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-slate-700">Hình thức lấy câu hỏi</p>
                        <div className="flex flex-wrap gap-4">
                          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                            <input
                              type="radio"
                              name="newQuizSelectionMode"
                              checked={newQuizConfig.selectionMode === "RANDOM"}
                              onChange={() => setNewQuizConfig({ ...newQuizConfig, selectionMode: "RANDOM" })}
                            />
                            Rút ngẫu nhiên từ ngân hàng câu hỏi của khóa học
                          </label>
                          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                            <input
                              type="radio"
                              name="newQuizSelectionMode"
                              checked={newQuizConfig.selectionMode === "MANUAL"}
                              onChange={() => setNewQuizConfig({ ...newQuizConfig, selectionMode: "MANUAL" })}
                            />
                            Chọn thủ công từng câu hỏi
                          </label>
                        </div>
                      </div>

                      {newQuizConfig.selectionMode === "MANUAL" && (
                        <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2.5">
                          {questionsLoading && (
                            <p role="status" className="p-4 text-center text-xs text-slate-500">
                              Đang tải ngân hàng câu hỏi...
                            </p>
                          )}
                          {!questionsLoading && questions.map((question) => (
                            <label
                              key={question.id}
                              className="flex cursor-pointer items-start gap-2.5 rounded-lg p-2.5 text-xs hover:bg-slate-50"
                            >
                              <input
                                type="checkbox"
                                checked={newQuizQuestionIds.has(question.id)}
                                onChange={(event) =>
                                  setNewQuizConfig((current) => ({
                                    ...current,
                                    questionIds: event.target.checked
                                      ? [...current.questionIds, question.id]
                                      : current.questionIds.filter((id) => id !== question.id),
                                  }))
                                }
                              />
                              <span>{question.questionText}</span>
                            </label>
                          ))}
                          {!questionsLoading && questions.length === 0 && (
                            <p className="p-4 text-center text-xs text-slate-500">
                              Chưa có câu hỏi phù hợp trong ngân hàng câu hỏi.{" "}
                              <Link href="/teacher/question_bank" className="font-semibold text-blue-700 underline">
                                Mở ngân hàng câu hỏi
                              </Link>
                            </p>
                          )}
                        </div>
                      )}
                    </section>
                  </>
                ) : (
                  <>
                    {newLessonType === "VIDEO" && (
                      <>
                        <label className="block text-xs font-semibold text-slate-700">
                          Đường dẫn video
                          <input
                            type="url"
                            value={newLessonDetails.videoUrl}
                            onChange={(event) =>
                              setNewLessonDetails({ ...newLessonDetails, videoUrl: event.target.value })
                            }
                            placeholder="https://..."
                            className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3.5 text-sm font-normal outline-none focus:border-blue-400"
                          />
                        </label>
                        {newLessonDetails.videoUrl && (
                          <video src={newLessonDetails.videoUrl} controls className="max-h-64 w-full rounded-xl bg-slate-950" />
                        )}
                      </>
                    )}

                    <label className="block text-xs font-semibold text-slate-700">
                      {newLessonType === "VIDEO" ? "Mô tả / ghi chú cho video" : "Nội dung bài học"}
                      <textarea
                        rows={newLessonType === "VIDEO" ? 4 : 8}
                        value={newLessonDetails.contentText}
                        onChange={(event) =>
                          setNewLessonDetails({ ...newLessonDetails, contentText: event.target.value })
                        }
                        placeholder={
                          newLessonType === "DOCUMENT_AND_CODING"
                            ? "Nhập hướng dẫn, yêu cầu thực hành hoặc nội dung tài liệu cho học viên..."
                            : "Nhập nội dung bài đọc, tài liệu hoặc hướng dẫn cho học viên..."
                        }
                        className="mt-1.5 w-full rounded-lg border border-slate-200 p-3.5 text-sm font-normal leading-6 outline-none focus:border-blue-400"
                      />
                    </label>

                    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
                      <div className="flex flex-wrap items-center gap-5">
                        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newLessonDetails.isFreePreview}
                            onChange={(event) =>
                              setNewLessonDetails({ ...newLessonDetails, isFreePreview: event.target.checked })
                            }
                          />
                          Cho phép học thử
                        </label>
                        {newLessonType === "VIDEO" && (
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                            Thời lượng (giây)
                            <input
                              type="number"
                              min="0"
                              value={newLessonDetails.durationSeconds}
                              onChange={(event) =>
                                setNewLessonDetails({ ...newLessonDetails, durationSeconds: event.target.value })
                              }
                              className="h-9 w-28 rounded-lg border border-slate-200 px-2.5 text-xs font-normal"
                            />
                          </label>
                        )}
                      </div>
                    </div>

                    <section className="space-y-4 border-t border-slate-100 pt-5">
                      <div>
                        <h3 className="text-sm font-bold text-slate-800">Tài liệu đính kèm</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          Thêm tệp hoặc liên kết ngay khi tạo bài học (tương tự phần chỉnh sửa). Các tài liệu sẽ được tải lên sau khi bài học được tạo.
                        </p>
                      </div>

                      <div className="space-y-2">
                        {newPendingAttachments.map((attachment) => (
                          <div key={attachment.id} className="flex items-center gap-3 rounded-xl border border-slate-100 px-4 py-2.5">
                            <FileText size={16} className="shrink-0 text-blue-500" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-medium text-slate-700">{attachment.fileName}</p>
                              <p className="text-[11px] text-slate-400">
                                {attachment.fileType}
                                {attachment.kind === "file" && attachment.file.size ? ` · ${formatFileSize(attachment.file.size)}` : ""}
                                {attachment.kind === "url" ? " · Liên kết" : " · Tệp tải lên"}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => removePendingAttachment(attachment.id)}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                              title="Xóa tài liệu khỏi danh sách"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        ))}
                        {newPendingAttachments.length === 0 && (
                          <p className="rounded-lg bg-slate-50 p-3.5 text-xs text-slate-500">Chưa có tài liệu đính kèm.</p>
                        )}
                      </div>

                      <div className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-[1fr_130px_auto]">
                        <div className="min-w-0">
                          <input
                            type="file"
                            onChange={(event) => setNewAttachmentFile(event.target.files?.[0] ?? null)}
                            className="min-w-0 max-w-full text-xs"
                          />
                          <p className="mt-1 truncate text-xs text-slate-500">
                            {newAttachmentFile
                              ? `${newAttachmentFile.name} · ${formatFileSize(newAttachmentFile.size)}`
                              : "Chọn tệp để thêm vào danh sách (tối đa 10 MB khi tải lên)."}
                          </p>
                        </div>
                        <select
                          value={newAttachmentType}
                          onChange={(event) => setNewAttachmentType(event.target.value as Attachment["fileType"])}
                          className="h-10 rounded-lg border bg-white px-3 text-xs cursor-pointer"
                        >
                          <option value="DOCUMENT">Tài liệu</option>
                          <option value="PDF">PDF</option>
                          <option value="CODE">Mã nguồn</option>
                          <option value="ZIP">ZIP</option>
                        </select>
                        <button
                          type="button"
                          disabled={busy || !newAttachmentFile}
                          onClick={addPendingAttachmentFile}
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-4 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                        >
                          <Upload size={15} /> Thêm tệp
                        </button>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-[1fr_minmax(0,1.5fr)_130px_auto]">
                        <input
                          value={newAttachmentName}
                          onChange={(event) => setNewAttachmentName(event.target.value)}
                          placeholder="Tên tài liệu"
                          className="h-10 min-w-0 rounded-lg border px-3 text-xs"
                        />
                        <input
                          type="url"
                          value={newAttachmentUrl}
                          onChange={(event) => setNewAttachmentUrl(event.target.value)}
                          placeholder="https://đường-dẫn-tài-liệu"
                          className="h-10 min-w-0 rounded-lg border px-3 text-xs"
                        />
                        <select
                          value={newAttachmentType}
                          onChange={(event) => setNewAttachmentType(event.target.value as Attachment["fileType"])}
                          className="h-10 rounded-lg border bg-white px-3 text-xs cursor-pointer"
                        >
                          <option value="DOCUMENT">Tài liệu</option>
                          <option value="PDF">PDF</option>
                          <option value="CODE">Mã nguồn</option>
                          <option value="ZIP">ZIP</option>
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={addPendingAttachmentUrl}
                          className="h-10 rounded-lg border px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                        >
                          Thêm URL
                        </button>
                      </div>

                      {newLessonType === "DOCUMENT_AND_CODING" && (
                        <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                          Học viên sẽ có khu vực thực hành trong bài học này; bạn có thể đính kèm thêm hướng dẫn/tài liệu ở trên.
                        </p>
                      )}
                    </section>

                    {newLessonType === "VIDEO" && (
                      <section className="space-y-4 border-t pt-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-bold text-slate-800">Câu hỏi tương tác theo mốc video</h3>
                            <p className="mt-1 text-xs text-slate-500">Video sẽ dừng và hiển thị câu hỏi tại phút:giây đã chọn.</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setVideoQuestionDrafts((current) => [...current, { ...emptyVideoQuestion }])}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 cursor-pointer"
                          >
                            <Plus size={15} /> Thêm mốc
                          </button>
                        </div>
                        {videoQuestionDrafts.map((draft, index) => {
                          const usedQuestionIds = new Set(
                            videoQuestionDrafts
                              .filter((_, draftIndex) => draftIndex !== index)
                              .map((item) => item.questionId)
                              .filter((id): id is number => id !== null)
                          );
                          return (
                            <div
                              key={`new-video-question-${index}`}
                              className="grid gap-3 rounded-xl border bg-slate-50 p-3.5 sm:grid-cols-[minmax(0,1fr)_90px_90px_auto]"
                            >
                              <select
                                aria-label={`Câu hỏi tại mốc ${index + 1}`}
                                value={draft.questionId ?? ""}
                                onChange={(event) =>
                                  setVideoQuestionDrafts((current) =>
                                    current.map((item, itemIndex) =>
                                      itemIndex === index
                                        ? { ...item, questionId: event.target.value ? Number(event.target.value) : null }
                                        : item
                                    )
                                  )
                                }
                                className="h-10 min-w-0 rounded-lg border bg-white px-3 text-xs cursor-pointer"
                              >
                                <option value="">Chọn câu hỏi</option>
                                {videoQuestions
                                  .filter((question) => !usedQuestionIds.has(question.id))
                                  .map((question) => (
                                    <option key={question.id} value={question.id}>
                                      {question.questionText}
                                    </option>
                                  ))}
                              </select>
                              <label className="text-xs font-medium text-slate-600">
                                Phút
                                <input
                                  type="number"
                                  min="0"
                                  value={draft.minutes}
                                  onChange={(event) =>
                                    setVideoQuestionDrafts((current) =>
                                      current.map((item, itemIndex) =>
                                        itemIndex === index ? { ...item, minutes: event.target.value } : item
                                      )
                                    )
                                  }
                                  className="mt-1 h-9 w-full rounded-lg border px-2.5 text-xs text-slate-800"
                                />
                              </label>
                              <label className="text-xs font-medium text-slate-600">
                                Giây
                                <input
                                  type="number"
                                  min="0"
                                  max="59"
                                  value={draft.seconds}
                                  onChange={(event) =>
                                    setVideoQuestionDrafts((current) =>
                                      current.map((item, itemIndex) =>
                                        itemIndex === index ? { ...item, seconds: event.target.value } : item
                                      )
                                    )
                                  }
                                  className="mt-1 h-9 w-full rounded-lg border px-2.5 text-xs text-slate-800"
                                />
                              </label>
                              <button
                                type="button"
                                title="Bỏ mốc câu hỏi"
                                onClick={() =>
                                  setVideoQuestionDrafts((current) =>
                                    current.filter((_, itemIndex) => itemIndex !== index)
                                  )
                                }
                                className="self-end rounded-lg p-2.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          );
                        })}
                        {questionsLoading && (
                          <p role="status" className="rounded-lg bg-slate-50 p-3.5 text-xs text-slate-500">
                            Đang tải ngân hàng câu hỏi...
                          </p>
                        )}
                        {!questionsLoading && videoQuestions.length === 0 && (
                          <p className="rounded-lg bg-amber-50 p-3.5 text-xs text-amber-800">
                            Chưa có câu hỏi trắc nghiệm trong ngân hàng. Tạo câu hỏi trắc nghiệm trước tại{" "}
                            <Link href="/teacher/question_bank" className="font-semibold underline">
                              Ngân hàng câu hỏi
                            </Link>
                            , rồi quay lại thêm mốc video.
                          </p>
                        )}
                      </section>
                    )}
                  </>
                )}

                <div className="flex justify-between gap-2 border-t pt-4">
                  <button
                    type="button"
                    onClick={() => setNewLessonStep(1)}
                    className="rounded-xl border px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    Quay lại
                  </button>
                  <button
                    disabled={busy}
                    className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? "Đang lưu..." : "Lưu bài học"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </main>
  );
}