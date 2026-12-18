import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PageFlip } from 'page-flip';
import { AlbumService } from '../../services/album.service';
import { Album, AlbumImage } from '../../models/album.model';
import {
  FlipbookPageGroup,
  ImageOrientation,
  buildDownloadFilename,
  buildFlipbookPages,
} from './flipbook-layout.util';

@Component({
  selector: 'app-flipbook-viewer',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './flipbook-viewer.component.html',
  styleUrl: './flipbook-viewer.component.css',
})
export class FlipbookViewerComponent implements OnInit, OnDestroy {
  @ViewChild('flipbookContainer') flipbookContainer?: ElementRef<HTMLDivElement>;

  album = signal<Album | null>(null);
  loading = signal(true);
  error = signal('');
  unlockError = signal('');
  unlocking = signal(false);
  passwordInput = '';

  currentPage = signal(0);
  totalPages = signal(0);
  isFullscreen = signal(false);
  imageFitMode = signal<'cover' | 'contain'>('cover');
  captionsVisibleOverride = signal<boolean | null>(null);
  orientationMap = signal<Record<string, ImageOrientation>>({});
  sampledColorsMap = signal<Record<string, [number, number, number]>>({});
  downloadingImageId = signal<string | null>(null);
  downloadingAllProgress = signal<{ current: number; total: number } | null>(null);

  downloadableImages = computed<AlbumImage[]>(() => {
    const current = this.album();
    if (!current?.images) return [];
    return current.images.filter((img) => !img.mediaType || img.mediaType === 'image');
  });

  computedPages = computed<FlipbookPageGroup[]>(() => {
    const current = this.album();
    if (!current) return [];
    return buildFlipbookPages(
      current.images || [],
      this.orientationMap(),
      current.theme || 'classic-ivory',
      this.sampledColorsMap()
    );
  });

  private slug = '';
  private pageFlip: PageFlip | null = null;
  private initTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private route: ActivatedRoute, private albumService: AlbumService) {}

  ngOnInit(): void {
    this.slug = this.route.snapshot.paramMap.get('slug') || '';
    const isPreview = this.route.snapshot.queryParamMap.get('preview') === 'true';

    if (!this.slug) {
      this.loading.set(false);
      this.error.set('Invalid album link.');
      return;
    }

    this.albumService.getPublicAlbum(this.slug, isPreview).subscribe({
      next: (data) => {
        const safeImages = Array.isArray(data?.images) ? data.images : [];
        this.album.set({ ...data, images: safeImages });
        this.loading.set(false);
        if (!data.locked) {
          this.prepareMediaLayout(safeImages);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message || 'Album not found or unavailable.');
      },
    });
  }

  ngOnDestroy(): void {
    if (this.initTimer) {
      clearTimeout(this.initTimer);
    }
    this.destroyFlipbook();
  }

  onUnlock() {
    this.unlockError.set('');
    if (!this.passwordInput.trim()) {
      this.unlockError.set('Please enter the album password.');
      return;
    }

    this.unlocking.set(true);
    this.albumService.unlockPublicAlbum(this.slug, this.passwordInput.trim()).subscribe({
      next: (data) => {
        this.unlocking.set(false);
        const safeImages = Array.isArray(data?.images) ? data.images : [];
        this.album.set({ ...data, locked: false, images: safeImages });
        this.prepareMediaLayout(safeImages);
      },
      error: (err) => {
        this.unlocking.set(false);
        this.unlockError.set(err?.error?.message || 'Incorrect password.');
      },
    });
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent) {
    if (this.album()?.locked) return;
    if (event.key === 'ArrowRight') {
      this.flipNext();
    } else if (event.key === 'ArrowLeft') {
      this.flipPrev();
    }
  }

  flipNext() {
    if (!this.pageFlip) return;
    if (this.currentPage() >= this.totalPages() - 1) return;
    try {
      this.pageFlip.flipNext('bottom');
    } catch {
      // Prevent StPageFlip boundary errors during rapid clicks
    }
  }

  flipPrev() {
    if (!this.pageFlip) return;
    if (this.currentPage() <= 0) return;
    try {
      this.pageFlip.flipPrev('bottom');
    } catch {
      // Prevent StPageFlip boundary errors during rapid clicks
    }
  }

  goToCover() {
    if (!this.pageFlip) return;
    try {
      this.pageFlip.turnToPage(0);
    } catch {
      // Ignore if already at cover or animating
    }
  }

  get progressPercent(): number {
    const total = this.totalPages();
    if (total <= 1) return 100;
    return Math.round(((this.currentPage() + 1) / total) * 100);
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => {
        this.isFullscreen.set(true);
      }).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => {
        this.isFullscreen.set(false);
      }).catch(() => {});
    }
  }

  toggleImageFitMode() {
    this.imageFitMode.update((mode) => (mode === 'cover' ? 'contain' : 'cover'));
  }

  areCaptionsVisible(album: Album): boolean {
    const override = this.captionsVisibleOverride();
    return override !== null ? override : album.captionsEnabled !== false;
  }

  toggleViewerCaptions(album: Album) {
    this.captionsVisibleOverride.set(!this.areCaptionsVisible(album));
  }

  async downloadImage(img: AlbumImage, index: number, event?: Event) {
    event?.stopPropagation();
    event?.preventDefault();
    if (this.downloadingImageId() === img._id) return;

    this.downloadingImageId.set(img._id);
    try {
      await this.triggerBrowserDownload(img, index);
    } finally {
      this.downloadingImageId.set(null);
    }
  }

  async downloadAllImages() {
    const images = this.downloadableImages();
    if (images.length === 0 || this.downloadingAllProgress()) return;

    this.downloadingAllProgress.set({ current: 0, total: images.length });
    try {
      for (let i = 0; i < images.length; i += 1) {
        this.downloadingAllProgress.set({ current: i + 1, total: images.length });
        await this.triggerBrowserDownload(images[i], i);
        if (i < images.length - 1) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }
    } finally {
      this.downloadingAllProgress.set(null);
    }
  }

  private async triggerBrowserDownload(img: AlbumImage, index: number) {
    try {
      const response = await fetch(img.url, { mode: 'cors' });
      if (!response.ok) throw new Error('Fetch failed');
      const blob = await response.blob();
      const filename = buildDownloadFilename(img, index, blob.type);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch {
      // Fallback if CORS prevents blob fetch
      const link = document.createElement('a');
      link.href = img.url;
      link.download = buildDownloadFilename(img, index);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange() {
    this.isFullscreen.set(Boolean(document.fullscreenElement));
  }

  private prepareMediaLayout(images: AlbumImage[]) {
    const imageItems = images.filter((img) => !img.mediaType || img.mediaType === 'image');
    if (imageItems.length === 0) {
      this.scheduleFlipbookInit();
      return;
    }

    const nextOrientations: Record<string, ImageOrientation> = {};
    const nextColors: Record<string, [number, number, number]> = {};

    const probeImage = (item: AlbumImage): Promise<void> =>
      new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };

        const timer = setTimeout(finish, 1500);

        const recordLoaded = (el: HTMLImageElement, canSample: boolean) => {
          clearTimeout(timer);
          if (el.naturalWidth > 0 && el.naturalHeight > 0) {
            if (el.naturalWidth > el.naturalHeight) {
              nextOrientations[item._id] = 'landscape';
            } else if (el.naturalWidth === el.naturalHeight) {
              nextOrientations[item._id] = 'square';
            } else {
              nextOrientations[item._id] = 'portrait';
            }

            if (canSample) {
              const rgb = this.sampleDominantRgb(el);
              if (rgb) nextColors[item._id] = rgb;
            }
          }
          finish();
        };

        const corsImg = new Image();
        corsImg.crossOrigin = 'anonymous';
        corsImg.onload = () => recordLoaded(corsImg, true);
        corsImg.onerror = () => {
          // Retry without crossOrigin so orientation is still detected even if CORS blocks canvas sampling
          const plainImg = new Image();
          plainImg.onload = () => recordLoaded(plainImg, false);
          plainImg.onerror = () => {
            clearTimeout(timer);
            finish();
          };
          plainImg.src = item.url;
        };
        corsImg.src = item.url;
      });

    Promise.all(imageItems.map(probeImage)).then(() => {
      this.orientationMap.set(nextOrientations);
      this.sampledColorsMap.set(nextColors);
      this.scheduleFlipbookInit();
    });
  }

  private sampleDominantRgb(img: HTMLImageElement): [number, number, number] | null {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 12;
      canvas.height = 12;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, 12, 12);
      const data = ctx.getImageData(0, 0, 12, 12).data;
      let r = 0;
      let g = 0;
      let b = 0;
      const count = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
      }
      return [Math.round(r / count), Math.round(g / count), Math.round(b / count)];
    } catch {
      return null;
    }
  }

  private scheduleFlipbookInit() {
    if (this.initTimer) clearTimeout(this.initTimer);
    this.initTimer = setTimeout(() => this.initFlipbook(), 60);
  }

  private initFlipbook() {
    const container = this.flipbookContainer?.nativeElement;
    if (!container) return;

    const pages = container.querySelectorAll('.flip-page');
    if (pages.length === 0) return;

    this.destroyFlipbook();

    const isMobile = window.innerWidth < 768;
    const width = isMobile ? Math.min(window.innerWidth - 32, 380) : 440;
    const height = isMobile ? Math.round(width * 1.32) : 580;

    this.pageFlip = new PageFlip(container, {
      width,
      height,
      size: 'stretch',
      minWidth: 280,
      maxWidth: 520,
      minHeight: 360,
      maxHeight: 680,
      maxShadowOpacity: 0.45,
      drawShadow: true,
      flippingTime: 700,
      showCover: true,
      mobileScrollSupport: false,
      usePortrait: isMobile,
      useMouseEvents: true,
    });

    this.pageFlip.loadFromHTML(pages as NodeListOf<HTMLElement>);
    this.totalPages.set(this.pageFlip.getPageCount());
    this.currentPage.set(this.pageFlip.getCurrentPageIndex());

    this.pageFlip.on('flip', (e: { data: number }) => {
      this.currentPage.set(e.data);
    });
  }

  private destroyFlipbook() {
    if (this.pageFlip) {
      try {
        this.pageFlip.destroy();
      } catch {
        // Ignore cleanup errors
      }
      this.pageFlip = null;
    }
  }
}
