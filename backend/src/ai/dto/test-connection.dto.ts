import { ApiProperty } from '@nestjs/swagger';
import { LLM_PROVIDERS, type LlmProviderName } from '../llm/llm.types';

export class TestConnectionResponseDto {
  @ApiProperty({ example: true })
  ok: true;

  @ApiProperty({ enum: LLM_PROVIDERS, example: 'gemini' })
  provider: LlmProviderName;

  @ApiProperty({ example: 'gemini-3.5-flash' })
  model: string;

  @ApiProperty({ example: 420 })
  latencyMs: number;
}
