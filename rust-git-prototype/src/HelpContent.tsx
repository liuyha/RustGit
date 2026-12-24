import { useText } from './localeContext'
import { Sparkles } from 'lucide-react'
import { DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'

export type HelpTopic = 'guide' | 'shortcuts' | 'about'

export function HelpContent({ topic }: { topic: HelpTopic }) {
  const t = useText()
  const shortcuts = [
    {
      group: t('工作台', 'Workspace'),
      items: [
        [t('展开主菜单', 'Show main menu'), 'F10'],
        [t('退出菜单', 'Close menu'), 'Esc'],
        [t('打开仓库', 'Open repository'), 'Ctrl+O'],
        [t('设置', 'Settings'), 'Ctrl+,'],
        [t('查找日志或当前文件中的内容', 'Search the log or current file'), 'Ctrl+F'],
        [t('显示或隐藏终端', 'Toggle terminal'), 'Alt+F12', 'Ctrl+`'],
      ],
    },
    {
      group: t('提交', 'Commit'),
      items: [
        [t('定位到提交说明或提交计划按钮', 'Focus the message or plan button'), 'Ctrl+K'],
        [t('在说明框中提交', 'Commit from the message field'), 'Ctrl+Enter'],
        [t('在说明框中打开提交并推送确认框', 'Review commit and push'), 'Ctrl+Shift+Enter'],
      ],
    },
    {
      group: t('日志与文件', 'Log and files'),
      items: [
        [t('在日志中打开提交详情', 'Open commit details'), 'Enter'],
        [t('在日志中复制提交哈希', 'Copy commit hash'), 'Ctrl+C'],
        [t('在文件查找框中跳到下一处', 'Find next in file'), 'Enter'],
        [t('在文件查找框中跳到上一处', 'Find previous in file'), 'Shift+Enter'],
      ],
    },
    {
      group: t('终端', 'Terminal'),
      items: [
        [t('补全命令或路径', 'Complete command or path'), 'Tab'],
        [t('浏览历史命令', 'Browse command history'), '↑', '↓'],
        [t('清空输出', 'Clear output'), 'Ctrl+L'],
      ],
    },
  ]

  return (
    <DialogContent className="max-h-[90dvh] grid-rows-[auto_auto_minmax(0,1fr)] gap-3 sm:max-w-[460px]">
      {topic === 'shortcuts' ? (
        <>
          <DialogTitle>{t('键盘快捷键', 'Keyboard Shortcuts')}</DialogTitle>
          <DialogDescription>
            {t(
              '面板内的快捷键在焦点位于该面板时生效。',
              'Panel shortcuts work when that panel has focus.',
            )}
          </DialogDescription>
          <div className="space-y-3 overflow-y-auto pr-2">
            {shortcuts.map(({ group, items }) => (
              <section key={group}>
                <h3 className="mb-1 border-b pb-1 font-semibold">{group}</h3>
                <dl>
                  {items.map(([action, ...keys]) => (
                    <div key={action} className="flex items-center justify-between gap-3 py-1">
                      <dt>{action}</dt>
                      <dd className="flex shrink-0 gap-1">
                        {keys.map((key) => (
                          <kbd key={key} className="rounded border bg-muted px-1.5 font-mono text-xs">
                            {key}
                          </kbd>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </>
      ) : topic === 'guide' ? (
        <>
          <DialogTitle>{t('快速上手', 'Quick Start')}</DialogTitle>
          <DialogDescription>
            {t('在示例仓库中试一次选择性提交。', 'Try committing selected changes in a demo repository.')}
          </DialogDescription>
          <ol className="list-decimal space-y-3 overflow-y-auto pl-5 leading-relaxed marker:font-semibold marker:text-primary">
            <li>
              {t(
                '在顶栏选中 iccs-admin-web 仓库，确认当前分支是 develop。',
                'Select iccs-admin-web in the toolbar. Check that the current branch is develop.',
              )}
            </li>
            <li>
              {t(
                '在「提交」面板中点击文件名查看差异。取消勾选 .env.test 和 package.json，再勾选「未跟踪文件」中的 SampleList.tsx。此时应选中 4 个文件。',
                'In Commit, click a file to view the diff. Uncheck .env.test and package.json, then select SampleList.tsx under Untracked files. Four files should be selected.',
              )}
            </li>
            <li>
              {t('选择普通模式，点击提交说明框左下角的', 'Choose Normal mode. Click the ')}
              <Sparkles className="inline text-[#7960b9]" size={15} aria-hidden="true" />
              {t(
                '生成提交说明，按需编辑。',
                ' icon to generate a commit message, then edit it as needed.',
              )}
            </li>
            <li>
              {t(
                '点击「提交并推送…」，核对目标分支 origin/develop 和待推送的提交。点击「取消」可返回修改，勾选和草稿都会保留。',
                'Choose Commit and Push… to review origin/develop and all pending commits. Cancel to return with your draft and selection intact.',
              )}
            </li>
            <li>
              {t(
                '确认推送后，在「日志」中查看新提交。未勾选的改动仍保留在「提交」面板中。',
                'After confirming the push, open Log to view your commit. Unchecked changes remain in Commit.',
              )}
            </li>
            <li>
              {t(
                '也可以尝试聚合模式，用一条提交记录多项改动。智能分批模式会生成可编辑的提交计划，确认后按顺序创建记录。',
                'Use Aggregate for one commit with a bulleted body. Choose Smart batches to review and edit a plan before committing each batch in order.',
              )}
            </li>
          </ol>
        </>
      ) : (
        <>
          <DialogTitle>{t('关于 RustGit', 'About RustGit')}</DialogTitle>
          <DialogDescription>
            {t(
              'Git 多仓库管理工具 · 交互原型',
              'Manage multiple Git repositories · Interactive prototype',
            )}
          </DialogDescription>
          <div className="space-y-3 overflow-y-auto leading-relaxed">
            <p>
              {t(
                '你可以切换示例仓库、查看文件差异、浏览历史记录，并模拟提交和推送。',
                'Switch repositories, view diffs, explore history, and simulate commits and pushes.',
              )}
            </p>
            <p>
              {t(
                '提交说明根据所选文件的路径生成。终端只解析内置命令。原型不会读取本机仓库、执行系统命令、连接远端或调用智能体。',
                'Messages are based on selected file paths. The terminal uses built-in demo commands only. This prototype does not access local repositories, run system commands, contact remotes, or invoke agents.',
              )}
            </p>
            <p className="rounded border bg-muted px-3 py-2">
              {t(
                '刷新页面会清除演示改动和草稿，保留已保存的界面语言选项。',
                'Reloading clears demo changes and drafts but keeps your saved interface language preference.',
              )}
            </p>
          </div>
        </>
      )}
    </DialogContent>
  )
}
