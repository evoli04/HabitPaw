import { Module } from '@nestjs/common';
import { CoinsModule } from '../coins/coins.module';
import { GamificationModule } from '../gamification/gamification.module';
import { HabitsController } from './habits.controller';
import { HabitsService } from './habits.service';

@Module({
  imports: [CoinsModule, GamificationModule],
  controllers: [HabitsController],
  providers: [HabitsService],
  exports: [HabitsService],
})
export class HabitsModule {}
