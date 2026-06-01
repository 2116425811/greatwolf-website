import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverDir = path.resolve(__dirname, "..");

export const config = {
  port: Number.parseInt(process.env.PORT || "8787", 10),

  authPassword: process.env.AUTH_PASSWORD || "dev-password-123",

  // 多用户：admin 初始密码（兼容旧的 AUTH_PASSWORD）
  adminPassword: process.env.ADMIN_PASSWORD || process.env.AUTH_PASSWORD || "dev-password-123",

  storageDir: process.env.STORAGE_DIR || path.resolve(serverDir, "storage"),

  dbPath: process.env.DB_PATH || path.resolve(serverDir, "storage", "notes.db"),

  maxFileMB: Number.parseInt(process.env.MAX_FILE_MB || "25", 10),

  get maxFileBytes() {
    return this.maxFileMB * 1024 * 1024;
  },

  isDev: !process.env.NODE_ENV || process.env.NODE_ENV === "development",
};
