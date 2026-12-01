# Guia de Deploy em Produção, FFmpeg e Backup — SAmídia v3.0

## 1. Requisitos do Servidor (VPS Linux — Debian / Ubuntu)

- **Node.js 20+** e npm
- **Nginx** com **Certbot** (Let's Encrypt HTTPS)
- **Git**
- **FFmpeg + FFprobe** (opcional, altamente recomendado para transcodificação automática de vídeos)
- **Memória mínima recomendada:** 512 MB RAM + 1 GB Swap (com `systemd` no lugar de PM2 para economizar ~60 MB de RAM).

## 2. Instalação do FFmpeg (Debian / Ubuntu)

```bash
apt update && apt install -y ffmpeg
ffmpeg -version
ffprobe -version
```

Após instalar o FFmpeg, reinicie o serviço (`systemctl restart samidia`). O sistema detecta automaticamente o binário e ativa a fila assíncrona (`backend/services/mediaQueue.js`) para gerar thumbnails e perfis compatíveis:
- **Econômico (480p):** H.264 Constrained Baseline, Level 3.0, YUV420P, 30fps, AAC-LC 96k, `+faststart`.
- **Legado (720p):** H.264 Constrained Baseline, Level 3.1, YUV420P, 30fps, AAC-LC 128k, `+faststart`.
- **Padrão (1080p):** H.264 Main, Level 4.0, YUV420P, 30fps, AAC-LC 128k, `+faststart`.

## 3. Instalação Inicial na VPS

```bash
git clone https://github.com/andersonlkbr/samidia.git /var/www/samidia
cd /var/www/samidia
npm install --omit=dev
cp .env.example .env
# Edite o .env e defina um JWT_SECRET forte (openssl rand -hex 32)
node backend/scripts/migrate-v2.js
node backend/scripts/seed-admin.js --email admin@samidia.com --senha SUA_SENHA_FORTE --nome "Admin"
```

## 4. Serviço `systemd` (`/etc/systemd/system/samidia.service`)

```ini
[Unit]
Description=SAmidia Indoor Media Server
After=network.target

[Service]
Type=simple
WorkingDirectory=/var/www/samidia
ExecStart=/usr/bin/node /var/www/samidia/backend/server.js
Restart=always
RestartSec=3
Environment=NODE_ENV=production
EnvironmentFile=/var/www/samidia/.env

[Install]
WantedBy=multi-user.target
```

Ativar e iniciar:
```bash
systemctl daemon-reload
systemctl enable --now samidia
systemctl status samidia
```

## 5. Proxy Reverso Nginx + SSL

Arquivo `/etc/nginx/sites-available/samidia`:
```nginx
server {
    listen 80;
    server_name samidia.studiosn.com.br;
    client_max_body_size 150M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
    }
}
```

Ativar e gerar SSL:
```bash
ln -sf /etc/nginx/sites-available/samidia /etc/nginx/sites-enabled/samidia
nginx -t && systemctl reload nginx
certbot --nginx -d samidia.studiosn.com.br --redirect
```

## 6. Procedimento de Atualização (Zero Perda de Dados)

O banco SQLite (`backend/database.sqlite`), o arquivo `.env` e a pasta `public/uploads/` estão no `.gitignore` e nunca são sobrescritos pelo `git pull`.

```bash
cd /var/www/samidia
git pull origin main
npm install --omit=dev
systemctl restart samidia
journalctl -u samidia -n 30 --no-pager
```

As migrations versionadas rodam automaticamente na inicialização do servidor preservando todos os dados existentes.

## 7. Backup e Recuperação

### Backup via Painel Admin
Acesse **Configurações → Baixar Backup (.sqlite)** (disponível para `super_admin`). O endpoint executa `PRAGMA wal_checkpoint(TRUNCATE)` antes do download.

### Backup Automatizado via Cron (VPS)
```bash
mkdir -p /var/backups/samidia
# Adicione ao crontab (crontab -e) para backup diário às 03:00:
0 3 * * * sqlite3 /var/www/samidia/backend/database.sqlite ".backup '/var/backups/samidia/db-$(date +\%F).sqlite'" && find /var/backups/samidia -mtime +14 -delete
```

### Recuperação
```bash
systemctl stop samidia
cp /var/backups/samidia/db-YYYY-MM-DD.sqlite /var/www/samidia/backend/database.sqlite
rm -f /var/www/samidia/backend/database.sqlite-wal /var/www/samidia/backend/database.sqlite-shm
systemctl start samidia
```
