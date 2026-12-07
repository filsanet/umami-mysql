import { expect, test } from './fixtures';
import { dateRange } from './helpers/dates';
import { uniqueName } from './helpers/entities';

/**
 * The saved goal and funnel detail endpoints (chart, summary, times, breakdown).
 * Added by this fork: upstream added the endpoints without API specs, and the MySQL
 * suite needs them exercised end to end.
 */

const definitions = [
  [
    'funnel',
    ['chart', 'times', 'breakdown'],
    {
      window: 60,
      steps: [
        { type: 'path', value: '/' },
        { type: 'path', value: '/pricing' },
      ],
    },
  ],
  ['goal', ['chart', 'summary', 'breakdown'], { type: 'path', value: '/' }],
] as const;

for (const [type, endpoints, parameters] of definitions) {
  test(`saved ${type} detail endpoints return data and check access`, async ({
    admin,
    viewer,
    seed,
  }) => {
    const base = `/api/websites/${seed.website.id}/${type}s`;
    const created = await admin.post(base, { name: uniqueName(type), parameters });
    expect(created.status).toBe(200);
    const id = created.body.id;

    try {
      const range = { ...dateRange(seed), unit: 'day', timezone: 'UTC' };

      for (const endpoint of endpoints) {
        const url = `${base}/${id}/${endpoint}`;
        const params = endpoint === 'breakdown' ? { ...range, field: 'browser' } : range;
        const response = await admin.get(url, { params });

        expect(response.status, endpoint).toBe(200);
        if (endpoint === 'times' || endpoint === 'summary') {
          expect(response.body, endpoint).toEqual(expect.any(Object));
        } else {
          expect(Array.isArray(response.body), endpoint).toBe(true);
          expect(response.body.length, endpoint).toBeGreaterThan(0);
        }
        expect((await viewer.get(url, { params })).status, endpoint).toBe(401);
      }

      const badField = await admin.get(`${base}/${id}/breakdown`, {
        params: { ...range, field: 'stack' },
      });
      expect(badField.status).toBe(400);
    } finally {
      expect((await admin.del(`${base}/${id}`)).status).toBe(200);
    }
  });
}
