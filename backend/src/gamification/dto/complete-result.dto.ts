import { ApiProperty } from '@nestjs/swagger';
import { BadgeSummaryDto } from './badge.dto';

export class CompleteStreakResultDto {
  @ApiProperty({ example: 6, description: 'Streak before this completion' })
  previous: number;

  @ApiProperty({ example: 7 })
  current: number;

  @ApiProperty({ example: 12 })
  longest: number;

  @ApiProperty({
    description: 'This completion was the first of the local day',
  })
  extendedToday: boolean;

  @ApiProperty({
    type: [String],
    example: ['2026-12-08'],
    description: 'Missed days freezes were spent on during this call',
  })
  freezesConsumed: string[];

  @ApiProperty({ example: 0, description: 'Freezes left in hand' })
  freezesHeld: number;
}

export class CompletePerfectDayDto {
  @ApiProperty({ description: 'Every habit due today is now done' })
  achieved: boolean;

  @ApiProperty({
    description: 'False when the day’s bonus was already paid (once per day)',
  })
  bonusAwarded: boolean;

  @ApiProperty({ example: 20 })
  bonus: number;
}

export class CompleteGamificationDto {
  @ApiProperty({ type: CompleteStreakResultDto })
  streak: CompleteStreakResultDto;

  @ApiProperty({ type: CompletePerfectDayDto })
  perfectDay: CompletePerfectDayDto;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 7,
    description:
      'N of a streak_N badge newly earned by this call, else null. Each is earned once per lifetime.',
  })
  milestone: number | null;

  @ApiProperty({ type: [BadgeSummaryDto] })
  newBadges: BadgeSummaryDto[];

  @ApiProperty({ example: 150, description: 'Coin balance after the call' })
  balance: number;
}

export class HabitCompletionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  habitId: string;

  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ example: '2026-12-10T00:00:00.000Z' })
  completionDate: Date;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiProperty({
    description:
      'True when today’s completion already existed; nothing else happened in that case',
  })
  alreadyCompleted: boolean;

  @ApiProperty({
    type: CompleteGamificationDto,
    nullable: true,
    description: 'Null when `alreadyCompleted` is true',
  })
  gamification: CompleteGamificationDto | null;
}
