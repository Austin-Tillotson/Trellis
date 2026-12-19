import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { seedEmployees } from '../db/seed/data/employees';
import { AVATAR_PALETTE, avatarColorFor } from './avatar-color';

describe('avatarColorFor', () => {
  it("uses the seed's colours, without the head of the company's grey", () => {
    const seedColours = new Set(seedEmployees.map((employee) => employee.avatarColor));
    const head = seedEmployees.find((employee) => employee.manager === null)!;
    expect(new Set(AVATAR_PALETTE)).toEqual(
      new Set([...seedColours].filter((colour) => colour !== head.avatarColor)),
    );
  });

  it('gives the same ID the same colour, and spreads new IDs over the palette', () => {
    const id = '7f0c6f2e-2b8a-4c55-9a51-3f3b8f1f8a10';
    expect(avatarColorFor(id)).toBe(avatarColorFor(id));
    const used = new Set(Array.from({ length: 500 }, () => avatarColorFor(randomUUID())));
    expect(used).toEqual(new Set(AVATAR_PALETTE));
  });
});
