import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { config } from "./config.js";
import { initDB } from "./db.js";
import {
  adminOnly,
  authMiddleware,
  createInviteCodeRoute,
  listInviteCodesRoute,
  loginRoute,
  logoutRoute,
  meRoute,
  registerRoute,
} from "./auth.js";
import excerptsRouter from "./routes/excerpts.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverDir = path.resolve(__dirname, "..");
const webDir = path.resolve(serverDir, "..", "web");

// 确保存储目录存在
fs.mkdirSync(config.storageDir, { recursive: true });

// 初始化数据库
initDB();
console.log(`📦 DB: ${config.dbPath}`);
console.log(`📂 Storage: ${config.storageDir}`);

const app = express();

// ---------- 中间件 ----------
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));

// ---------- 静态文件（无需鉴权） ----------
// 首页直接出 login.html，省掉一次 JS 重定向
app.use(express.static(webDir, { index: "login.html" }));
// favicon.ico 重定向到 svg（浏览器默认请求）
app.get("/favicon.ico", (_req, res) => res.redirect("/favicon.svg"));

// ---------- 公开 API（无需鉴权） ----------
app.post("/api/auth/login", loginRoute);
app.post("/api/auth/register", registerRoute);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

// ---------- 鉴权（API 路由全部需要登录） ----------
app.use(authMiddleware);

// ---------- API 路由 ----------
app.get("/api/auth/me", meRoute);
app.post("/api/auth/logout", logoutRoute);
app.post("/api/auth/invite-codes", adminOnly, createInviteCodeRoute);
app.get("/api/auth/invite-codes", adminOnly, listInviteCodesRoute);

app.use("/api/excerpts", excerptsRouter);

// ---------- 404 兜底 ----------
app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// ---------- 错误处理 ----------
app.use((err, _req, res, _next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "服务器内部错误" });
});

// ---------- 启动 ----------
app.listen(config.port, () => {
  console.log(`🚀 随笔书摘 v0.2`);
  console.log(`   Local:   http://localhost:${config.port}`);
  console.log(`   Web:     ${webDir}`);
  console.log(
    `   AdminPwd:${config.adminPassword === "dev-password-123" ? "⚠️  默认密码，请修改 ADMIN_PASSWORD" : "✅ 已配置"}`,
  );

  if (config.adminPassword === "dev-password-123") {
    console.warn(`\n⚠️  WARNING: 使用默认密码 dev-password-123，生产环境请设置 ADMIN_PASSWORD 环境变量!\n`);
  }
});
