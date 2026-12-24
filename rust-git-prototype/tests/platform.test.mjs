import test from 'node:test'
import assert from 'node:assert/strict'
import { detectPlatform } from '../src/platform.ts'

test('标题栏优先采用显式预览平台，忽略无效参数', () => {
  assert.equal(detectPlatform('?platform=windows', { platform: 'MacIntel' }), 'windows')
  assert.equal(detectPlatform('?platform=macos', { platform: 'Win32' }), 'macos')
  assert.equal(detectPlatform('?platform=mac', { platform: 'Win32' }), 'macos')
  assert.equal(detectPlatform('?platform=other', { platform: 'MacIntel' }), 'macos')
})

test('标题栏优先采用浏览器提供的平台信息，缺失时检查用户代理', () => {
  assert.equal(detectPlatform('', { userAgentData: { platform: 'macOS' } }), 'macos')
  assert.equal(
    detectPlatform('', { userAgentData: { platform: 'Windows' }, platform: 'MacIntel' }),
    'windows',
  )
  assert.equal(detectPlatform('', { platform: 'MacIntel' }), 'macos')
  assert.equal(detectPlatform('', { platform: 'Win32' }), 'windows')
  assert.equal(
    detectPlatform('', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' }),
    'macos',
  )
})

test('无平台信息及其他设备使用 Windows 标题栏', () => {
  assert.equal(detectPlatform('', {}), 'windows')
  assert.equal(detectPlatform('', { platform: 'Linux x86_64' }), 'windows')
  assert.equal(
    detectPlatform('', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS like Mac OS X)' }),
    'windows',
  )
})
