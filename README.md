# DiscordStayer

Script ringan berbasis [`discord.js-selfbot-v13`](https://discordjs-self-v13.netlify.app/) untuk menjaga akun Discord tetap online selama console/server hidup, dengan **web interface** untuk kontrol voice channel.

> **Catatan Risiko:** Menggunakan *self-bot* pada akun pribadi melanggar Terms of Service (ToS) Discord dan memiliki risiko akun diblokir. Gunakan dengan risiko sendiri dan jangan pernah membagikan token akun Anda.

## Fitur Baru (v2.0)

- **Web Interface** di `http://0.0.0.0:3450` (port bisa diubah via `WEB_PORT`, alamat bind via `WEB_HOST`)
- **Auto Join Voice Channel** saat start (set `VOICE_CHANNEL_ID` di `.env`)
- **Auto Deafen & Mute** otomatis setelah join
- **Kontrol Leave / Rejoin** via web interface
- **Real-time status** via Socket.io
- **Password protection** opsional via `WEB_PASSWORD`

## Persiapan

1. Instal dependensi (jika belum):
   ```bash
   npm install
   ```
2. Buka file `.env` (sudah di-ignore oleh `.gitignore`) dan isi token akun Anda:
   ```env
   DISCORD_TOKEN=isi_token_akun_anda_di_sini
   DISCORD_STATUS=online
   CUSTOM_STATUS_TEXT=
   CUSTOM_STATUS_EMOJI=
   HEARTBEAT_MINUTES=30
   VOICE_CHANNEL_ID=123456789012345678
   WEB_PORT=3450
   WEB_HOST=0.0.0.0
   WEB_PASSWORD=password_anda
   ```
   - `DISCORD_STATUS`: `online`, `idle`, `dnd`, atau `invisible`
   - `CUSTOM_STATUS_TEXT` & `CUSTOM_STATUS_EMOJI`: opsional, kosongkan jika tidak ingin memasang custom status
   - `HEARTBEAT_MINUTES`: interval log status/uptime di console (set `0` untuk menonaktifkan)
   - `VOICE_CHANNEL_ID`: ID voice channel yang akan di-join otomatis saat start
   - `WEB_PORT`: port web interface (default: 3450)
   - `WEB_HOST`: alamat bind web interface (default: `0.0.0.0` = semua interface/IP; pakai `127.0.0.1` untuk lokal saja)
   - `WEB_PASSWORD`: password untuk akses web interface (kosongkan untuk disable auth)

## Menjalankan

### Langsung di console
```bash
npm start
```
Tekan `Ctrl + C` untuk menghentikan script dengan rapi.

### Tetap hidup di server (opsional dengan PM2)
```bash
npm install -g pm2
pm2 start server.js --name discordstayer
pm2 logs discordstayer
pm2 save
```

## Web Interface

Setelah server berjalan, buka browser ke `http://<IP-server>:3450` (atau port yang diatur).

Fitur:
- **Status real-time**: koneksi, channel, deafen, mute, uptime
- **Leave**: keluar dari voice channel
- **Rejoin**: join kembali ke voice channel yang sama
- **Logout**: keluar dari sesi web (jika password diaktifkan)
