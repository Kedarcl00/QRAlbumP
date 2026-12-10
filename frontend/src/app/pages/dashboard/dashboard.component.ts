import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { AlbumService } from '../../services/album.service';
import { Album, AlbumTheme } from '../../models/album.model';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
})
export class DashboardComponent implements OnInit {
  albums = signal<Album[]>([]);
  loading = signal(true);
  error = signal('');
  toast = signal('');

  // Create Album modal state
  showCreateModal = signal(false);
  creating = signal(false);
  newAlbumName = '';
  newSubtitle = '';
  newEventDate = '';
  newDescription = '';
  newTheme: AlbumTheme = 'classic-ivory';

  // QR Modal state
  qrAlbum = signal<Album | null>(null);
  copied = signal(false);

  // Cloudinary Modal state
  showCloudinaryModal = signal(false);
  savingCloudinary = signal(false);
  cloudName = '';
  apiKey = '';
  apiSecret = '';
  cloudinaryEnabled = true;

  constructor(
    public auth: AuthService,
    private albumService: AlbumService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.auth.refreshMe().subscribe({
      next: (res) => {
        if (res.data?.cloudinaryCloudName) {
          this.cloudName = res.data.cloudinaryCloudName;
        }
      },
      error: () => {
        // Ignore silent refresh error; interceptor handles 401 if needed
      },
    });
    this.loadAlbums();
  }

  loadAlbums() {
    this.loading.set(true);
    this.error.set('');
    this.albumService.getMyAlbums().subscribe({
      next: (list) => {
        this.albums.set(Array.isArray(list) ? list : []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message || 'Failed to load albums.');
      },
    });
  }

  openCreateModal() {
    this.newAlbumName = '';
    this.newSubtitle = '';
    this.newEventDate = '';
    this.newDescription = '';
    this.newTheme = 'classic-ivory';
    this.showCreateModal.set(true);
  }

  createAlbum() {
    if (!this.newAlbumName.trim()) {
      this.error.set('Please provide an album name.');
      return;
    }

    this.creating.set(true);
    this.albumService
      .createAlbum({
        albumName: this.newAlbumName.trim(),
        subtitle: this.newSubtitle.trim(),
        eventDate: this.newEventDate.trim(),
        description: this.newDescription.trim(),
        theme: this.newTheme,
      })
      .subscribe({
        next: (created) => {
          this.creating.set(false);
          this.showCreateModal.set(false);
          this.albums.update((prev) => [created, ...prev]);
          const id = created._id || created.id;
          if (id) {
            this.router.navigate(['/dashboard/album', id]);
          }
        },
        error: (err) => {
          this.creating.set(false);
          this.error.set(err?.error?.message || 'Could not create album.');
        },
      });
  }

  deleteAlbum(album: Album) {
    const id = album._id || album.id;
    if (!id) return;
    if (!confirm(`Delete "${album.albumName}" and all its photos? This cannot be undone.`)) {
      return;
    }

    this.albumService.deleteAlbum(id).subscribe({
      next: () => {
        this.albums.update((prev) => prev.filter((a) => (a._id || a.id) !== id));
        this.showToast('Album deleted.');
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Could not delete album.');
      },
    });
  }

  openQrModal(album: Album) {
    this.copied.set(false);
    this.qrAlbum.set(album);
  }

  getViewerUrl(album: Album): string {
    return `${window.location.origin}/album/${album.publicSlug}`;
  }

  async copyShareLink(album: Album) {
    const url = this.getViewerUrl(album);
    try {
      await navigator.clipboard.writeText(url);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2500);
    } catch {
      this.error.set('Could not copy link automatically. Please copy it manually.');
    }
  }

  downloadQr(album: Album) {
    if (!album.qrCode) return;
    const link = document.createElement('a');
    link.href = album.qrCode;
    link.download = `${album.albumName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-qr.png`;
    link.click();
  }

  openCloudinaryModal() {
    const user = this.auth.currentUser();
    this.cloudName = user?.cloudinaryCloudName || '';
    this.apiKey = '';
    this.apiSecret = '';
    this.cloudinaryEnabled = user?.cloudinaryConfigured ?? true;
    this.showCloudinaryModal.set(true);
  }

  saveCloudinary() {
    this.savingCloudinary.set(true);
    this.error.set('');
    this.auth
      .updateCloudinarySettings({
        cloudName: this.cloudName.trim(),
        apiKey: this.apiKey.trim(),
        apiSecret: this.apiSecret.trim(),
        enabled: this.cloudinaryEnabled,
      })
      .subscribe({
        next: (res) => {
          this.savingCloudinary.set(false);
          this.showCloudinaryModal.set(false);
          this.showToast(res.message || 'Cloudinary settings updated.');
        },
        error: (err) => {
          this.savingCloudinary.set(false);
          this.error.set(err?.error?.message || 'Could not save Cloudinary settings.');
        },
      });
  }

  private showToast(msg: string) {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(''), 3200);
  }
}
