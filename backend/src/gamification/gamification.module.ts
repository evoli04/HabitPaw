import { Module } from '@nestjs/common';
import { CoinsModule } from '../coins/coins.module';
import { GamificationController } from './gamification.controller';
import { GamificationService } from './gamification.service';

/**
 * Streak, perfect day and badges. Depends on coins only (one way); habits and
 * shop depend on this module, never the reverse.
 */
@Module({
  imports: [CoinsModule],
  controllers: [GamificationController],
  providers: [GamificationService],
  exports: [GamificationService],
})
export class GamificationModule {}
