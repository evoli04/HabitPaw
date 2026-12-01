import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AiService } from './ai.service';
import { AcceptSuggestionsDto } from './dto/accept-suggestions.dto';
import { SuggestHabitsDto } from './dto/suggest-habits.dto';
import { SuggestHabitsResponseDto } from './dto/habit-suggestion.dto';
import { TestConnectionResponseDto } from './dto/test-connection.dto';
import { AiThrottlerGuard } from './guards/ai-throttler.guard';
import { ApiLlmHeaders, LlmConfigHeader } from './llm/llm-config.decorator';
import type { LlmConfig } from './llm/llm.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';

const TEST_CONNECTION_THROTTLE_LIMIT = 10;
const TEST_CONNECTION_THROTTLE_TTL_MS = 3_600_000;

@ApiTags('ai')
@ApiBearerAuth('access-token')
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  // Throttled on AI endpoints that call external LLM providers.
  // `accept` just writes rows, so it stays on the normal habit limits.
  @UseGuards(AiThrottlerGuard)
  @Post('habit-suggestions')
  @ApiOperation({
    summary: 'Ask the configured BYOK LLM for habits matching a free-text goal',
  })
  @ApiLlmHeaders()
  @ApiOkResponse({ type: SuggestHabitsResponseDto })
  suggestHabits(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SuggestHabitsDto,
    @LlmConfigHeader() llmConfig: LlmConfig,
  ) {
    return this.aiService.suggestHabits(user.id, dto, llmConfig);
  }

  @UseGuards(AiThrottlerGuard)
  @Throttle({
    ai: {
      limit: TEST_CONNECTION_THROTTLE_LIMIT,
      ttl: TEST_CONNECTION_THROTTLE_TTL_MS,
    },
  })
  @Post('test-connection')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify BYOK LLM provider credentials with a minimal test request',
  })
  @ApiLlmHeaders()
  @ApiOkResponse({ type: TestConnectionResponseDto })
  testConnection(@LlmConfigHeader() llmConfig: LlmConfig) {
    return this.aiService.testConnection(llmConfig);
  }

  @Post('habit-suggestions/:id/accept')
  @ApiOperation({ summary: 'Create real habits from a stored recommendation' })
  acceptSuggestions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptSuggestionsDto,
  ) {
    return this.aiService.acceptSuggestions(user.id, id, dto.indexes);
  }
}
