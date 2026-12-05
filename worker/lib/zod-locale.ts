import { z } from "zod";

// Thông báo lỗi mặc định của zod bằng tiếng Việt (các thông báo tự viết vẫn giữ nguyên).
z.config(z.locales.vi());
