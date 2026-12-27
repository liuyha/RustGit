import type { Repo } from './model.ts'
import { getText, type Locale } from './locale.ts'

export type AiPrompt = { id: string; name: string; body: string }

function builtInPrompts(locale: Locale): AiPrompt[] {
  const t = getText(locale)
  return [
    {
      id: 'conventional',
      name: t('约定式提交', 'Conventional commits'),
      body: t(
        `# Git 提交规范

根据本次实际 Git Diff 生成提交信息，使开发者仅通过提交标题就能了解本次修改了什么。

仓库：{{repo}}
分支：{{branch}}
{{stats}}
{{files}}

## 1. 内容分析

- 以本次待提交的实际变更为依据，分析文件路径、文件增删、重命名及代码内容。
- 优先识别本次变更的主要目的、具体对象和行为变化。
- 根据变更的实际意义判断重要性，不根据文件数量或代码行数判断。
- 对于生成文件、锁文件、示例数据、二进制文件等，关注其用途，避免其内容量干扰判断。
- 多项关联变更应提炼共同目的，存在多个独立的重要变更时，概括最主要的两项。
- 不得编造 Diff 中无法确认的功能、问题原因或优化效果。

## 2. 提交格式

严格遵循以下格式：

\`<emoji> <type>(<scope>): <subject>\`

类型与 Emoji 必须一一对应：

| Emoji | Type | 使用场景 |
|-------|------|---------|
| 💥 | feat | 新增功能或扩展已有功能 |
| 🐛 | fix | 修复明确存在的缺陷 |
| 📝 | docs | 文档、开发指南、技术资料及配套示例的变更 |
| 🌷 | style | 仅涉及格式、缩进、空格等不影响逻辑的修改 |
| 🎉 | refactor | 保持原有功能行为不变的代码结构调整 |
| 🏰 | chore | 构建、依赖、工具、配置及其他维护性变更 |
| 🔧 | ci | 持续集成、持续部署相关变更 |

根据主要变更目的选择 type，不得将 refactor 作为默认类型。

## 3. Scope 规范

- 使用具体的业务模块、功能领域或技术组件名称。
- 使用小写英文，多个单词使用短横线连接。
- 优先从实际变更涉及的目录、包名、类名和业务对象中提取。
- 避免使用 core、common、system、project、misc 等宽泛名称，除非变更确实针对该模块。
- 不要直接使用整个仓库名称作为 scope。

## 4. Subject 规范

- 使用{{language}}，保留必要的技术名称、专有名词和缩写。
- 采用「具体动作 + 具体对象 + 具体变化」的表达方式。
- 优先使用新增、移除、修复、调整、拆分、合并、迁移、替换、统一、支持等明确动词。
- 中文建议控制在 15～40 个汉字，准确性优先于字数限制。
- 不罗列所有修改文件，不描述无关的实现细节。
- 禁止使用缺乏具体含义的概括性描述。

## 5. 正反示例

错误示例：

- 🎉 refactor(core): 优化核心功能并更新相关实现
- 💥 feat(system): 新增相关业务功能
- 🐛 fix(common): 修复部分已知问题
- 📝 docs(docs): 更新相关文档
- 🏰 chore(project): 调整项目配置

正确示例：

- 🎉 refactor(auth): 迁移测试接口并简化岗位信息获取
- 💥 feat(review): 支持按审核规则指定文件检索合同条款
- 🐛 fix(datasource): 提前解析数据源地址中的配置占位符
- 📝 docs(ocr): 整理 OCR 示例并为 MinerU 示例增加 PDF 逐页识别能力
- 🏰 chore(config): 添加文件服务和合同审核服务的代理前缀

## 6. 输出前自检

生成提交信息后，在内部检查：

- 能否仅通过标题知道具体修改了什么？
- 标题中的对象和行为能否在本次 Diff 中找到依据？
- 将该标题用于其他不相关的提交是否仍然成立？
  如果成立，说明描述过于宽泛，必须重新生成。

只输出最终的一行提交信息，不输出分析过程、解释或代码块。`,
        `# Git commit guidelines

Write a commit message from the actual Git diff. A developer should understand what changed from the title alone.

Repository: {{repo}}
Branch: {{branch}}
{{stats}}
{{files}}

## 1. Analyze the changes

- Inspect the selected changes, including paths, additions, deletions, renames and code.
- Identify the main purpose, the specific component affected and the change in behavior.
- Weigh changes by their significance, regardless of file or line counts.
- Consider the purpose of generated files, lockfiles, sample data and binaries. Their size should not skew the result.
- Summarize related changes by their common purpose. For independent changes, cover the two most important ones.
- Never invent features, causes of defects or improvements that the diff cannot confirm.

## 2. Commit format

Follow this format exactly:

\`<emoji> <type>(<scope>): <subject>\`

Use only these emoji and type pairs:

| Emoji | Type | When to use |
|-------|------|-------------|
| 💥 | feat | Add or extend a feature |
| 🐛 | fix | Fix a confirmed defect |
| 📝 | docs | Change documentation, developer guides, technical material or related examples |
| 🌷 | style | Change formatting, indentation or spacing without affecting logic |
| 🎉 | refactor | Restructure code while preserving behavior |
| 🏰 | chore | Maintain builds, dependencies, tooling or configuration |
| 🔧 | ci | Change continuous integration or deployment |

Choose the type by the main purpose of the change. Never default to refactor.

## 3. Scope

- Name a specific business module, feature area or technical component.
- Use lowercase English words separated by hyphens.
- Prefer names from affected directories, packages, classes and domain objects.
- Avoid broad names such as core, common, system, project or misc unless the change specifically targets that module.
- Do not use the entire repository name as the scope.

## 4. Subject

- Write in {{language}}. Keep necessary technical terms, proper names and abbreviations.
- State the concrete action, its target and what changed.
- Prefer precise verbs such as add, remove, fix, adjust, split, merge, migrate, replace, unify or support.
- For Chinese, aim for 15–40 Chinese characters. Prioritize accuracy over length.
- Omit file inventories and irrelevant implementation details.
- Avoid vague summaries.

## 5. Examples

Too vague:

- 🎉 refactor(core): Improve core functionality and update implementation
- 💥 feat(system): Add related business features
- 🐛 fix(common): Fix some known issues
- 📝 docs(docs): Update related docs
- 🏰 chore(project): Adjust project configuration

Specific:

- 🎉 refactor(auth): Migrate test endpoints and simplify job role lookup
- 💥 feat(review): Search contract clauses in files selected by review rules
- 🐛 fix(datasource): Resolve placeholders in data source URLs earlier
- 📝 docs(ocr): Organize OCR samples and show per-page PDF reads in MinerU
- 🏰 chore(config): Add proxy prefixes for file and contract review services

## 6. Check silently before responding

- Can someone tell exactly what changed from the title alone?
- Does the diff support each object and action in the title?
- Would the title fit an unrelated commit? If so, rewrite it to be more specific.

Output only the final one-line commit message. Omit analysis, explanations and code blocks.`,
      ),
    },
    {
      id: 'summary',
      name: t('精简摘要', 'Short summary'),
      body: t(
        `请用{{language}}概括以下变更。只输出一行 Git 提交标题，以动词开头，不超过 50 个字符，末尾不加句号。

{{files}}`,
        `Summarize these changes in {{language}}. Output one Git commit subject starting with a verb. Limit it to 50 characters and omit the final period.

{{files}}`,
      ),
    },
    {
      id: 'changelog',
      name: t('变更清单', 'Change list'),
      body: t(
        `# Git 聚合提交规范

根据本次勾选的实际 Git Diff，用{{language}}写一条包含总标题和分条正文的提交信息。

仓库：{{repo}}
分支：{{branch}}
{{stats}}
{{files}}

## 输出格式

- 首行概括本次提交的主要改动，用一句话说明改了什么。总标题不加 Emoji、type、scope 或列表符号。
- 总标题后空一行，正文每项独占一行，行首使用短横线和一个空格，严格采用 \`- <emoji> <type>(<scope>): <subject>\`。各项之间不留空行。
- 按变更目的组织正文。合并服务于同一目的的相关修改，每项独立改动只写一次，不遗漏重要改动。只有一项时也保留总标题和一条正文。
- 禁止使用「- 模块名：说明」或「- 文件路径：说明」的写法。

## 正文规范

每项按自身的变更目的选择 type 和对应的 Emoji。不同项可以使用不同类型，不得默认使用 refactor。

| Emoji | Type | 使用场景 |
|-------|------|---------|
| 💥 | feat | 新增功能或扩展已有功能 |
| 🐛 | fix | 修复明确存在的缺陷 |
| 📝 | docs | 文档、开发指南、技术资料及配套示例的变更 |
| 🌷 | style | 仅涉及格式、缩进、空格等不影响逻辑的修改 |
| 🎉 | refactor | 保持原有功能行为不变的代码结构调整 |
| 🏰 | chore | 构建、依赖、工具、配置及其他维护性变更 |
| 🔧 | ci | 持续集成、持续部署相关变更 |

- scope 必填，选用具体业务模块、功能领域或技术组件的小写英文名，多个单词用短横线连接，不直接使用整个仓库名。
- subject 用明确动词说明具体对象和变化，保留有依据的技术名称和关键版本号。中文建议 15～40 个汉字，准确性优先。
- 只描述 Diff 能确认的事实，不按文件数或行数判断重要性，不编造原因或效果。

## 格式示例

调整 Maven 插件仓库并更新前端依赖锁定及 IDE 忽略规则

- 🏰 chore(maven): 将 Maven 插件仓库从研发云切换到公司公共仓库 crunii
- 🏰 chore(ui-deps): 锁定 pdfjs-dist 3.11.174 并补充 @ccs-design 依赖包下载地址
- 🏰 chore(openidea): 忽略用户级暂存目录和变更列表配置

示例仅展示格式。输出前核对总标题与正文一致、每项均有 Diff 依据且无重复或遗漏。只输出最终的一条提交信息，不加小标题、分析、解释或代码块。`,
        `# Git aggregate commit guidelines

Write one commit message in {{language}} based on the selected Git diff. Include a summary title and a bulleted body.

Repository: {{repo}}
Branch: {{branch}}
{{stats}}
{{files}}

## Output format

- Summarize the main changes in one plain sentence on the first line. Omit any emoji, type, scope or list marker from the title.
- Leave exactly one blank line after the title. Write each bullet on its own line in the exact format \`- <emoji> <type>(<scope>): <subject>\`. Start with a hyphen and one space. Leave no blank lines between bullets.
- Group related edits by intent. Cover each distinct change once, including all important changes. For a single change, keep the title and one bullet.
- Avoid bullets of the form "- module: description" or "- file path: description".

## Body guidelines

Choose each bullet's type and matching emoji independently according to its purpose. Types may vary across bullets. Never default to refactor.

| Emoji | Type | When to use |
|-------|------|-------------|
| 💥 | feat | Add or extend a feature |
| 🐛 | fix | Fix a confirmed defect |
| 📝 | docs | Change documentation, developer guides, technical material or related examples |
| 🌷 | style | Change formatting, indentation or spacing without affecting logic |
| 🎉 | refactor | Restructure code while preserving behavior |
| 🏰 | chore | Maintain builds, dependencies, tooling or configuration |
| 🔧 | ci | Change continuous integration or deployment |

- A scope is required. Name a specific business module, feature area or technical component in lowercase English, separating words with hyphens. Do not use the entire repository name.
- Start the subject with a precise verb. State the target and what changed. Keep relevant technical terms and versions supported by the diff. For Chinese, aim for 15–40 Chinese characters and prioritize accuracy.
- Use only facts confirmed by the diff. Weigh changes by their significance regardless of file or line counts. Never invent causes or effects.

## Example format

Switch Maven plugin repositories and update UI locks and IDE ignore rules

- 🏰 chore(maven): Switch Maven plugin resolution from the R&D cloud to the public company repository crunii
- 🏰 chore(ui-deps): Pin pdfjs-dist 3.11.174 and add download URLs for @ccs-design packages
- 🏰 chore(openidea): Ignore the user shelf directory and changelist settings

Use the example for format only. Check that the title matches the body, that the diff supports each bullet and that nothing is duplicated or missed. Output only the final commit message without section headings, analysis, explanations or code fences.`,
      ),
    },
    {
      id: 'batch',
      name: t('智能分批规划', 'Smart batch planning'),
      body: t(
        `# Git 智能分批规划

阅读本次勾选文件的实际 Git Diff，按实际变更目的规划提交。每批围绕一个明确目标，尽量可以单独审查、验证和回退。

仓库：{{repo}}
分支：{{branch}}
{{stats}}
{{files}}

## 分批原则

- 结合文件增删、重命名和代码内容，判断改了什么、影响哪个对象、哪些修改必须一起生效。只依据提供的差异，不猜测未展示的实现或原因。
- 同一目标的改动合为一批，即使跨目录、跨模块或跨前后端。例如同一功能的页面、接口和必要的数据结构通常应一起提交。
- 能独立交付或回退的不同目标分开提交，即使位于同一目录、属于同一类型。例如彼此无关的构建仓库切换、前端依赖升级和 IDE 忽略规则应分别成批。
- 依赖清单与对应锁文件、源文件与相应生成物跟随引起变更的目标。按关联设置处理配套测试和文档，独立的文档或维护改动单独考虑。
- 不按文件数、行数、目录、扩展名或提交类型机械分组，不预设批次数量。只有一个目的时只安排一批，避免逐文件拆分或把无关改动合在一起。

## 文件归属与先后顺序

- 只分配已勾选的完整文件。每条路径原样保留，恰好出现一次，不拆分文件、不遗漏、不重复、不添加未选文件，不创建空批次。
- 一个文件涉及多个目的时，按主要目的归入一批，并在分组理由中指出需要人工复核的内容。拆开会导致中间提交不可用时，合并相互依赖的改动。
- 启用依赖检查时，前置改动排在使用它的改动之前。没有依赖关系时，按各批首个文件在输入中出现的顺序排列。依据不足时明确说明疑点。

## 输出要求

按建议顺序只输出一个 JSON 数组，最多 100 批。每个元素仅包含 paths 和 reason 两个字段。paths 是该批的文件路径字符串数组，reason 用{{language}}简述该批的具体目的、分组理由及必要的依赖或复核提示。
输出前核对所有批次的路径与勾选清单完全一致。只输出分批计划，不生成提交消息，不执行提交，数组外不加说明或代码块。`,
        `# Smart Git batch planning

Read the actual Git diff for the selected files. Group changes by their purpose. Each commit should serve one clear goal and be independently reviewable, verifiable and reversible where possible.

Repository: {{repo}}
Branch: {{branch}}
{{stats}}
{{files}}

## Grouping principles

- Inspect additions, deletions, renames and code changes to identify what changed, what it affects and which edits must take effect together. Base decisions on the supplied diff. Never invent unseen details or causes.
- Keep changes for the same goal together across directories, modules and frontend or backend boundaries. A feature's UI, API and required data structures usually belong in one batch.
- Separate unrelated goals that can ship or be reverted independently, even in the same directory or commit type. For example, an unrelated build repository switch, UI dependency upgrade and IDE ignore rule change belong in separate batches.
- Keep manifests with their matching lockfiles and generated changes with their source changes. Follow the grouping preference for related tests and docs. Consider independent documentation or maintenance work separately.
- Avoid mechanical splits by file count, line count, directory, extension or commit type. Never target a fixed number of batches. Use one batch for a single goal. Avoid one batch per file or combining unrelated work.

## File assignment and order

- Assign only selected whole files. Preserve every path exactly once, unchanged. Never split files, omit or duplicate paths, add unselected files or create empty batches.
- If a file serves several goals, assign it by its main purpose and flag the mixed changes for review in the reason. Merge tightly coupled edits when separating them would break an intermediate commit.
- When dependency checks are enabled, order prerequisites before their consumers. Order independent batches by the first appearance of their files in the input. Flag any uncertainty.

## Output requirements

Return only a JSON array of up to 100 batches in the proposed order. Each object must contain only paths and reason. Use an array of exact file path strings for paths. In reason, briefly explain the specific goal, grouping rationale and any dependencies or review concerns in {{language}}.
Verify that the batches cover the selected paths exactly once. Output only the plan. Do not write commit messages, execute commits or include commentary or code fences.`,
      ),
    },
  ]
}

export const initialPrompts = builtInPrompts('zh')
const englishPrompts = builtInPrompts('en')

// Translate each untouched field separately so renaming a template preserves its editable body.
export function localizedPrompt(prompt: AiPrompt, locale: Locale) {
  if (locale === 'zh') return prompt
  const index = initialPrompts.findIndex((item) => item.id === prompt.id)
  if (index < 0) return prompt
  const original = initialPrompts[index]
  const translated = englishPrompts[index]
  return {
    id: prompt.id,
    name: prompt.name === original.name ? translated.name : prompt.name,
    body: prompt.body === original.body ? translated.body : prompt.body,
  }
}

// Store only the user's edits. Saving one item must not pin other built-ins to the current locale.
export function savedPrompts(current: AiPrompt[], edited: AiPrompt[], locale: Locale) {
  if (locale === 'zh') return edited
  return edited.map((prompt) => {
    const previous = current.find((item) => item.id === prompt.id)
    if (!previous) return prompt
    const display = localizedPrompt(previous, locale)
    return {
      id: prompt.id,
      name: prompt.name === display.name ? previous.name : prompt.name,
      body: prompt.body === display.body ? previous.body : prompt.body,
    }
  })
}

export function promptVariables(locale: Locale = 'zh') {
  const t = getText(locale)
  return {
    repo: t('仓库名称', 'Repository name'),
    branch: t('当前分支', 'Current branch'),
    files: t('已勾选的文件', 'Selected files'),
    language: t('输出语言', 'Output language'),
    stats: t('变更统计', 'Change statistics'),
  }
}

const variable = /{{\s*([^{}\s]+)\s*}}/g

export function promptError(prompt: AiPrompt, prompts: AiPrompt[], locale: Locale = 'zh'): string {
  const t = getText(locale)
  const name = prompt.name.trim().toLowerCase()
  if (!name) return t('请输入提示词名称', 'Enter a prompt name.')
  if (prompts.some((item) => item.id !== prompt.id && item.name.trim().toLowerCase() === name)) {
    return t('已有同名提示词，请更换名称', 'This prompt name is taken. Choose another name.')
  }
  if (!prompt.body.trim()) return t('请输入提示词内容', 'Enter a prompt.')
  const variables = promptVariables(locale)
  for (const [, key] of prompt.body.matchAll(variable)) {
    if (!Object.hasOwn(variables, key))
      return t(`不支持变量 {{${key}}}`, `Unsupported variable {{${key}}}`)
  }
  return ''
}

export function languageName(language: string, locale: Locale = 'zh') {
  const t = getText(locale)
  const names: Record<string, string> = {
    简体中文: t('简体中文', 'Simplified Chinese'),
    繁體中文: t('繁体中文', 'Traditional Chinese'),
    English: t('英语', 'English'),
    日本語: t('日语', 'Japanese'),
  }
  return Object.hasOwn(names, language) ? names[language] : language
}

export function renderPrompt(
  prompt: AiPrompt,
  repo: Repo,
  language: string,
  locale: Locale = 'zh',
): string {
  const t = getText(locale)
  const checked = new Set(repo.checked)
  const files = repo.changes.filter((file) => checked.has(file.path))
  const added = files.reduce((total, file) => total + file.added, 0)
  const removed = files.reduce((total, file) => total + file.removed, 0)
  const values: ReturnType<typeof promptVariables> = {
    repo: repo.name,
    branch: repo.branch,
    language: languageName(language, locale),
    files:
      files.map((file) => `${file.status} ${file.path}`).join('\n') ||
      t('（未勾选文件）', '(No files selected)'),
    stats: t(
      `${files.length} 个文件，新增 ${added} 行，删除 ${removed} 行`,
      `${files.length} ${files.length === 1 ? 'file' : 'files'}, ${added} ${added === 1 ? 'insertion' : 'insertions'}, ${removed} ${removed === 1 ? 'deletion' : 'deletions'}`,
    ),
  }
  // Replace in one pass so names and paths containing braces stay literal.
  return localizedPrompt(prompt, locale).body.replace(variable, (token, key: keyof typeof values) =>
    Object.hasOwn(values, key) ? values[key] : token,
  )
}
