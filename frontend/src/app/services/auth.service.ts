import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { ApiResponse, User } from '../models/album.model';

const TOKEN_KEY = 'qralbum_token';
const USER_KEY = 'qralbum_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly currentUser = signal<User | null>(this.loadStoredUser());

  constructor(private http: HttpClient, private router: Router) {}

  get token(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  get isAuthenticated(): boolean {
    return Boolean(this.token);
  }

  requestOtp(email: string, name?: string) {
    return this.http.post<ApiResponse<{ email: string; expiresInSeconds: number; devOtp?: string }>>(
      `${environment.apiUrl}/auth/request-otp`,
      { email, name }
    );
  }

  verifyOtp(email: string, otp: string) {
    return this.http
      .post<ApiResponse<{ token: string; user: User }>>(`${environment.apiUrl}/auth/verify-otp`, {
        email,
        otp,
      })
      .pipe(
        tap((res) => {
          if (res.success && res.data) {
            localStorage.setItem(TOKEN_KEY, res.data.token);
            localStorage.setItem(USER_KEY, JSON.stringify(res.data.user));
            this.currentUser.set(res.data.user);
          }
        })
      );
  }

  refreshMe() {
    return this.http.get<ApiResponse<User>>(`${environment.apiUrl}/auth/me`).pipe(
      tap((res) => {
        if (res.success && res.data) {
          localStorage.setItem(USER_KEY, JSON.stringify(res.data));
          this.currentUser.set(res.data);
        }
      })
    );
  }

  updateCloudinarySettings(payload: {
    cloudName: string;
    apiKey: string;
    apiSecret: string;
    enabled: boolean;
  }) {
    return this.http.put<ApiResponse<User>>(`${environment.apiUrl}/auth/cloudinary`, payload).pipe(
      tap((res) => {
        if (res.success && res.data) {
          localStorage.setItem(USER_KEY, JSON.stringify(res.data));
          this.currentUser.set(res.data);
        }
      })
    );
  }

  logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this.currentUser.set(null);
    this.router.navigate(['/login']);
  }

  private loadStoredUser(): User | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  }
}
