import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const swift = (name: string) => readFileSync(new URL(`../ios/App/App/${name}`, import.meta.url), 'utf8');

// Capacitor's template SceneDelegate builds the window in code, so it decides which view controller runs,
// not Main.storyboard. Plugins registered in MainViewController only exist if this line uses it.
describe('the iPhone app shell', () => {
  it('starts MainViewController, where the sign-in plugin is registered', () => {
    expect(swift('SceneDelegate.swift')).toMatch(/rootViewController\s*=\s*MainViewController\(\)/);
    expect(swift('MainViewController.swift')).toMatch(/registerPluginInstance\(WebAuthPlugin\(\)\)/);
  });
});
