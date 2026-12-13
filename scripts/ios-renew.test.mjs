import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { attempt, forced, installedUntil, isKusinaProfile, launchAgentPlist, lockIsStale, parseEnv, renewDue, renewerIn, renewMessage } from './ios-renew.mjs'

const now = new Date('2026-12-08T12:00:00Z')
const H = 3_600_000

describe('when to renew', () => {
  it('not while more than 2 days are left', () => {
    expect(renewDue(new Date('2026-12-13T12:00:00Z'), now)).toBe(false)
  })
  it('within 2 days of expiry, or after it', () => {
    expect(renewDue(new Date('2026-12-10T11:00:00Z'), now)).toBe(true)
    expect(renewDue(new Date('2026-12-01T00:00:00Z'), now)).toBe(true)
  })
  it('when the expiry can’t be read', () => {
    expect(renewDue(null, now)).toBe(true)
  })
})

describe('which signing profiles are Kusina’s', () => {
  it('only Kusina’s, never Kita’s or Tally’s', () => {
    expect(isKusinaProfile('ABCDE12345.com.kimsantiago.kusina')).toBe(true)
    expect(isKusinaProfile('ABCDE12345.com.kimsantiago.kusina.share')).toBe(true)
    expect(isKusinaProfile('ABCDE12345.com.kimsantiago.tally')).toBe(false)
    expect(isKusinaProfile('ABCDE12345.app.kita.finance')).toBe(false)
    expect(isKusinaProfile('ABCDE12345.com.kimsantiago.kusina.extra')).toBe(false)
    expect(isKusinaProfile('')).toBe(false)
  })
})

describe('the background job', () => {
  const p = launchAgentPlist({ node: '/n/node', script: '/r/scripts/ios-renew.mjs', path: '/a&b:/usr/bin', device: 'Burpee', log: '/l/kusina-renew.log' })
  it('has its own label and runs this script with node', () => {
    expect(p).toContain('<key>Label</key><string>com.kimsantiago.kusina.renew</string>')
    expect(p).toMatch(/<string>\/n\/node<\/string>\s*<string>\/r\/scripts\/ios-renew\.mjs<\/string>/)
    expect(p).toContain('<key>KUSINA_DEVICE</key><string>Burpee</string>')
  })
  it('runs at 9:20 and 21:20 and at login, after Kita’s 9:00 runs', () => {
    expect(p).toContain('<dict><key>Hour</key><integer>9</integer><key>Minute</key><integer>20</integer></dict>')
    expect(p).toContain('<dict><key>Hour</key><integer>21</integer><key>Minute</key><integer>20</integer></dict>')
    expect(p).toContain('<key>RunAtLoad</key><true/>')
  })
  it('escapes XML in paths', () => {
    expect(p).toContain('/a&amp;b:/usr/bin')
  })
})

describe('the settings file', () => {
  it('reads KEY=value lines, skipping comments and blanks, unquoting values', () => {
    expect(parseEnv('# Kusina\n\nKUSINA_TEAM=ABC123\nVITE_API_BASE="https://x.app"\nVITE_SUPABASE_ANON_KEY=\'sb_publishable_x\'\n  SPACED = y \n')).toEqual({
      KUSINA_TEAM: 'ABC123', VITE_API_BASE: 'https://x.app', VITE_SUPABASE_ANON_KEY: 'sb_publishable_x', SPACED: 'y',
    })
  })
  it('reads this repo’s .env.example the same way', () => {
    const env = parseEnv(readFileSync(new URL('../.env.example', import.meta.url), 'utf8'))
    expect(env.VITE_SUPABASE_URL).toBe('https://YOUR-PROJECT.supabase.co')
    expect(env.VITE_API_BASE).toBeUndefined()
  })
})

describe('a lock left by a run that died', () => {
  it('is respected for 2 hours, then ignored', () => {
    expect(lockIsStale(new Date(now.getTime() - 2 * H + 60_000), now)).toBe(false)
    expect(lockIsStale(new Date(now.getTime() - 2 * H - 60_000), now)).toBe(true)
  })
})

describe('what Kim is told', () => {
  const base = { device: 'Burpee', now }
  it('says nothing yet when the phone is away and more than a day is left', () => {
    expect(renewMessage('unreachable', { ...base, ends: new Date(now.getTime() + 30 * H) })).toBeNull()
  })
  it('asks to unlock the phone when under a day is left', () => {
    expect(renewMessage('unreachable', { ...base, ends: new Date(now.getTime() + 20 * H) })).toMatch(/unlock Burpee/)
    expect(renewMessage('unreachable', { ...base, ends: null })).toMatch(/unlock Burpee/)
  })
  it('says when it renewed', () => {
    expect(renewMessage('renewed', { ...base, ends: new Date('2026-12-09T00:00:00Z'), next: new Date('2026-12-15T00:00:00Z') })).toMatch(/Kusina renewed on Burpee, good until Dec 1[45]/)
  })
  it('says to open Xcode when the new signing didn’t move forward', () => {
    expect(renewMessage('stale', { ...base, ends: new Date('2026-12-09T00:00:00Z'), next: new Date('2026-12-09T00:00:00Z') })).toMatch(/open the project in Xcode once/)
  })
  it('a failed build is reported once under a day is left, with what to check', () => {
    expect(renewMessage('failed', { ...base, ends: new Date(now.getTime() + 30 * H) })).toBeNull()
    const m = renewMessage('failed', { ...base, ends: new Date(now.getTime() + 5 * H) })
    expect(m).toMatch(/kusina-renew\.log/)
    expect(m).toMatch(/unlock Burpee/)
    expect(m).toMatch(/Xcode.*Settings.*Accounts/)
  })
})

describe('what counts as installed', () => {
  // Written only after an install succeeded; a build whose install failed must not look renewed.
  it('reads the date the last successful install runs until', () => {
    expect(installedUntil('2026-12-20T13:34:16.000Z\n')?.toISOString()).toBe('2026-12-20T13:34:16.000Z')
  })
  it('treats a missing or unreadable record as unknown (so it renews)', () => {
    expect(installedUntil(null)).toBeNull()
    expect(installedUntil('garbage')).toBeNull()
  })
})

describe('one renewal attempt', () => {
  const ok = { findPhone: () => ({ phone: { name: 'Burpee', udid: 'u' } }), build: () => {} }
  it('installs when the phone is there', () => {
    expect(attempt(ok)).toBe('installed')
  })
  it('is unreachable when the phone is away', () => {
    expect(attempt({ ...ok, findPhone: () => ({ error: 'Burpee is not connected.' }) })).toBe('unreachable')
  })
  it('a throw while looking for the phone is a failure, not a crash', () => {
    expect(attempt({ ...ok, findPhone: () => { throw new Error('xcrun: error: unable to find utility "devicectl"') } })).toBe('failed')
  })
  it('a throw while building or installing is a failure', () => {
    expect(attempt({ ...ok, build: () => { throw new Error('Command failed: xcodebuild') } })).toBe('failed')
  })
})

describe('turning the job on', () => {
  it('runs the renewer from the private copy of main', () => {
    expect(renewerIn('/h/checkout', () => true)).toBe('/h/checkout/scripts/ios-renew.mjs')
  })
  it('refuses before main has the renewer, instead of a job that does nothing', () => {
    expect(() => renewerIn('/h/checkout', () => false)).toThrow(/isn’t on GitHub’s main yet/)
  })
})

describe('forcing a reinstall', () => {
  it('only for 1, true or yes', () => {
    for (const v of ['1', 'true', 'TRUE', 'yes']) expect(forced({ KUSINA_RENEW_FORCE: v })).toBe(true)
    for (const v of ['0', 'false', 'no', '', undefined]) expect(forced({ KUSINA_RENEW_FORCE: v })).toBe(false)
  })
})
