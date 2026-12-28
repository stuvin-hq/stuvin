import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const REPO_ROOT = path.resolve(__dirname, '../../..')

describe('Cross-domain /embed/* security headers & Nginx config', () => {
  it('Next.js config grants frame-ancestors * and noindex specifically on /embed/:path*', async () => {
    const configPath = path.join(REPO_ROOT, 'apps/web/next.config.js')
    const src = fs.readFileSync(configPath, 'utf8')
    expect(src).toContain("source: '/embed/:path*'")
    expect(src).toContain("'frame-ancestors *'")
    expect(src).toContain('value: embedCsp')
    expect(src).toContain("value: 'noindex, nofollow'")
  })

  it('Nginx production and docker configs allow framing on /embed/ while preserving SAMEORIGIN elsewhere', () => {
    for (const rel of ['nginx/vps-stuvin.conf', 'nginx/nginx.conf']) {
      const conf = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8')
      expect(conf).toContain('add_header X-Frame-Options "SAMEORIGIN" always;')
      expect(conf).toContain('location ^~ /embed/ {')
      const embedBlockStart = conf.indexOf('location ^~ /embed/ {')
      const embedBlock = conf.slice(embedBlockStart, embedBlockStart + 650)
      expect(embedBlock).toContain('proxy_hide_header X-Frame-Options;')
      expect(embedBlock).toContain('add_header Content-Security-Policy "frame-ancestors *" always;')
    }
  })

  it('dashboard UI files no longer call native alert() or prompt()', () => {
    const files = [
      'apps/web/app/(dashboard)/appointments/appointments-client.tsx',
      'apps/web/app/(dashboard)/settings/components/ai-agent-settings-section.tsx',
      'apps/web/app/(dashboard)/inbox/inbox-client.tsx',
      'apps/web/app/(dashboard)/customers/tags/page.tsx',
      'apps/web/app/(dashboard)/customers/fields/page.tsx',
    ]
    for (const rel of files) {
      const content = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8')
      expect(content, `${rel} should not contain native alert()`).not.toMatch(/\balert\s*\(/)
      expect(content, `${rel} should not contain native prompt()`).not.toMatch(/\bprompt\s*\(/)
    }
  })
})
