export type Platform = 'windows' | 'macos'

type BrowserInfo = {
  platform?: string
  userAgent?: string
  userAgentData?: { platform?: string }
}

export function detectPlatform(search: string, browser: BrowserInfo): Platform {
  const preview = new URLSearchParams(search).get('platform')?.toLowerCase()
  if (preview === 'mac' || preview === 'macos') return 'macos'
  if (preview === 'windows') return 'windows'

  const platform = browser.userAgentData?.platform || browser.platform
  if (platform) return /^(mac|darwin)/i.test(platform) ? 'macos' : 'windows'

  const agent = browser.userAgent ?? ''
  return /Macintosh|Mac OS X/i.test(agent) && !/iPhone|iPad|iPod/i.test(agent) ? 'macos' : 'windows'
}
