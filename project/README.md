# 📁 我的文件空间

一个漂亮简洁的网页版文件管理器。适合前端新手练手部署。

## 功能

- 上传文件（点击按钮或拖拽）
- 自动按类型分类（文档、图片、视频、音频、压缩包、其他）
- 网格/列表两种视图
- 搜索文件
- 文件预览弹窗
- 存储空间进度条
- 数据保存在浏览器中（localStorage）

## 如何部署

### 方法一：直接打开（最简单）

双击 `index.html` 即可在浏览器中运行。

### 方法二：使用 VS Code 插件

1. 安装 VS Code 插件 **Live Server**
2. 右键 `index.html` → 选择「Open with Live Server」

### 方法三：使用 Python

```bash
# 进入项目目录
cd project

# 启动 HTTP 服务
python -m http.server 8080
```

然后浏览器打开 `http://localhost:8080`

### 方法四：部署到 Netlify（免费）

1. 把整个 `project` 文件夹上传到 GitHub
2. 登录 [netlify.com](https://netlify.com)
3. 点击「Import from Git」选择你的仓库
4. 发布目录选 `project`
5. 点击 Deploy 即可获得公网地址

## 文件结构

```
project/
├── index.html    # 主页面
├── css/
│   └── style.css # 样式文件
├── js/
│   └── app.js    # 交互逻辑
└── README.md     # 本说明
```

## 备注

当前版本为纯前端演示，文件数据存储在浏览器 localStorage 中。如需真正的文件存储功能，需要配合后端服务。
