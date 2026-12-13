import { describe, expect, it } from 'vitest'
import { pickPhone } from './ios-phone.mjs'

// Shapes copied from real `xcrun devicectl list devices --json-output` (2026-12-13), ids made up.
const phone = (name, udid) => ({
  deviceProperties: { name },
  hardwareProperties: { udid, reality: 'physical', platform: 'iOS' },
  connectionProperties: { pairingState: 'paired', transportType: 'localNetwork', tunnelState: 'disconnected' },
})
const away = (name, udid) => ({ ...phone(name, udid), connectionProperties: { pairingState: 'paired', transportType: null, tunnelState: 'unavailable' } })
const sim = (name, udid) => ({
  deviceProperties: { name },
  hardwareProperties: { udid, reality: 'simulated', platform: 'iOS' },
  connectionProperties: { pairingState: 'paired', transportType: 'sameMachine', tunnelState: 'disconnected' },
})

describe('pickPhone', () => {
  it('picks the one phone that is connected, skipping Simulators and phones out of reach', () => {
    expect(pickPhone([away('Old', 'a'), phone('Mine', 'b'), sim('iPhone 18 Pro', 'c')])).toEqual({ phone: { name: 'Mine', udid: 'b' } })
  })
  it('says so when no phone is connected', () => {
    expect(pickPhone([away('Old', 'a'), sim('iPhone 18 Pro', 'c')]).error).toMatch(/No iPhone is connected/)
  })
  it('asks which one when two phones are connected', () => {
    const r = pickPhone([phone('Mine', 'b'), phone('Other', 'd')])
    expect(r.error).toMatch(/KUSINA_DEVICE/)
    expect(r.error).toMatch(/Mine.*Other/s)
  })
  it('uses the named phone, by name or id, ignoring case', () => {
    const list = [phone('Mine', 'b'), phone('Other', 'D')]
    expect(pickPhone(list, 'other')).toEqual({ phone: { name: 'Other', udid: 'D' } })
    expect(pickPhone(list, 'd')).toEqual({ phone: { name: 'Other', udid: 'D' } })
  })
  it('says so when the named phone is not connected', () => {
    expect(pickPhone([phone('Mine', 'b'), away('Old', 'a')], 'Old').error).toMatch(/Old is not connected/)
  })
  it('never picks a Simulator, even by name', () => {
    expect(pickPhone([sim('iPhone 18 Pro', 'c')], 'iPhone 18 Pro').error).toMatch(/No paired iPhone called/)
  })
})
