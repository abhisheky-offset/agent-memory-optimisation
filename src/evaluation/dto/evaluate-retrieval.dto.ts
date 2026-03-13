import { IsString, IsArray, IsOptional, IsNumber, Min, Max } from 'class-validator';

export class EvaluateRetrievalDto {
  @IsString()
  query: string;

  @IsArray()
  @IsString({ each: true })
  retrieved_chunks: string[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  relevance_threshold?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  total_relevant_estimate?: number;
}
