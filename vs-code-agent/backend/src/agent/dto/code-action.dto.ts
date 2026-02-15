import {
  IsString,
  IsOptional,
  IsEnum,
  IsArray,
  ValidateNested,
  IsNumber,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum ActionType {
  CHAT = 'chat',
  EXPLAIN = 'explain',
  FIX = 'fix',
  REFACTOR = 'refactor',
  REVIEW = 'review',
  GENERATE = 'generate',
  COMPLETE = 'complete',
  TEST = 'test',
  DOCUMENT = 'document',
}

export class ConversationMessage {
  @IsString()
  role: 'user' | 'assistant';

  @IsString()
  content: string;
}

export class CodeActionDto {
  @IsEnum(ActionType)
  action: ActionType;

  @IsString()
  message: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  language?: string;

  @IsOptional()
  @IsString()
  filePath?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ConversationMessage)
  conversationHistory?: ConversationMessage[];

  @IsOptional()
  @IsString()
  workspacePath?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsNumber()
  temperature?: number;

  @IsOptional()
  @IsNumber()
  maxTokens?: number;
}
