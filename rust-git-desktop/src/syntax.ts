import hljs from 'highlight.js/lib/common'
import dart from 'highlight.js/lib/languages/dart'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import gradle from 'highlight.js/lib/languages/gradle'
import groovy from 'highlight.js/lib/languages/groovy'
import powershell from 'highlight.js/lib/languages/powershell'
import properties from 'highlight.js/lib/languages/properties'
import protobuf from 'highlight.js/lib/languages/protobuf'
import scala from 'highlight.js/lib/languages/scala'

const extra = { dart, dockerfile, gradle, groovy, powershell, properties, protobuf, scala }
for (const [name, grammar] of Object.entries(extra)) hljs.registerLanguage(name, grammar)
hljs.registerAliases(['vue', 'svelte', 'htm'], { languageName: 'xml' })
hljs.registerAliases(['editorconfig', 'npmrc', 'gitconfig', 'env'], { languageName: 'ini' })
hljs.registerAliases(['bashrc', 'zshrc', 'pre-commit', 'gradlew', 'mvnw'], { languageName: 'bash' })
hljs.registerAliases(['m'], { languageName: 'objectivec' })

// Use explicit language hints only. Large files retain the plain-text reader and its search.
export function highlight(language: string, text: string) {
  const grammar = hljs.getLanguage(language)
  if (!grammar || grammar === hljs.getLanguage('plaintext') || text.length > 200_000) return
  return { __html: hljs.highlight(text, { language }).value }
}
