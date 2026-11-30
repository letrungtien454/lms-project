const CATEGORY_LABELS: Record<string, string> = {
  programming: "Lập trình",
  "web-development": "Phát triển web",
  "web development": "Phát triển web",
  frontend: "Lập trình Frontend",
  backend: "Lập trình Backend",
  "mobile-development": "Phát triển di động",
  "mobile development": "Phát triển di động",
  "data-science": "Khoa học dữ liệu",
  "data science": "Khoa học dữ liệu",
  ai: "Trí tuệ nhân tạo",
  "artificial-intelligence": "Trí tuệ nhân tạo",
  "artificial intelligence": "Trí tuệ nhân tạo",
  "machine-learning": "Học máy",
  "machine learning": "Học máy",
  design: "Thiết kế",
  "ui-ux": "UI/UX",
  "ui/ux": "UI/UX",
  business: "Kinh doanh",
  marketing: "Marketing",
  "digital-marketing": "Marketing số",
  "digital marketing": "Marketing số",
  finance: "Tài chính",
  accounting: "Kế toán",
  language: "Ngoại ngữ",
  languages: "Ngoại ngữ",
  english: "Tiếng Anh",
  japanese: "Tiếng Nhật",
  korean: "Tiếng Hàn",
  chinese: "Tiếng Trung",
  math: "Toán học",
  mathematics: "Toán học",
  science: "Khoa học",
  physics: "Vật lý",
  chemistry: "Hóa học",
  biology: "Sinh học",
  music: "Âm nhạc",
  photography: "Nhiếp ảnh",
  "personal-development": "Phát triển bản thân",
  "personal development": "Phát triển bản thân",
  "soft-skills": "Kỹ năng mềm",
  "soft skills": "Kỹ năng mềm",
  office: "Tin học văn phòng",
  "information-technology": "Công nghệ thông tin",
  "information technology": "Công nghệ thông tin",
  it: "Công nghệ thông tin",
  security: "An ninh mạng",
  cybersecurity: "An ninh mạng",
  devops: "DevOps",
  cloud: "Điện toán đám mây",
  database: "Cơ sở dữ liệu",
  testing: "Kiểm thử phần mềm",
  game: "Phát triển game",
  "game-development": "Phát triển game",
  "game development": "Phát triển game",
};

export function getCategoryLabel(name?: string | null): string {
  if (!name) return "Chưa phân loại";
  const trimmed = name.trim();
  if (!trimmed) return "Chưa phân loại";

  const direct = CATEGORY_LABELS[trimmed.toLowerCase()];
  if (direct) return direct;

  const normalized = trimmed
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_\s]+/g, "-");
  const bySlug = CATEGORY_LABELS[normalized] || CATEGORY_LABELS[normalized.replace(/-/g, " ")];
  if (bySlug) return bySlug;

  // Keep already-localized or unknown names as-is for backward compatibility.
  return trimmed;
}
