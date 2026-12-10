import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import {
  Album,
  AlbumImage,
  CaptionAlign,
  CaptionFontFamily,
  CaptionFontSize,
  CaptionFontWeight,
  CaptionPosition,
  CaptionStyle,
} from '../../models/album.model';
import { AiService } from '../../services/ai.service';
import { AlbumService } from '../../services/album.service';

export function createDefaultCaptionStyle(): CaptionStyle {
  return {
    enabled: true,
    fontSize: 'lg',
    fontWeight: 'bold',
    fontFamily: 'serif',
    color: '#ffffff',
    align: 'center',
    position: 'bottom-center',
  };
}

@Component({
  selector: 'app-caption-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './caption-editor.component.html',
  styleUrl: './caption-editor.component.css',
})
export class CaptionEditorComponent implements OnChanges {
  @Input({ required: true }) albumId!: string;
  @Input({ required: true }) photo!: AlbumImage;
  @Input() albumCaptionsEnabled = true;

  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<Album>();

  captionText = '';
  descriptionText = '';
  aiCaptionText = '';
  style: CaptionStyle = createDefaultCaptionStyle();

  generating = signal(false);
  saving = signal(false);
  error = signal('');
  aiNote = signal('');

  readonly colorSwatches = [
    { label: 'Pure White', value: '#ffffff' },
    { label: 'Warm Ivory', value: '#f6eedc' },
    { label: 'Champagne Gold', value: '#e6c77c' },
    { label: 'Rose Blush', value: '#f7d8d8' },
    { label: 'Deep Ink', value: '#1e1915' },
  ];

  readonly positions: { id: CaptionPosition; label: string }[] = [
    { id: 'top-left', label: '↖' },
    { id: 'top-center', label: '↑' },
    { id: 'top-right', label: '↗' },
    { id: 'center-left', label: '←' },
    { id: 'center', label: '•' },
    { id: 'center-right', label: '→' },
    { id: 'bottom-left', label: '↙' },
    { id: 'bottom-center', label: '↓' },
    { id: 'bottom-right', label: '↘' },
  ];

  readonly fontSizes: { id: CaptionFontSize; label: string }[] = [
    { id: 'sm', label: 'S' },
    { id: 'md', label: 'M' },
    { id: 'lg', label: 'L' },
    { id: 'xl', label: 'XL' },
  ];

  readonly fontWeights: { id: CaptionFontWeight; label: string }[] = [
    { id: 'normal', label: 'Light' },
    { id: 'medium', label: 'Medium' },
    { id: 'bold', label: 'Bold' },
  ];

  readonly fontFamilies: { id: CaptionFontFamily; label: string }[] = [
    { id: 'serif', label: 'Editorial Serif' },
    { id: 'script', label: 'Script' },
    { id: 'sans', label: 'Clean Sans' },
  ];

  readonly alignments: { id: CaptionAlign; label: string }[] = [
    { id: 'left', label: 'Left' },
    { id: 'center', label: 'Center' },
    { id: 'right', label: 'Right' },
  ];

  constructor(private aiService: AiService, private albumService: AlbumService) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['photo'] && this.photo) {
      this.captionText = this.photo.caption || '';
      this.descriptionText = this.photo.description || '';
      this.aiCaptionText = this.photo.aiCaption || '';
      this.style = {
        ...createDefaultCaptionStyle(),
        ...(this.photo.captionStyle || {}),
      };
      this.error.set('');
      this.aiNote.set('');
    }
  }

  get canRestoreAiCaption(): boolean {
    return Boolean(this.aiCaptionText && this.aiCaptionText !== this.captionText.trim());
  }

  async generateWithAi(regenerate = false): Promise<void> {
    if (this.generating() || this.saving()) return;
    this.generating.set(true);
    this.error.set('');
    this.aiNote.set('');

    try {
      const result = await firstValueFrom(
        this.aiService.generateCaption(this.albumId, this.photo._id, regenerate)
      );
      this.aiCaptionText = result.aiCaption;
      this.captionText = result.caption;
      this.generating.set(false);
      this.aiNote.set(
        regenerate
          ? 'Fresh AI caption generated. Customize style or save when ready.'
          : 'AI caption generated. You can edit the text and styling below.'
      );
    } catch (err: any) {
      this.generating.set(false);
      this.error.set(
        err?.error?.message ||
          'AI caption service is currently unavailable. You can write and style your caption manually.'
      );
    }
  }

  restoreAiCaption(): void {
    if (!this.aiCaptionText) return;
    this.captionText = this.aiCaptionText;
    this.aiNote.set('Restored original AI-generated caption.');
  }

  async saveChanges(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set('');

    try {
      const updatedAlbum = await firstValueFrom(
        this.albumService.updateImageCaption(
          this.albumId,
          this.photo._id,
          this.captionText.trim(),
          this.descriptionText.trim(),
          { ...this.style },
          this.aiCaptionText
        )
      );
      this.saving.set(false);
      this.saved.emit(updatedAlbum);
    } catch (err: any) {
      this.saving.set(false);
      this.error.set(err?.error?.message || 'Failed to save caption settings.');
    }
  }

  cancel(): void {
    this.closed.emit();
  }
}
