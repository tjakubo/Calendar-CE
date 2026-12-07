// @vitest-environment jsdom
// Live test of calendars shared between users, against the Radicale in tests/ (see tests/README.md).
// Skipped unless configured:
//   SHARED_TEST_URL=http://docker.lan:5299/ npm test -- shared.integration
// The users and the rights they have are those of tests/radicale (password: SHARED_TEST_PASS, "calendar-test").
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Account } from '@/store/data';
import { CalDavClient } from './client';
import { directTransport } from './transport';

const url = process.env.SHARED_TEST_URL;
const pass = process.env.SHARED_TEST_PASS ?? 'calendar-test';

describe.skipIf(!url)('calendars shared between users, on a real Radicale', () => {
  const as = (user: string) => new CalDavClient(directTransport, { username: user, password: pass });
  const base = () => (url!.endsWith('/') ? url! : `${url}/`);
  const home = (user: string) => `${base()}${user}/`;
  const created: { user: string; url: string }[] = [];

  /** Makes a calendar in `user`'s own home, as the account whose calendars others get to see. */
  async function makeCalendar(user: string, name: string): Promise<string> {
    const client = as(user);
    const info = await client.discover(base());
    const calUrl = await client.createCalendar(info.homeUrl, { displayName: name, components: ['VEVENT'] });
    created.push({ user, url: calUrl });
    return calUrl;
  }

  let trips: string;
  let roadmap: string;

  beforeAll(async () => {
    // Left over from a run that did not finish: there is no way to tell them from this run's.
    for (const user of ['family', 'team']) {
      const client = as(user);
      const info = await client.discover(base());
      for (const cal of await client.listCalendars(info.homeUrl)) if (cal.displayName.endsWith('(itest)')) await client.deleteCalendar(cal.url);
    }
    trips = await makeCalendar('family', 'Trips (itest)');
    roadmap = await makeCalendar('team', 'Roadmap (itest)');
  });

  afterAll(async () => {
    for (const { user, url: calUrl } of created) await as(user).deleteCalendar(calUrl).catch(() => {});
  });

  async function found(user: string) {
    const client = as(user);
    const info = await client.discover(base());
    return { client, info, homes: await client.findSharedHomes(info.principalUrl, info.homeUrl) };
  }

  it('shows alice the homes of family and team, and no one else’s', async () => {
    const { info, homes } = await found('alice');
    expect(info.homeUrl).toBe(home('alice'));
    expect([...homes].sort()).toEqual([home('family'), home('team')]);
  });

  it('shows bob the same, and carol nothing', async () => {
    expect([...(await found('bob')).homes].sort()).toEqual([home('family'), home('team')]);
    expect((await found('carol')).homes).toEqual([]);
  });

  it('lists the shared calendars with the rights each user has on them', async () => {
    const alice = await found('alice');
    const aliceCals = (await Promise.all(alice.homes.map((h) => alice.client.listCalendars(h)))).flat();
    expect(aliceCals.map((c) => [c.displayName, c.readOnly]).sort()).toEqual([
      ['Roadmap (itest)', false],
      ['Trips (itest)', false],
    ]);

    const bob = await found('bob');
    const bobCals = (await Promise.all(bob.homes.map((h) => bob.client.listCalendars(h)))).flat();
    expect(bobCals.map((c) => [c.displayName, c.readOnly]).sort()).toEqual([
      ['Roadmap (itest)', true],
      ['Trips (itest)', false],
    ]);
  });

  it('does not let carol read what she was not shown', async () => {
    const carol = as('carol');
    await expect(carol.listCalendars(home('family'))).rejects.toMatchObject({ status: 403 });
    await expect(carol.getCalendar(trips)).rejects.toMatchObject({ status: 403 });
  });

  it('keeps the shared calendar in step between two users', async () => {
    const alice = as('alice');
    const bob = as('bob');
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//itest//EN', 'BEGIN:VEVENT', 'UID:shared-itest@example.org', 'DTSTAMP:20261206T100000Z', 'DTSTART:20261207T090000Z', 'DTEND:20261207T100000Z', 'SUMMARY:Booked by alice', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
    const objectUrl = new URL('shared-itest@example.org.ics', trips).toString();
    await alice.putObject(objectUrl, ics);
    expect((await bob.listObjects(trips)).map((o) => o.url)).toEqual([expect.stringContaining('shared-itest')]);
    // Where bob may only read, a write is refused.
    await expect(bob.putObject(new URL('x.ics', roadmap).toString(), ics)).rejects.toMatchObject({ status: 403 });
  });

  it('lists them through the account backend, as every sync does', async () => {
    vi.resetModules();
    vi.doMock('@/lib/platform', () => ({ isNative: false, transportFor: () => directTransport }));
    const { backendFor } = await import('@/lib/backend');
    const account: Account = {
      id: 'acc',
      kind: 'caldav',
      name: 'Radicale',
      serverUrl: base(),
      username: 'bob',
      password: pass,
      principalUrl: home('bob'),
      homeUrl: home('bob'),
      useProxy: false,
    };
    const backend = backendFor(account);
    const homes = (await backend.findSharedHomes?.()) ?? [];
    expect([...homes].sort()).toEqual([home('family'), home('team')]);
    const names = (await backendFor({ ...account, sharedHomes: homes }).listCalendars()).map((c) => c.displayName);
    expect(names).toEqual(expect.arrayContaining(['Trips (itest)', 'Roadmap (itest)']));
    // Without the homes kept on the account, only its own are listed.
    expect((await backend.listCalendars()).map((c) => c.displayName)).not.toContain('Trips (itest)');
    vi.doUnmock('@/lib/platform');
  });
});
