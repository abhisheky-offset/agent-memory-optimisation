import { IsString, IsOptional, IsEnum } from 'class-validator';

export class SendMessageDto {
  @IsString()
  from_agent: string;

  @IsString()
  to_agent: string;

  @IsEnum(['request', 'response', 'broadcast', 'event'])
  type: 'request' | 'response' | 'broadcast' | 'event';

  payload: any;

  @IsOptional()
  @IsString()
  channel?: string;

  @IsOptional()
  @IsString()
  correlation_id?: string;
}

export class BroadcastDto {
  @IsString()
  from_agent: string;

  @IsString()
  channel: string;

  payload: any;

  @IsOptional()
  @IsString()
  correlation_id?: string;
}

export class SharedContextDto {
  @IsString()
  key: string;

  value: any;
}
