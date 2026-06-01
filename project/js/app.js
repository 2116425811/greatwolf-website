/* ========================================
   我的文件空间 - JavaScript
   ======================================== */

// ========== 文件类型分类规则 ==========
const TYPE_MAP = [
  { category: 'documents',  extensions: ['pdf','doc','docx','xls','xlsx','ppt','pptx','txt','csv','md','rtf','odt','ods','odp'],                     icon: '📄' },
  { category: 'images',     extensions: ['jpg','jpeg','png','gif','bmp','webp','svg','ico','tiff','tif','avif','heic','heif'],                       icon: '🖼️' },
  { category: 'videos',     extensions: ['mp4','avi','mkv','mov','wmv','flv','webm','m4v','mpg','mpeg','3gp','ogv'],                                 icon: '🎬' },
  { category: 'audio',      extensions: ['mp3','wav','flac','aac','ogg','wma','m4a','opus','mid','midi'],                                            icon: '🎵' },
  { category: 'archives',   extensions: ['zip','rar','7z','tar','gz','bz2','xz','z','iso','tgz','tbz2'],                                              icon: '📦' },
];

const DEFAULT_ICON = '📎';

function getFileInfo(name) {
  const ext = name.split('.').pop().toLowerCase();
  for (const type of TYPE_MAP) {
    if (type.extensions.includes(ext)) return { category: type.category, icon: type.icon };
  }
  return { category: 'other', icon: DEFAULT_ICON };
}

function formatSize(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const k = 1024;
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  return (bytes / Math.pow(k, i)).toFixed(i > 0 ? 1 : 0) + ' ' + units[i];
}

function formatDate(ts) {
  const d = new Date(ts);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const MAX_STORAGE = 50 * 1024 * 1024; // 50 MB
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

// ========== 状态管理 ==========
let files = [];
let currentCategory = 'all';
let currentView = 'grid';
let searchQuery = '';

// ========== DOM 引用 ==========
const $ = id => document.getElementById(id);
const $$ = sel => document.querySelectorAll(sel);

const fileInput     = $('fileInput');
const uploadBtn     = $('uploadBtn');
const dropZone      = $('dropZone');
const fileGrid      = $('fileGrid');
const fileList      = $('fileList');
const searchInput   = $('searchInput');
const emptyState    = $('emptyState');
const storageBar    = $('storageBar');
const storageText   = $('storageText');
const filesTitle    = $('filesTitle');
const filesCount    = $('filesCount');
const previewModal  = $('previewModal');
const confirmModal  = $('confirmModal');
const clearAllBtn   = $('clearAllBtn');

// ========== 存储操作 ==========
function loadFiles() {
  try {
    const data = localStorage.getItem('myFileSpace_files');
    return data ? JSON.parse(data) : [];
  } catch { return []; }
}

function saveFiles() {
  localStorage.setItem('myFileSpace_files', JSON.stringify(files));
}

// ========== Toast 通知 ==========
function showToast(msg, type = 'success') {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.animation = 'slideOutRight 0.3s ease forwards';
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

// ========== 文件处理 ==========
function handleFiles(fileList) {
  const newFiles = [];
  let totalAdded = 0;

  for (const file of fileList) {
    if (file.size > MAX_FILE_SIZE) {
      showToast(`"${file.name}" 超过 10MB 限制，已跳过`, 'warning');
      continue;
    }

    const totalSize = files.reduce((s, f) => s + f.size, 0) + newFiles.reduce((s, f) => s + f.size, 0);
    if (totalSize + file.size > MAX_STORAGE) {
      showToast(`空间不足，"${file.name}" 已跳过`, 'error');
      continue;
    }

    const info = getFileInfo(file.name);
    newFiles.push({
      id: Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      name: file.name,
      size: file.size,
      type: info.category,
      icon: info.icon,
      lastModified: file.lastModified || Date.now(),
      data: null // 大文件不存 base64
    });
    totalAdded++;
  }

  if (totalAdded > 0) {
    showToast(`成功上传 ${totalAdded} 个文件`);
  }
  files = [...files, ...newFiles];
  saveFiles();
  render();
}

// 上传按钮
uploadBtn.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  if (fileInput.files.length) {
    handleFiles(fileInput.files);
    fileInput.value = '';
  }
});

// ========== 拖拽上传 ==========
dropZone.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('dragover', e => {
  e.preventDefault();
  dropZone.classList.add('dragover');
});

dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('dragover');
});

dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (e.dataTransfer.files.length) {
    handleFiles(e.dataTransfer.files);
  }
});

// ========== 渲染 ==========
function render() {
  updateSidebarCounts();
  updateStorageBar();

  // 过滤
  let filtered = files;
  if (currentCategory !== 'all') {
    filtered = filtered.filter(f => f.type === currentCategory);
  }
  if (searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    filtered = filtered.filter(f => f.name.toLowerCase().includes(q));
  }

  // 按时间排序（最新的在前）
  filtered.sort((a, b) => b.lastModified - a.lastModified);

  const titleMap = {
    all: '全部文件', documents: '文档', images: '图片',
    videos: '视频', audio: '音频', archives: '压缩包', other: '其他'
  };
  filesTitle.textContent = titleMap[currentCategory] || '全部文件';
  filesCount.textContent = `共 ${filtered.length} 个文件`;

  if (filtered.length === 0) {
    fileGrid.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">${searchQuery ? '🔍' : '📂'}</span>
        <h3>${searchQuery ? '没有找到匹配的文件' : '这里还没有文件'}</h3>
        <p>${searchQuery ? '试试其他关键词' : '点击右上角「上传文件」或拖拽文件到此处'}</p>
      </div>`;
    fileGrid.style.display = 'grid';
    fileList.style.display = 'none';
    return;
  }

  if (currentView === 'grid') {
    renderGrid(filtered);
    fileGrid.style.display = 'grid';
    fileList.style.display = 'none';
  } else {
    renderList(filtered);
    fileGrid.style.display = 'none';
    fileList.style.display = 'block';
  }
}

function renderGrid(items) {
  fileGrid.innerHTML = items.map(f => `
    <div class="file-card" data-id="${f.id}">
      <div class="card-actions">
        <button class="card-delete" data-id="${f.id}" title="删除">✕</button>
      </div>
      <span class="file-icon">${f.icon}</span>
      <div class="file-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
      <div class="file-meta">${formatSize(f.size)}</div>
    </div>
  `).join('');

  // 点击卡片预览
  fileGrid.querySelectorAll('.file-card').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('.card-delete')) return;
      const id = card.dataset.id;
      const file = files.find(f => f.id === id);
      if (file) openPreview(file);
    });
  });

  // 删除按钮
  fileGrid.querySelectorAll('.card-delete').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      deleteFile(btn.dataset.id);
    });
  });
}

function renderList(items) {
  fileList.innerHTML = items.map(f => `
    <div class="list-item" data-id="${f.id}">
      <span class="list-icon">${f.icon}</span>
      <span class="list-name">${escapeHtml(f.name)}</span>
      <span class="list-size">${formatSize(f.size)}</span>
      <span class="list-type">${f.type}</span>
      <span class="list-date">${formatDate(f.lastModified)}</span>
      <button class="list-delete" data-id="${f.id}" title="删除">✕</button>
    </div>
  `).join('');

  fileList.querySelectorAll('.list-item').forEach(item => {
    item.addEventListener('click', e => {
      if (e.target.closest('.list-delete')) return;
      const id = item.dataset.id;
      const file = files.find(f => f.id === id);
      if (file) openPreview(file);
    });
  });

  fileList.querySelectorAll('.list-delete').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      deleteFile(btn.dataset.id);
    });
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ========== 侧边栏计数 ==========
function updateSidebarCounts() {
  const counts = { all: files.length };
  for (const f of files) {
    counts[f.type] = (counts[f.type] || 0) + 1;
  }
  $('countAll').textContent = counts.all || 0;
  $('countDocuments').textContent = counts.documents || 0;
  $('countImages').textContent = counts.images || 0;
  $('countVideos').textContent = counts.videos || 0;
  $('countAudio').textContent = counts.audio || 0;
  $('countArchives').textContent = counts.archives || 0;
  $('countOther').textContent = counts.other || 0;
}

function updateStorageBar() {
  const total = files.reduce((s, f) => s + f.size, 0);
  const pct = Math.min((total / MAX_STORAGE) * 100, 100);
  storageBar.style.width = pct + '%';
  storageText.textContent = `${formatSize(total)} / ${formatSize(MAX_STORAGE)}`;
}

// ========== 分类切换 ==========
$$('.nav-item').forEach(item => {
  item.addEventListener('click', () => {
    $$('.nav-item').forEach(n => n.classList.remove('active'));
    item.classList.add('active');
    currentCategory = item.dataset.category;
    render();
  });
});

$$('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    $$('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    currentCategory = tab.dataset.category;
    render();
  });
});

// ========== 搜索 ==========
searchInput.addEventListener('input', () => {
  searchQuery = searchInput.value;
  render();
});

// ========== 视图切换 ==========
$$('.view-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.view-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentView = btn.dataset.view;
    render();
  });
});

// ========== 预览弹窗 ==========
function openPreview(file) {
  $('modalTitle').textContent = file.name;

  const isImage = file.type === 'images';
  let previewContent = '';

  if (isImage && file.data) {
    previewContent = `<img src="${file.data}" alt="${escapeHtml(file.name)}" class="preview-image" />`;
  } else {
    previewContent = `<span class="preview-icon">${file.icon}</span>`;
  }

  $('modalBody').innerHTML = `
    ${previewContent}
    <div class="preview-info">
      <div class="preview-info-item">
        <span class="label">文件名</span>
        <span class="value">${escapeHtml(file.name)}</span>
      </div>
      <div class="preview-info-item">
        <span class="label">大小</span>
        <span class="value">${formatSize(file.size)}</span>
      </div>
      <div class="preview-info-item">
        <span class="label">类型</span>
        <span class="value">${file.type}</span>
      </div>
      <div class="preview-info-item">
        <span class="label">上传时间</span>
        <span class="value">${formatDate(file.lastModified)}</span>
      </div>
    </div>
  `;

  $('modalDelete').onclick = () => {
    previewModal.classList.remove('show');
    deleteFile(file.id);
  };

  $('modalDownload').onclick = () => downloadFile(file);

  previewModal.classList.add('show');
}

// ========== 下载 ==========
function downloadFile(file) {
  // 生成一个简单的包含文件信息的文本下载（浏览器无法访问真实文件数据）
  const content = `文件名: ${file.name}\n大小: ${formatSize(file.size)}\n类型: ${file.type}\n上传时间: ${formatDate(file.lastModified)}\n\n注意：本演示版本仅记录文件元信息，原始文件数据需要服务端支持。`;
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${file.name}.info.txt`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`文件信息已下载`);
}

// ========== 删除文件 ==========
function deleteFile(id) {
  files = files.filter(f => f.id !== id);
  saveFiles();
  render();
  showToast('文件已删除');
}

// ========== 清空全部 ==========
clearAllBtn.addEventListener('click', () => {
  if (files.length === 0) {
    showToast('已经没有文件了', 'warning');
    return;
  }
  confirmModal.classList.add('show');
});

$('confirmClose').addEventListener('click', () => confirmModal.classList.remove('show'));
$('confirmCancel').addEventListener('click', () => confirmModal.classList.remove('show'));
$('confirmOk').addEventListener('click', () => {
  files = [];
  saveFiles();
  render();
  confirmModal.classList.remove('show');
  showToast('所有文件已清空');
});

// ========== 关闭模态窗口 ==========
$$('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', e => {
    if (e.target === overlay) overlay.classList.remove('show');
  });
});

$('modalClose').addEventListener('click', () => previewModal.classList.remove('show'));

// ========== 键盘快捷键 ==========
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    previewModal.classList.remove('show');
    confirmModal.classList.remove('show');
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
    e.preventDefault();
    searchInput.focus();
  }
});

// ========== 初始化 ==========
files = loadFiles();
render();
