import { Routes } from '@angular/router';
import { LoginComponent } from './pages/login/login.component';
import { DashboardComponent } from './pages/dashboard/dashboard.component';
import { AlbumEditorComponent } from './pages/album-editor/album-editor.component';
import { FlipbookViewerComponent } from './pages/flipbook-viewer/flipbook-viewer.component';
import { authGuard } from './guards/auth.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
  { path: 'login', component: LoginComponent },
  { path: 'dashboard', component: DashboardComponent, canActivate: [authGuard] },
  { path: 'dashboard/album/:id', component: AlbumEditorComponent, canActivate: [authGuard] },
  { path: 'album/:slug', component: FlipbookViewerComponent },
  { path: '**', redirectTo: 'dashboard' },
];
