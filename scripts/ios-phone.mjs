// Builds the iPhone app and installs it on a paired phone, like ⌘R in Xcode: `npm run ios:phone`.
//   KUSINA_DEVICE  the phone, by name or id (needed when more than one is connected)
//   KUSINA_TEAM    your Apple team id; kept out of the repo, which is public
// The web build reads VITE_* from .env.local (or from the environment, as the renewer passes them).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BUNDLE_ID = 'com.kimsantiago.kusina'
export const DERIVED = join(homedir(), 'Library/Caches/kusina-ios-build')

const isPhone = (d) => d.hardwareProperties?.reality === 'physical' && d.hardwareProperties?.platform === 'iOS'

/** Paired and reachable over USB or Wi-Fi right now. */
const reachable = (d) =>
  d.connectionProperties?.pairingState === 'paired' && !!d.connectionProperties?.transportType
  && d.connectionProperties?.tunnelState !== 'unavailable'

const short = (d) => ({ name: d.deviceProperties?.name ?? 'iPhone', udid: d.hardwareProperties?.udid })

/** Which phone to install on, from `devicectl list devices`; `wanted` is KUSINA_DEVICE (a name or id). */
export function pickPhone(devices, wanted) {
  const phones = devices.filter(isPhone)
  if (wanted) {
    const w = wanted.toLowerCase()
    const match = phones.find((d) => short(d).udid?.toLowerCase() === w || short(d).name.toLowerCase() === w)
    if (!match) return { error: `No paired iPhone called “${wanted}”.` }
    return reachable(match)
      ? { phone: short(match) }
      : { error: `${short(match).name} is not connected. Plug it in or join the same Wi-Fi, and unlock it.` }
  }
  const ready = phones.filter(reachable)
  if (ready.length === 1) return { phone: short(ready[0]) }
  if (!ready.length) return { error: 'No iPhone is connected. Plug it in or join the same Wi-Fi, and unlock it.' }
  return { error: `More than one iPhone is connected: ${ready.map((d) => short(d).name).join(', ')}. Pick one with KUSINA_DEVICE="name".` }
}

/** Every device `devicectl` knows, phones and Simulators, in its JSON shape. */
export function listDevices() {
  const dir = mkdtempSync(join(tmpdir(), 'kusina-devices-'))
  try {
    execFileSync('xcrun', ['devicectl', 'list', 'devices', '--json-output', join(dir, 'devices.json')], { stdio: 'ignore' })
    return JSON.parse(readFileSync(join(dir, 'devices.json'), 'utf8')).result.devices
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Builds the web app, syncs it into ios/, signs with `team` and installs on the phone `udid`. */
export function buildAndInstall({ udid, team, derived = DERIVED }) {
  const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...opts })
  run('npm', ['run', 'ios:sync'])
  run('xcodebuild', ['-project', 'ios/App/App.xcodeproj', '-scheme', 'App', '-configuration', 'Debug',
    '-destination', `id=${udid}`, '-derivedDataPath', derived, '-allowProvisioningUpdates', '-quiet',
    `DEVELOPMENT_TEAM=${team}`, 'CODE_SIGN_STYLE=Automatic', 'build'])
  const app = join(derived, 'Build/Products/Debug-iphoneos/App.app')
  run('xcrun', ['devicectl', 'device', 'install', 'app', '--device', udid, app], { stdio: ['ignore', 'ignore', 'inherit'] })
}

function main() {
  const team = process.env.KUSINA_TEAM
  if (!team) { console.error('Set KUSINA_TEAM to your Apple team id.'); process.exit(1) }
  const { phone, error } = pickPhone(listDevices(), process.env.KUSINA_DEVICE)
  if (error) { console.error(error); process.exit(1) }
  console.log(`Installing Kusina on ${phone.name}…`)
  buildAndInstall({ udid: phone.udid, team })
  // Opening it is a nicety: a locked phone refuses, but the install (and its new signing) already happened.
  try {
    execFileSync('xcrun', ['devicectl', 'device', 'process', 'launch', '--device', phone.udid, BUNDLE_ID], { stdio: 'ignore' })
    console.log(`Done: Kusina is installed and open on ${phone.name}.`)
  } catch {
    console.log(`Done: Kusina is installed on ${phone.name}. It couldn’t be opened (the phone may be locked).`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
