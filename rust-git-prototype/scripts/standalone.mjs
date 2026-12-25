import { writeFile } from 'node:fs/promises'
import { build } from 'vite'

// Keep deferred modules in the hosted build. Generate the self-contained
// version in memory so opening it via file:// never has to import a chunk.
const { output } = await build({ mode: 'standalone', build: { write: false } })
const html = output.find((asset) => asset.fileName === 'index.html')
const scripts = output.filter((asset) => asset.type === 'chunk')
const styles = output.filter((asset) => asset.fileName.endsWith('.css'))
if (!html || scripts.length !== 1 || styles.length !== 1) {
  throw new Error('Expected one HTML entry, one script and one stylesheet for offline use')
}
const code = scripts[0].code.replace(/<\/script/gi, '<\\/script')
const page = html.source
  .replace(
    /<script [^>]*src="\/assets\/[^"]+\.js"[^>]*><\/script>/,
    () => '<script type="module">' + code + '</script>',
  )
  .replace(
    /<link [^>]*href="\/assets\/[^"]+\.css"[^>]*>/,
    () => '<style>' + styles[0].source + '</style>',
  )
if (!page.includes(code) || !page.includes(styles[0].source) || /(?:src|href)="\/assets\//.test(page)) {
  throw new Error('The offline page still depends on external build assets')
}
await writeFile('dist/RustGit.html', page)
console.log('Standalone prototype written to dist/RustGit.html')
