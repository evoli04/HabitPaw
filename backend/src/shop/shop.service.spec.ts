import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { CoinsService } from '../coins/coins.service';
import { GamificationService } from '../gamification/gamification.service';
import { PrismaService } from '../prisma/prisma.service';
import { ShopService } from './shop.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';

describe('ShopService', () => {
  let service: ShopService;
  const tx = {
    $queryRaw: jest.fn(),
    userShopItem: { create: jest.fn() },
  };
  const prisma = {
    $transaction: jest.fn((callback: (client: typeof tx) => Promise<unknown>) =>
      callback(tx),
    ),
    profile: { findUnique: jest.fn() },
    userShopItem: { findUnique: jest.fn() },
  };
  const coins = { spend: jest.fn() };
  const gamification = {
    ensureBackfilled: jest.fn(),
    awardBadges: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.profile.findUnique.mockResolvedValue({
      coinBalance: 500,
      streakFreezes: 1,
      shopItems: [{ itemId: 'bow', equipped: true }],
    });
    gamification.awardBadges.mockResolvedValue([]);

    const moduleRef = await Test.createTestingModule({
      providers: [
        ShopService,
        { provide: PrismaService, useValue: prisma },
        { provide: CoinsService, useValue: coins },
        { provide: GamificationService, useValue: gamification },
      ],
    }).compile();
    service = moduleRef.get(ShopService);
  });

  describe('listItems', () => {
    it('keeps the accessory fields and adds consumable/quantity/maxQuantity', async () => {
      const result = await service.listItems(USER_ID);

      expect(result.balance).toBe(500);
      expect(result.streakFreezes).toEqual({ held: 1, max: 2 });

      const bow = result.items.find((item) => item.id === 'bow');
      expect(bow).toEqual({
        id: 'bow',
        name: 'Papyon',
        description: expect.any(String) as string,
        price: 60,
        premium: false,
        owned: true,
        equipped: true,
        consumable: false,
        quantity: null,
        maxQuantity: null,
      });

      const freeze = result.items.find((item) => item.id === 'streak_freeze');
      expect(freeze).toMatchObject({
        price: 200,
        consumable: true,
        owned: false,
        equipped: false,
        quantity: 1,
        maxQuantity: 2,
      });
    });
  });

  describe('purchase streak_freeze', () => {
    it('adds one freeze, charges 200 and returns newBadges', async () => {
      tx.$queryRaw.mockResolvedValue([{ streak_freezes: 2 }]);
      coins.spend.mockResolvedValue(300);
      gamification.awardBadges.mockResolvedValue([
        { id: 'first_purchase', name: 'İlk Alışveriş' },
      ]);

      const result = await service.purchase(USER_ID, 'streak_freeze', 'UTC');

      expect(coins.spend).toHaveBeenCalledWith(
        tx,
        USER_ID,
        200,
        'streak_freeze',
      );
      expect(tx.userShopItem.create).not.toHaveBeenCalled();
      expect(result.newBadges).toEqual([
        { id: 'first_purchase', name: 'İlk Alışveriş' },
      ]);
      expect(result.items.length).toBeGreaterThan(0);
      expect(
        gamification.ensureBackfilled.mock.invocationCallOrder[0],
      ).toBeLessThan(coins.spend.mock.invocationCallOrder[0]);
    });

    it('answers 409 FREEZE_LIMIT_REACHED at the cap without charging', async () => {
      tx.$queryRaw.mockResolvedValue([]);

      const error = await service
        .purchase(USER_ID, 'streak_freeze')
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(409);
      expect((error as HttpException).getResponse()).toMatchObject({
        statusCode: 409,
        code: 'FREEZE_LIMIT_REACHED',
      });
      expect(coins.spend).not.toHaveBeenCalled();
    });

    it('answers 400 when coins are short (the freeze increment rolls back with the transaction)', async () => {
      tx.$queryRaw.mockResolvedValue([{ streak_freezes: 1 }]);
      coins.spend.mockResolvedValue(null);

      await expect(
        service.purchase(USER_ID, 'streak_freeze'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(gamification.awardBadges).not.toHaveBeenCalled();
    });
  });

  describe('purchase accessory', () => {
    it('still records ownership, charges the price and returns newBadges', async () => {
      coins.spend.mockResolvedValue(440);

      const result = await service.purchase(USER_ID, 'bow');

      expect(tx.userShopItem.create).toHaveBeenCalledWith({
        data: { userId: USER_ID, itemId: 'bow', pricePaid: 60 },
      });
      expect(result.newBadges).toEqual([]);
      expect(result.balance).toBe(500);
    });

    it('409s on a duplicate and 404s on an unknown item', async () => {
      tx.userShopItem.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
      await expect(service.purchase(USER_ID, 'bow')).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(service.purchase(USER_ID, 'nope')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  it('refuses to equip the consumable freeze', async () => {
    await expect(
      service.setEquipped(USER_ID, 'streak_freeze'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
