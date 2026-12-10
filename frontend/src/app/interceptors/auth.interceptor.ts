import { HttpInterceptorFn } from '@angular/common/http';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = localStorage.getItem('qralbum_token');
  const isPublicGuestCall =
    req.url.includes('/albums/public/') && !req.url.includes('preview=true');

  if (token && !isPublicGuestCall) {
    const cloned = req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    });
    return next(cloned);
  }
  return next(req);
};
