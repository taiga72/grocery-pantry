import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ios = (path: string) => readFileSync(new URL(`../ios/App/${path}`, import.meta.url), 'utf8');
const swift = (name: string) => ios(`App/${name}`);

// Capacitor's template SceneDelegate builds the window in code, so it decides which view controller runs,
// not Main.storyboard. Plugins registered in MainViewController only exist if this line uses it.
describe('the iPhone app shell', () => {
  it('starts MainViewController, where the sign-in plugin is registered', () => {
    expect(swift('SceneDelegate.swift')).toMatch(/rootViewController\s*=\s*MainViewController\(\)/);
    expect(swift('MainViewController.swift')).toMatch(/registerPluginInstance\(WebAuthPlugin\(\)\)/);
  });
  it('registers the plugin that picks up what the share sheet sent', () => {
    expect(swift('MainViewController.swift')).toMatch(/registerPluginInstance\(ShareInboxPlugin\(\)\)/);
  });

  it('builds the share sheet into the app, without the Apple team ID', () => {
    const project = ios('App.xcodeproj/project.pbxproj');
    expect(project).toContain('KusinaShare.appex in Embed Foundation Extensions');
    expect(project).toContain('PRODUCT_BUNDLE_IDENTIFIER = com.kimsantiago.kusina.share;');
    expect(project).toContain('CODE_SIGN_ENTITLEMENTS = App/App.entitlements;');
    expect(project).toContain('ShareInboxPlugin.swift in Sources');
    expect(project).not.toMatch(/DEVELOPMENT_TEAM|DevelopmentTeam/);
  });

  it('runs on iOS 15 and up, in every build of both parts', () => {
    const project = ios('App.xcodeproj/project.pbxproj');
    const targets = [...project.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([^;]+);/g)].map((m) => m[1]);
    expect(targets.length).toBeGreaterThanOrEqual(6);
    expect(new Set(targets)).toEqual(new Set(['15.0']));
  });

  it('gives the app and the share sheet the same shared folder', () => {
    for (const f of ['App/App.entitlements', 'KusinaShare/KusinaShare.entitlements']) {
      expect(ios(f)).toContain('<string>group.com.kimsantiago.kusina</string>');
    }
  });

  it('offers Kusina for one web link or up to 100 photos, not for text', () => {
    const plist = ios('KusinaShare/Info.plist');
    expect(plist).toMatch(/NSExtensionActivationSupportsWebURLWithMaxCount<\/key>\s*<integer>1<\/integer>/);
    expect(plist).toMatch(/NSExtensionActivationSupportsImageWithMaxCount<\/key>\s*<integer>100<\/integer>/);
    expect(plist).not.toContain('NSExtensionActivationSupportsText');
    expect(plist).toContain('com.apple.share-services');
  });

  it('counts every photo shared, and says so when it cannot open Kusina', () => {
    const share = ios('KusinaShare/ShareViewController.swift');
    expect(share).toContain('"total"');
    expect(share).toContain('Saved. Open Kusina to add it.');
    expect(share).toContain('group.com.kimsantiago.kusina');
  });
});
