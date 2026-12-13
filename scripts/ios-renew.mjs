// Keeps Kusina working on your phone: a free Apple account signs it for only 7 days, so this reinstalls it
// before that runs out. It builds GitHub's main in a private copy, never your working folder, so local edits
// can't block or leak into it. Runs at 9:20, 21:20 and login; does nothing until under 2 days are left.
//   KUSINA_DEVICE=Burpee npm run ios:renew:on   turn on the background job
//   npm run ios:renew:off                       turn it off
//   npm run ios:renew                           check now (KUSINA_RENEW_FORCE=1 reinstalls even if not due)
// Settings (KUSINA_TEAM, VITE_API_BASE, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) live in SETTINGS below.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DERIVED, listDevices, pickPhone } from './ios-phone.mjs'

const DAY = 86_400_000
const LABEL = 'com.kimsantiago.kusina.renew'
const HOME = join(homedir(), 'Library/Application Support/KusinaRenew')
const SETTINGS = join(HOME, '.env')
const CHECKOUT = join(HOME, 'checkout')
const LOCK = join(HOME, 'lock')
const LOG = join(homedir(), 'Library/Logs/kusina-renew.log')
const PROFILES = join(homedir(), 'Library/Developer/Xcode/UserData/Provisioning Profiles')
const BUILT_PROFILE = join(DERIVED, 'Build/Products/Debug-iphoneos/App.app/embedded.mobileprovision')
// The build folder also holds builds whose install failed, so only a successful install writes this.
const INSTALLED_UNTIL = join(HOME, 'installed-until')

/** Whether to reinstall now: within `days` of the signing running out, after it, or when it can't be read. */
export function renewDue(expiresAt, now, days = 2) {
  return !expiresAt || expiresAt.getTime() - now.getTime() < days * DAY
}

/** A signing profile for Kusina or its share sheet (application-identifier TEAM.com.kimsantiago.kusina[.share]). */
export function isKusinaProfile(appId) {
  return /^[A-Z0-9]+\.com\.kimsantiago\.kusina(\.share)?$/.test(appId)
}

/** Whether KUSINA_RENEW_FORCE asks for a reinstall even when it isn't due. */
export function forced(env) {
  return /^(1|true|yes)$/i.test(env.KUSINA_RENEW_FORCE ?? '')
}

/** KEY=value lines; comments, blanks and surrounding quotes dropped. */
export function parseEnv(text) {
  const env = {}
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (!m) continue
    env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2')
  }
  return env
}

/** A lock older than 2 hours was left by a run that died; a real build never takes that long. */
export function lockIsStale(lockTime, now) {
  return now.getTime() - lockTime.getTime() > 2 * 3_600_000
}

const day = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const lessThanADay = (ends, now) => !ends || ends.getTime() - now.getTime() < DAY

/** The Mac notification for a run's outcome, or null for log-only (the next run tries again). */
export function renewMessage(outcome, { device, ends, next, now }) {
  const state = ends ? `Kusina expires ${day(ends)}.` : 'Kusina needs renewing.'
  if (outcome === 'renewed') return `Kusina renewed on ${device}${next ? `, good until ${day(next)}` : ''}.`
  if (outcome === 'stale') return `Kusina was reinstalled on ${device}, but its signing still ends ${next ? day(next) : 'soon'}: open the project in Xcode once to refresh it.`
  if (!lessThanADay(ends, now)) return null
  if (outcome === 'unreachable') return `${state} Couldn’t reach it: unlock ${device} and keep it on the same Wi-Fi as this Mac.`
  return `${state} Renewing failed: unlock ${device}, keep it on this Mac's Wi-Fi, and check Xcode is signed in (Settings → Accounts). Details: ~/Library/Logs/kusina-renew.log`
}

/** The end date the last successful install wrote down; null when there is none or it can't be read. */
export function installedUntil(text) {
  const d = new Date((text ?? '').trim())
  return text && !Number.isNaN(d.getTime()) ? d : null
}

/** One try: find the phone, then build and install. Never throws: every error is an outcome. */
export function attempt({ findPhone, build }) {
  try {
    if (findPhone().error) return 'unreachable'
    build()
    return 'installed'
  } catch (e) {
    console.log(`Renewing failed: ${e?.message ?? e}`)
    return 'failed'
  }
}

/** The renewer inside the private copy of main, which the LaunchAgent runs. Throws until main has it. */
export function renewerIn(checkout, exists = existsSync) {
  const script = join(checkout, 'scripts/ios-renew.mjs')
  if (!exists(script)) throw new Error('The renewer isn’t on GitHub’s main yet: merge the iPhone work first, then turn it on.')
  return script
}

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The LaunchAgent that runs this script at 9:20, 21:20 and login (20 minutes after Kita's renewer). */
export function launchAgentPlist({ node, script, path, device, log }) {
  const at = (h) => `<dict><key>Hour</key><integer>${h}</integer><key>Minute</key><integer>20</integer></dict>`
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xml(node)}</string>
    <string>${xml(script)}</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>${xml(path)}</string>
    <key>KUSINA_DEVICE</key><string>${xml(device)}</string>
  </dict>
  <key>StartCalendarInterval</key>
  <array>${at(9)}${at(21)}</array>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>${xml(log)}</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
</dict>
</plist>
`
}

// ---------------------------------------------------------------- the parts that touch the Mac

const agentFile = join(homedir(), 'Library/LaunchAgents', `${LABEL}.plist`)
const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()

function profileField(file, key) {
  try {
    const plist = execFileSync('security', ['cms', '-D', '-i', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return execFileSync('plutil', ['-extract', key, 'raw', '-'], { input: plist, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim()
  } catch {
    return null
  }
}

/** When the build just made runs out, read from its embedded profile. */
function builtUntil() {
  if (!existsSync(BUILT_PROFILE)) return null
  return installedUntil(profileField(BUILT_PROFILE, 'ExpirationDate'))
}

/** When the app on the phone runs out, as of the last successful install. */
function expiry() {
  return installedUntil(existsSync(INSTALLED_UNTIL) ? readFileSync(INSTALLED_UNTIL, 'utf8') : null)
}

/** Xcode reuses a profile until it has expired, so moving Kusina's aside makes it fetch a fresh 7 days. */
function setProfilesAside() {
  if (!existsSync(PROFILES)) return { putBack() {} }
  const files = readdirSync(PROFILES).filter((f) => f.endsWith('.mobileprovision')
    && isKusinaProfile(profileField(join(PROFILES, f), 'Entitlements.application-identifier') ?? ''))
  const aside = join(HOME, 'old-profiles', new Date().toISOString().replace(/[:.]/g, '-'))
  if (files.length) mkdirSync(aside, { recursive: true })
  for (const f of files) renameSync(join(PROFILES, f), join(aside, f))
  if (files.length) console.log(`Moved ${files.length} old Kusina signing profile(s) to ${aside}`)
  return { putBack() { for (const f of files) if (!existsSync(join(PROFILES, f))) renameSync(join(aside, f), join(PROFILES, f)) } }
}

/** The private copy of GitHub's main: created once from this repo, then moved to the latest main each run. */
function updateCheckout() {
  if (!existsSync(join(CHECKOUT, '.git'))) {
    git(['fetch', '-q', 'origin', 'main'], repo)
    git(['worktree', 'add', '-q', '--detach', CHECKOUT, 'origin/main'], repo)
  }
  git(['fetch', '-q', 'origin', 'main'], CHECKOUT)
  git(['checkout', '-q', '-f', '--detach', 'FETCH_HEAD'], CHECKOUT)
  const hash = createHash('sha256').update(readFileSync(join(CHECKOUT, 'package-lock.json'))).digest('hex')
  const stored = join(HOME, 'lock-hash')
  if (!existsSync(join(CHECKOUT, 'node_modules')) || (existsSync(stored) ? readFileSync(stored, 'utf8') : '') !== hash) {
    execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: CHECKOUT, stdio: 'inherit' })
    writeFileSync(stored, hash)
  }
  return git(['rev-parse', '--short', 'HEAD'], CHECKOUT)
}

function notify(text) {
  if (!text) return
  console.log(text)
  try { execFileSync('osascript', ['-e', `display notification ${JSON.stringify(text)} with title "Kusina"`]) } catch { /* no notification is fine */ }
}

function takeLock() {
  mkdirSync(HOME, { recursive: true })
  if (existsSync(LOCK) && lockIsStale(statSync(LOCK).mtime, new Date())) rmSync(LOCK, { recursive: true, force: true })
  try { mkdirSync(LOCK); return true } catch { return false }
}

function settings() {
  const fromFile = existsSync(SETTINGS) ? parseEnv(readFileSync(SETTINGS, 'utf8')) : {}
  return { ...fromFile, ...Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined)) }
}

function check() {
  const env = settings()
  const device = env.KUSINA_DEVICE
  // Never guess the phone: with none named, ios-phone would pick whichever one is connected.
  if (!device) { console.error('KUSINA_DEVICE isn’t set; not renewing.'); process.exit(1) }
  for (const k of ['KUSINA_TEAM', 'VITE_API_BASE', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) {
    if (!env[k]) { notify(`Kusina can’t renew itself: ${k} is missing from ${SETTINGS}.`); process.exit(1) }
  }
  const now = new Date()
  const ends = expiry()
  console.log(`${now.toISOString()} Kusina on ${device}: signed until ${ends ? ends.toISOString() : 'unknown'}`)
  if (!forced(env) && !renewDue(ends, now)) return console.log('Not due yet.')
  if (!takeLock()) return console.log('Another run is going; skipping.')
  try {
    let old = { putBack() {} }
    const outcome = attempt({
      findPhone: () => {
        const found = pickPhone(listDevices(), device)
        if (found.error) console.log(found.error)
        return found
      },
      build: () => {
        old = setProfilesAside()
        const commit = updateCheckout()
        console.log(`Building main at ${commit}`)
        execFileSync('node', ['scripts/ios-phone.mjs'], { cwd: CHECKOUT, stdio: 'inherit', env: { ...env, KUSINA_DEVICE: device } })
      },
    })
    if (outcome !== 'installed') {
      old.putBack()
      return notify(renewMessage(outcome, { device, ends, now }))
    }
    const next = builtUntil()
    if (next) writeFileSync(INSTALLED_UNTIL, next.toISOString() + '\n')
    notify(renewMessage(ends && next && next.getTime() <= ends.getTime() ? 'stale' : 'renewed', { device, ends, next, now }))
  } finally {
    rmSync(LOCK, { recursive: true, force: true })
  }
}

/** Turns the job on. It runs the copy of this script in the private checkout, so your working folder (any
 * branch, any edits) never affects it. */
function turnOn() {
  const device = process.env.KUSINA_DEVICE
  if (!device) { console.error('Name the phone: KUSINA_DEVICE="Burpee" npm run ios:renew:on'); process.exit(1) }
  mkdirSync(HOME, { recursive: true })
  updateCheckout()
  const script = renewerIn(CHECKOUT)
  mkdirSync(dirname(agentFile), { recursive: true })
  try { execFileSync('launchctl', ['bootout', `gui/${process.getuid()}`, agentFile], { stdio: 'ignore' }) } catch { /* wasn't on */ }
  writeFileSync(agentFile, launchAgentPlist({
    node: process.execPath, script, path: process.env.PATH ?? '/usr/bin:/bin', device, log: LOG,
  }))
  execFileSync('launchctl', ['bootstrap', `gui/${process.getuid()}`, agentFile])
  console.log(`On: Kusina renews itself on ${device} at 9:20 AM and 9:20 PM when it's within 2 days of expiring. Log: ${LOG}`)
}

function turnOff() {
  try { execFileSync('launchctl', ['bootout', `gui/${process.getuid()}`, agentFile], { stdio: 'ignore' }) } catch { /* wasn't on */ }
  rmSync(agentFile, { force: true })
  console.log('Off: Kusina won’t renew itself.')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2]
  if (arg === '--on') turnOn()
  else if (arg === '--off') turnOff()
  else {
    try {
      check()
    } catch (e) {
      // Anything unexpected still reaches Kim, rather than only a stack trace in the log.
      console.error(e)
      notify(`Kusina’s renewer hit an error: ${e?.message ?? e}. Details: ~/Library/Logs/kusina-renew.log`)
      process.exitCode = 1
    }
  }
}
