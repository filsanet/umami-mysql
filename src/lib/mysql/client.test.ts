import { describe, expect, test } from 'vitest';
import { toMySQLJsonPaths } from './client';

describe('toMySQLJsonPaths', () => {
  test('turns JSON filter path arrays into JSON path strings', () => {
    const date = new Date(0);

    expect(
      toMySQLJsonPaths({
        type: 'website',
        parameters: { path: ['websiteId'], equals: 'x' },
        OR: [{ data: { path: ['items', '0', 'id'], equals: 1 } }],
        createdAt: { gt: date },
      }),
    ).toEqual({
      type: 'website',
      parameters: { path: '$.websiteId', equals: 'x' },
      OR: [{ data: { path: '$.items[0].id', equals: 1 } }],
      createdAt: { gt: date },
    });
  });
});
