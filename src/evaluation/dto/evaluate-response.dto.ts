import { IsString, IsOptional } from 'class-validator';

export class EvaluateResponseDto {
  @IsString()
  user_query: string;

  @IsString()
  assistant_response: string;

  @IsOptional()
  @IsString()
  context?: string;
}

export class BatchEvaluateDto {
  items: Array<{
    user_query: string;
    assistant_response: string;
    context?: string;
  }>;
}
