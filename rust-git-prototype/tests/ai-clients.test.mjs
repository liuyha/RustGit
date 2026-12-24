import assert from 'node:assert/strict'
import test from 'node:test'
import { clientError, initialClients, providerDefaults, providerName } from '../src/aiClients.ts'

const cli = initialClients[0]
const api = { id: 'api', name: '云端', ...providerDefaults('openai') }

test('示例客户端顺序与标识稳定，编辑时允许保留自己的名称', () => {
  assert.deepEqual(
    initialClients.map((c) => c.id),
    ['codex', 'claude', 'ollama'],
  )
  assert.deepEqual(
    initialClients.map((c) => c.name),
    ['Codex CLI', 'Claude Code', 'Ollama'],
  )
  assert.deepEqual(
    initialClients.map((client) => providerName(client)),
    ['本地 CLI', '本地 CLI', 'Ollama'],
  )
  for (const client of initialClients) {
    assert.equal(clientError({ ...client }, initialClients), '')
  }
})

test('英文界面使用英文服务名称和参数校验信息', () => {
  assert.equal(providerName(cli, 'en'), 'Local CLI')
  assert.equal(providerName(api, 'en'), 'OpenAI compatible')
  assert.match(clientError({ ...api, apiKeyEnv: '$KEY' }, [], 'en'), /environment variable/)
  assert.match(clientError({ ...api, timeout: 0 }, [], 'en'), /Timeout/)
})

test('客户端名称必填，去除首尾空格并忽略大小写后不能与他人重名', () => {
  for (const name of ['  ', '  codEX CLI ', 'claude CODE']) {
    assert.ok(clientError({ ...api, name }, initialClients))
  }
  assert.equal(clientError(api, initialClients), '')
  assert.ok(clientError({ ...api, model: ' ' }, initialClients))
})

test('CLI 支持命令名和带空格的绝对路径，拒绝命令参数及拼接命令', () => {
  for (const endpoint of [
    'codex',
    'claude.exe',
    '/usr/local/bin/claude',
    'D:\\Program Files\\Codex\\codex.exe',
  ]) {
    assert.equal(clientError({ ...cli, endpoint }, []), '')
  }
  for (const endpoint of [
    '',
    'codex --version',
    '/usr/bin/codex --help',
    '/usr/bin/codex status',
    'codex | other',
    'https://example.org',
  ]) {
    assert.ok(clientError({ ...cli, endpoint }, []))
  }
})

test('服务地址只接受 HTTP 和 HTTPS，排除用户名、密码、查询参数及片段', () => {
  for (const endpoint of ['http://localhost:11434', 'https://example.org/v1', 'http://[::1]:1234']) {
    assert.equal(clientError({ ...api, endpoint }, []), '')
  }
  for (const endpoint of [
    '',
    'file:///tmp',
    'ftp://example.org',
    'http://',
    'http://example.org:99999',
    'https://name:pass@example.org',
    'https://example.org/?key=demo',
    'http://example.org/#part',
  ]) {
    assert.ok(clientError({ ...api, endpoint }, []))
  }
})

test('密钥只允许配置环境变量名，支持无需密钥的本机服务', () => {
  for (const apiKeyEnv of ['LLM_API_KEY', '_team2', '']) {
    assert.equal(clientError({ ...api, apiKeyEnv }, []), '')
  }
  for (const apiKeyEnv of ['sk-example', 'KEY=value', '$LLM_KEY', 'A B', '123KEY']) {
    assert.ok(clientError({ ...api, apiKeyEnv }, []))
  }
})

test('Azure 须提供资源地址和部署名称，切换至本地 CLI 时清空密钥变量', () => {
  const azure = { ...api, ...providerDefaults('azure'), endpoint: 'https://example.org' }
  assert.match(clientError(azure, []), /部署/)
  assert.equal(clientError({ ...azure, model: 'team-prod' }, []), '')
  assert.equal({ ...azure, ...providerDefaults('cli') }.apiKeyEnv, '')
})

test('超时和温度均校验上下界、非数字和服务特有范围', () => {
  for (const timeout of [0, 1.5, 601, NaN]) assert.ok(clientError({ ...cli, timeout }, []))
  for (const temperature of [-0.1, 2.1, NaN]) assert.ok(clientError({ ...api, temperature }, []))
  assert.equal(clientError({ ...api, timeout: 1, temperature: 0 }, []), '')
  assert.equal(clientError({ ...api, timeout: 600, temperature: 2 }, []), '')
  const anthropic = { ...api, ...providerDefaults('anthropic') }
  assert.equal(clientError({ ...anthropic, temperature: 1 }, []), '')
  assert.ok(clientError({ ...anthropic, temperature: 1.1 }, []))
})
