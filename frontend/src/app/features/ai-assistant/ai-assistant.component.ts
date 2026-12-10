import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  computed,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Album, AlbumImage } from '../../models/album.model';
import {
  AI_CATEGORIES,
  AI_LANGUAGES,
  AI_TONES,
  AiCategory,
  AiLanguage,
  AiTone,
  LayoutSuggestionResponse,
  PhotoAiResult,
} from '../../models/photo-ai.model';
import { AiService } from '../../services/ai.service';
import { AlbumService } from '../../services/album.service';

@Component({
  selector: 'app-ai-assistant',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './ai-assistant.component.html',
  styleUrl: './ai-assistant.component.css',
})
export class AiAssistantComponent implements OnChanges {
  @Input({ required: true }) album!: Album;
  @Output() photoUpdated = new EventEmitter<void>();

  readonly categories = AI_CATEGORIES;
  readonly tones = AI_TONES;
  readonly languages = AI_LANGUAGES;

  activeTab = signal<'analyzer' | 'captions' | 'layout'>('analyzer');

  resultsMap = signal<Map<string, PhotoAiResult>>(new Map());
  selectedPhotoId = signal<string>('');
  multiSelectedIds = signal<Set<string>>(new Set());

  loadingResults = signal(false);
  analyzing = signal(false);
  bulkAnalyzing = signal(false);
  generatingCaptions = signal(false);
  suggestingLayout = signal(false);
  applyingLayout = signal(false);
  saving = signal(false);

  error = signal('');
  retryableError = signal(false);
  toast = signal('');

  // Editable Photo Analyzer draft fields
  editCategory: AiCategory = 'Other';
  editCaption = '';
  editDescription = '';
  editTagsText = '';
  applyToPhoto = true;

  // Caption Generator state
  selectedTone: AiTone = 'emotional';
  selectedLanguage: AiLanguage = 'English';
  captionSuggestions = signal<string[]>([]);
  editableGeneratedCaption = '';

  // Smart Layout state
  layoutSuggestion = signal<LayoutSuggestionResponse | null>(null);

  readonly imageItems = computed(() =>
    (this.album?.images || []).filter((m) => !m.mediaType || m.mediaType === 'image')
  );

  readonly analyzedCount = computed(() => this.resultsMap().size);

  readonly pendingCount = computed(() => {
    let count = 0;
    this.resultsMap().forEach((r) => {
      if (!r.approved) count += 1;
    });
    return count;
  });

  readonly multiSelectedCount = computed(() => this.multiSelectedIds().size);

  readonly selectedPhoto = computed<AlbumImage | null>(() => {
    const id = this.selectedPhotoId();
    return this.imageItems().find((m) => m._id === id) || null;
  });

  readonly selectedResult = computed<PhotoAiResult | null>(() => {
    const id = this.selectedPhotoId();
    return id ? this.resultsMap().get(id) || null : null;
  });

  constructor(private aiService: AiService, private albumService: AlbumService) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['album'] && this.album) {
      const albumId = this.album._id || this.album.id || '';
      if (albumId) {
        this.loadSavedResults(albumId);
      }
      if (!this.selectedPhotoId() && this.imageItems().length > 0) {
        this.selectPhoto(this.imageItems()[0]._id);
      }
    }
  }

  selectPhoto(photoId: string) {
    this.selectedPhotoId.set(photoId);
    this.error.set('');
    this.retryableError.set(false);
    this.captionSuggestions.set([]);
    const existing = this.resultsMap().get(photoId) || null;
    this.syncDraftFromResult(existing);
    const photo = this.imageItems().find((p) => p._id === photoId);
    this.editableGeneratedCaption = existing?.caption || photo?.caption || '';
  }

  isMultiSelected(photoId: string): boolean {
    return this.multiSelectedIds().has(photoId);
  }

  toggleMultiSelect(photoId: string, event: Event) {
    event.stopPropagation();
    const next = new Set(this.multiSelectedIds());
    if (next.has(photoId)) {
      next.delete(photoId);
    } else if (next.size < 10) {
      next.add(photoId);
    } else {
      this.error.set('You can select up to 10 photographs at a time.');
      return;
    }
    this.error.set('');
    this.multiSelectedIds.set(next);
  }

  selectFirstBatch() {
    const ids = this.imageItems()
      .slice(0, 10)
      .map((m) => m._id);
    this.multiSelectedIds.set(new Set(ids));
  }

  clearMultiSelect() {
    this.multiSelectedIds.set(new Set());
  }

  getResultForPhoto(photoId: string): PhotoAiResult | undefined {
    return this.resultsMap().get(photoId);
  }

  loadSavedResults(albumId: string) {
    this.loadingResults.set(true);
    this.aiService.getAlbumResults(albumId).subscribe({
      next: (list) => {
        const nextMap = new Map<string, PhotoAiResult>();
        list.forEach((item) => nextMap.set(item.photoId, item));
        this.resultsMap.set(nextMap);
        this.loadingResults.set(false);
        const activeId = this.selectedPhotoId();
        if (activeId) {
          this.syncDraftFromResult(nextMap.get(activeId) || null);
        }
      },
      error: () => {
        this.loadingResults.set(false);
      },
    });
  }

  analyzeSelectedPhoto() {
    const albumId = this.album._id || this.album.id || '';
    const photoId = this.selectedPhotoId();
    if (!albumId || !photoId) return;

    this.analyzing.set(true);
    this.error.set('');
    this.retryableError.set(false);

    this.aiService.analyzePhoto(albumId, photoId).subscribe({
      next: (result) => {
        this.analyzing.set(false);
        const nextMap = new Map(this.resultsMap());
        nextMap.set(photoId, result);
        this.resultsMap.set(nextMap);
        this.syncDraftFromResult(result);
        this.showToast('AI analysis complete. Review and edit before approving.');
      },
      error: (err) => {
        this.analyzing.set(false);
        this.handleAiError(err, 'Could not analyze photograph.');
      },
    });
  }

  analyzeBulkSelected() {
    const albumId = this.album._id || this.album.id || '';
    const photoIds = Array.from(this.multiSelectedIds());
    if (!albumId || photoIds.length === 0) return;

    this.bulkAnalyzing.set(true);
    this.error.set('');
    this.retryableError.set(false);

    this.aiService.analyzePhotos(albumId, photoIds).subscribe({
      next: (res) => {
        this.bulkAnalyzing.set(false);
        const nextMap = new Map(this.resultsMap());
        res.results.forEach((item) => nextMap.set(item.photoId, item));
        this.resultsMap.set(nextMap);

        const activeId = this.selectedPhotoId();
        if (activeId && nextMap.has(activeId)) {
          this.syncDraftFromResult(nextMap.get(activeId) || null);
        }

        if (res.summary.failed > 0) {
          this.error.set(
            `Analyzed ${res.summary.succeeded} photo(s), ${res.summary.failed} failed: ${res.errors[0]?.message || ''}`
          );
          this.retryableError.set(res.errors.some((e) => e.retryable));
        } else {
          this.showToast(`Analyzed ${res.summary.succeeded} photograph(s). Review and approve!`);
        }
      },
      error: (err) => {
        this.bulkAnalyzing.set(false);
        this.handleAiError(err, 'Bulk analysis failed.');
      },
    });
  }

  generateCaptions() {
    const albumId = this.album._id || this.album.id || '';
    const photoId = this.selectedPhotoId();
    if (!albumId || !photoId) return;

    this.generatingCaptions.set(true);
    this.error.set('');
    this.retryableError.set(false);

    this.aiService
      .generateCaption(albumId, photoId, this.selectedTone, this.selectedLanguage, 3)
      .subscribe({
        next: (res) => {
          this.generatingCaptions.set(false);
          this.captionSuggestions.set(res.captions || []);
          if (res.captions?.length > 0) {
            this.editableGeneratedCaption = res.captions[0];
          }
          this.showToast(`Generated ${res.captions.length} ${res.tone} caption(s) in ${res.language}.`);
        },
        error: (err) => {
          this.generatingCaptions.set(false);
          this.handleAiError(err, 'Could not generate captions.');
        },
      });
  }

  pickCaptionSuggestion(caption: string) {
    this.editableGeneratedCaption = caption;
  }

  approveGeneratedCaption() {
    const albumId = this.album._id || this.album.id || '';
    const photoId = this.selectedPhotoId();
    const caption = this.editableGeneratedCaption.trim();
    if (!albumId || !photoId || !caption) {
      this.error.set('Please enter or select a caption before saving.');
      return;
    }

    const existing = this.selectedResult();
    this.saving.set(true);
    this.error.set('');

    this.aiService
      .approveResult({
        albumId,
        photoId,
        category: existing?.category || 'Other',
        caption,
        description: existing?.description || '',
        tags: existing?.tags || [],
        applyToPhoto: true,
      })
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          const nextMap = new Map(this.resultsMap());
          nextMap.set(photoId, res.result);
          this.resultsMap.set(nextMap);
          this.syncDraftFromResult(res.result);
          this.showToast('Caption approved and applied to photograph!');
          this.photoUpdated.emit();
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.message || 'Could not save approved caption.');
        },
      });
  }

  requestLayoutSuggestion() {
    const albumId = this.album._id || this.album.id || '';
    let photoIds = Array.from(this.multiSelectedIds());
    if (photoIds.length === 0 && this.selectedPhotoId()) {
      photoIds = [this.selectedPhotoId()];
    }
    if (!albumId || photoIds.length === 0) return;

    if (photoIds.length > 6) {
      photoIds = photoIds.slice(0, 6);
    }

    this.suggestingLayout.set(true);
    this.error.set('');
    this.retryableError.set(false);

    this.aiService.suggestLayout(albumId, photoIds).subscribe({
      next: (suggestion) => {
        this.suggestingLayout.set(false);
        this.layoutSuggestion.set(suggestion);
        this.showToast('Smart layout suggestion ready.');
      },
      error: (err) => {
        this.suggestingLayout.set(false);
        this.handleAiError(err, 'Could not generate layout suggestion.');
      },
    });
  }

  applySuggestedLayout() {
    const suggestion = this.layoutSuggestion();
    const albumId = this.album._id || this.album.id || '';
    if (!suggestion || !albumId) return;

    if (
      !confirm(
        `Apply "${suggestion.layout}" style (theme: ${suggestion.suggestedTheme}, captions: ${suggestion.captionPosition}) to "${this.album.albumName}"?`
      )
    ) {
      return;
    }

    this.applyingLayout.set(true);
    this.error.set('');

    this.albumService
      .updateAlbum(albumId, {
        theme: suggestion.suggestedTheme,
        captionsEnabled: suggestion.captionPosition !== 'hidden',
      })
      .subscribe({
        next: () => {
          this.applyingLayout.set(false);
          this.showToast('Approved layout theme & caption settings applied to album!');
          this.photoUpdated.emit();
        },
        error: (err) => {
          this.applyingLayout.set(false);
          this.error.set(err?.error?.message || 'Could not apply layout settings.');
        },
      });
  }

  approveAndSave() {
    const albumId = this.album._id || this.album.id || '';
    const photoId = this.selectedPhotoId();
    if (!albumId || !photoId) return;

    const tags = this.editTagsText
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    this.saving.set(true);
    this.error.set('');

    this.aiService
      .approveResult({
        albumId,
        photoId,
        category: this.editCategory,
        caption: this.editCaption.trim(),
        description: this.editDescription.trim(),
        tags,
        applyToPhoto: this.applyToPhoto,
      })
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          const nextMap = new Map(this.resultsMap());
          nextMap.set(photoId, res.result);
          this.resultsMap.set(nextMap);
          this.syncDraftFromResult(res.result);
          this.showToast(
            res.appliedToPhoto
              ? 'Approved, saved, and applied to album photo!'
              : 'AI suggestion approved and saved!'
          );
          if (res.appliedToPhoto) {
            this.photoUpdated.emit();
          }
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.message || 'Could not save approved AI result.');
        },
      });
  }

  deleteSavedResult() {
    const result = this.selectedResult();
    if (!result?._id) return;
    if (!confirm('Delete this saved AI analysis?')) return;

    this.aiService.deleteResult(result._id).subscribe({
      next: () => {
        const nextMap = new Map(this.resultsMap());
        nextMap.delete(result.photoId);
        this.resultsMap.set(nextMap);
        this.syncDraftFromResult(null);
        this.showToast('AI analysis removed.');
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Could not delete AI result.');
      },
    });
  }

  retryLastAction() {
    const tab = this.activeTab();
    if (tab === 'captions') {
      this.generateCaptions();
    } else if (tab === 'layout') {
      this.requestLayoutSuggestion();
    } else if (this.multiSelectedCount() > 1) {
      this.analyzeBulkSelected();
    } else {
      this.analyzeSelectedPhoto();
    }
  }

  private handleAiError(err: unknown, fallback: string) {
    const e = err as { status?: number; error?: { retryable?: boolean; message?: string } };
    const status = e?.status;
    const isRetryable = Boolean(e?.error?.retryable) || status === 503 || status === 429;
    this.retryableError.set(isRetryable);
    this.error.set(
      e?.error?.message ||
        (status === 503
          ? 'AI model is temporarily unavailable (503). Please try again.'
          : fallback)
    );
  }

  private syncDraftFromResult(result: PhotoAiResult | null) {
    if (!result) {
      this.editCategory = 'Other';
      this.editCaption = '';
      this.editDescription = '';
      this.editTagsText = '';
      return;
    }

    this.editCategory = result.category || 'Other';
    this.editCaption = result.caption || '';
    this.editDescription = result.description || '';
    this.editTagsText = Array.isArray(result.tags) ? result.tags.join(', ') : '';
  }

  private showToast(msg: string) {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(''), 3200);
  }
}
