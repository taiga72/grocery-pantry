import { describe, expect, it, vi } from 'vitest';
import { replaceReminders, type NotificationsPlugin } from '../src/lib/appReminders';
import { APP_REMINDER_DAYS } from '../src/data/appReminders';

const fakePlugin = (pendingIds: number[]) => {
  const calls: string[] = [];
  const plugin = {
    getPending: vi.fn(async () => ({ notifications: pendingIds.map((id) => ({ id, title: '', body: '' })) })),
    cancel: vi.fn(async (o: { notifications: { id: number }[] }) => { calls.push(`cancel ${o.notifications.map((n) => n.id).join(',')}`); }),
    schedule: vi.fn(async (o: { notifications: { id: number }[] }) => { calls.push(`schedule ${o.notifications.map((n) => n.id).join(',')}`); return { notifications: [] }; }),
  };
  return { plugin: plugin as unknown as NotificationsPlugin, calls, raw: plugin };
};
const at = new Date(2026, 11, 15, 9);

describe('replaceReminders', () => {
  it('cancels the old daily reminders before scheduling the new ones', async () => {
    const { plugin, calls } = fakePlugin([1, 2, 3]);
    await replaceReminders(plugin, [{ id: 2, at, title: 'Tonight: Adobo', body: '', url: '/meals' }]);
    expect(calls).toEqual(['cancel 1,2,3', 'schedule 2']);
  });
  it('schedules with the screen to open and permission to fire while idle', async () => {
    const { plugin, raw } = fakePlugin([]);
    await replaceReminders(plugin, [{ id: 2, at, title: 'Tonight: Adobo', body: 'Rice is running low.', url: '/meals' }]);
    expect(raw.schedule).toHaveBeenCalledWith({ notifications: [{ id: 2, title: 'Tonight: Adobo', body: 'Rice is running low.', extra: { url: '/meals' }, schedule: { at, allowWhileIdle: true } }] });
  });
  it('with nothing to say, cancels and schedules nothing', async () => {
    const { plugin, calls } = fakePlugin([4]);
    await replaceReminders(plugin, []);
    expect(calls).toEqual(['cancel 4']);
  });
  it('leaves the test notification alone', async () => {
    const { plugin, calls } = fakePlugin([99, 5]);
    await replaceReminders(plugin, []);
    expect(calls).toEqual(['cancel 5']);
  });
});

describe('replaceInOrder', () => {
  it('runs one replacement at a time, so an older plan can never land after a newer one', async () => {
    const { replaceInOrder } = await import('../src/lib/appReminders');
    const calls: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let first = true;
    const plugin = {
      getPending: vi.fn(async () => {
        if (first) { first = false; await gate; }
        return { notifications: [] };
      }),
      cancel: vi.fn(async () => {}),
      schedule: vi.fn(async (o: { notifications: { title: string }[] }) => { calls.push(o.notifications[0].title); return { notifications: [] }; }),
    } as unknown as NotificationsPlugin;
    const plan = (title: string) => () => [{ id: 1, at, title, body: '', url: '/' }];
    const a = replaceInOrder(plugin, plan('old'));
    const b = replaceInOrder(plugin, plan('new'));
    release();
    await Promise.all([a, b]);
    expect(calls).toEqual(['old', 'new']);
  });
  it('works out each plan when its turn comes, so a clear queued after it wins', async () => {
    const { replaceInOrder } = await import('../src/lib/appReminders');
    const { plugin, raw } = fakePlugin([]);
    let on = true;
    const a = replaceInOrder(plugin, () => (on ? [{ id: 1, at, title: 'x', body: '', url: '/' }] : []));
    on = false;
    const b = replaceInOrder(plugin, () => []);
    await Promise.all([a, b]);
    expect(raw.schedule).toHaveBeenCalledTimes(0);
  });
  it('keeps going after a failed run', async () => {
    const { replaceInOrder } = await import('../src/lib/appReminders');
    const { plugin, raw } = fakePlugin([]);
    await expect(replaceInOrder(plugin, () => { throw new Error('boom'); })).rejects.toThrow('boom');
    await replaceInOrder(plugin, () => [{ id: 3, at, title: 'y', body: '', url: '/' }]);
    expect(raw.schedule).toHaveBeenCalledTimes(1);
  });
});

describe('how far ahead', () => {
  it('cancels every day the planner can schedule, and no more', async () => {
    expect(APP_REMINDER_DAYS).toBe(7);
    const ids = Array.from({ length: APP_REMINDER_DAYS + 1 }, (_, i) => i + 1);
    const { plugin, raw } = fakePlugin(ids);
    await replaceReminders(plugin, []);
    expect(raw.cancel).toHaveBeenCalledWith({ notifications: ids.slice(0, APP_REMINDER_DAYS).map((id) => ({ id })) });
  });
});
