import { getText, type Locale } from './locale.ts'
import { fonts, settingsChanged, type SettingsValue } from './settings.ts'

export type SettingsPage =
  | 'appearance'
  | 'font'
  | 'proxy'
  | 'records'
  | 'assistant'
  | 'clients'
  | 'prompts'
  | 'editor'
  | 'diff'
  | 'repository'
  | 'commit'
  | 'log'
  | 'terminal'

export type SettingsNode =
  | { id: string; label: string; children: SettingsNode[] }
  | { id: SettingsPage; label: string; keywords: string }

const pageFields: Record<SettingsPage, (keyof SettingsValue)[]> = {
  appearance: ['uiLanguage', 'theme', 'compact', 'showIconLabels', 'left', 'right', 'details'],
  font: ['fontFamily', 'fontSize', 'lineHeight'],
  proxy: ['proxy'],
  records: [],
  assistant: ['aiProfiles'],
  clients: ['aiClients'],
  prompts: ['aiPrompts'],
  editor: ['codeSize', 'lineNumbers'],
  diff: ['defaultSplit', 'autoMergeEdits'],
  repository: ['directory', 'initialBranch'],
  commit: ['showPaths', 'subjectLimit'],
  log: ['showLabels', 'showHash'],
  terminal: ['terminalSize'],
}

export function changedPages(value: SettingsValue, draft: SettingsValue, resetLayout: boolean) {
  const pages = Object.keys(pageFields) as SettingsPage[]
  const changed = new Set(pages.filter((id) => settingsChanged(value, draft, pageFields[id])))
  if (resetLayout) changed.add('appearance')
  return changed
}

export function undoPage(changes: Partial<SettingsValue>, id: SettingsPage) {
  const next = { ...changes }
  for (const key of pageFields[id]) delete next[key]
  return next
}

function makeSettingsTree(locale: Locale): SettingsNode[] {
  const t = getText(locale)
  return [
    {
      id: 'behavior',
      label: t('外观与行为', 'Appearance & Behavior'),
      children: [
        {
          id: 'appearance',
          label: t('外观与布局', 'Appearance & Layout'),
          keywords:
            '界面语言 语言切换 切换语言 语言设置 国际化 简体中文 英文 英语 中英文 ' +
            'interface UI language settings switch change languages English Chinese locale i18n ' +
            'internationalization theme light dark follow system default density compact ' +
            'workspace repository info sidebar right panel commit panel details restore layout ' +
            '主题 亮色 浅色 深色 暗色 跟随系统 界面密度 标准 紧凑模式 ' +
            '显示图标按钮名称 图标文字 工具栏 show icon button labels names toolbar ' +
            '工作区面板 仓库侧栏 分支与项目 右侧面板 仓库信息 提交面板 提交详情 恢复默认布局',
        },
        {
          id: 'font',
          label: t('字体', 'Font'),
          keywords:
            'family global size line height preview license system monospace 界面字体 字体系列 全局字号 字体大小 行高 字体预览 字体许可 font ' +
            Object.keys(fonts).join(' '),
        },
        {
          id: 'system',
          label: t('系统设置', 'System Settings'),
          children: [
            {
              id: 'proxy',
              label: t('网络代理', 'Network Proxy'),
              keywords:
                'connection direct system manual host port bypass exclusions check 代理设置 直连 使用系统代理 手动配置 HTTP SOCKS5 主机 端口 排除列表 检查配置 proxy',
            },
            {
              id: 'records',
              label: t('工作空间记录', 'Workspace Records'),
              keywords: 'reset workspace records clear 重置工作空间记录 清理草稿',
            },
          ],
        },
      ],
    },
    {
      id: 'ai',
      label: 'AI',
      children: [
        {
          id: 'assistant',
          label: t('提交助手', 'Commit Assistant'),
          keywords:
            'global default mode repository output language preview input normal aggregate smart batches planning prompt message remember link tests documentation dependencies review AI 提交说明 提交信息 全局默认 当前仓库 单独设置 输出语言 输入预览 默认提交模式 记住上次提交模式 普通模式 聚合模式 智能分批模式 分批规划提示词 分批提交消息提示词 关联测试与文档 检查依赖关系 文件级',
        },
        {
          id: 'clients',
          label: t('LLM 客户端', 'LLM Clients'),
          keywords:
            'provider URL timeout temperature key environment variable model 大模型 配置 服务商 地址 超时 温度 密钥 环境变量 模型 Codex CLI Claude Code OpenAI Azure Ollama Anthropic',
        },
        {
          id: 'prompts',
          label: t('提示词库', 'Prompt Library'),
          keywords:
            'template variables conventional summary changelog batch planning 管理提示词 提示词模板 变量 prompt 约定式提交 精简摘要 变更清单 智能分批规划',
        },
      ],
    },
    {
      id: 'editing',
      label: t('编辑器', 'Editor'),
      children: [
        {
          id: 'editor',
          label: t('代码显示', 'Code Display'),
          keywords:
            'font size show line numbers project files 源码 代码字号 字体大小 显示行号 项目文件 editor',
        },
        {
          id: 'diff',
          label: t('差异视图', 'Diff View'),
          keywords:
            'default unified side by side 默认差异视图 统一 左右对照 diff merge 自动应用 不冲突 合并 conflict',
        },
      ],
    },
    {
      id: 'vcs',
      label: t('版本控制', 'Version Control'),
      children: [
        {
          id: 'repository',
          label: t('仓库与分支', 'Repositories & Branches'),
          keywords:
            'new clone open default directory path initial Git 新建 克隆 打开 默认仓库目录 路径 初始分支 repository branch',
        },
        {
          id: 'commit',
          label: t('提交', 'Commit'),
          keywords:
            'panel show directory file paths message subject length limit characters Git 提交面板 显示文件目录 路径 提交说明首行长度 标题长度 首行字数提醒 commit',
        },
        {
          id: 'log',
          label: t('日志', 'Log'),
          keywords: 'show branches tags commit Git Log 显示分支和标签 显示提交哈希 Hash',
        },
      ],
    },
    {
      id: 'tools',
      label: t('工具', 'Tools'),
      children: [
        {
          id: 'terminal',
          label: t('终端', 'Terminal'),
          keywords:
            'font size command input output preview 终端字号 字体大小 命令输入和输出 终端预览 terminal',
        },
      ],
    },
  ]
}
const trees = { zh: makeSettingsTree('zh'), en: makeSettingsTree('en') }
export const settingsTree = trees.zh

// Match either language, so switching the UI while searching keeps the same results.
function labels(id: string) {
  return [trees.zh, trees.en].map((tree) => findPath(tree, id).at(-1)?.label.toLowerCase())
}

export function filterSettingsTree(query: string, locale: Locale = 'zh'): SettingsNode[] {
  const tree = trees[locale]
  const terms = query
    .toLowerCase()
    .split(/[\s>›/→]+/)
    .filter(Boolean)
  if (!terms.length) return tree
  const root = tree.find((group) => labels(group.id).includes(query.trim().toLowerCase()))
  if (root) return [root]

  function filter(nodes: SettingsNode[], parent: string): SettingsNode[] {
    const matches: SettingsNode[] = []
    for (const node of nodes) {
      const path = parent + ' ' + labels(node.id).join(' ')
      if ('children' in node) {
        const children = filter(node.children, path)
        if (children.length) matches.push({ ...node, children })
      } else {
        const text = (path + ' ' + node.keywords).toLowerCase()
        if (terms.every((term) => text.includes(term))) matches.push(node)
      }
    }
    return matches
  }
  return filter(tree, '')
}

export function settingsPath(id: string, locale: Locale = 'zh') {
  return findPath(trees[locale], id)
}

function findPath(nodes: SettingsNode[], id: string): SettingsNode[] {
  for (const node of nodes) {
    if (node.id === id) return [node]
    if ('children' in node) {
      const path = findPath(node.children, id)
      if (path.length) return [node, ...path]
    }
  }
  return []
}

export function settingsPages(tree: SettingsNode[]): SettingsPage[] {
  return tree.flatMap((node) => ('children' in node ? settingsPages(node.children) : [node.id]))
}

export function selectedPage(tree: SettingsNode[], current: SettingsPage, query: string) {
  const pages = settingsPages(tree)
  // A page name such as 提交 can also occur in another page's keywords.
  const term = query.trim()
  const exact = term ? pages.find((id) => labels(id).includes(term.toLowerCase())) : undefined
  return exact ?? (pages.includes(current) ? current : pages.at(0))
}
