import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { CoinsService } from './coins.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const DAY = new Date('2026-12-10T00:00:00.000Z');

describe('CoinsService', () => {
  let service: CoinsService;
  const tx = {
    $queryRaw: jest.fn(),
    profile: { update: jest.fn() },
  };
  const prisma = { profile: { findUnique: jest.fn() } };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [CoinsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(CoinsService);
  });

  describe('awardPerfectDayBonus', () => {
    it('inserts the ledger row and credits 20 coins', async () => {
      tx.$queryRaw.mockResolvedValue([{ id: 'ct-1' }]);

      await expect(
        service.awardPerfectDayBonus(tx as never, USER_ID, DAY),
      ).resolves.toBe(true);

      expect(tx.profile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: USER_ID },
          data: { coinBalance: { increment: 20 } },
        }),
      );
      // Tagged template: values follow the strings; the key is the last one.
      const call = tx.$queryRaw.mock.calls[0] as unknown[];
      const values = call.slice(1);
      expect(values).toContain(`perfect_day:${USER_ID}:2026-12-10`);
    });

    it('pays nothing the second time the same day (conflict on the idempotency key)', async () => {
      tx.$queryRaw.mockResolvedValue([]);

      await expect(
        service.awardPerfectDayBonus(tx as never, USER_ID, DAY),
      ).resolves.toBe(false);
      expect(tx.profile.update).not.toHaveBeenCalled();
    });
  });

  it('getWallet exposes the perfect-day bonus next to the habit reward', async () => {
    prisma.profile.findUnique.mockResolvedValue({
      coinBalance: 70,
      coinTransactions: [],
    });

    await expect(service.getWallet(USER_ID)).resolves.toEqual({
      balance: 70,
      habitReward: 30,
      perfectDayBonus: 20,
      recentTransactions: [],
    });
  });
});
