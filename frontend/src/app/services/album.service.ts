import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  Album,
  AlbumStatus,
  AlbumTheme,
  ApiResponse,
  CaptionStyle,
  CoverConfig,
  PhotoEnhancementPreview,
  PhotoEnhancementSaveResult,
  PhotoEnhancementSettings,
} from '../models/album.model';

@Injectable({ providedIn: 'root' })
export class AlbumService {
  private readonly base = `${environment.apiUrl}/albums`;

  constructor(private http: HttpClient) {}

  getMyAlbums() {
    return this.http.get<ApiResponse<Album[]>>(this.base).pipe(
      map((res) => (Array.isArray(res?.data) ? res.data : []))
    );
  }

  getAlbumById(id: string) {
    return this.http.get<ApiResponse<Album>>(`${this.base}/${id}`).pipe(map((res) => res.data));
  }

  getPublicAlbum(slug: string, preview = false) {
    const query = preview ? '?preview=true' : '';
    return this.http
      .get<ApiResponse<Album>>(`${this.base}/public/${slug}${query}`)
      .pipe(map((res) => res.data));
  }

  unlockPublicAlbum(slug: string, password: string) {
    return this.http
      .post<ApiResponse<Album>>(`${this.base}/public/${slug}/unlock`, { password })
      .pipe(map((res) => res.data));
  }

  createAlbum(payload: {
    albumName: string;
    subtitle?: string;
    eventDate?: string;
    description?: string;
    theme?: AlbumTheme;
    status?: AlbumStatus;
    isPublic?: boolean;
    isPasswordProtected?: boolean;
    password?: string;
  }) {
    return this.http.post<ApiResponse<Album>>(this.base, payload).pipe(map((res) => res.data));
  }

  updateAlbum(
    id: string,
    payload: Partial<
      Pick<
        Album,
        | 'albumName'
        | 'subtitle'
        | 'eventDate'
        | 'description'
        | 'theme'
        | 'coverImage'
        | 'coverConfig'
        | 'status'
        | 'isPublic'
        | 'captionsEnabled'
        | 'isPasswordProtected'
      >
    > & { password?: string }
  ) {
    return this.http
      .patch<ApiResponse<Album>>(`${this.base}/${id}`, payload)
      .pipe(map((res) => res.data));
  }

  deleteAlbum(id: string) {
    return this.http.delete<ApiResponse<void>>(`${this.base}/${id}`);
  }

  uploadImages(albumId: string, files: File[]) {
    const formData = new FormData();
    files.forEach((file) => formData.append('images', file));
    return this.http
      .post<ApiResponse<Album>>(`${this.base}/${albumId}/images`, formData)
      .pipe(map((res) => res.data));
  }

  replaceMedia(albumId: string, imageId: string, file: File) {
    const formData = new FormData();
    formData.append('file', file);
    return this.http
      .put<ApiResponse<Album>>(`${this.base}/${albumId}/images/${imageId}/replace`, formData)
      .pipe(map((res) => res.data));
  }

  uploadCover(albumId: string, file: File) {
    const formData = new FormData();
    formData.append('cover', file);
    return this.http
      .post<ApiResponse<Album>>(`${this.base}/${albumId}/cover`, formData)
      .pipe(map((res) => res.data));
  }

  removeCover(albumId: string) {
    return this.http
      .delete<ApiResponse<Album>>(`${this.base}/${albumId}/cover`)
      .pipe(map((res) => res.data));
  }

  reorderImages(albumId: string, orderedIds: string[]) {
    return this.http
      .put<ApiResponse<Album>>(`${this.base}/${albumId}/reorder`, { orderedIds })
      .pipe(map((res) => res.data));
  }

  sortImages(albumId: string, sortBy: 'newest' | 'oldest') {
    return this.http
      .put<ApiResponse<Album>>(`${this.base}/${albumId}/sort`, { sortBy })
      .pipe(map((res) => res.data));
  }

  updateImageCaption(
    albumId: string,
    imageId: string,
    caption: string,
    description = '',
    captionStyle?: CaptionStyle,
    aiCaption?: string
  ) {
    return this.http
      .patch<ApiResponse<Album>>(`${this.base}/${albumId}/images/${imageId}`, {
        caption,
        description,
        ...(captionStyle ? { captionStyle } : {}),
        ...(aiCaption !== undefined ? { aiCaption } : {}),
      })
      .pipe(map((res) => res.data));
  }

  deleteImage(albumId: string, imageId: string) {
    return this.http
      .delete<ApiResponse<Album>>(`${this.base}/${albumId}/images/${imageId}`)
      .pipe(map((res) => res.data));
  }

  regenerateQr(albumId: string) {
    return this.http.post<ApiResponse<Album>>(`${this.base}/${albumId}/qr`, {}).pipe(map((res) => res.data));
  }

  previewPhotoEnhancement(albumId: string, imageId: string, adjustments: PhotoEnhancementSettings) {
    return this.http
      .post<ApiResponse<PhotoEnhancementPreview>>(
        `${this.base}/${albumId}/images/${imageId}/enhance/preview`,
        { adjustments }
      )
      .pipe(map((res) => res.data));
  }

  savePhotoEnhancement(
    albumId: string,
    imageId: string,
    adjustments: PhotoEnhancementSettings,
    previewId?: string | null
  ) {
    return this.http
      .post<ApiResponse<PhotoEnhancementSaveResult>>(
        `${this.base}/${albumId}/images/${imageId}/enhance/save`,
        { adjustments, ...(previewId ? { previewId } : {}) }
      )
      .pipe(map((res) => res.data));
  }

  discardPhotoEnhancement(albumId: string, imageId: string, previewId: string) {
    return this.http.delete<ApiResponse<{ discarded: boolean }>>(
      `${this.base}/${albumId}/images/${imageId}/enhance/preview/${previewId}`
    );
  }
}
