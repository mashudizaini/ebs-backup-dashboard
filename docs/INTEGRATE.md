# Integrasi ke Dashboard Utama

Dashboard ini standalone (port 28201). Cara integrate ke dashboard utama Anda:

## Option 1: Link Eksternal (paling sederhana)

Di dashboard utama, tambahkan menu item:

```jsx
<a href="http://localhost:28201" target="_blank" rel="noopener">
  EBS Backup Dashboard
</a>
```

Buka di tab baru. Cocok kalau dashboard utama dan EBS dashboard punya audience yang sama (DBA team only).

## Option 2: Iframe Embed

```jsx
<iframe
  src="http://localhost:28201"
  className="w-full h-full border-0"
  title="EBS Backup Dashboard"
/>
```

Cocok kalau Anda mau "single pane of glass" — user nggak sadar pindah aplikasi.

⚠️ **Hati-hati dengan iframe:**
- CORS sudah dikonfigurasi untuk allow semua origin (dev mode)
- Untuk production, set `CORS_ORIGINS` di `.env` ke domain dashboard utama saja
- Authentication state tidak shared antar iframe by default

## Option 3: Reverse Proxy (production)

Pakai nginx untuk serve dashboard utama dan EBS backup di domain yang sama:

```nginx
# /etc/nginx/sites-available/dashboard
server {
    listen 80;
    server_name dashboard.internal.ckdotto.com;

    # Dashboard utama
    location / {
        proxy_pass http://localhost:3000;
    }

    # EBS backup dashboard
    location /ebs-backup/ {
        proxy_pass http://localhost:28201/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # EBS backup API
    location /ebs-backup-api/ {
        proxy_pass http://localhost:28200/;
        proxy_set_header Host $host;
    }
}
```

Kemudian dashboard utama panggil:
```jsx
<a href="/ebs-backup/">Backup Dashboard</a>
```

## Option 4: Module Federation (advanced)

Kalau dashboard utama Anda juga React, bisa pakai Webpack Module Federation untuk import komponen langsung. Ini lebih kompleks tapi paling seamless. Hubungi saya kalau mau setup ini.

## Cross-Dashboard Communication

Kalau dashboard utama perlu trigger sesuatu di EBS backup (mis. "buka tab History dari notification"):

### Via URL hash
Edit `App.jsx`, baca `window.location.hash`:
```jsx
useEffect(() => {
  const hash = window.location.hash.replace('#', '');
  if (TABS.find(t => t.id === hash)) {
    setActiveTab(hash);
  }
}, []);
```

Lalu dashboard utama panggil:
```jsx
window.open('http://localhost:28201#history', '_blank');
```

### Via postMessage (kalau iframe)
```jsx
// Dashboard utama:
iframeRef.current.contentWindow.postMessage({ action: 'go', tab: 'history' }, '*');

// EBS dashboard (di App.jsx):
useEffect(() => {
  const h = (e) => {
    if (e.data?.action === 'go') setActiveTab(e.data.tab);
  };
  window.addEventListener('message', h);
  return () => window.removeEventListener('message', h);
}, []);
```

## API-only Integration

Kalau dashboard utama mau menampilkan **data backup** tanpa embed UI, langsung panggil API:

```jsx
// Di dashboard utama
const overview = await fetch('http://localhost:28200/api/v1/overview').then(r => r.json());
// Tampilkan overview.last_full_backup, overview.rpo_minutes, dll
```

Endpoint berguna:
- `GET /api/v1/overview` — RPO, last backup, warnings
- `GET /api/v1/disk-space` — disk usage semua server
- `GET /api/v1/jobs?limit=10` — recent backup jobs

Swagger docs lengkap: http://localhost:28200/docs
