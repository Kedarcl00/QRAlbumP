import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
})
export class LoginComponent {
  step = signal<'email' | 'otp'>('email');
  name = '';
  email = '';
  otp = '';
  loading = signal(false);
  error = signal('');
  info = signal('');
  devOtp = signal('');

  constructor(private auth: AuthService, private router: Router) {
    if (this.auth.isAuthenticated) {
      this.router.navigate(['/dashboard']);
    }
  }

  onRequestOtp() {
    this.error.set('');
    this.info.set('');
    this.devOtp.set('');

    const trimmedEmail = this.email.trim();
    if (!trimmedEmail) {
      this.error.set('Please enter your email address.');
      return;
    }

    this.loading.set(true);
    this.auth.requestOtp(trimmedEmail, this.name.trim() || undefined).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.step.set('otp');
        this.info.set(res.message || 'Verification code sent.');
        if (res.data?.devOtp) {
          this.devOtp.set(res.data.devOtp);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message || 'Could not send verification code.');
      },
    });
  }

  onVerifyOtp() {
    this.error.set('');
    const code = this.otp.trim();
    if (!code) {
      this.error.set('Please enter the 6-digit verification code.');
      return;
    }

    this.loading.set(true);
    this.auth.verifyOtp(this.email.trim(), code).subscribe({
      next: () => {
        this.loading.set(false);
        this.router.navigate(['/dashboard']);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message || 'Invalid verification code.');
      },
    });
  }

  resetToEmail() {
    this.step.set('email');
    this.otp = '';
    this.error.set('');
    this.info.set('');
    this.devOtp.set('');
  }
}
