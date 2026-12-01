import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator';
import { AppConfigService } from './app-config.service';
import { AppConfigResponseDto } from './dto/app-config-response.dto';

@ApiTags('app-config')
@SkipThrottle()
@Controller('app-config')
export class AppConfigController {
  constructor(private readonly appConfigService: AppConfigService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({
    summary: 'Public app version and maintenance configuration',
  })
  @ApiOkResponse({ type: AppConfigResponseDto })
  getAppConfig(): AppConfigResponseDto {
    return this.appConfigService.getConfig();
  }
}
