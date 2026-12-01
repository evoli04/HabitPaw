import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { CreateHabitDto } from './create-habit.dto';

export class UpdateHabitDto extends PartialType(
  OmitType(CreateHabitDto, ['description', 'reminderTime'] as const),
) {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '08:00',
    description: 'HH:mm 24-hour format, or null to clear',
  })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'reminderTime must be in HH:mm format',
  })
  reminderTime?: string | null;

  @ApiPropertyOptional({
    example: true,
    description: 'Set false to pause/archive the habit',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
