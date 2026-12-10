import { ApiProperty } from '@nestjs/swagger';

export class StreakFreezesDto {
  @ApiProperty({
    example: 1,
    minimum: 0,
    maximum: 2,
    description: 'Freezes in hand',
  })
  held: number;

  @ApiProperty({
    example: 2,
    description: 'Most freezes one account can carry',
  })
  max: number;

  @ApiProperty({ example: 200, description: 'Price of one freeze in coins' })
  price: number;
}

export class StreakResponseDto {
  @ApiProperty({
    example: '2026-12-10',
    description: 'Caller’s local today (X-Timezone)',
  })
  today: string;

  @ApiProperty({
    example: 6,
    minimum: 0,
    description:
      'Consecutive local days with at least one completion, ending today (or yesterday while today is ' +
      'unfinished). Days with no scheduled habit and frozen days neither extend nor break it. Looks back 730 days.',
  })
  current: number;

  @ApiProperty({
    example: 12,
    minimum: 0,
    description: 'Longest streak ever (never decreases)',
  })
  longest: number;

  @ApiProperty({ example: false })
  completedToday: boolean;

  @ApiProperty({
    example: true,
    description:
      'The streak is alive but needs a completion today (or a freeze) to survive',
  })
  atRisk: boolean;

  @ApiProperty({
    example: false,
    description:
      'A streak existed but missed days outnumber the freezes in hand — it restarts at 0',
  })
  broken: boolean;

  @ApiProperty({
    example: 0,
    description: 'Freezes the next completion will spend to bridge missed days',
  })
  willConsumeFreezes: number;

  @ApiProperty({ type: StreakFreezesDto })
  freezes: StreakFreezesDto;

  @ApiProperty({
    type: [String],
    example: ['2026-12-03'],
    description: 'Days (YYYY-MM-DD) covered by a freeze in the last 7 days',
  })
  recentFreezeDates: string[];

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 7,
    description: 'Next streak milestone above `current`, null after 365',
  })
  nextMilestone: number | null;

  @ApiProperty({ type: String, nullable: true, example: '2026-12-09' })
  lastCompletedOn: string | null;
}
