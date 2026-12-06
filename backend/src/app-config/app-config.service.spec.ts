import { ConfigService } from '@nestjs/config';
import { AppConfigService } from './app-config.service';

function createMockConfig(values: Record<string, unknown>): ConfigService {
  return {
    get: jest.fn((key: string, defaultValue?: unknown) =>
      key in values ? values[key] : defaultValue,
    ),
  } as unknown as ConfigService;
}

describe('AppConfigService', () => {
  it('returns default values when optional env variables are omitted', () => {
    const service = new AppConfigService(createMockConfig({}));

    expect(service.getConfig()).toEqual({
      minSupportedVersion: '1.0.0',
      latestVersion: '1.0.0',
      updateUrl: 'https://semi-bicer.github.io/HabitPaw/#indir',
      maintenance: false,
      maintenanceMessage: null,
    });
  });

  it('reads configured env values and trims maintenanceMessage', () => {
    const service = new AppConfigService(
      createMockConfig({
        MIN_APP_VERSION: '1.2.0',
        LATEST_APP_VERSION: '1.5.3',
        APP_UPDATE_URL: 'https://semi-bicer.github.io/HabitPaw/download',
        MAINTENANCE_MODE: true,
        MAINTENANCE_MESSAGE: '  Planlı bakım çalışması sürüyor.  ',
      }),
    );

    expect(service.getConfig()).toEqual({
      minSupportedVersion: '1.2.0',
      latestVersion: '1.5.3',
      updateUrl: 'https://semi-bicer.github.io/HabitPaw/download',
      maintenance: true,
      maintenanceMessage: 'Planlı bakım çalışması sürüyor.',
    });
  });

  it('normalizes empty or whitespace-only maintenanceMessage to null', () => {
    const service = new AppConfigService(
      createMockConfig({
        MAINTENANCE_MODE: false,
        MAINTENANCE_MESSAGE: '   ',
      }),
    );

    expect(service.getConfig().maintenanceMessage).toBeNull();
  });
});
