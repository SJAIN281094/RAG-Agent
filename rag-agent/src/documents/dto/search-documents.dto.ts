import { IsString, IsOptional, IsNumber, Min, Max } from 'class-validator';

export class SearchDocumentsDto {
  @IsString()
  query: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  topK?: number = 5;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  minScore?: number = 0.6;

  @IsOptional()
  @IsString()
  filter?: string;
}
