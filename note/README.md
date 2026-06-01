# 随笔书摘 · v2

极简个人书摘/随笔管理工具。服务器保存、SQLite 存储、密码鉴权。

## 功能

- 上传 Word 文件（.docx 可预览）或直接输入文字
- 全文搜索 + 标签分类 + 分页
- 密码登录保护
- Markdown 渲染（文字输入支持 MD）
- 深色模式自适应
- .docx 内联预览（mammoth.js）

## 目录结构

```
note/
├── server/                # Node.js 后端
│   ├── package.json
│   └── src/
│       ├── index.js       # 入口
│       ├── config.js      # 环境变量配置
│       ├── db.js          # SQLite
│       ├── auth.js        # 鉴权中间件 + 登录路由
│       └── routes/
│           └── excerpts.js # 书摘 CRUD + 搜索
├── web/                   # 前端（纯静态）
│   ├── login.html
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── deploy/                # 部署配置
│   ├── note.conf          # Nginx 反代配置
│   └── note.service       # systemd 服务
└── README.md
```

## 本地开发

```bash
cd note/server
cp .env.example .env       # 编辑密码等配置
npm install
npm run dev                # http://localhost:8787
```

## 部署到 VPS

```bash
# 1. 上传文件
rsync -avz --delete server/ root@your-vps:/var/lib/note/server/
rsync -avz --delete web/ root@your-vps:/var/www/note/web/

# 2. 安装依赖 & 启动
ssh root@your-vps "cd /var/lib/note/server && npm install --production"

# 3. 配置 systemd + Nginx
scp deploy/note.service root@your-vps:/etc/systemd/system/note.service
scp deploy/note.conf root@your-vps:/etc/nginx/conf.d/note.conf

ssh root@your-vps "
  systemctl daemon-reload
  systemctl enable --now note
  nginx -t && systemctl reload nginx
"
```

## 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `PORT` | `8787` | 服务端口 |
| `ADMIN_PASSWORD` | `dev-password-123` | **必改！** 管理员初始密码（首次启动创建 admin 用户） |
| `AUTH_PASSWORD` | — | 兼容旧版，`ADMIN_PASSWORD` 未设置时回退到此变量 |
| `DB_PATH` | `./storage/notes.db` | SQLite 文件路径 |
| `STORAGE_DIR` | `./storage/` | 上传文件目录 |
| `MAX_FILE_MB` | `25` | 文件上传上限 |
