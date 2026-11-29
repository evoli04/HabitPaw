import { ApiProperty } from '@nestjs/swagger';

export class HabitStreakResponseDto {
  @ApiProperty({ format: 'uuid' })
  habitId: string;

  @ApiProperty({
    example: 5,
    minimum: 0,
    description:
      'Consecutive days this habit was due and completed, ending today. Days it was not due ' +
      '(weekends for `weekdays`, weekdays for `weekends`) are skipped without breaking the streak. ' +
      'An unfinished today does not reset it to 0 — the count then ends at the previous due day. ' +
      'Days before the habit was created are not counted. Looks back up to 365 days.',
  })
  currentStreak: number;

  @ApiProperty({
    example: 9,
    minimum: 0,
    description: 'Longest run of completed due days within the last 365 days',
  })
  longestStreak: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '2026-08-11',
    description:
      'YYYY-MM-DD, UTC. Most recent completion within the last 365 days, whether or not the habit ' +
      'was due that day. null when there is none.',
  })
  lastCompletedOn: string | null;
}
