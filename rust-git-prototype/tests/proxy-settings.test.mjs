import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultProxy, proxyError, proxyIssue, proxySummary } from '../src/proxySettings.ts'

const manual = { ...defaultProxy, mode: 'manual', host: 'localhost', port: '8080' }

test('克隆预览按目标匹配排除列表，通配域名不会误匹配相似后缀', () => {
  const proxy = { ...manual, bypass: '*.Example.COM, git.local, ::1' }
  for (const host of ['git.example.com', 'git.local', '[0:0:0:0:0:0:0:1]']) {
    assert.match(proxySummary(proxy, host), /直连/)
  }
  for (const host of ['example.com', 'git-example.com', 'another.git.local']) {
    assert.match(proxySummary(proxy, host), /HTTP/)
  }
})

test('默认直连，切换到直连或系统代理时不校验手动草稿', () => {
  assert.equal(defaultProxy.mode, 'direct')
  for (const mode of ['direct', 'system']) {
    const draft = { ...manual, mode, host: 'incomplete:', port: '' }
    assert.equal(proxyError(draft), '')
    assert.ok(!proxySummary(draft).includes(draft.host))
  }
})

test('HTTP 和 SOCKS5 使用主机名或 IP 地址，预览区分 IPv6 地址与端口', () => {
  for (const host of ['localhost', 'proxy.example.com', '127.0.0.1', '::1', '[2001:db8::1]']) {
    assert.equal(proxyError({ ...manual, host }), '', host)
  }
  assert.equal(proxySummary(manual), 'HTTP · localhost:8080')
  assert.equal(
    proxySummary({
      ...manual,
      protocol: 'SOCKS5',
      host: '::1',
      port: '1080',
      bypass: 'localhost， *.example.com',
    }),
    'SOCKS5 · [::1]:1080 · 排除 2 项',
  )
})

test('手动配置拒绝空主机、包含协议、端口或凭据的地址和无效 IP', () => {
  for (const host of [
    '',
    ' ',
    '-host',
    'http://proxy',
    'user@example.com',
    'localhost:8888',
    '127.0.0.999',
    '[::x]',
    'host/path',
  ]) {
    const draft = { ...manual, host }
    assert.equal(proxyIssue(draft)?.field, 'host', host)
    assert.match(proxyError(draft), /主机/)
  }
})

test('代理端口必须是 1 到 65535 的十进制整数', () => {
  for (const port of ['1', '65535']) assert.equal(proxyError({ ...manual, port }), '')
  for (const port of ['', '0', '-1', '0x50', '3.5', '1e3', '65536']) {
    assert.equal(proxyIssue({ ...manual, port })?.field, 'port', port)
  }
})

test('排除列表支持多个地址及通配符域名，拒绝网址、空项和无效通配符', () => {
  assert.equal(proxyError({ ...manual, bypass: 'localhost, 127.0.0.1, ::1, *.example.com' }), '')
  for (const bypass of [
    'https://example.com',
    'localhost,,foo',
    'x*example.com',
    'host:123',
    '*.::1',
    '*.127.0.0.1',
  ]) {
    assert.equal(proxyIssue({ ...manual, bypass })?.field, 'bypass', bypass)
  }
})
