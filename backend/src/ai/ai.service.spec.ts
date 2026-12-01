import { HttpStatus } from '@nestjs/common';
import { HabitFrequency } from '@prisma/client';
import { ApiException } from '../common/exceptions/api.exception';
import type { HabitsService } from '../habits/habits.service';
import type { PrismaService } from '../prisma/prisma.service';
import { AiService } from './ai.service';
import { ExperienceLevel } from './dto/suggest-habits.dto';
import type { LlmProviderFactory } from './llm/llm-provider.factory';
import type { LlmConfig } from './llm/llm.types';

describe('AiService', () => {
  const secretKey = 'sk-user-private-key-1234567890';
  const llmConfig: LlmConfig = {
    provider: 'anthropic',
    apiKey: secretKey,
    model: 'claude-opus-5-5',
  };

  let prisma: {
    habit: { findMany: jest.Mock };
    aiRecommendation: {
      create: jest.Mock;
      findFirst: jest.Mock;
      updateMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let llm: { generateJson: jest.Mock; ping: jest.Mock };
  let habits: { createMany: jest.Mock };
  let service: AiService;

  beforeEach(() => {
    prisma = {
      habit: { findMany: jest.fn() },
      aiRecommendation: {
        create: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
      },
      $transaction: jest.fn((cb: (tx: typeof prisma) => Promise<unknown>) =>
        cb(prisma),
      ),
    };
    llm = {
      generateJson: jest.fn(),
      ping: jest.fn(),
    };
    habits = {
      createMany: jest.fn(),
    };

    service = new AiService(
      prisma as unknown as PrismaService,
      llm as unknown as LlmProviderFactory,
      habits as unknown as HabitsService,
    );
  });

  it('suggestHabits generates suggestions, normalizes them, stores <provider>:<model>, and never persists API key', async () => {
    prisma.habit.findMany.mockResolvedValue([
      { title: 'Su içmek', frequency: HabitFrequency.daily },
    ]);
    llm.generateJson.mockResolvedValue({
      model: 'claude-opus-5-5',
      data: {
        suggestions: [
          {
            title: '  Sabah 15 dk yürüyüş  ',
            description: 'Kahvaltıdan önce kısa yürüyüş yap.',
            frequency: HabitFrequency.daily,
            reminderTime: '08:00',
            reason: 'Güne enerjik başlamak için.',
          },
          {
            title: 'Akşam kitap oku',
            description: 'Uyumadan önce 10 sayfa kitap oku.',
            frequency: HabitFrequency.daily,
            reminderTime: 'invalid-time',
            reason: 'Ekran süresini azaltır.',
          },
        ],
      },
    });
    prisma.aiRecommendation.create.mockResolvedValue({
      id: 'rec-uuid-123',
    });

    const response = await service.suggestHabits(
      'user-1',
      {
        goal: 'Daha enerjik olmak',
        dailyMinutes: 30,
        level: ExperienceLevel.beginner,
      },
      llmConfig,
    );

    expect(response).toEqual({
      recommendationId: 'rec-uuid-123',
      model: 'anthropic:claude-opus-5-5',
      suggestions: [
        {
          title: 'Sabah 15 dk yürüyüş',
          description: 'Kahvaltıdan önce kısa yürüyüş yap.',
          frequency: HabitFrequency.daily,
          reminderTime: '08:00',
          reason: 'Güne enerjik başlamak için.',
        },
        {
          title: 'Akşam kitap oku',
          description: 'Uyumadan önce 10 sayfa kitap oku.',
          frequency: HabitFrequency.daily,
          reminderTime: undefined,
          reason: 'Ekran süresini azaltır.',
        },
      ],
    });

    const calls = prisma.aiRecommendation.create.mock.calls as Array<
      [{ data: { model: string } }]
    >;
    const createCall = calls[0][0];
    expect(createCall.data.model).toBe('anthropic:claude-opus-5-5');
    expect(JSON.stringify(createCall)).not.toContain(secretKey);
    expect(JSON.stringify(response)).not.toContain(secretKey);
  });

  it('throws 422 LLM_BAD_OUTPUT if no usable suggestions remain after normalization', async () => {
    prisma.habit.findMany.mockResolvedValue([]);
    llm.generateJson.mockResolvedValue({
      model: 'claude-opus-5-5',
      data: {
        suggestions: [
          {
            title: '   ',
            description: 'desc',
            frequency: HabitFrequency.daily,
            reason: 'reason',
          },
        ],
      },
    });

    try {
      await service.suggestHabits('user-1', { goal: 'Test' }, llmConfig);
      fail('Expected ApiException');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiException);
      expect((error as ApiException).getStatus()).toBe(
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
      expect((error as ApiException).getResponse()).toMatchObject({
        code: 'LLM_BAD_OUTPUT',
      });
    }
  });

  it('testConnection pings provider and returns ok, provider, model, latencyMs', async () => {
    llm.ping.mockResolvedValue({ model: 'claude-opus-5-5' });

    const res = await service.testConnection(llmConfig);

    expect(res.ok).toBe(true);
    expect(res.provider).toBe('anthropic');
    expect(res.model).toBe('claude-opus-5-5');
    expect(typeof res.latencyMs).toBe('number');
    expect(res.latencyMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(res)).not.toContain(secretKey);
  });

  it('acceptSuggestions creates habits from stored suggestions without LLM calls', async () => {
    prisma.aiRecommendation.findFirst.mockResolvedValue({
      acceptedAt: null,
      suggestions: [
        {
          title: 'Yürüyüş',
          description: '10 dk yürü',
          frequency: HabitFrequency.daily,
          reminderTime: '08:00',
          reason: 'Sağlık',
        },
      ],
    });
    prisma.aiRecommendation.updateMany.mockResolvedValue({ count: 1 });
    habits.createMany.mockResolvedValue([{ id: 'habit-1' }]);

    const created = await service.acceptSuggestions('user-1', 'rec-1', [0]);

    expect(created).toEqual([{ id: 'habit-1' }]);
    expect(llm.generateJson).not.toHaveBeenCalled();
    expect(llm.ping).not.toHaveBeenCalled();
    expect(prisma.aiRecommendation.updateMany).toHaveBeenCalledWith({
      where: { id: 'rec-1', userId: 'user-1', acceptedAt: null },
      data: { acceptedAt: expect.any(Date) as Date },
    });
    expect(habits.createMany).toHaveBeenCalledWith(
      'user-1',
      [
        {
          title: 'Yürüyüş',
          description: '10 dk yürü',
          frequency: HabitFrequency.daily,
          reminderTime: '08:00',
        },
      ],
      prisma,
    );
  });

  it('acceptSuggestions is idempotent when recommendation was already accepted', async () => {
    prisma.aiRecommendation.findFirst.mockResolvedValue({
      acceptedAt: new Date('2026-12-01T10:00:00.000Z'),
      suggestions: [
        {
          title: 'Yürüyüş',
          description: '10 dk yürü',
          frequency: HabitFrequency.daily,
          reason: 'Sağlık',
        },
      ],
    });

    const created = await service.acceptSuggestions('user-1', 'rec-1', [0]);

    expect(created).toEqual([]);
    expect(prisma.aiRecommendation.updateMany).not.toHaveBeenCalled();
    expect(habits.createMany).not.toHaveBeenCalled();
  });

  it('acceptSuggestions returns [] if concurrent request already claimed acceptedAt', async () => {
    prisma.aiRecommendation.findFirst.mockResolvedValue({
      acceptedAt: null,
      suggestions: [
        {
          title: 'Yürüyüş',
          description: '10 dk yürü',
          frequency: HabitFrequency.daily,
          reason: 'Sağlık',
        },
      ],
    });
    prisma.aiRecommendation.updateMany.mockResolvedValue({ count: 0 });

    const created = await service.acceptSuggestions('user-1', 'rec-1', [0]);

    expect(created).toEqual([]);
    expect(habits.createMany).not.toHaveBeenCalled();
  });
});
