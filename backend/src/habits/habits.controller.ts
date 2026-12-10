import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { HabitsService } from './habits.service';
import { ClaimRewardResponseDto } from '../coins/dto/claim-reward.dto';
import { CreateHabitDto } from './dto/create-habit.dto';
import { HabitCompletionResponseDto } from '../gamification/dto/complete-result.dto';
import { HabitStreakResponseDto } from './dto/habit-streak.dto';
import { UpdateHabitDto } from './dto/update-habit.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserTimezone } from '../common/decorators/timezone.decorator';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';

@ApiTags('habits')
@ApiBearerAuth('access-token')
@Controller('habits')
export class HabitsController {
  constructor(private readonly habitsService: HabitsService) {}

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.habitsService.findAll(user.id);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a habit',
    description:
      'Returns the habit plus `newBadges` (badges earned by this call, e.g. `first_habit`).',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateHabitDto,
    @UserTimezone() timeZone: string,
  ) {
    return this.habitsService.create(user.id, dto, timeZone);
  }

  @Get('today')
  getToday(
    @CurrentUser() user: AuthenticatedUser,
    @UserTimezone() timeZone: string,
  ) {
    return this.habitsService.getTodayForUser(user.id, timeZone);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.habitsService.findOneOrThrow(user.id, id);
  }

  @Get(':id/streak')
  @ApiOperation({
    summary: 'Current and longest streak of one habit',
    description:
      'Counts only the days the habit is due (`daily`, `weekdays`, `weekends`) from the day it was ' +
      'created, up to 365 days back, in UTC. A due day left undone breaks the streak; an unfinished ' +
      'today does not. Works for inactive habits too. 404 when the habit does not exist or belongs ' +
      'to someone else.',
  })
  @ApiOkResponse({ type: HabitStreakResponseDto })
  getStreak(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @UserTimezone() timeZone: string,
  ): Promise<HabitStreakResponseDto> {
    return this.habitsService.getStreak(user.id, id, timeZone);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHabitDto,
  ) {
    return this.habitsService.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.habitsService.remove(user.id, id);
  }

  @Post(':id/complete')
  @ApiOperation({
    summary: 'Mark the habit done for today',
    description:
      'Idempotent. Returns the completion row plus `alreadyCompleted` and `gamification` ' +
      '(streak, freezes spent, perfect-day bonus, new badges, balance). A repeat call returns ' +
      '`alreadyCompleted: true, gamification: null` and changes nothing.',
  })
  @ApiCreatedResponse({ type: HabitCompletionResponseDto })
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @UserTimezone() timeZone: string,
  ): Promise<HabitCompletionResponseDto> {
    return this.habitsService.complete(user.id, id, timeZone);
  }

  @Delete(':id/complete')
  @HttpCode(204)
  uncomplete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @UserTimezone() timeZone: string,
  ) {
    return this.habitsService.uncomplete(user.id, id, timeZone);
  }

  @Post(':id/claim-reward')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Collect today’s coin reward for a completed habit',
    description:
      'Backs the "Coin Al" button in the celebration popup. Idempotent: a second call returns ' +
      '`awarded: 0, alreadyClaimed: true` with a 200 rather than an error. 400 when the habit ' +
      'is not completed today.',
  })
  @ApiOkResponse({ type: ClaimRewardResponseDto })
  claimReward(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @UserTimezone() timeZone: string,
  ): Promise<ClaimRewardResponseDto> {
    return this.habitsService.claimReward(user.id, id, timeZone);
  }
}
