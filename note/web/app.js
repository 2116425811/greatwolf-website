/* =================================================================
   随笔书摘 — 前端逻辑
   ================================================================= */

// ==================== 状态 ====================
const state = {
  page: 1,
  limit: 20,
  q: "",
  tag: "",
  items: [],
  total: 0,
  totalPages: 1,
  expandedId: "",
  expandedCache: new Map(),
  deleteTargetId: "",
};

// ==================== 鉴权 ====================

function getToken() {
  return sessionStorage.getItem("auth_token");
}

function setToken(token) {
  sessionStorage.setItem("auth_token", token);
}

function setUser(user) {
  sessionStorage.setItem("auth_user", JSON.stringify(user || null));
}

function getUser() {
  try {
    return JSON.parse(sessionStorage.getItem("auth_user"));
  } catch {
    return null;
  }
}

function clearAuth() {
  sessionStorage.removeItem("auth_token");
  sessionStorage.removeItem("auth_user");
}

async function ensureUserLoaded() {
  const cached = getUser();
  if (cached) return cached;
  try {
    const data = await apiFetch("/api/auth/me");
    if (data?.user) {
      setUser(data.user);
      return data.user;
    }
  } catch {
    // ignore
  }
  return null;
}

function updateUserBadge(user) {
  const el = document.getElementById("userDisplay");
  if (!el) return;
  if (!user) {
    el.hidden = true;
    return;
  }
  const name = user.displayName || user.username || "";
  el.textContent = `👤 ${name}`;
  el.hidden = !name;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(String(text));
    return true;
  } catch {
    return false;
  }
}

async function refreshInviteCodes() {
  const listEl = document.getElementById("inviteList");
  const statusEl = document.getElementById("inviteStatus");
  if (!listEl) return;

  if (statusEl) statusEl.textContent = "加载中…";
  try {
    const rows = await apiFetch("/api/auth/invite-codes");
    listEl.innerHTML = (rows || [])
      .map((r) => {
        const used = !!r.usedBy;
        const meta = used ? "已使用" : "未使用";
        return `
          <div class="invite-code-item">
            <div>
              <div class="invite-code" data-invite-code="${escapeHtml(r.code)}">${escapeHtml(r.code)}</div>
              <div class="meta">过期：${escapeHtml(r.expiresAt || "")}</div>
            </div>
            <div class="meta">${meta}</div>
          </div>
        `;
      })
      .join("");
    if (statusEl) statusEl.textContent = "";
  } catch (e) {
    if (statusEl) statusEl.textContent = e?.message || "加载失败";
  }
}

async function openInviteModal() {
  showById("inviteModal", true);
  const box = document.getElementById("newInviteBox");
  if (box) box.hidden = true;
  await refreshInviteCodes();
}

function closeInviteModal() {
  showById("inviteModal", false);
}

async function generateInviteCode() {
  const statusEl = document.getElementById("inviteStatus");
  const box = document.getElementById("newInviteBox");
  const codeEl = document.getElementById("newInviteCode");
  const expireEl = document.getElementById("newInviteExpire");
  if (statusEl) statusEl.textContent = "生成中…";

  try {
    const row = await apiFetch("/api/auth/invite-codes", { method: "POST" });
    if (codeEl) codeEl.textContent = row?.code || "";
    if (expireEl) expireEl.textContent = row?.expiresAt ? `过期：${row.expiresAt}` : "";
    if (box) box.hidden = false;
    if (statusEl) statusEl.textContent = "";
    await refreshInviteCodes();
  } catch (e) {
    if (statusEl) statusEl.textContent = e?.message || "生成失败";
  }
}

function checkAuth() {
  const token = getToken();
  if (!token) {
    window.location.replace("login.html");
    return false;
  }
  return true;
}

async function handleLogin(ev) {
  ev.preventDefault();
  const username = document.getElementById("usernameInput")?.value?.trim();
  const password = document.getElementById("passwordInput")?.value;
  const btn = document.getElementById("loginBtn");
  const errorEl = document.getElementById("loginError");

  btn.disabled = true;
  errorEl.hidden = true;

  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "登录失败");

    setToken(data.token);
    setUser(data.user);
    window.location.replace("index.html");
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  } finally {
    btn.disabled = false;
  }
}

async function handleRegister(ev) {
  ev.preventDefault();
  const username = document.getElementById("usernameInput")?.value?.trim();
  const displayName = document.getElementById("displayNameInput")?.value?.trim();
  const password = document.getElementById("passwordInput")?.value;
  const inviteCode = document.getElementById("inviteCodeInput")?.value?.trim();
  const btn = document.getElementById("loginBtn");
  const errorEl = document.getElementById("loginError");

  btn.disabled = true;
  errorEl.hidden = true;

  try {
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password, inviteCode, displayName }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "注册失败");

    setToken(data.token);
    setUser(data.user);
    window.location.replace("index.html");
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  } finally {
    btn.disabled = false;
  }
}

async function logout() {
  try {
    await apiFetch("/api/auth/logout", { method: "POST" });
  } catch {
    // ignore
  }

  clearAuth();
  window.location.replace("login.html");
}

// ==================== API 请求 ====================

async function apiFetch(path, options = {}) {
  const token = getToken();
  const res = await fetch(path, {
    ...options,
    headers: {
      ...(options.headers || {}),
      "X-Auth-Token": token,
    },
  });

  if (res.status === 401) {
    // token 失效，跳回登录
    clearAuth();
    window.location.replace("login.html");
    throw new Error("未登录");
  }

  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const data = await res.json();
      msg = data.error || msg;
    } catch {}
    throw new Error(msg);
  }

  // 204 No Content
  if (res.status === 204) return null;

  return res.json();
}

// ==================== 工具函数 ====================

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatRelativeTime(iso) {
  try {
    const d = new Date(iso);
    const ms = d.getTime();
    if (!Number.isFinite(ms)) return iso;
    const diff = Date.now() - ms;
    const sec = Math.floor(diff / 1000);
    if (sec < 60) return "刚刚";
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min} 分钟前`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} 小时前`;
    const day = Math.floor(hr / 24);
    if (day < 30) return `${day} 天前`;
    return new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" }).format(d);
  } catch {
    return iso;
  }
}

// 动态加载外部脚本
function loadScript(url) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = url;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`加载脚本失败: ${url}`));
    document.head.appendChild(s);
  });
}

function humanSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const units = ["B", "KB", "MB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function isDocx(name) {
  return String(name || "").toLowerCase().endsWith(".docx");
}

function isTextMime(mime) {
  return String(mime || "").toLowerCase().startsWith("text/");
}

function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

// ==================== 显示/隐藏视图 ====================

function showById(id, show) {
  const el = document.getElementById(id);
  if (!el) return;
  // 弹窗用 .open 类控制显示，避免 display 覆盖 hidden
  if (el.classList.contains("modal-overlay")) {
    el.classList.toggle("open", show);
    if (show) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "");
  } else {
    el.hidden = !show;
  }
}

function setStatus(text) {
  const el = document.getElementById("statusLine");
  if (!el) return;
  if (text) {
    el.textContent = text;
    el.hidden = false;
  } else {
    el.hidden = true;
  }
}

// ==================== 加载列表 ====================

async function loadList() {
  if (!checkAuth()) return;

  showById("loadingState", true);
  showById("errorState", false);
  showById("emptyState", false);
  showById("noResultState", false);
  showById("listWrap", false);
  showById("pagination", false);

  try {
    const params = new URLSearchParams({
      page: state.page,
      limit: state.limit,
    });
    if (state.q) params.set("q", state.q);
    if (state.tag) params.set("tag", state.tag);

    const data = await apiFetch(`/api/excerpts?${params}`);

    state.items = data.items || [];
    state.total = data.total || 0;
    state.totalPages = data.totalPages || 1;

    // 同步加载标签
    loadTags();

    // 更新计数
    const countEl = document.getElementById("itemCount");
    if (countEl) {
      if (state.total > 0) {
        countEl.textContent = `${state.total}`;
        countEl.hidden = false;
      } else {
        countEl.hidden = true;
      }
    }

    showById("loadingState", false);

    if (state.items.length === 0) {
      if (state.q || state.tag) {
        showById("noResultState", true);
        const hint = document.getElementById("noResultHint");
        if (hint) {
          const parts = [];
          if (state.q) parts.push(`搜索：${state.q}`);
          if (state.tag) parts.push(`标签：${state.tag}`);
          hint.textContent = parts.join(" · ");
        }
      } else {
        showById("emptyState", true);
      }
      return;
    }

    renderItems(state.items);
    renderPagination();
    showById("listWrap", true);
    showById("pagination", state.totalPages > 1);
  } catch (err) {
    console.error("loadList error:", err);
    showById("loadingState", false);
    showById("errorState", true);
    const msgEl = document.getElementById("errorMsg");
    if (msgEl) msgEl.textContent = `加载失败：${err.message}`;
  }
}

// ==================== 渲染列表 ====================

function renderItems(items) {
  const body = document.getElementById("listBody");
  if (!body) return;

  body.innerHTML = items
    .map((it) => {
      const when = escapeHtml(formatRelativeTime(it.createdAt));
      const author = escapeHtml((it.author || "").trim());
      const source = escapeHtml((it.source || "").trim());

      const quoteText = it.content
        ? escapeHtml(it.content.split("\n").slice(0, 3).join("\n").slice(0, 300))
        : "（无内容）";

      const tags = Array.isArray(it.tags) ? it.tags : [];
      const tagHtml = tags.length > 0
        ? `<div class="item-tags">${tags.map((t) => `<span class="item-tag">${escapeHtml(t)}</span>`).join("")}</div>`
        : "";

      const sizeLabel = humanSize(it.size);
      const fileInfo = it.origName
        ? `${escapeHtml(it.origName)}${sizeLabel ? " (" + sizeLabel + ")" : ""}`
        : "";

      const isExpanded = state.expandedId === it.id;
      const cached = state.expandedCache.get(it.id);
      const expHtml = cached?.html || "";
      const expMuted = cached?.muted ? " muted" : "";
      const expHidden = isExpanded ? "" : " hidden";

      const canPreview = it.canPreview;

      return `
        <article class="item" data-id="${escapeHtml(it.id)}" data-can-preview="${canPreview}">
          <p class="item-quote">${quoteText}</p>
          ${source ? `<div class="item-source">${source}</div>` : ""}
          ${tagHtml}

          <div class="item-footer">
            <div class="item-meta">
              <span class="meta-text">${when}</span>
              ${author ? `<span class="meta-text">${author}</span>` : ""}
              ${fileInfo ? `<span class="meta-text">${fileInfo}</span>` : ""}
            </div>
            <div class="item-actions">
              <button class="item-btn" data-action="edit" data-id="${escapeHtml(it.id)}">编辑</button>
              <button class="item-btn" data-action="download" data-id="${escapeHtml(it.id)}">下载</button>
              <button class="item-btn danger" data-action="delete" data-id="${escapeHtml(it.id)}">删除</button>
            </div>
          </div>

          <div class="item-expanded${expMuted}" data-role="expanded"${expHidden}>
            ${expHtml || ""}
          </div>
        </article>
      `;
    })
    .join("");
}

// ==================== 渲染分页 ====================

function renderPagination() {
  const info = document.getElementById("pageInfo");
  if (info) {
    info.textContent = `${state.page} / ${state.totalPages}`;
  }

  const prev = document.getElementById("prevPage");
  const next = document.getElementById("nextPage");
  if (prev) prev.disabled = state.page <= 1;
  if (next) next.disabled = state.page >= state.totalPages;
}

// ==================== 标签 ====================

async function loadTags() {
  try {
    const tags = await apiFetch("/api/excerpts/tags/all");
    const bar = document.getElementById("tagBar");
    if (!bar) return;

    const chips = bar.querySelectorAll(".tag-chip:not([data-tag=''])");
    chips.forEach((c) => c.remove());

    if (tags.length === 0) {
      bar.hidden = true;
      return;
    }

    bar.hidden = false;

    // 更新"全部"的 active 状态
    const allBtn = bar.querySelector('[data-tag=""]');
    if (allBtn) {
      allBtn.classList.toggle("active", !state.tag);
    }

    tags.forEach((tag) => {
      const btn = document.createElement("button");
      btn.className = "tag-chip";
      btn.dataset.tag = tag;
      btn.textContent = tag;
      if (state.tag === tag) btn.classList.add("active");
      btn.addEventListener("click", () => handleTagClick(tag));
      bar.appendChild(btn);
    });
  } catch (err) {
    // 标签加载失败不影响主列表
    console.warn("loadTags error:", err);
  }
}

function handleTagClick(tag) {
  state.tag = state.tag === tag ? "" : tag;
  state.page = 1;
  state.expandedId = "";
  loadList();
}

// ==================== 卡片展开/收起 ====================

async function handleItemClick(ev) {
  const itemEl = ev.target.closest("article.item");
  if (!itemEl) return;

  // 如果点的是按钮，不触发展开
  if (ev.target.closest("button")) return;
  if (ev.target.closest("[data-role='expanded']")) return;
  if (ev.target.closest(".item-actions")) return;

  const id = itemEl.dataset.id;
  const canPreview = itemEl.dataset.canPreview === "true";

  if (!id) return;

  if (state.expandedId === id) {
    state.expandedId = "";
    renderItems(state.items);
    return;
  }

  state.expandedId = id;
  state.expandedCache.set(id, { html: "加载中…", muted: true, loaded: false });
  renderItems(state.items);

  try {
    const content = await loadExpandedContent(id);
    state.expandedCache.set(id, content);
    if (state.expandedId === id) renderItems(state.items);
  } catch (err) {
    console.error(err);
    state.expandedCache.set(id, { html: "加载失败", muted: true, loaded: true });
    if (state.expandedId === id) renderItems(state.items);
  }
}

async function loadExpandedContent(id) {
  const item = state.items.find((x) => x.id === id);
  if (!item) return { html: "条目不存在", muted: true };

  // 文字类 → Markdown 渲染
  if (isTextMime(item.mime) || item.content) {
    try {
      const data = await apiFetch(`/api/excerpts/${encodeURIComponent(id)}/render`);
      if (data?.html) {
        return { html: data.html, muted: false };
      }
    } catch {
      // fallback: 直接显示纯文本
    }
    return { html: `<pre>${escapeHtml(item.content || "")}</pre>`, muted: false };
  }

  // .docx → mammoth 预览（动态加载）
  if (isDocx(item.storedName || item.origName)) {
    if (!window.mammoth?.convertToHtml) {
      try {
        await loadScript("https://unpkg.com/mammoth/mammoth.browser.min.js");
      } catch {
        return { html: "预览组件加载失败，请刷新重试", muted: true };
      }
    }
    try {
      const res = await fetch(`/api/excerpts/${encodeURIComponent(id)}/blob`, {
        headers: { "X-Auth-Token": getToken() },
      });
      const arrayBuffer = await res.arrayBuffer();
      const result = await window.mammoth.convertToHtml({ arrayBuffer });
      const html = result?.value || "";
      return { html: html || "（无可显示内容）", muted: false };
    } catch (err) {
      console.error(err);
      return { html: "文档预览失败，可能格式不支持", muted: true };
    }
  }

  return { html: "该类型暂不支持预览", muted: true };
}

// ==================== 投稿/编辑 ====================

function openSubmitModal() {
  document.getElementById("modalTitle").textContent = "投稿";
  document.getElementById("submitBtn").textContent = "保存";
  document.getElementById("editId").value = "";
  document.getElementById("titleInput").value = "";
  document.getElementById("authorInput").value = getUser()?.displayName || "";
  document.getElementById("sourceInput").value = "";
  document.getElementById("tagsInput").value = "";
  document.getElementById("fileInput").value = "";
  document.getElementById("textInput").value = "";
  document.getElementById("formStatus").textContent = "";
  showById("formModal", true);

  // 聚焦
  setTimeout(() => document.getElementById("titleInput").focus(), 100);
}

function openEditModal(id) {
  const item = state.items.find((x) => x.id === id);
  if (!item) return;

  document.getElementById("modalTitle").textContent = "编辑";
  document.getElementById("submitBtn").textContent = "更新";
  document.getElementById("editId").value = item.id;
  document.getElementById("titleInput").value = item.title || "";
  document.getElementById("authorInput").value = item.author || "";
  document.getElementById("sourceInput").value = item.source || "";
  document.getElementById("tagsInput").value = Array.isArray(item.tags) ? item.tags.join(", ") : "";
  document.getElementById("fileInput").value = "";
  document.getElementById("textInput").value = item.content || "";
  document.getElementById("formStatus").textContent = "";
  showById("formModal", true);

  // 如果是已有文件且非 text 类型，提醒
  if (item.origName && !isTextMime(item.mime)) {
    const status = document.getElementById("formStatus");
    status.textContent = `当前文件：${item.origName}（编辑文字不会修改原文件）`;
  }
}

function closeModal() {
  showById("formModal", false);
}

async function handleFormSubmit(ev) {
  ev.preventDefault();
  const btn = document.getElementById("submitBtn");
  const status = document.getElementById("formStatus");
  const editId = document.getElementById("editId").value;

  btn.disabled = true;
  status.textContent = "正在保存…";

  try {
    const title = document.getElementById("titleInput").value.trim();
    const author = document.getElementById("authorInput").value.trim();
    const source = document.getElementById("sourceInput").value.trim();
    const tags = document.getElementById("tagsInput").value.trim();
    const file = document.getElementById("fileInput").files?.[0] || null;
    const text = document.getElementById("textInput").value.trim();
    const hasText = text.length > 0;

    if (!file && !hasText && !editId) {
      status.textContent = "上传文件或写点什么吧";
      btn.disabled = false;
      return;
    }

    if (editId) {
      // === 编辑模式 ===
      await apiFetch(`/api/excerpts/${encodeURIComponent(editId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          author,
          source,
          tags,
          text,
        }),
      });
    } else {
      // === 新建模式 ===
      const form = new FormData();
      form.set("title", title);
      form.set("author", author);
      form.set("source", source);
      form.set("tags", tags);
      if (file) form.set("file", file, file.name);
      if (!file && hasText) form.set("text", text);

      await apiFetch("/api/excerpts", {
        method: "POST",
        body: form,
        // 不需要 Content-Type，fetch 自动设 multipart/form-data
      });
    }

    status.textContent = "已收入书摘 ✎";
    closeModal();
    state.expandedId = "";
    state.page = 1;
    await loadList();

    // 短暂提示
    setStatus(editId ? "已更新" : "新收入 ✎");
    setTimeout(() => setStatus(""), 2500);
  } catch (err) {
    console.error(err);
    status.textContent = `保存失败：${err.message}`;
  } finally {
    btn.disabled = false;
  }
}

// ==================== 删除 ====================

function openDeleteModal(id) {
  const item = state.items.find((x) => x.id === id);
  const hint = item?.title || item?.source || "这条书摘";
  document.getElementById("deleteHint").textContent = `确定删除「${hint}」？删了可就找不回了。`;
  state.deleteTargetId = id;
  document.getElementById("deleteStatus").textContent = "";
  showById("deleteModal", true);
}

function closeDeleteModal() {
  showById("deleteModal", false);
  state.deleteTargetId = "";
}

async function confirmDelete() {
  const id = state.deleteTargetId;
  if (!id) return;

  const btn = document.getElementById("confirmDeleteBtn");
  const status = document.getElementById("deleteStatus");

  btn.disabled = true;
  status.textContent = "删除中…";

  try {
    await apiFetch(`/api/excerpts/${encodeURIComponent(id)}`, { method: "DELETE" });
    closeDeleteModal();
    state.expandedId = "";
    state.expandedCache.delete(id);
    await loadList();
    setStatus("已删除");
    setTimeout(() => setStatus(""), 1500);
  } catch (err) {
    console.error(err);
    status.textContent = `删除失败：${err.message}`;
  } finally {
    btn.disabled = false;
  }
}

// ==================== 下载 ====================

function downloadItem(id) {
  const token = getToken();
  // 用临时 iframe 下载，避免离开当前页
  const url = `/api/excerpts/${encodeURIComponent(id)}/download`;
  const a = document.createElement("a");
  a.href = url;
  // 通过 fetch 添加 token
  fetch(url, { headers: { "X-Auth-Token": token } })
    .then((res) => {
      if (!res.ok) throw new Error("下载失败");
      return res.blob();
    })
    .then((blob) => {
      const url2 = URL.createObjectURL(blob);
      const a2 = document.createElement("a");
      a2.href = url2;
      // 尝试从 Content-Disposition 拿文件名
      a2.download = "";
      document.body.appendChild(a2);
      a2.click();
      document.body.removeChild(a2);
      URL.revokeObjectURL(url2);
    })
    .catch((err) => {
      console.error(err);
      setStatus("下载失败");
      setTimeout(() => setStatus(""), 1500);
    });
}

// ==================== 搜索 ====================

const debouncedSearch = debounce(() => {
  const q = document.getElementById("searchInput").value.trim();
  if (q === state.q) return;
  state.q = q;
  state.page = 1;
  state.expandedId = "";
  loadList();
}, 300);

function handleSearchInput() {
  const val = document.getElementById("searchInput").value;
  document.getElementById("searchClearBtn").hidden = !val;
  debouncedSearch();
}

function clearSearch() {
  document.getElementById("searchInput").value = "";
  document.getElementById("searchClearBtn").hidden = true;
  if (state.q) {
    state.q = "";
    state.page = 1;
    state.expandedId = "";
    loadList();
  }
}

// ==================== 事件绑定 ====================

async function init() {
  // 登录页不执行主初始化和 auth 重定向
  if (window.location.pathname.includes("login.html")) return;
  if (!checkAuth()) return;

  // 用户信息
  const user = await ensureUserLoaded();
  updateUserBadge(user);

  // admin：邀请码按钮
  const inviteBtn = document.getElementById("inviteBtn");
  if (inviteBtn) {
    const isAdmin = user?.role === "admin";
    inviteBtn.hidden = !isAdmin;
    if (isAdmin) inviteBtn.addEventListener("click", openInviteModal);
  }

  // 页面按钮
  document.querySelector("[data-action='submit']")?.addEventListener("click", openSubmitModal);
  document.querySelector("[data-action='logout']")?.addEventListener("click", logout);
  document.getElementById("generateInviteBtn")?.addEventListener("click", generateInviteCode);

  // 搜索
  document.getElementById("searchInput")?.addEventListener("input", handleSearchInput);
  document.getElementById("searchClearBtn")?.addEventListener("click", clearSearch);

  // 标签点击（委托到 tagBar）
  document.getElementById("tagBar")?.addEventListener("click", (ev) => {
    const chip = ev.target.closest(".tag-chip");
    if (!chip) return;
    const tag = chip.dataset.tag;
    if (tag === undefined) return;
    if (tag === "") {
      // "全部"
      state.tag = "";
    } else {
      handleTagClick(tag);
    }
  });

  // 卡片点击（展开）
  document.getElementById("listBody")?.addEventListener("click", handleItemClick);

  // 卡片内操作按钮（编辑、下载、删除）- 委托到 listBody
  document.getElementById("listBody")?.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    if (!action) return;

    ev.stopPropagation();

    if (action === "edit" && id) { openEditModal(id); }
    if (action === "download" && id) { downloadItem(id); }
    if (action === "delete" && id) { openDeleteModal(id); }
  });

  // 表单提交
  document.getElementById("submitForm")?.addEventListener("submit", handleFormSubmit);

  // 关闭模态框
  document.querySelectorAll("[data-action='close-modal']").forEach((el) => {
    el.addEventListener("click", closeModal);
  });
  document.querySelectorAll("[data-action='close-delete']").forEach((el) => {
    el.addEventListener("click", closeDeleteModal);
  });
  document.querySelectorAll("[data-action='close-invite']").forEach((el) => {
    el.addEventListener("click", closeInviteModal);
  });
  document.getElementById("confirmDeleteBtn")?.addEventListener("click", confirmDelete);

  // 点击模态背景关闭
  document.getElementById("formModal")?.addEventListener("click", (ev) => {
    if (ev.target === ev.currentTarget) closeModal();
  });
  document.getElementById("deleteModal")?.addEventListener("click", (ev) => {
    if (ev.target === ev.currentTarget) closeDeleteModal();
  });
  document.getElementById("inviteModal")?.addEventListener("click", (ev) => {
    if (ev.target === ev.currentTarget) closeInviteModal();
  });

  // 邀请码复制
  document.getElementById("newInviteCode")?.addEventListener("click", async () => {
    const text = document.getElementById("newInviteCode")?.textContent;
    if (!text) return;
    const ok = await copyText(text);
    const statusEl = document.getElementById("inviteStatus");
    if (statusEl) {
      statusEl.textContent = ok ? "已复制" : "复制失败";
      setTimeout(() => {
        if (statusEl.textContent === "已复制" || statusEl.textContent === "复制失败") statusEl.textContent = "";
      }, 1200);
    }
  });
  document.getElementById("inviteList")?.addEventListener("click", async (ev) => {
    const codeEl = ev.target.closest("[data-invite-code]");
    const code = codeEl?.dataset?.inviteCode;
    if (!code) return;
    const ok = await copyText(code);
    const statusEl = document.getElementById("inviteStatus");
    if (statusEl) {
      statusEl.textContent = ok ? "已复制" : "复制失败";
      setTimeout(() => {
        if (statusEl.textContent === "已复制" || statusEl.textContent === "复制失败") statusEl.textContent = "";
      }, 1200);
    }
  });

  // 分页
  document.getElementById("prevPage")?.addEventListener("click", () => {
    if (state.page > 1) {
      state.page--;
      state.expandedId = "";
      loadList();
    }
  });
  document.getElementById("nextPage")?.addEventListener("click", () => {
    if (state.page < state.totalPages) {
      state.page++;
      state.expandedId = "";
      loadList();
    }
  });

  // 重试
  document.getElementById("retryBtn")?.addEventListener("click", () => {
    loadList();
  });

  // 初始加载
  loadList();
}

// DOM 就绪后初始化
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
