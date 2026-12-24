import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// The Vite client uses one module, one stylesheet, and locally bundled icons.
// Inline both so a reviewer can open the result without a web server.
const root = 'dist/client'
const page = await readFile(join(root, 'index.html'), 'utf8')
const js = page.match(/<script [^>]*src="(\/assets\/[^"]+\.js)"[^>]*><\/script>/)
const css = page.match(/<link [^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/)
if (!js || !css) throw new Error('Missing Vite client bundle')
const [code, styles] = await Promise.all([js[1],css[1]].map(file=>readFile(join(root,file),'utf8')))
const output = page
  .replace(js[0], () => '<script type="module">'+code.replace(/<\/script/gi,'<\\/script')+'</script>')
  .replace(css[0], () => '<style>'+styles+'</style>')
await writeFile('dist/RustGit.html', output)
console.log('Standalone prototype written to dist/RustGit.html')
