import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import bcryptjs from "bcryptjs";
import { config } from "./config.js";

let db;

function assertSafeIdentifier(name) {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) {
    throw new Error(`Unsafe identifier: ${name}`);
  }
}

function hasColumn(table, column) {
  assertSafeIdentifier(table);
  const rows = getDB().prepare(`PRAGMA table_info(${table})`).all();
  return rows.some((r) => r.name === column);
}

function newUserId() {
  return "u_" + crypto.randomBytes(12).toString("hex");
}

export function initDB() {
  const dir = path.dirname(config.dbPath);
  fs.mkdirSync(dir, { recursive: true });

  db = new Database(config.dbPath);

  // WAL 模式 — 读不阻塞写
  db.pragma("journal_mode = WAL");
  // 外键约束
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS excerpts (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL DEFAULT '',
      title       TEXT NOT NULL DEFAULT '',
      author      TEXT NOT NULL DEFAULT '',
      source      TEXT NOT NULL DEFAULT '',
      tags        TEXT NOT NULL DEFAULT '[]',
      content     TEXT NOT NULL DEFAULT '',
      stored_name TEXT NOT NULL DEFAULT '',
      orig_name   TEXT NOT NULL DEFAULT '',
      mime        TEXT NOT NULL DEFAULT '',
      size        INTEGER NOT NULL DEFAULT 0,
      can_preview INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      username      TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name  TEXT NOT NULL DEFAULT '',
      role          TEXT NOT NULL DEFAULT 'user',
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token      TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invite_codes (
      code       TEXT PRIMARY KEY,
      created_by TEXT NOT NULL REFERENCES users(id),
      used_by    TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      used_at    TEXT,
      expires_at TEXT NOT NULL
    );

    -- 全文搜索索引
    CREATE INDEX IF NOT EXISTS idx_excerpts_created
      ON excerpts(created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_excerpts_author
      ON excerpts(author);

    CREATE INDEX IF NOT EXISTS idx_users_username
      ON users(username);

    CREATE INDEX IF NOT EXISTS idx_sessions_user
      ON sessions(user_id);

    CREATE INDEX IF NOT EXISTS idx_sessions_expires
      ON sessions(expires_at);

    CREATE INDEX IF NOT EXISTS idx_invite_codes_created
      ON invite_codes(created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_invite_codes_expires
      ON invite_codes(expires_at);
  `);

  // ---------- 迁移逻辑 ----------
  // 1) excerpts.user_id
  if (!hasColumn("excerpts", "user_id")) {
    db.exec("ALTER TABLE excerpts ADD COLUMN user_id TEXT NOT NULL DEFAULT ''");
  }

  // 1.1) 在确保列存在后再建索引
  db.exec("CREATE INDEX IF NOT EXISTS idx_excerpts_user_created ON excerpts(user_id, created_at DESC)");

  // 2) 创建 admin（users 为空时）
  const userCount = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
  if (userCount === 0) {
    const adminId = newUserId();
    const passwordHash = bcryptjs.hashSync(config.adminPassword, 10);
    db.prepare(
      "INSERT INTO users (id, username, password_hash, display_name, role) VALUES (?, ?, ?, ?, ?)",
    ).run(adminId, "admin", passwordHash, "管理员", "admin");
  }

  // 3) 旧数据迁移到 admin
  const admin = db.prepare("SELECT id FROM users WHERE username = ?").get("admin");
  if (admin?.id) {
    db.prepare("UPDATE excerpts SET user_id = ? WHERE user_id IS NULL OR user_id = ''").run(admin.id);
  }

  return db;
}

export function getDB() {
  if (!db) throw new Error("DB not initialized. Call initDB() first.");
  return db;
}

// ==================== Users ====================

export function getUser(id) {
  const db = getDB();
  const row = db
    .prepare("SELECT id, username, display_name, role, created_at FROM users WHERE id = ?")
    .get(id);
  return row
    ? {
        id: row.id,
        username: row.username,
        displayName: row.display_name || "",
        role: row.role || "user",
        createdAt: row.created_at || "",
      }
    : null;
}

export function getUserByUsername(username) {
  const db = getDB();
  const row = db.prepare("SELECT * FROM users WHERE username = ?").get(username);
  return row
    ? {
        id: row.id,
        username: row.username,
        passwordHash: row.password_hash,
        displayName: row.display_name || "",
        role: row.role || "user",
        createdAt: row.created_at || "",
      }
    : null;
}

export function createUser({ id, username, passwordHash, displayName = "", role = "user" }) {
  const db = getDB();
  db.prepare(
    "INSERT INTO users (id, username, password_hash, display_name, role) VALUES (?, ?, ?, ?, ?)",
  ).run(id, username, passwordHash, displayName, role);
  return getUser(id);
}

// ==================== Sessions ====================

export function deleteExpiredSessions() {
  const db = getDB();
  return db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run().changes;
}

export function createSession(userId) {
  const db = getDB();
  const token = crypto.randomBytes(32).toString("hex");

  db.prepare(
    "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, datetime('now'), datetime('now', '+30 days'))",
  ).run(token, userId);

  return token;
}

export function getSession(token) {
  const db = getDB();
  const row = db
    .prepare(
      `SELECT s.token, s.user_id, s.created_at, s.expires_at,
              u.id AS u_id, u.username AS u_username, u.display_name AS u_display_name, u.role AS u_role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > datetime('now')
       LIMIT 1`,
    )
    .get(token);

  if (!row) return null;
  return {
    token: row.token,
    userId: row.user_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    user: {
      id: row.u_id,
      username: row.u_username,
      displayName: row.u_display_name || "",
      role: row.u_role || "user",
    },
  };
}

export function deleteSession(token) {
  const db = getDB();
  return db.prepare("DELETE FROM sessions WHERE token = ?").run(token).changes > 0;
}

// ==================== Invite Codes ====================

export function createInviteCode(code, createdBy) {
  const db = getDB();
  db.prepare(
    "INSERT INTO invite_codes (code, created_by, created_at, expires_at) VALUES (?, ?, datetime('now'), datetime('now', '+2 days'))",
  ).run(code, createdBy);
  return getInviteCode(code);
}

export function getInviteCode(code) {
  const db = getDB();
  const row = db.prepare("SELECT * FROM invite_codes WHERE code = ?").get(code);
  return row
    ? {
        code: row.code,
        createdBy: row.created_by,
        usedBy: row.used_by,
        createdAt: row.created_at,
        usedAt: row.used_at,
        expiresAt: row.expires_at,
      }
    : null;
}

export function useInviteCode(code, usedBy) {
  const db = getDB();
  const trx = db.transaction(() => {
    const row = db
      .prepare(
        "SELECT code FROM invite_codes WHERE code = ? AND used_by IS NULL AND expires_at > datetime('now')",
      )
      .get(code);
    if (!row) return false;

    const changes = db
      .prepare(
        "UPDATE invite_codes SET used_by = ?, used_at = datetime('now') WHERE code = ? AND used_by IS NULL",
      )
      .run(usedBy, code).changes;
    return changes > 0;
  });

  return trx();
}

export function listInviteCodes() {
  const db = getDB();
  const rows = db
    .prepare("SELECT code, created_by, used_by, created_at, used_at, expires_at FROM invite_codes ORDER BY created_at DESC")
    .all();
  return rows.map((r) => ({
    code: r.code,
    createdBy: r.created_by,
    usedBy: r.used_by,
    createdAt: r.created_at,
    usedAt: r.used_at,
    expiresAt: r.expires_at,
  }));
}

/**
 * 查询书摘列表（分页 + 搜索 + 标签筛选）
 */
export function queryExcerpts({ page = 1, limit = 20, q, tag, userId }) {
  const db = getDB();
  const conditions = [];
  const params = [];

  // 多用户：必须按 user_id 隔离
  if (!userId) {
    throw new Error("queryExcerpts requires userId");
  }
  conditions.push("user_id = ?");
  params.push(userId);

  if (q && q.trim()) {
    const like = `%${q.trim()}%`;
    conditions.push("(title LIKE ? OR author LIKE ? OR source LIKE ? OR content LIKE ?)");
    params.push(like, like, like, like);
  }

  if (tag && tag.trim()) {
    conditions.push("tags LIKE ?");
    params.push(`%"${tag.trim()}"%`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  // 总数
  const countRow = db.prepare(`SELECT COUNT(*) AS total FROM excerpts ${where}`).get(...params);
  const total = countRow.total;

  // 分页
  const offset = (Math.max(1, page) - 1) * limit;
  const rows = db
    .prepare(
      `SELECT id, title, author, source, tags, content,
              user_id,
              stored_name, orig_name, mime, size,
              can_preview, created_at, updated_at
       FROM excerpts ${where}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);

  return {
    items: rows.map(normalizeRow),
    total,
    page: Math.max(1, page),
    limit,
    totalPages: Math.ceil(total / limit) || 1,
  };
}

/**
 * 获取单条
 */
export function getExcerpt(id) {
  const db = getDB();
  const row = db.prepare("SELECT * FROM excerpts WHERE id = ?").get(id);
  return row ? normalizeRow(row) : null;
}

/**
 * 创建书摘
 */
export function createExcerpt(data) {
  const db = getDB();
  const id = data.id;
  const now = new Date().toISOString();

  const userId = data.userId || data.user_id;
  if (!userId) throw new Error("createExcerpt requires userId");

  const tags = Array.isArray(data.tags) ? JSON.stringify(data.tags) : (data.tags || "[]");

  db.prepare(
    `INSERT INTO excerpts (id, user_id, title, author, source, tags, content,
                           stored_name, orig_name, mime, size, can_preview,
                           created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    userId,
    data.title || "",
    data.author || "",
    data.source || "",
    tags,
    data.content || "",
    data.storedName || data.stored_name || "",
    data.origName || data.orig_name || "",
    data.mime || "",
    data.size || 0,
    data.canPreview ? 1 : 0,
    now,
    now,
  );

  return getExcerpt(id);
}

/**
 * 更新书摘
 */
export function updateExcerpt(id, userId, data) {
  const db = getDB();
  if (!userId) throw new Error("updateExcerpt requires userId");

  const existing = db.prepare("SELECT * FROM excerpts WHERE id = ? AND user_id = ?").get(id, userId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const fields = [];
  const params = [];

  for (const key of ["title", "author", "source", "content"]) {
    if (data[key] !== undefined) {
      fields.push(`${key} = ?`);
      params.push(data[key]);
    }
  }

  if (data.tags !== undefined) {
    fields.push("tags = ?");
    params.push(Array.isArray(data.tags) ? JSON.stringify(data.tags) : data.tags);
  }

  if (fields.length === 0) return getExcerpt(id);

  fields.push("updated_at = ?");
  params.push(now);
  params.push(id);

  db.prepare(`UPDATE excerpts SET ${fields.join(", ")} WHERE id = ?`).run(...params);
  return getExcerpt(id);
}

/**
 * 删除书摘
 */
export function deleteExcerpt(id, userId) {
  const db = getDB();
  if (!userId) throw new Error("deleteExcerpt requires userId");

  const row = db.prepare("SELECT stored_name FROM excerpts WHERE id = ? AND user_id = ?").get(id, userId);
  if (!row) return false;

  db.prepare("DELETE FROM excerpts WHERE id = ? AND user_id = ?").run(id, userId);
  return row.stored_name;
}

/**
 * 获取所有标签（去重排序）
 */
export function getAllTags(userId) {
  const db = getDB();
  if (!userId) throw new Error("getAllTags requires userId");

  const rows = db.prepare("SELECT tags FROM excerpts WHERE user_id = ?").all(userId);
  const tagSet = new Set();

  for (const row of rows) {
    try {
      const arr = JSON.parse(row.tags);
      if (Array.isArray(arr)) arr.forEach((t) => tagSet.add(t));
    } catch {
      // 忽略解析失败的
    }
  }

  return [...tagSet].sort();
}

function normalizeRow(row) {
  if (!row) return null;
  let tags = [];
  try {
    tags = JSON.parse(row.tags);
    if (!Array.isArray(tags)) tags = [];
  } catch {
    tags = [];
  }

  return {
    id: row.id,
    userId: row.user_id || "",
    title: row.title || "",
    author: row.author || "",
    source: row.source || "",
    tags,
    content: row.content || "",
    storedName: row.stored_name || "",
    origName: row.orig_name || "",
    mime: row.mime || "",
    size: row.size || 0,
    canPreview: !!row.can_preview,
    createdAt: row.created_at || "",
    updatedAt: row.updated_at || "",
  };
}
