import { Router } from "express";
import multer from "multer";
import crypto from "crypto";
import path from "path";
import fs from "fs";
import mammoth from "mammoth";
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import { config } from "../config.js";
import * as db from "../db.js";

const router = Router();

// multer：内存存储，避免原始文件名风险
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxFileBytes },
});

function newId() {
  return "e_" + crypto.randomBytes(12).toString("hex");
}

function isDocx(name) {
  return (name || "").toLowerCase().endsWith(".docx");
}

function safeStr(val, max = 200) {
  return String(val || "").trim().slice(0, max);
}

// ==================== 列表 ====================

router.get("/", (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const q = String(req.query.q || "").trim();
    const tag = String(req.query.tag || "").trim();

    const result = db.queryExcerpts({ page, limit, q, tag, userId: req.user.id });

    // 兼容前端：顶级字段给出 items
    res.json(result);
  } catch (err) {
    console.error("GET /api/excerpts error:", err);
    res.status(500).json({ error: "查询失败" });
  }
});

// ==================== 创建 ====================

router.post("/", upload.single("file"), async (req, res) => {
  try {
    const title = safeStr(req.body.title, 80);
    const author = safeStr(req.body.author, 40);
    const source = safeStr(req.body.source, 120);
    const rawTags = req.body.tags || "";
    const tags = rawTags
      .split(/[,，、\s]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);

    const file = req.file || null;
    const typedText = String(req.body.text || "").trim();
    const hasText = typedText.length > 0;

    if (!file && !hasText) {
      res.status(400).json({ error: "请上传文件或输入文字" });
      return;
    }

    const id = newId();
    const storageDir = config.storageDir;
    fs.mkdirSync(storageDir, { recursive: true });

    let storedName = "";
    let origName = "";
    let mime = "";
    let size = 0;
    let canPreview = false;
    let content = "";

    if (file) {
      const lower = file.originalname.toLowerCase();
      if (!lower.endsWith(".doc") && !lower.endsWith(".docx")) {
        res.status(400).json({ error: "仅支持 .doc / .docx 文件" });
        return;
      }

      const ext = lower.endsWith(".docx") ? ".docx" : ".doc";
      storedName = `${id}${ext}`;
      origName = file.originalname;
      mime = file.mimetype;
      size = file.size;
      canPreview = isDocx(storedName);

      fs.writeFileSync(path.join(storageDir, storedName), file.buffer);

      // 提取预览纯文本
      if (canPreview) {
        try {
          const result = await mammoth.extractRawText({ buffer: file.buffer });
          content = (result.value || "").slice(0, 10000);
        } catch {
          content = "（无法提取摘要）";
        }
      }
    } else {
      // 纯文字输入
      storedName = `${id}.txt`;
      mime = "text/plain;charset=utf-8";
      size = Buffer.byteLength(typedText, "utf-8");
      canPreview = true;
      content = typedText.slice(0, 50000);

      fs.writeFileSync(path.join(storageDir, storedName), typedText, "utf-8");
    }

    const excerpt = db.createExcerpt({
      id,
      userId: req.user.id,
      title,
      author,
      source,
      tags,
      content,
      storedName,
      origName,
      mime,
      size,
      canPreview,
    });

    res.status(201).json(excerpt);
  } catch (err) {
    console.error("POST /api/excerpts error:", err);
    res.status(500).json({ error: "保存失败" });
  }
});

// ==================== 标签列表（必须在 :id 前面） ====================

router.get("/tags/all", (req, res) => {
  try {
    const tags = db.getAllTags(req.user.id);
    res.json(tags);
  } catch (err) {
    console.error("GET /tags error:", err);
    res.status(500).json({ error: "查询标签失败" });
  }
});

// ==================== 单条详情 ====================

router.get("/:id", (req, res) => {
  try {
    const item = db.getExcerpt(req.params.id);
    if (!item || item.userId !== req.user.id) {
      res.status(404).json({ error: "不存在" });
      return;
    }
    res.json(item);
  } catch (err) {
    console.error("GET /api/excerpts/:id error:", err);
    res.status(500).json({ error: "查询失败" });
  }
});

// ==================== 更新 ====================

router.put("/:id", async (req, res) => {
  try {
    const item = db.getExcerpt(req.params.id);
    if (!item || item.userId !== req.user.id) {
      res.status(404).json({ error: "不存在" });
      return;
    }

    const update = {};

    if (req.body.title !== undefined) update.title = safeStr(req.body.title, 80);
    if (req.body.author !== undefined) update.author = safeStr(req.body.author, 40);
    if (req.body.source !== undefined) update.source = safeStr(req.body.source, 120);
    if (req.body.text !== undefined) update.content = String(req.body.text).trim().slice(0, 50000);

    if (req.body.tags !== undefined) {
      const rawTags = req.body.tags;
      if (typeof rawTags === "string") {
        update.tags = rawTags
          .split(/[,，、\s]+/)
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 10);
      } else if (Array.isArray(rawTags)) {
        update.tags = rawTags.slice(0, 10);
      }
    }

    // 如果更新正文且是 txt 条目，同步写存储文件
    if (update.content !== undefined && item.mime?.startsWith("text/")) {
      const filePath = path.join(config.storageDir, item.storedName);
      try {
        fs.writeFileSync(filePath, update.content, "utf-8");
      } catch (e) {
        console.warn("同步写入存储文件失败:", e);
      }
    }

    const updated = db.updateExcerpt(req.params.id, req.user.id, update);
    res.json(updated);
  } catch (err) {
    console.error("PUT /api/excerpts/:id error:", err);
    res.status(500).json({ error: "更新失败" });
  }
});

// ==================== 删除 ====================

router.delete("/:id", (req, res) => {
  try {
    const storedName = db.deleteExcerpt(req.params.id, req.user.id);
    if (storedName === false) {
      res.status(404).json({ error: "不存在" });
      return;
    }

    // 删除存储文件
    if (storedName) {
      const filePath = path.join(config.storageDir, storedName);
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch (e) {
        console.warn("删除存储文件失败:", e);
      }
    }

    res.status(204).end();
  } catch (err) {
    console.error("DELETE /api/excerpts/:id error:", err);
    res.status(500).json({ error: "删除失败" });
  }
});

// ==================== 下载原始文件 ====================

router.get("/:id/download", (req, res) => {
  try {
    const item = db.getExcerpt(req.params.id);
    if (!item || item.userId !== req.user.id) {
      res.status(404).send("Not found");
      return;
    }

    const filePath = path.join(config.storageDir, item.storedName);
    if (!fs.existsSync(filePath)) {
      res.status(410).send("文件已丢失");
      return;
    }

    res.download(filePath, item.origName || undefined);
  } catch (err) {
    console.error("GET /download error:", err);
    res.status(500).json({ error: "下载失败" });
  }
});

// ==================== 获取原始文件内容（预览用） ====================

router.get("/:id/blob", (req, res) => {
  try {
    const item = db.getExcerpt(req.params.id);
    if (!item || item.userId !== req.user.id) {
      res.status(404).send("Not found");
      return;
    }

    const filePath = path.join(config.storageDir, item.storedName);
    if (!fs.existsSync(filePath)) {
      res.status(410).send("文件已丢失");
      return;
    }

    res.setHeader("Content-Type", item.mime || "application/octet-stream");
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error("GET /blob error:", err);
    res.status(500).json({ error: "读取失败" });
  }
});

// ==================== 渲染 Markdown 内容 ====================

router.get("/:id/render", async (req, res) => {
  try {
    const item = db.getExcerpt(req.params.id);
    if (!item || item.userId !== req.user.id) {
      res.status(404).json({ error: "不存在" });
      return;
    }

    let html = "";

    if (item.mime?.startsWith("text/") || item.content) {
      const raw = item.content || "";
      html = await marked.parse(raw);
      html = sanitizeHtml(html, {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "h1", "h2", "details", "summary"]),
        allowedAttributes: { ...sanitizeHtml.defaults.allowedAttributes, img: ["src", "alt", "title"] },
      });
    }

    res.json({ id: item.id, html });
  } catch (err) {
    console.error("GET /render error:", err);
    res.status(500).json({ error: "渲染失败" });
  }
});

export default router;
