import { AlbumTheme } from './album.model';

export const AI_CATEGORIES = [
  'Birthday',
  'Wedding',
  'Family',
  'Friends',
  'Travel',
  'Nature',
  'Celebration',
  'Events',
  'Festivals',
  'Other',
] as const;

export type AiCategory = (typeof AI_CATEGORIES)[number];

export const AI_TONES = ['emotional', 'funny', 'professional', 'simple', 'creative'] as const;
export type AiTone = (typeof AI_TONES)[number];

export const AI_LANGUAGES = ['English', 'Hindi', 'Marathi'] as const;
export type AiLanguage = (typeof AI_LANGUAGES)[number];

export type AiLayoutType = 'full-page' | 'two-photo' | 'three-photo' | 'collage';
export type AiCaptionPosition = 'bottom' | 'top' | 'overlay' | 'hidden';

export interface PhotoAiResult {
  _id: string;
  ownerId: string;
  albumId: string;
  photoId: string;
  category: AiCategory;
  caption: string;
  description: string;
  tags: string[];
  suggestedLayout?: AiLayoutType | '';
  background?: string;
  captionPosition?: AiCaptionPosition | '';
  provider: string;
  model: string;
  aiProcessed: boolean;
  approved: boolean;
  processingStatus: 'pending' | 'completed' | 'failed';
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    durationMs: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface BulkAnalyzeResponse {
  results: PhotoAiResult[];
  errors: { photoId: string; message: string; retryable: boolean; statusCode: number }[];
  summary: { requested: number; succeeded: number; failed: number };
}

export interface CaptionGenerationResponse {
  albumId: string;
  photoId: string;
  captions: string[];
  caption: string;
  aiCaption: string;
  tone: AiTone;
  language: AiLanguage;
  provider: string;
  model: string;
}

export interface LayoutSuggestionResponse {
  albumId: string;
  photoIds: string[];
  layout: AiLayoutType;
  background: string;
  suggestedTheme: AlbumTheme;
  captionPosition: AiCaptionPosition;
  reason: string;
  photoCount: number;
  orientations: string[];
  provider: string;
  model: string;
}
