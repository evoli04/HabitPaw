import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfigResponseDto } from './dto/app-config-response.dto';

export const DEFAULT_MIN_APP_VERSION = '1.0.0';
export const DEFAULT_LATEST_APP_VERSION = '1.0.0';
export const DEFAULT_APP_UPDATE_URL =
  'https://semi-bicer.github.io/HabitPaw/#indir';

@Injectable()
export class AppConfigService {
  constructor(private readonly configService: ConfigService) {}

  getConfig(): AppConfigResponseDto {
    const rawMessage = this.configService.get<string>('MAINTENANCE_MESSAGE');
    const trimmedMessage =
      typeof rawMessage === 'string' ? rawMessage.trim() : '';

    return {
      minSupportedVersion: this.configService.get<string>(
        'MIN_APP_VERSION',
        DEFAULT_MIN_APP_VERSION,
      ),
      latestVersion: this.configService.get<string>(
        'LATEST_APP_VERSION',
        DEFAULT_LATEST_APP_VERSION,
      ),
      updateUrl: this.configService.get<string>(
        'APP_UPDATE_URL',
        DEFAULT_APP_UPDATE_URL,
      ),
      maintenance: this.configService.get<boolean>('MAINTENANCE_MODE', false),
      maintenanceMessage: trimmedMessage.length > 0 ? trimmedMessage : null,
    };
  }
}
