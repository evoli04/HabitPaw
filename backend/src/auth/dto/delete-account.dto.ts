import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class DeleteAccountDto {
  @ApiProperty({ example: 'Secret123!' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password: string;
}
