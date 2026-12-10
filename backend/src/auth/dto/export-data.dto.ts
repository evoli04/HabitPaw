import { ApiProperty } from '@nestjs/swagger';

export class ExportProfileDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ nullable: true })
  name: string | null;

  @ApiProperty()
  coinBalance: number;

  @ApiProperty({ description: 'Streak freezes in hand' })
  streakFreezes: number;

  @ApiProperty({ description: 'Longest streak ever reached' })
  longestStreak: number;

  @ApiProperty()
  createdAt: string;
}

export class ExportDataResponseDto {
  @ApiProperty()
  exportedAt: string;

  @ApiProperty({ type: ExportProfileDto })
  profile: ExportProfileDto;

  @ApiProperty({ type: [Object] })
  habits: Array<{
    id: string;
    title: string;
    description: string | null;
    frequency: string;
    reminderTime: string | null;
    isActive: boolean;
    createdAt: string;
  }>;

  @ApiProperty({ type: [Object] })
  completions: Array<{
    id: string;
    habitId: string;
    completionDate: string;
    createdAt: string;
  }>;

  @ApiProperty({ type: [Object] })
  coinTransactions: Array<{
    id: string;
    amount: number;
    type: string;
    habitId: string | null;
    rewardDate: string | null;
    shopItemId: string | null;
    createdAt: string;
  }>;

  @ApiProperty({ type: [Object] })
  purchases: Array<{
    id: string;
    itemId: string;
    pricePaid: number;
    equipped: boolean;
    createdAt: string;
  }>;

  @ApiProperty({ type: [Object] })
  aiRecommendations: Array<{
    id: string;
    goal: string | null;
    requestContext: unknown;
    suggestions: unknown;
    model: string;
    acceptedAt: string | null;
    createdAt: string;
  }>;

  @ApiProperty({ type: [Object] })
  badges: Array<{
    id: string;
    badgeId: string;
    earnedAt: string;
    seenAt: string | null;
  }>;

  @ApiProperty({ type: [Object] })
  streakFreezeUses: Array<{
    id: string;
    date: string;
    createdAt: string;
  }>;
}
