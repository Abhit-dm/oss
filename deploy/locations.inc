# Shared by the HTTPS site and the business subdomains. Included from nginx.conf.
root /var/www/oss.abhitcare.cloud/app/dist;
index index.html;

client_max_body_size 10m;

# API: the Node process on 127.0.0.1:3010 (see pm2.config.cjs).
location /api/ {
    proxy_pass http://127.0.0.1:3010;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}

# Android APK downloads, published by the deploy (see deploy.sh).
location /downloads/ {
    alias /var/www/oss.abhitcare.cloud/data/downloads/;
    add_header Cache-Control "no-cache";
}

# Hashed build assets can be cached for a year.
location /assets/ {
    expires 1y;
    add_header Cache-Control "public, immutable";
    try_files $uri =404;
}

# Single-page app: every other path is served by index.html.
location / {
    try_files $uri $uri/ /index.html;
}
