import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ApiException } from '../common/exceptions/api.exception';
import { CoinsService } from '../coins/coins.service';
import {
  GAMIFICATION_TX_OPTIONS,
  STREAK_FREEZE_MAX,
} from '../gamification/gamification.constants';
import { GamificationService } from '../gamification/gamification.service';
import { BadgeSummaryDto } from '../gamification/dto/badge.dto';
import { SHOP_CATALOG, findCatalogItem } from './shop-catalog';
import {
  ShopCatalogResponseDto,
  ShopPurchaseResponseDto,
} from './dto/shop-item.dto';

@Injectable()
export class ShopService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coins: CoinsService,
    private readonly gamification: GamificationService,
  ) {}

  /** Catalog + the caller's ownership state + balance, in one payload. */
  async listItems(userId: string): Promise<ShopCatalogResponseDto> {
    // Balance and inventory in one request instead of two parallel ones.
    const profile = await this.prisma.profile.findUnique({
      where: { id: userId },
      select: {
        coinBalance: true,
        streakFreezes: true,
        shopItems: { select: { itemId: true, equipped: true } },
      },
    });

    const ownedById = new Map(
      (profile?.shopItems ?? []).map((row) => [row.itemId, row]),
    );

    return {
      balance: profile?.coinBalance ?? 0,
      items: SHOP_CATALOG.map(({ consumable, maxQuantity, ...item }) => ({
        ...item,
        // A consumable is never "owned": it has stock, not a one-off unlock.
        owned: consumable ? false : ownedById.has(item.id),
        equipped: consumable
          ? false
          : (ownedById.get(item.id)?.equipped ?? false),
        consumable: consumable === true,
        quantity: consumable ? (profile?.streakFreezes ?? 0) : null,
        maxQuantity: consumable ? (maxQuantity ?? null) : null,
      })),
      streakFreezes: {
        held: profile?.streakFreezes ?? 0,
        max: STREAK_FREEZE_MAX,
      },
    };
  }

  /**
   * Buys an item. Ownership row (or freeze stock) and payment happen in one
   * transaction, so a failure on either side cannot leave the user charged
   * without the item — or holding an item they did not pay for.
   *
   * A streak freeze is consumable: no `UserShopItem` row, the stock is
   * `profiles.streak_freezes`, raised by a conditional UPDATE (`< 2`) that
   * doubles as the limit check under concurrency.
   */
  async purchase(
    userId: string,
    itemId: string,
    timeZone = 'UTC',
  ): Promise<ShopPurchaseResponseDto> {
    const item = findCatalogItem(itemId);
    if (!item) throw new NotFoundException('Shop item not found');

    let newBadges: BadgeSummaryDto[];
    try {
      newBadges = await this.prisma.$transaction(async (tx) => {
        // Before the purchase exists, so `first_purchase` stays "new" for a
        // fresh account and silent for an old one.
        await this.gamification.ensureBackfilled(tx, userId, timeZone);

        if (item.consumable) {
          const rows = await tx.$queryRaw<{ streak_freezes: number }[]>`
            update profiles
               set streak_freezes = streak_freezes + 1
             where id = ${userId}::uuid
               and streak_freezes < ${item.maxQuantity ?? STREAK_FREEZE_MAX}
            returning streak_freezes
          `;
          if (rows.length === 0) {
            throw new ApiException(
              HttpStatus.CONFLICT,
              'FREEZE_LIMIT_REACHED',
              `En fazla ${item.maxQuantity ?? STREAK_FREEZE_MAX} dondurma taşıyabilirsin`,
            );
          }
        } else {
          // Created first: a duplicate purchase trips the unique constraint
          // here and rolls back before any coins move.
          await tx.userShopItem.create({
            data: { userId, itemId: item.id, pricePaid: item.price },
          });
        }

        const balance = await this.coins.spend(tx, userId, item.price, item.id);
        if (balance === null) {
          throw new BadRequestException(
            item.consumable
              ? 'Yeterli coinin yok'
              : 'Bu aksesuar için yeterli coinin yok',
          );
        }

        return this.gamification.awardBadges(tx, userId, ['first_purchase']);
      }, GAMIFICATION_TX_OPTIONS);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Bu aksesuara zaten sahipsin');
      }
      throw error;
    }

    return { ...(await this.listItems(userId)), newBadges };
  }

  /**
   * Wears `itemId`, or takes everything off when it is null.
   *
   * "At most one equipped item" is held by clearing the flag on every row and
   * setting it on one, inside a transaction. A partial unique index would state
   * the rule in the schema, but Prisma cannot express one without raw SQL.
   */
  async setEquipped(
    userId: string,
    itemId: string | null,
  ): Promise<ShopCatalogResponseDto> {
    if (itemId !== null) {
      const item = findCatalogItem(itemId);
      if (!item) throw new NotFoundException('Shop item not found');
      if (item.consumable) {
        throw new BadRequestException('Bu ürün kuşanılamaz');
      }
      const owned = await this.prisma.userShopItem.findUnique({
        where: { userId_itemId: { userId, itemId } },
        select: { id: true },
      });
      if (!owned) {
        throw new BadRequestException(
          'Sahip olmadığın bir aksesuarı kuşanamazsın',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.userShopItem.updateMany({
        where: { userId, equipped: true },
        data: { equipped: false },
      });
      if (itemId !== null) {
        await tx.userShopItem.update({
          where: { userId_itemId: { userId, itemId } },
          data: { equipped: true },
        });
      }
    });

    return this.listItems(userId);
  }
}
