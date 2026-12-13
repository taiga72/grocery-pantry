import { describe, expect, it, vi } from 'vitest';
import { replaceReminders, type NotificationsPlugin } from '../src/lib/appReminders';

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
