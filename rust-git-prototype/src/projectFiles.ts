import { day, historyFrom, type Change, type Repo } from './model.ts'

// Only changed lines have a leading +/- marker. Context keeps its original indentation.
export function diffText(path: string, status: Change['status']) {
  if (path.endsWith('SampleList.tsx'))
    return `import { Button, List } from 'antd'
import { DeleteOutlined } from '@ant-design/icons'

interface Props {
  value: string[]
  onChange: (next: string[]) => void
}

export default function SampleList({ value, onChange }: Props) {
  const remove = (index: number) =>
    onChange(value.filter((_, i) => i !== index))

  return (
    <List dataSource={value} renderItem={(item, i) => (
      <List.Item actions={[
        <Button key="delete" icon={<DeleteOutlined />} onClick={() => remove(i)} />
      ]}>{item}</List.Item>
    )} />
  )
}`
  if (path.endsWith('.gitignore'))
    return `workspace.xml
tasks.xml
+shelf/
+httpRequests/`
  if (/\.env(\.|$)/.test(path))
    return `NODE_ENV=test
APP_TITLE=ICCS Admin
-API_BASE_URL=/api/v1
+API_BASE_URL=/api/v2
+ENABLE_REVIEW_TRIAL=true
MOCK=false`
  if (path.endsWith('package.json'))
    return `{
  "name": "iccs-admin-web",
  "private": true,
-  "version": "1.0.8",
+  "version": "1.0.9",
  "scripts": {
    "dev": "umi dev",
    "build": "umi build"
  },
  "dependencies": {
-    "antd": "^5.22.0",
+    "antd": "^5.24.1",
    "react": "^18.3.1"
  }
}`
  if (path === 'src/components/Commit.tsx')
    return `import type { CommitInfo } from '../types'

interface Props {
  commit: CommitInfo
  selected: boolean
}

export function Commit({ commit, selected }: Props) {
  return (
    <li aria-selected={selected}>
      <code>{commit.id.slice(0, 8)}</code>
      <span>{commit.message}</span>
      <span>{commit.author}</span>
    </li>
  )
}`
  if (path === 'src/App.tsx')
    return `import { useState } from 'react'
import { useHistory } from './hooks'
+import { Commit } from './components/Commit'

export default function App() {
-  const commits = useHistory()
+  const [author, setAuthor] = useState('')
+  const commits = useHistory({ author })

  return (
    <main>
-      <pre>{JSON.stringify(commits)}</pre>
+      <input value={author} onChange={e => setAuthor(e.target.value)} />
+      <ul>
+        {commits.map((commit, i) => (
+          <Commit key={commit.id} commit={commit} selected={i === 0} />
+        ))}
+      </ul>
    </main>
  )
}`
  if (/\.[jt]sx$/.test(path))
    return `+import { useState } from 'react'
import { Button, Form, Input } from 'antd'
import { runTrial } from '@/services/review'
+import SampleList from '@/components/SampleList'
import styles from './index.less'

export function ReviewRule() {
  const [form] = Form.useForm()
+  const [samples, setSamples] = useState<string[]>([])

  const onFinish = async ({ rule }: { rule: string }) => {
-    await runTrial({ rule })
+    await runTrial({ rule, samples })
  }

  return (
    <Form form={form} onFinish={onFinish} className={styles.editor}>
      <Form.Item label="审核规则" name="rule" required>
        <Input.TextArea rows={4} />
      </Form.Item>
+      <SampleList
+        value={samples}
+        onChange={setSamples}
+      />
      <Button htmlType="submit">试跑</Button>
    </Form>
  )
}`
  if (/\.(less|s?css)$/.test(path))
    return `.editor {
  width: 100%;
-  max-width: 640px;
+  max-width: 800px;
  margin: 0 auto;
+
+  :global(.ant-list-item) {
+    align-items: flex-start;
+    padding: 12px 0;
+    gap: 8px;
+    overflow-wrap: anywhere;
+  }
}`
  if (path === 'README.md' && (status === '?' || status === 'A'))
    return `# RustGit

Run \`npm run tauri dev\` to start the desktop client.`
  if (path.endsWith('.md'))
    return `## Development

-Run the local development server.
+Install dependencies before starting the development server.

\`\`\`sh
+npm ci
npm run dev
\`\`\``
  if (path.endsWith('.vue'))
    return `<template>
  <section>
-    <textarea v-model="rule" />
+    <textarea v-model="rule" rows="4" />
+    <button :disabled="!rule.trim()" @click="run">试跑</button>
  </section>
</template>`
  if (path.endsWith('routes.py'))
    return `from fastapi import APIRouter
-from src.agents.reviewer import review
+from fastapi import HTTPException
+from src.agents.reviewer import review_clauses

router = APIRouter()

@router.post("/review")
-async def run(clause: str):
-    return await review(clause)
+async def run(clauses: list[str]):
+    if not clauses:
+        raise HTTPException(422, "请至少提交一条合同条款")
+    return await review_clauses(clauses)`
  if (/test_.*\.py$/.test(path))
    return `import pytest

from src.agents.reviewer import review_clauses


+@pytest.mark.asyncio
+async def test_empty_clauses():
+    assert await review_clauses([]) == []
+
+
+@pytest.mark.asyncio
+async def test_order():
+    clauses = [
+        "签署日期",
+        "合同金额",
+    ]
+    result = await review_clauses(clauses)
+    assert [item.index for item in result] == [0, 1]`
  if (path.endsWith('.py'))
    return `+import asyncio
+
from app.models import Review
from app.llm.client import review

-async def review_clauses(clauses):
-    return [await review(text) for text in clauses]
+async def review_clauses(clauses: list[str]) -> list[Review]:
+    if not clauses:
+        return []
+
+    jobs = [review(text) for text in clauses]
+    results = await asyncio.gather(*jobs)
+
+    return list(results)`
  if (path.endsWith('pyproject.toml'))
    return `[project]
name = "contract-agent"
-version = "0.1.0"
-requires-python = ">=3.10"
+version = "0.2.0"
+requires-python = ">=3.11"`
  if (/Cargo\.(toml|lock)$/.test(path))
    return `[package]
name = "rust-git"
version = "0.1.0"
edition = "2021"

[dependencies]
-git2 = "0.19"
+git2 = "0.20"`
  if (path.endsWith('log.rs'))
    return `use git2::Commit;

pub struct LogFilter {
+    pub author: Option<String>,
    pub since: i64,
}

impl LogFilter {
    pub fn matches(&self, commit: &Commit) -> bool {
-        commit.time().seconds() >= self.since
+        if commit.time().seconds() < self.since {
+            return false;
+        }
+        match &self.author {
+            Some(name) => commit.author().name() == Some(name.as_str()),
+            None => true,
+        }
    }
}`
  if (path === 'src-tauri/src/lib.rs')
    return `use git2::Repository;
use crate::log::{history, CommitInfo};

#[tauri::command]
-fn commits(path: String) -> Vec<CommitInfo> {
+fn commits(
+    path: String,
+    author: Option<String>,
+) -> Result<Vec<CommitInfo>, String> {
-    history(Repository::open(path).unwrap())
+    let repo = Repository::open(path)
+        .map_err(|err| err.to_string())?;
+    let rows = history(repo);
+    Ok(match author {
+        Some(name) if !name.is_empty() => rows.into_iter().filter(|row| row.author == name).collect(),
+        _ => rows,
+    })
}`
  if (path.endsWith('.rs'))
    return `use git2::Repository;

pub fn current_branch(repo: &Repository) -> String {
-    repo.head().unwrap().shorthand().unwrap().to_owned()
+    repo.head().ok()
+        .and_then(|head| head.shorthand().map(str::to_owned))
+        .unwrap_or_else(|| "HEAD".into())
}`
  if (path.endsWith('.json'))
    return `{
-  "enabled": false,
+  "enabled": true,
  "locale": "zh-CN"
}`
  return `import { request } from '@umijs/max'

export interface TrialParams {
  rule: string
+  samples?: string[]
}

export function runTrial(params: TrialParams) {
-  return request('/api/review/run', {
+  return request('/api/review/trial', {
    method: 'POST',
-    data: params,
+    data: {
+      ...params,
+      samples: params.samples ?? [],
+    },
  })
}`
}

export type Line = { mark: string; text: string; before?: number; after?: number }

export function readDiff(path: string, status: Change['status']) {
  const lines: Line[] = []
  let before = 0,
    after = 0
  for (const raw of diffText(path, status).split('\n')) {
    const prefix = /^[+-]/.test(raw) ? raw.charAt(0) : ''
    const mark = status === 'M' ? prefix : status === 'D' ? '-' : '+'
    if (prefix && prefix !== mark) continue
    const line: Line = { mark, text: raw.slice(prefix.length) }
    if (mark !== '+') line.before = ++before
    if (mark !== '-') line.after = ++after
    lines.push(line)
  }
  return { lines, before, after }
}

// File paths and file bodies come from the same snapshot. For files changed
// in the demo, the two sides of the matching diff are the source of truth.
function contents(path: string, status: Change['status'], side: 'before' | 'after') {
  return readDiff(path, status)
    .lines.filter((line) => line[side])
    .map((line) => line.text)
    .join('\n')
}
const before = (path: string) => contents(path, 'M', 'before')
const json = (value: unknown) => JSON.stringify(value, null, 2)
const admin: Record<string, string> = {
  '.husky/pre-commit': '#!/bin/sh\nnpx lint-staged',
  'cicd/build.sh': '#!/bin/sh\nset -eu\nyarn install --frozen-lockfile\nyarn build',
  'config/routes.ts': `export default [
  { path: '/', redirect: '/review-rule' },
  {
    name: '审查规则',
    path: '/review-rule',
    component: './review-rule',
  },
]`,
  'docs/审查规则导入说明.md': `# 审查规则导入说明

## 模板与字段

使用规则列表右上角的「下载模板」获取最新工作簿。

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| 规则名称 | 是 | 同一目录内不可重复 |
| 审查要点 | 是 | 描述触发风险的条件 |
| 正例 | 否 | 可填写多段示例 |

## 校验

上传后先检查预览中的错误行，再确认导入。`,
  'mock/review-rule.ts': `export default {
  'POST /api/review/trial': {
    success: true,
    data: {
      matched: true,
      riskLevel: 'medium',
      suggestion: '请明确付款期限。',
    },
  },
}`,
  'node_modules/.package-lock.json': json({
    name: 'iccs-admin-web',
    version: '1.0.9',
    lockfileVersion: 3,
    packages: { 'node_modules/react': { version: '18.3.1' }, 'node_modules/antd': { version: '5.24.1' } },
  }),
  'plugins/index.ts': `import type { IApi } from 'umi'

export default function register(api: IApi) {
  api.onStart(() => {
    api.logger.info('ICCS Admin Web')
  })
}`,
  'public/robots.txt': 'User-agent: *\nDisallow: /',
  'scripts/build.js': `const { execFileSync } = require('node:child_process')

process.env.NODE_ENV = 'production'
execFileSync('umi', ['build'], { stdio: 'inherit' })`,
  'src/app.tsx': `import Header from '@/components/Header'

export const layout = () => ({
  title: 'ICCS Admin',
  layout: 'mix',
  headerRender: () => <Header />,
})`,
  'src/components/Header/index.tsx': `import { Typography } from 'antd'

export default function Header() {
  return (
    <header>
      <Typography.Title level={4}>合同审查管理平台</Typography.Title>
    </header>
  )
}`,
  'src/pages/review-rule/index.tsx': before('src/pages/review-rule/index.tsx'),
  'src/pages/review-rule/index.less': before('src/pages/review-rule/index.less'),
  'src/services/review.ts': before('src/services/review.ts'),
  'src/services/api.ts': `import { request } from '@umijs/max'

export interface UserInfo {
  id: string
  name: string
}

export function currentUser() {
  return request<UserInfo>('/api/user/current')
}`,
  '.editorconfig': `root = true

[*]
charset = utf-8
end_of_line = lf
indent_style = space
indent_size = 2
trim_trailing_whitespace = true
insert_final_newline = true

[*.md]
trim_trailing_whitespace = false`,
  '.env': 'APP_TITLE=ICCS Admin\nAPI_BASE_URL=/api\nMOCK=false',
  '.env.dev': 'NODE_ENV=development\nAPI_BASE_URL=/api/dev\nMOCK=true',
  '.env.pre': 'NODE_ENV=production\nAPP_ENV=pre\nAPI_BASE_URL=/api/pre',
  '.env.pro': 'NODE_ENV=production\nAPP_ENV=pro\nAPI_BASE_URL=/api/v2',
  '.env.test': before('.env.test'),
  '.eslintignore': 'node_modules/\ndist/\ncoverage/\nsrc/.umi/',
  '.eslintrc.js': "module.exports = {\n  extends: ['eslint:recommended'],\n  root: true,\n}",
  '.gitignore': 'node_modules/\ndist/\ncoverage/\nsrc/.umi/\n.env.local\n*.log\n.DS_Store',
  '.npmrc': 'save-exact=true\nfund=false',
  '.prettierignore': 'dist/\ncoverage/\nyarn.lock',
  '.prettierrc.js': 'module.exports = {\n  semi: false,\n  singleQuote: true,\n  printWidth: 100,\n}',
  'AI应用管理-原型V1.1-2026.9.7(3).html': `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8">
    <title>AI 应用管理</title>
  </head>
  <body>
    <main>
      <h1>应用管理</h1>
      <button>新建应用</button>
      <p>合同审查助手</p>
    </main>
  </body>
</html>`,
  'jsconfig.json': json({
    compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] } },
    exclude: ['dist', 'node_modules'],
  }),
  'package.json': before('package.json'),
  'README.md': `# iccs-admin-web

合同审查管理前端，包含审查规则配置、资讯管理和 AI 应用管理。

## 本地开发

\`\`\`sh
yarn install
yarn dev
\`\`\`

## 构建

运行 yarn build，构建产物保存在 dist/ 目录。

## 目录

- config/ 路由与构建配置
- mock/ 本地接口数据
- src/pages/ 业务页面
- src/services/ 接口请求
- docs/ 使用说明`,
  'tailwind.config.js': `module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  theme: { extend: {} },
  plugins: [],
}`,
  'tailwind.css': '@tailwind base;\n@tailwind components;\n@tailwind utilities;',
  'tsconfig.json': json({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      jsx: 'react-jsx',
      strict: true,
      baseUrl: '.',
      paths: { '@/*': ['src/*'] },
    },
    include: ['src', 'config', 'mock'],
  }),
  'yarn.lock':
    '# yarn lockfile v1\n\nreact@^18.3.1:\n  version "18.3.1"\n\nantd@^5.24.1:\n  version "5.24.1"',
}

const agent: Record<string, string> = {
  '.github/workflows/ci.yml': `name: Agent tests
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.11"
      - run: pip install -r requirements.txt
      - run: python -m pytest`,
  'config/settings.yaml':
    'service: contract-agent\nport: 8000\nreview:\n  max_clauses: 64\n  timeout: 30',
  'docs/接口文档.md': `# 合同审查接口

## POST /review

请求体为合同条款数组，按提交顺序返回审查结果。

示例请求

["合同金额为 1200 元", "付款时间另行约定"]

空数组返回 422，正文中包含错误说明。`,
  'src/agents/reviewer.py': before('src/agents/reviewer.py'),
  'src/api/routes.py': before('src/api/routes.py'),
  'src/models/contract.py': `from pydantic import BaseModel, Field


class Contract(BaseModel):
    title: str
    clauses: list[str] = Field(default_factory=list)


class Review(BaseModel):
    index: int
    summary: str
    risk_level: str`,
  'src/main.py': `from fastapi import FastAPI
from src.api.routes import router

app = FastAPI(title="Contract Agent")
app.include_router(router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)`,
  '.env.example': 'APP_ENV=development\nLOG_LEVEL=info\nPORT=8000',
  '.gitignore': '.venv/\n__pycache__/\n.pytest_cache/\n*.pyc\n.env',
  Dockerfile:
    'FROM python:3.11-slim\nWORKDIR /app\nCOPY . .\nRUN pip install -r requirements.txt\nCMD ["python", "-m", "src.main"]',
  'pyproject.toml':
    '[project]\nname = "contract-agent"\nversion = "0.2.0"\nrequires-python = ">=3.11"\n\n[tool.pytest.ini_options]\ntestpaths = ["tests"]',
  'requirements.txt': 'fastapi>=0.115\nuvicorn>=0.30\npydantic>=2.7\npytest>=8\npytest-asyncio>=0.24',
  'README.md':
    '# contract-agent\n\n批量审查合同条款并按原始顺序返回风险描述。\n\n## 开发环境\n\n使用 Python 3.11 及以上版本。\n\n    pip install -r requirements.txt\n    python -m src.main\n\n运行 python -m pytest 检查全部用例。',
}

const rust: Record<string, string> = {
  '.github/workflows/build.yml': `name: RustGit build
on: [push]
jobs:
  frontend:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm install
      - run: npm run build`,
  'docs/开发指南.md':
    '# RustGit 开发指南\n\n## 目录\n\n- src/ 负责渲染工作区\n- src-tauri/ 负责读取 Git 日志\n\n安装前端依赖并运行 npm run tauri dev。',
  'src-tauri/src/lib.rs': before('src-tauri/src/lib.rs'),
  'src-tauri/src/main.rs': `#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("RustGit failed to start");
}`,
  'src-tauri/Cargo.toml':
    '[package]\nname = "rust-git"\nversion = "0.1.0"\nedition = "2021"\n\n[dependencies]\ngit2 = "0.20"\ntauri = "2"',
  'src-tauri/tauri.conf.json': json({
    productName: 'RustGit',
    identifier: 'app.rustgit.desktop',
    version: '0.1.0',
    app: { windows: [{ title: 'RustGit', width: 1280, height: 800 }] },
  }),
  'src/App.tsx': before('src/App.tsx'),
  'src/main.tsx': `import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

createRoot(document.getElementById('root')!).render(<App />)`,
  'src/types.ts': `export interface CommitInfo {
  id: string
  message: string
  author: string
}`,
  'src/hooks.ts': `import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import type { CommitInfo } from './types'

export function useHistory({ author = '' } = {}) {
  const [commits, setCommits] = useState<CommitInfo[]>([])
  useEffect(() => {
    invoke<CommitInfo[]>('commits', { path: '.', author }).then(setCommits)
  }, [author])
  return commits
}`,
  'src/styles.css': `body {
  margin: 0;
  background: #fff;
  font: 13px "Segoe UI", sans-serif;
}

li[aria-selected="true"] {
  background: #dce9ff;
}`,
  'index.html':
    '<!doctype html>\n<html lang="zh-CN">\n  <head><title>RustGit</title></head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>',
  'package.json': json({
    name: 'rust-git',
    private: true,
    version: '0.1.0',
    type: 'module',
    scripts: { dev: 'vite', build: 'tsc --noEmit && vite build', tauri: 'tauri' },
    dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0', '@tauri-apps/api': '^2.0.0' },
    devDependencies: {
      '@tauri-apps/cli': '^2.0.0',
      '@vitejs/plugin-react': '^5.0.0',
      typescript: '^5.9.0',
      vite: '^6.4.0',
    },
  }),
  'tsconfig.json': json({
    compilerOptions: { strict: true, jsx: 'react-jsx', module: 'ESNext', moduleResolution: 'Bundler' },
    include: ['src'],
  }),
  'vite.config.ts': `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
})`,
  '.gitignore': 'node_modules/\ndist/\nsrc-tauri/target/\n*.log',
}

const projects = new Map([
  ['iccs-admin-web', admin],
  ['contract-agent', agent],
  ['rust-git', rust],
])

function snapshot(repo: Repo) {
  const base = projects.get(repo.fixture ?? '') ?? {
    'README.md': before('README.md'),
    '.gitignore': '*.log\n.env',
  }
  const files = new Map(Object.entries(base))
  function apply(file: Change) {
    if (file.status === 'D') files.delete(file.path)
    else files.set(file.path, contents(file.path, file.status, 'after'))
  }
  // Fixtures predate the demo day. Only replay user-created commits on the selected branch.
  const branchHistory = historyFrom(repo.history, repo.heads[repo.branch])
  for (const commit of branchHistory.slice().reverse()) {
    if (commit.date.startsWith(day)) commit.files.forEach(apply)
  }
  repo.changes.forEach(apply)
  return files
}

export function projectPaths(repo: Repo): string[] {
  return [...snapshot(repo).keys()]
}

export function fileText(repo: Repo, path: string): string {
  return snapshot(repo).get(path.replaceAll('\\', '/')) ?? ''
}
