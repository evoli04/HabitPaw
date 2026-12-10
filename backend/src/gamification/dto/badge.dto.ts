import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsString,
} from 'class-validator';
import { BADGE_CATALOG } from '../badge-catalog';

/** A badge as returned right after it was earned. */
export class BadgeSummaryDto {
  @ApiProperty({ example: 'streak_7' })
  id: string;

  @ApiProperty({ example: 'Haftalık Seri' })
  name: string;

  @ApiProperty({ example: '7 gün üst üste' })
  description: string;

  @ApiProperty({ example: 'flame', description: 'Ionicons glyph name' })
  icon: string;
}

export class BadgeItemDto extends BadgeSummaryDto {
  @ApiProperty({
    example: 'streak',
    enum: ['start', 'streak', 'completions', 'shop'],
  })
  category: string;

  @ApiProperty()
  earned: boolean;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  earnedAt: string | null;

  @ApiProperty({
    description: 'Shown to the user already; false means a toast is still due',
  })
  seen: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'How to earn it — only on badges not earned yet',
  })
  hint: string | null;
}

export class BadgesResponseDto {
  @ApiProperty({ example: 4 })
  earnedCount: number;

  @ApiProperty({ example: 15 })
  total: number;

  @ApiProperty({ type: [BadgeItemDto], description: 'Fixed catalog order' })
  badges: BadgeItemDto[];
}

export class MarkBadgesSeenDto {
  @ApiProperty({
    type: [String],
    example: ['streak_7'],
    minItems: 1,
    maxItems: 20,
    description: 'Catalog badge ids. Unknown ids are rejected with 400.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @IsIn(BADGE_CATALOG.map((badge) => badge.id), {
    each: true,
    message: 'badgeIds contains an unknown badge id',
  })
  badgeIds: string[];
}
