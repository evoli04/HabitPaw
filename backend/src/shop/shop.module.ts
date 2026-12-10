import { Module } from '@nestjs/common';
import { CoinsModule } from '../coins/coins.module';
import { GamificationModule } from '../gamification/gamification.module';
import { ShopController } from './shop.controller';
import { ShopService } from './shop.service';

@Module({
  imports: [CoinsModule, GamificationModule],
  controllers: [ShopController],
  providers: [ShopService],
})
export class ShopModule {}
