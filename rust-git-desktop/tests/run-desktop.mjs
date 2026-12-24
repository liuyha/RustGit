import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Each flow owns its process, local remotes, SQLite database and WebView data.
const entry = fileURLToPath(new URL('./desktop.e2e.mjs', import.meta.url))
const flows = readdirSync(new URL('./', import.meta.url))
  .filter((name) => /^[a-z][a-z0-9-]*\.flow\.mjs$/.test(name))
  .map((name) => name.slice(0, -'.flow.mjs'.length))
  .sort()
for (const name of ['', ...flows]) {
  console.log('Desktop flow · ' + (name || 'main'))
  const result = spawnSync(process.execPath, [entry, name], { stdio: 'inherit', windowsHide: true })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
console.log('All ' + (flows.length + 1) + ' desktop flows passed.')
