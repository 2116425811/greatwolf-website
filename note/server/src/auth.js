import crypto from "crypto";
import bcryptjs from "bcryptjs";
import { getDB, createSession, deleteExpiredSessions, deleteSession, getSession, getUserByUsername, createUser, createInviteCode, listInviteCodes } from "./db.js";

function safeStr(val, max = 80) {
  return String(val || "").trim().slice(0, max);
}

function safeUsername(val) {
  const u = safeStr(val, 32);
  // 简单限制：避免空格/奇怪字符造成麻烦
  if (!/^[a-zA-Z0-9_]+$/.test(u)) return "";
  return u;
}

function newUserId() {
  return "u_" + crypto.randomBytes(12).toString("hex");
}

function extractToken(req) {
  return req.headers["x-auth-token"] || req.headers["authorization"]?.replace(/^Bearer\s+/i, "");
}

/**
 * 鉴权中间件：基于 sessions 表
 */
export function authMiddleware(req, res, next) {
  // 公开接口
  if (req.path === "/api/auth/login" && req.method === "POST") return next();
  if (req.path === "/api/auth/register" && req.method === "POST") return next();
  if (req.path === "/api/health") return next();
  if (req.path === "/favicon.ico" || req.path === "/favicon.svg") return next();

  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: "请先登录" });
    return;
  }

  // 自动剔除过期 session
  try {
    deleteExpiredSessions();
  } catch {
    // ignore
  }

  const session = getSession(token);
  if (!session) {
    res.status(401).json({ error: "请先登录" });
    return;
  }

  req.user = session.user;
  req.authToken = token;
  next();
}

export function adminOnly(req, res, next) {
  if (req.user?.role !== "admin") {
    res.status(403).json({ error: "需要管理员权限" });
    return;
  }
  next();
}

/**
 * POST /api/auth/login { username, password }
 */
export function loginRoute(req, res) {
  const username = safeUsername(req.body?.username);
  const password = safeStr(req.body?.password, 200);

  if (!username || !password) {
    res.status(400).json({ error: "请输入用户名和密码" });
    return;
  }

  const user = getUserByUsername(username);
  const ok = user && bcryptjs.compareSync(password, user.passwordHash);
  if (!ok) {
    res.status(403).json({ error: "用户名或密码错误" });
    return;
  }

  const token = createSession(user.id);
  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName || "",
      role: user.role || "user",
    },
  });
}

/**
 * POST /api/auth/register { username, password, inviteCode, displayName? }
 */
export function registerRoute(req, res) {
  const username = safeUsername(req.body?.username);
  const password = safeStr(req.body?.password, 200);
  const inviteCode = safeStr(req.body?.inviteCode, 32).toUpperCase();
  const displayName = safeStr(req.body?.displayName, 40);

  if (!username || !password || !inviteCode) {
    res.status(400).json({ error: "请填写用户名、密码和邀请码" });
    return;
  }
  if (username.toLowerCase() === "admin") {
    res.status(400).json({ error: "该用户名不可用" });
    return;
  }

  const db = getDB();
  const userId = newUserId();
  const passwordHash = bcryptjs.hashSync(password, 10);

  try {
    const trx = db.transaction(() => {
      const invite = db
        .prepare(
          "SELECT code FROM invite_codes WHERE code = ? AND used_by IS NULL AND expires_at > datetime('now')",
        )
        .get(inviteCode);
      if (!invite) {
        const err = new Error("邀请码无效或已过期");
        err.code = "INVITE_INVALID";
        throw err;
      }

      const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
      if (existing) {
        const err = new Error("用户名已存在");
        err.code = "USERNAME_EXISTS";
        throw err;
      }

      db.prepare(
        "INSERT INTO users (id, username, password_hash, display_name, role) VALUES (?, ?, ?, ?, 'user')",
      ).run(userId, username, passwordHash, displayName);

      db.prepare("UPDATE invite_codes SET used_by = ?, used_at = datetime('now') WHERE code = ?").run(
        userId,
        inviteCode,
      );
    });

    trx();
  } catch (e) {
    if (e?.code === "INVITE_INVALID") {
      res.status(403).json({ error: "邀请码无效或已过期" });
      return;
    }
    if (e?.code === "USERNAME_EXISTS") {
      res.status(409).json({ error: "用户名已存在" });
      return;
    }

    // better-sqlite3 unique constraint
    if (String(e?.message || "").includes("UNIQUE") && String(e?.message || "").includes("users.username")) {
      res.status(409).json({ error: "用户名已存在" });
      return;
    }

    console.error("POST /api/auth/register error:", e);
    res.status(500).json({ error: "注册失败" });
    return;
  }

  const token = createSession(userId);
  res.json({
    token,
    user: {
      id: userId,
      username,
      displayName: displayName || "",
      role: "user",
    },
  });
}

/**
 * GET /api/auth/me
 */
export function meRoute(req, res) {
  res.json({ user: req.user });
}

/**
 * POST /api/auth/logout
 */
export function logoutRoute(req, res) {
  const token = req.authToken || extractToken(req);
  if (token) deleteSession(token);
  res.json({ ok: true });
}

/**
 * POST /api/auth/invite-codes （admin）
 */
export function createInviteCodeRoute(req, res) {
  const code = crypto.randomBytes(4).toString("hex").toUpperCase();
  const row = createInviteCode(code, req.user.id);
  res.status(201).json(row);
}

/**
 * GET /api/auth/invite-codes （admin）
 */
export function listInviteCodesRoute(_req, res) {
  res.json(listInviteCodes());
}
