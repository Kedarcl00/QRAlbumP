import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map } from 'rxjs';
import { environment } from '../../environments/environment';
import { ApiResponse } from '../models/album.model';
import {
  AiCategory,
  AiLanguage,
  AiTone,
  BulkAnalyzeResponse,
  CaptionGenerationResponse,
  LayoutSuggestionResponse,
  PhotoAiResult,
} from '../models/photo-ai.model';

@Injectable({ providedIn: 'root' })
export class AiService {
  private readonly base = `${environment.apiUrl}/ai`;

  constructor(private http: HttpClient) {}

  analyzePhoto(albumId: string, photoId: string) {
    return this.http
      .post<ApiResponse<PhotoAiResult>>(`${this.base}/analyze-photo`, { albumId, photoId })
      .pipe(map((res) => res.data));
  }

  analyzePhotos(albumId: string, photoIds: string[]) {
    return this.http
      .post<ApiResponse<BulkAnalyzeResponse>>(`${this.base}/analyze-photos`, {
        albumId,
        photoIds,
      })
      .pipe(map((res) => res.data));
  }

  generateCaption(
    albumId: string,
    photoId: string,
    toneOrRegenerate: AiTone | boolean = 'emotional',
    language: AiLanguage = 'English',
    count = 3
  ) {
    const tone: AiTone = typeof toneOrRegenerate === 'string' ? toneOrRegenerate : 'emotional';
    const regenerate = typeof toneOrRegenerate === 'boolean' ? toneOrRegenerate : false;
    return this.http
      .post<ApiResponse<CaptionGenerationResponse>>(`${this.base}/generate-caption`, {
        albumId,
        photoId,
        tone,
        language,
        count,
        regenerate,
      })
      .pipe(map((res) => res.data));
  }

  suggestLayout(albumId: string, photoIds: string[]) {
    return this.http
      .post<ApiResponse<LayoutSuggestionResponse>>(`${this.base}/suggest-layout`, {
        albumId,
        photoIds,
      })
      .pipe(map((res) => res.data));
  }

  approveResult(payload: {
    albumId: string;
    photoId: string;
    category: AiCategory;
    caption: string;
    description: string;
    tags: string[];
    applyToPhoto?: boolean;
  }) {
    return this.http
      .post<ApiResponse<{ result: PhotoAiResult; appliedToPhoto: boolean }>>(
        `${this.base}/approve-result`,
        payload
      )
      .pipe(map((res) => res.data));
  }

  getAlbumResults(albumId: string) {
    return this.http
      .get<ApiResponse<PhotoAiResult[]>>(`${this.base}/albums/${albumId}/results`)
      .pipe(map((res) => (Array.isArray(res?.data) ? res.data : [])));
  }

  deleteResult(resultId: string) {
    return this.http.delete<ApiResponse<void>>(`${this.base}/results/${resultId}`);
  }
}
