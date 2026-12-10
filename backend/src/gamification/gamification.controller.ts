import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserTimezone } from '../common/decorators/timezone.decorator';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { BadgesResponseDto, MarkBadgesSeenDto } from './dto/badge.dto';
import { StreakResponseDto } from './dto/streak-response.dto';
import { GamificationService } from './gamification.service';

@ApiTags('gamification')
@ApiBearerAuth('access-token')
@Controller('gamification')
export class GamificationController {
  constructor(private readonly gamification: GamificationService) {}

  @Get('streak')
  @ApiOperation({
    summary: 'Overall streak, freezes and next milestone',
    description:
      'The streak counts local days (X-Timezone) with at least one completion. Days with no habit ' +
      'scheduled and days covered by a streak freeze neither extend nor break it; an unfinished today ' +
      'does not break it. The first call of an existing account silently backfills badges.',
  })
  @ApiOkResponse({ type: StreakResponseDto })
  getStreak(
    @CurrentUser() user: AuthenticatedUser,
    @UserTimezone() timeZone: string,
  ): Promise<StreakResponseDto> {
    return this.gamification.getStreak(user.id, timeZone);
  }

  @Get('badges')
  @ApiOperation({
    summary: 'Badge catalog with the caller’s earned state',
    description:
      'Fixed catalog order. `seen: false` marks a badge earned but not yet shown — ' +
      'acknowledge it with `POST /gamification/badges/seen`.',
  })
  @ApiOkResponse({ type: BadgesResponseDto })
  getBadges(
    @CurrentUser() user: AuthenticatedUser,
    @UserTimezone() timeZone: string,
  ): Promise<BadgesResponseDto> {
    return this.gamification.getBadges(user.id, timeZone);
  }

  @Post('badges/seen')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Mark badges as shown to the user',
    description:
      'Body `{ "badgeIds": ["streak_7"] }`, 1 to 20 catalog ids. Unknown ids are a 400. Idempotent.',
  })
  @ApiNoContentResponse()
  async markSeen(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: MarkBadgesSeenDto,
  ): Promise<void> {
    await this.gamification.markBadgesSeen(user.id, dto.badgeIds);
  }
}
