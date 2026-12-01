import { ApiProperty } from '@nestjs/swagger';

export class AuthUserDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ nullable: true })
  name: string | null;

  @ApiProperty()
  createdAt: Date;
}

export class AuthResponseDto {
  @ApiProperty({ description: 'HS256 JWT access token' })
  accessToken: string;

  @ApiProperty({ description: 'Opaque refresh token (returned once)' })
  refreshToken: string;

  @ApiProperty({
    description: 'Seconds until accessToken expires',
    example: 900,
  })
  expiresIn: number;

  @ApiProperty({ type: AuthUserDto })
  user: AuthUserDto;
}

export class RefreshResponseDto {
  @ApiProperty({ description: 'New HS256 JWT access token' })
  accessToken: string;

  @ApiProperty({ description: 'Rotated opaque refresh token (returned once)' })
  refreshToken: string;

  @ApiProperty({
    description: 'Seconds until accessToken expires',
    example: 900,
  })
  expiresIn: number;
}

export class MeResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ nullable: true })
  name: string | null;

  @ApiProperty()
  coinBalance: number;

  @ApiProperty()
  createdAt: Date;
}
