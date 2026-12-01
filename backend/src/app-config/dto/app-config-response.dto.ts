import { ApiProperty } from '@nestjs/swagger';

export class AppConfigResponseDto {
  @ApiProperty({ example: '1.0.0' })
  minSupportedVersion: string;

  @ApiProperty({ example: '1.0.0' })
  latestVersion: string;

  @ApiProperty({ example: 'https://habitpaw.app/#indir' })
  updateUrl: string;

  @ApiProperty({ example: false })
  maintenance: boolean;

  @ApiProperty({ type: String, nullable: true, example: null })
  maintenanceMessage: string | null;
}
