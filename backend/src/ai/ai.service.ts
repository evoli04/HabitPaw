import { HttpStatus, Injectable } from '@nestjs/common';
import { HabitFrequency, Prisma } from '@prisma/client';
import { z } from 'zod';
import { ApiException } from '../common/exceptions/api.exception';
import { PrismaService } from '../prisma/prisma.service';
import { HabitsService } from '../habits/habits.service';
import { MAX_SUGGESTIONS } from './ai.constants';
import { ExperienceLevel, SuggestHabitsDto } from './dto/suggest-habits.dto';
import {
  HabitSuggestionDto,
  SuggestHabitsResponseDto,
} from './dto/habit-suggestion.dto';
import { TestConnectionResponseDto } from './dto/test-connection.dto';
import { LlmProviderFactory } from './llm/llm-provider.factory';
import type { LlmConfig } from './llm/llm.types';

const MAX_OUTPUT_TOKENS = 4000;
const REMINDER_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const HABIT_FREQUENCIES = Object.values(HabitFrequency) as [
  HabitFrequency,
  ...HabitFrequency[],
];

const RawSuggestionSchema = z.object({
  title: z.string(),
  description: z.string(),
  frequency: z.enum(HABIT_FREQUENCIES),
  reminderTime: z.string().nullable().optional(),
  reason: z.string(),
});

const SuggestionsResponseSchema = z.object({
  suggestions: z.array(RawSuggestionSchema),
});

type RawSuggestion = z.infer<typeof RawSuggestionSchema>;

const SUGGESTIONS_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          frequency: { type: 'string', enum: Object.values(HabitFrequency) },
          reminderTime: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['title', 'description', 'frequency', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['suggestions'],
  additionalProperties: false,
};

const SYSTEM_PROMPT = `Sen HabitPaw uygulamasının alışkanlık koçusun. Kullanıcının hedefine uygun,
somut ve ölçülebilir en fazla ${MAX_SUGGESTIONS} alışkanlık öner.

Kurallar:
- Mevcut alışkanlıkları tekrar etme, onları tamamlayan yeni öneriler ver.
- title en fazla 100 karakter, description en fazla 500 karakter olsun.
- frequency yalnızca ${Object.values(HabitFrequency).join(', ')} değerlerinden biri olsun.
- reminderTime verirsen 24 saatlik HH:mm formatında olsun, emin değilsen alanı boş bırak.
- Tüm metinler Türkçe olsun.
- Yanıtı yalnızca geçerli JSON nesnesi olarak döndür.`;

@Injectable()
export class AiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmProviderFactory,
    private readonly habits: HabitsService,
  ) {}

  async suggestHabits(
    userId: string,
    dto: SuggestHabitsDto,
    llmConfig: LlmConfig,
  ): Promise<SuggestHabitsResponseDto> {
    const existingHabits = await this.prisma.habit.findMany({
      where: { userId, isActive: true },
      select: { title: true, frequency: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    const userPrompt = buildUserPrompt(dto, existingHabits);
    const result = await this.llm.generateJson(
      {
        system: SYSTEM_PROMPT,
        user: userPrompt,
        schema: SuggestionsResponseSchema,
        jsonSchema: SUGGESTIONS_JSON_SCHEMA,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
      },
      llmConfig,
    );

    const suggestions = result.data.suggestions
      .map(normalizeSuggestion)
      .filter(
        (suggestion): suggestion is HabitSuggestionDto => suggestion !== null,
      )
      .slice(0, MAX_SUGGESTIONS);

    if (suggestions.length === 0) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'LLM_BAD_OUTPUT',
        'AI could not produce a usable habit suggestion for this goal',
      );
    }

    const storedModel = `${llmConfig.provider}:${result.model}`;

    const recommendation = await this.prisma.aiRecommendation.create({
      data: {
        userId,
        goal: dto.goal,
        requestContext: {
          goal: dto.goal,
          dailyMinutes: dto.dailyMinutes ?? null,
          level: dto.level ?? null,
          notes: dto.notes ?? null,
          existingHabitTitles: existingHabits.map((habit) => habit.title),
        },
        suggestions: suggestions as unknown as Prisma.InputJsonValue,
        model: storedModel,
      },
      select: { id: true },
    });

    return {
      recommendationId: recommendation.id,
      model: storedModel,
      suggestions,
    };
  }

  async testConnection(
    llmConfig: LlmConfig,
  ): Promise<TestConnectionResponseDto> {
    const start = Date.now();
    const result = await this.llm.ping(llmConfig);
    return {
      ok: true,
      provider: llmConfig.provider,
      model: result.model,
      latencyMs: Date.now() - start,
    };
  }

  /** Turns stored suggestions into real habits — idempotent per recommendation. */
  async acceptSuggestions(
    userId: string,
    recommendationId: string,
    indexes: number[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      const recommendation = await tx.aiRecommendation.findFirst({
        where: { id: recommendationId, userId },
        select: { suggestions: true, acceptedAt: true },
      });
      if (!recommendation) {
        throw new ApiException(
          HttpStatus.NOT_FOUND,
          'NOT_FOUND',
          'Recommendation not found',
        );
      }

      if (recommendation.acceptedAt !== null) {
        return [];
      }

      const stored =
        recommendation.suggestions as unknown as HabitSuggestionDto[];
      const unique = [...new Set(indexes)];

      const invalid = unique.filter((index) => index >= stored.length);
      if (invalid.length > 0) {
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          'BAD_REQUEST',
          `Suggestion index out of range: ${invalid.join(', ')}`,
        );
      }

      const claimed = await tx.aiRecommendation.updateMany({
        where: { id: recommendationId, userId, acceptedAt: null },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count === 0) {
        return [];
      }

      // One batched round trip rather than one per suggestion — see
      // `HabitsService.createMany`.
      return this.habits.createMany(
        userId,
        unique.map((index) => {
          const suggestion = stored[index];
          return {
            title: suggestion.title,
            description: suggestion.description,
            frequency: suggestion.frequency,
            reminderTime: suggestion.reminderTime,
          };
        }),
        tx,
      );
    });
  }
}

function buildUserPrompt(
  dto: SuggestHabitsDto,
  existingHabits: { title: string; frequency: HabitFrequency }[],
): string {
  const existing = existingHabits.length
    ? existingHabits
        .map((habit) => `- ${habit.title} (${habit.frequency})`)
        .join('\n')
    : '- (kullanıcının henüz alışkanlığı yok)';

  return `Kullanıcının hedefi: "${dto.goal}"
Günlük ayırabileceği süre: ${dto.dailyMinutes ? `${dto.dailyMinutes} dakika` : 'belirtilmedi'}
Deneyim seviyesi: ${dto.level ?? ExperienceLevel.beginner}
Ek notlar: ${dto.notes ?? 'yok'}

Kullanıcının hâlihazırda takip ettiği alışkanlıklar:
${existing}`;
}

function normalizeSuggestion(raw: RawSuggestion): HabitSuggestionDto | null {
  const title = asTrimmedString(raw.title);
  const description = asTrimmedString(raw.description);
  const reason = asTrimmedString(raw.reason);
  if (!title || !description || !reason) return null;

  const frequency = Object.values(HabitFrequency).includes(raw.frequency)
    ? raw.frequency
    : HabitFrequency.daily;

  const reminderTime = asTrimmedString(raw.reminderTime);

  return {
    // Truncated rather than rejected: the DB columns are VarChar(100)/VarChar(500).
    title: title.slice(0, 100),
    description: description.slice(0, 500),
    frequency,
    reminderTime:
      reminderTime && REMINDER_TIME_PATTERN.test(reminderTime)
        ? reminderTime
        : undefined,
    reason: reason.slice(0, 500),
  };
}

function asTrimmedString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
