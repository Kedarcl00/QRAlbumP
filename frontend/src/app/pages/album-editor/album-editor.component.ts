import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AlbumService } from '../../services/album.service';
import { Album, AlbumImage, AlbumStatus, AlbumTheme, CoverConfig } from '../../models/album.model';
import { compressImageFile } from '../../utils/image-compression.util';
import { AiAssistantComponent } from '../../features/ai-assistant/ai-assistant.component';
import { PhotoEnhancerComponent } from '../../features/photo-enhancer/photo-enhancer.component';
import { CaptionEditorComponent } from '../../features/caption-editor/caption-editor.component';

@Component({
  selector: 'app-album-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, AiAssistantComponent, PhotoEnhancerComponent, CaptionEditorComponent],
  templateUrl: './album-editor.component.html',
  styleUrl: './album-editor.component.css',
})
export class AlbumEditorComponent implements OnInit, OnDestroy {
  album = signal<Album | null>(null);
  loading = signal(true);
  uploading = signal(false);
  uploadProgress = signal('');
  compressionSummary = signal('');
  isDragging = signal(false);
  error = signal('');
  toast = signal('');
  saveState = signal<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Preview modal for individual media item before publishing
  previewItem = signal<AlbumImage | null>(null);
  enhancingItem = signal<AlbumImage | null>(null);
  captionEditingItem = signal<AlbumImage | null>(null);
  showAiAssistant = signal(false);

  // Drag-and-drop manual ordering state
  dragIndex = signal<number | null>(null);

  // Editable metadata & privacy fields
  albumName = '';
  subtitle = '';
  eventDate = '';
  description = '';
  theme: AlbumTheme = 'classic-ivory';
  status: AlbumStatus = 'draft';
  isPublic = true;
  isPasswordProtected = false;
  albumPassword = '';

  // Dedicated Cover Page customization
  uploadingCover = signal(false);
  coverConfig: CoverConfig = {
    layout: 'classic-framed',
    tag: 'Digital Keepsake',
    title: '',
    subtitle: '',
    bgColor: '',
    textColor: '',
  };

  // Upload options
  compressBeforeUpload = true;

  private albumId = '';
  private metaAutoSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private itemAutoSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();

  get currentAlbumId(): string {
    return this.albumId;
  }

  onPhotoEnhanced(updatedAlbum: Album): void {
    this.album.set(updatedAlbum);
    this.enhancingItem.set(null);
    this.showToast('Enhanced photo added to album.');
  }

  onCaptionSaved(updatedAlbum: Album): void {
    this.album.set(updatedAlbum);
    this.captionEditingItem.set(null);
    this.showToast('Caption and typography saved.');
  }

  toggleAlbumCaptions(): void {
    const current = this.album();
    if (!current) return;
    const nextEnabled = current.captionsEnabled === false;
    this.albumService.updateAlbum(this.albumId, { captionsEnabled: nextEnabled }).subscribe({
      next: (updated) => {
        this.album.set(updated);
        this.showToast(nextEnabled ? 'Album captions enabled.' : 'Album captions hidden.');
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Failed to update caption visibility.');
      },
    });
  }

  constructor(private route: ActivatedRoute, private albumService: AlbumService) {}

  ngOnInit(): void {
    this.albumId = this.route.snapshot.paramMap.get('id') || '';
    if (this.albumId) {
      this.loadAlbum();
    }
  }

  ngOnDestroy(): void {
    if (this.metaAutoSaveTimer) clearTimeout(this.metaAutoSaveTimer);
    this.itemAutoSaveTimers.forEach((t) => clearTimeout(t));
  }

  loadAlbum() {
    this.loading.set(true);
    this.error.set('');
    this.albumService.getAlbumById(this.albumId).subscribe({
      next: (data) => {
        this.syncAlbumState(data);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message || 'Failed to load album.');
      },
    });
  }

  scheduleMetaAutoSave() {
    if (!this.albumName.trim()) return;
    this.saveState.set('saving');
    if (this.metaAutoSaveTimer) clearTimeout(this.metaAutoSaveTimer);
    this.metaAutoSaveTimer = setTimeout(() => {
      this.persistMetadata(false);
    }, 700);
  }

  saveMetadataNow() {
    if (this.metaAutoSaveTimer) clearTimeout(this.metaAutoSaveTimer);
    this.persistMetadata(true);
  }

  setStatus(newStatus: AlbumStatus) {
    this.status = newStatus;
    this.persistMetadata(true, newStatus === 'published' ? 'Album published!' : 'Saved as draft.');
  }

  togglePublicAccess() {
    this.persistMetadata(
      true,
      this.isPublic ? 'Public access enabled.' : 'Public access disabled.'
    );
  }

  savePasswordSettings() {
    if (this.isPasswordProtected && !this.albumPassword.trim() && !this.album()?.isPasswordProtected) {
      this.error.set('Please enter a password to enable password protection.');
      return;
    }
    this.persistMetadata(
      true,
      this.isPasswordProtected ? 'Password protection updated.' : 'Password protection disabled.'
    );
  }

  private persistMetadata(showFeedback: boolean, customMessage?: string) {
    if (!this.albumName.trim()) {
      this.error.set('Album name cannot be empty.');
      this.saveState.set('error');
      return;
    }

    this.saveState.set('saving');
    this.error.set('');
    this.albumService
      .updateAlbum(this.albumId, {
        albumName: this.albumName.trim(),
        subtitle: this.subtitle.trim(),
        eventDate: this.eventDate.trim(),
        description: this.description.trim(),
        theme: this.theme,
        coverConfig: this.coverConfig,
        status: this.status,
        isPublic: this.isPublic,
        isPasswordProtected: this.isPasswordProtected,
        password: this.albumPassword.trim() || undefined,
      })
      .subscribe({
        next: (updated) => {
          this.syncAlbumState(updated);
          this.albumPassword = '';
          this.saveState.set('saved');
          if (showFeedback) {
            this.showToast(customMessage || 'Changes saved.');
          }
        },
        error: (err) => {
          this.saveState.set('error');
          this.error.set(err?.error?.message || 'Failed to save album settings.');
        },
      });
  }

  onFilesSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    this.uploadFiles(Array.from(input.files));
    input.value = '';
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    this.isDragging.set(true);
  }

  onDragLeave() {
    this.isDragging.set(false);
  }

  onDrop(event: DragEvent) {
    event.preventDefault();
    this.isDragging.set(false);
    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      this.uploadFiles(Array.from(files));
    }
  }

  async uploadFiles(rawFiles: File[]) {
    const validFiles = rawFiles.filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/') || f.type.startsWith('audio/')
    );
    if (validFiles.length === 0) {
      this.error.set('Please select valid image, video, or audio files.');
      return;
    }

    this.uploading.set(true);
    this.error.set('');
    this.compressionSummary.set('');

    try {
      const processedFiles: File[] = [];
      let totalOriginal = 0;
      let totalCompressed = 0;
      let compressedCount = 0;

      for (let i = 0; i < validFiles.length; i += 1) {
        const file = validFiles[i];
        if (this.compressBeforeUpload && file.type.startsWith('image/')) {
          this.uploadProgress.set(`Compressing image ${i + 1} of ${validFiles.length}...`);
          const res = await compressImageFile(file);
          processedFiles.push(res.file);
          totalOriginal += res.originalBytes;
          totalCompressed += res.compressedBytes;
          if (res.wasCompressed) compressedCount += 1;
        } else {
          processedFiles.push(file);
        }
      }

      if (compressedCount > 0 && totalOriginal > totalCompressed) {
        const savedKb = Math.round((totalOriginal - totalCompressed) / 1024);
        this.compressionSummary.set(
          `Compressed ${compressedCount} image(s), saving ${savedKb >= 1024 ? (savedKb / 1024).toFixed(1) + ' MB' : savedKb + ' KB'}.`
        );
      }

      // Upload in bulk batches of 10 for reliability on large selections
      const batchSize = 10;
      let latestAlbum: Album | null = null;
      for (let start = 0; start < processedFiles.length; start += batchSize) {
        const batch = processedFiles.slice(start, start + batchSize);
        const end = Math.min(start + batch.length, processedFiles.length);
        this.uploadProgress.set(`Uploading ${end} of ${processedFiles.length} file(s)...`);
        latestAlbum = await firstValueFrom(this.albumService.uploadImages(this.albumId, batch));
      }

      if (latestAlbum) {
        this.syncAlbumState(latestAlbum);
      }
      this.uploading.set(false);
      this.uploadProgress.set('');
      this.showToast(`${processedFiles.length} media file(s) uploaded.`);
    } catch (err: unknown) {
      this.uploading.set(false);
      this.uploadProgress.set('');
      const msg = (err as { error?: { message?: string } })?.error?.message;
      this.error.set(msg || 'Media upload failed.');
    }
  }

  async onReplaceFileSelected(item: AlbumImage, event: Event) {
    const input = event.target as HTMLInputElement;
    const rawFile = input.files?.[0];
    input.value = '';
    if (!rawFile) return;

    this.uploading.set(true);
    this.uploadProgress.set(`Replacing ${item.originalName || 'media'}...`);
    this.error.set('');

    try {
      let fileToUpload = rawFile;
      if (this.compressBeforeUpload && rawFile.type.startsWith('image/')) {
        const compressed = await compressImageFile(rawFile);
        fileToUpload = compressed.file;
      }

      const updated = await firstValueFrom(
        this.albumService.replaceMedia(this.albumId, item._id, fileToUpload)
      );
      this.syncAlbumState(updated);
      this.uploading.set(false);
      this.uploadProgress.set('');
      this.showToast('Media replaced.');
    } catch (err: unknown) {
      this.uploading.set(false);
      this.uploadProgress.set('');
      const msg = (err as { error?: { message?: string } })?.error?.message;
      this.error.set(msg || 'Could not replace media.');
    }
  }

  sortByDate(sortBy: 'newest' | 'oldest') {
    this.saveState.set('saving');
    this.albumService.sortImages(this.albumId, sortBy).subscribe({
      next: (updated) => {
        this.syncAlbumState(updated);
        this.saveState.set('saved');
        this.showToast(`Sorted by ${sortBy === 'newest' ? 'newest first' : 'oldest first'}.`);
      },
      error: (err) => {
        this.saveState.set('error');
        this.error.set(err?.error?.message || 'Could not sort media.');
      },
    });
  }

  onCardDragStart(index: number) {
    this.dragIndex.set(index);
  }

  onCardDragOver(event: DragEvent) {
    event.preventDefault();
  }

  onCardDrop(targetIndex: number) {
    const sourceIndex = this.dragIndex();
    this.dragIndex.set(null);
    if (sourceIndex === null || sourceIndex === targetIndex) return;

    const current = this.album();
    if (!current) return;
    const list = [...current.images];
    const [moved] = list.splice(sourceIndex, 1);
    list.splice(targetIndex, 0, moved);

    this.persistOrder(list.map((m) => m._id));
  }

  moveImage(index: number, direction: -1 | 1) {
    const current = this.album();
    if (!current) return;
    const images = [...current.images];
    const target = index + direction;
    if (target < 0 || target >= images.length) return;

    [images[index], images[target]] = [images[target], images[index]];
    this.persistOrder(images.map((img) => img._id));
  }

  private persistOrder(orderedIds: string[]) {
    this.saveState.set('saving');
    this.albumService.reorderImages(this.albumId, orderedIds).subscribe({
      next: (updated) => {
        this.syncAlbumState(updated);
        this.saveState.set('saved');
        this.showToast('Arrangement saved.');
      },
      error: (err) => {
        this.saveState.set('error');
        this.error.set(err?.error?.message || 'Could not reorder items.');
      },
    });
  }

  async onCoverFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const rawFile = input.files?.[0];
    input.value = '';
    if (!rawFile) return;

    if (!rawFile.type.startsWith('image/')) {
      this.error.set('Please select an image file for the cover page.');
      return;
    }

    this.uploadingCover.set(true);
    this.error.set('');

    try {
      let fileToUpload = rawFile;
      if (this.compressBeforeUpload) {
        const compressed = await compressImageFile(rawFile);
        fileToUpload = compressed.file;
      }

      const updated = await firstValueFrom(
        this.albumService.uploadCover(this.albumId, fileToUpload)
      );
      this.syncAlbumState(updated);
      this.uploadingCover.set(false);
      this.showToast('Custom cover image uploaded.');
    } catch (err: unknown) {
      this.uploadingCover.set(false);
      const msg = (err as { error?: { message?: string } })?.error?.message;
      this.error.set(msg || 'Could not upload cover image.');
    }
  }

  removeCoverImage() {
    this.uploadingCover.set(true);
    this.albumService.removeCover(this.albumId).subscribe({
      next: (updated) => {
        this.syncAlbumState(updated);
        this.uploadingCover.set(false);
        this.showToast('Cover image removed.');
      },
      error: (err) => {
        this.uploadingCover.set(false);
        this.error.set(err?.error?.message || 'Could not remove cover image.');
      },
    });
  }

  resetCoverColors() {
    this.coverConfig.bgColor = '';
    this.coverConfig.textColor = '';
    this.scheduleMetaAutoSave();
  }

  setAsCover(image: AlbumImage) {
    if (image.mediaType !== 'image') return;
    this.saveState.set('saving');
    this.albumService.updateAlbum(this.albumId, { coverImage: image.url }).subscribe({
      next: (updated) => {
        this.syncAlbumState(updated);
        this.saveState.set('saved');
        this.showToast('Cover photo updated.');
      },
      error: (err) => {
        this.saveState.set('error');
        this.error.set(err?.error?.message || 'Could not update cover photo.');
      },
    });
  }

  scheduleItemAutoSave(image: AlbumImage) {
    this.saveState.set('saving');
    const existing = this.itemAutoSaveTimers.get(image._id);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.saveItemDetails(image, false);
    }, 700);
    this.itemAutoSaveTimers.set(image._id, timer);
  }

  saveItemDetails(image: AlbumImage, showFeedback = true) {
    const existing = this.itemAutoSaveTimers.get(image._id);
    if (existing) clearTimeout(existing);

    this.saveState.set('saving');
    this.albumService
      .updateImageCaption(this.albumId, image._id, image.caption || '', image.description || '')
      .subscribe({
        next: (updated) => {
          this.syncAlbumState(updated);
          this.saveState.set('saved');
          if (showFeedback) this.showToast('Caption & description saved.');
        },
        error: (err) => {
          this.saveState.set('error');
          this.error.set(err?.error?.message || 'Could not save details.');
        },
      });
  }

  deleteImage(image: AlbumImage) {
    if (!confirm('Remove this media item from the album?')) return;
    this.albumService.deleteImage(this.albumId, image._id).subscribe({
      next: (updated) => {
        this.syncAlbumState(updated);
        this.showToast('Media removed.');
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Could not delete media.');
      },
    });
  }

  downloadQr() {
    const current = this.album();
    if (!current?.qrCode) return;
    const link = document.createElement('a');
    link.href = current.qrCode;
    link.download = `${current.albumName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-qr.png`;
    link.click();
  }

  private syncAlbumState(data: Album) {
    const safeImages = Array.isArray(data.images) ? data.images : [];
    this.album.set({ ...data, images: safeImages });
    this.albumName = data.albumName;
    this.subtitle = data.subtitle || '';
    this.eventDate = data.eventDate || '';
    this.description = data.description || '';
    this.theme = data.theme || 'classic-ivory';
    this.status = data.status || 'draft';
    this.isPublic = data.isPublic ?? true;
    this.isPasswordProtected = Boolean(data.isPasswordProtected);
    this.coverConfig = {
      layout: data.coverConfig?.layout || 'classic-framed',
      tag: data.coverConfig?.tag ?? 'Digital Keepsake',
      title: data.coverConfig?.title || '',
      subtitle: data.coverConfig?.subtitle || '',
      bgColor: data.coverConfig?.bgColor || '',
      textColor: data.coverConfig?.textColor || '',
    };
  }

  private showToast(msg: string) {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(''), 3000);
  }
}
