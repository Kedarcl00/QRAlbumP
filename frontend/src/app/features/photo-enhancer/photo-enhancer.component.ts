import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Album, AlbumImage, PhotoEnhancementSettings } from '../../models/album.model';
import { AlbumService } from '../../services/album.service';

export function createDefaultEnhancementSettings(): PhotoEnhancementSettings {
  return {
    brightness: 1.0,
    contrast: 1.0,
    saturation: 1.0,
    sharpness: 1.0,
    warmth: 0.0,
    colorCorrection: false,
  };
}

@Component({
  selector: 'app-photo-enhancer',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './photo-enhancer.component.html',
  styleUrl: './photo-enhancer.component.css',
})
export class PhotoEnhancerComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) albumId!: string;
  @Input({ required: true }) photo!: AlbumImage;
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<Album>();

  settings: PhotoEnhancementSettings = createDefaultEnhancementSettings();

  previewUrl = signal<string>('');
  previewId = signal<string | null>(null);
  processing = signal(false);
  saving = signal(false);
  error = signal('');
  success = signal('');

  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private previewSequence = 0;

  constructor(private albumService: AlbumService) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['photo'] && this.photo) {
      this.resetStateForPhoto();
    }
  }

  ngOnDestroy(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.discardActivePreviewSilently();
  }

  private resetStateForPhoto(): void {
    this.discardActivePreviewSilently();
    this.settings = createDefaultEnhancementSettings();
    this.previewUrl.set(this.photo.url);
    this.previewId.set(null);
    this.error.set('');
    this.success.set('');
    this.processing.set(false);
    this.saving.set(false);
  }

  hasChanges(): boolean {
    const def = createDefaultEnhancementSettings();
    return (
      this.settings.brightness !== def.brightness ||
      this.settings.contrast !== def.contrast ||
      this.settings.saturation !== def.saturation ||
      this.settings.sharpness !== def.sharpness ||
      this.settings.warmth !== def.warmth ||
      this.settings.colorCorrection !== def.colorCorrection
    );
  }

  onAdjustmentChange(): void {
    this.error.set('');
    this.success.set('');
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.generatePreview();
    }, 280);
  }

  async generatePreview(): Promise<void> {
    if (!this.albumId || !this.photo?._id) return;

    const seq = ++this.previewSequence;
    const previousPreviewId = this.previewId();

    this.processing.set(true);
    this.error.set('');

    try {
      const result = await firstValueFrom(
        this.albumService.previewPhotoEnhancement(this.albumId, this.photo._id, {
          ...this.settings,
        })
      );

      if (seq !== this.previewSequence) {
        // Stale response: discard it on backend
        this.albumService
          .discardPhotoEnhancement(this.albumId, this.photo._id, result.previewId)
          .subscribe({ error: () => {} });
        return;
      }

      if (previousPreviewId && previousPreviewId !== result.previewId) {
        this.albumService
          .discardPhotoEnhancement(this.albumId, this.photo._id, previousPreviewId)
          .subscribe({ error: () => {} });
      }

      this.previewId.set(result.previewId);
      this.previewUrl.set(result.previewUrl);
      this.processing.set(false);
    } catch (err: any) {
      if (seq !== this.previewSequence) return;
      this.processing.set(false);
      this.error.set(err?.error?.message || 'Failed to process photo enhancement preview.');
    }
  }

  resetControls(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.previewSequence++;
    this.discardActivePreviewSilently();
    this.settings = createDefaultEnhancementSettings();
    this.previewUrl.set(this.photo.url);
    this.previewId.set(null);
    this.error.set('');
    this.success.set('');
    this.processing.set(false);
  }

  async applyAndSave(): Promise<void> {
    if (this.saving() || this.processing()) return;

    this.saving.set(true);
    this.error.set('');
    this.success.set('');

    try {
      const result = await firstValueFrom(
        this.albumService.savePhotoEnhancement(
          this.albumId,
          this.photo._id,
          { ...this.settings },
          this.previewId()
        )
      );

      this.previewId.set(null);
      this.saving.set(false);
      this.success.set('Enhanced photo saved! Original photo was preserved.');
      this.saved.emit(result.album);
    } catch (err: any) {
      this.saving.set(false);
      this.error.set(err?.error?.message || 'Failed to save enhanced photo.');
    }
  }

  cancel(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.discardActivePreviewSilently();
    this.closed.emit();
  }

  private discardActivePreviewSilently(): void {
    const activeId = this.previewId();
    if (activeId && this.albumId && this.photo?._id) {
      this.previewId.set(null);
      this.albumService
        .discardPhotoEnhancement(this.albumId, this.photo._id, activeId)
        .subscribe({ error: () => {} });
    }
  }
}
