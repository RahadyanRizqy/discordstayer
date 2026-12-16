'use strict';

require('dotenv').config();
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const { Server } = require('socket.io');
const { Client, CustomStatus } = require('discord.js-selfbot-v13');

const VALID_STATUSES = ['online', 'idle', 'dnd', 'invisible'];

const token = (process.env.DISCORD_TOKEN || '').trim();
const requestedStatus = (process.env.DISCORD_STATUS || 'online').trim().toLowerCase();
const status = VALID_STATUSES.includes(requestedStatus) ? requestedStatus : 'online';
const customStatusText = (process.env.CUSTOM_STATUS_TEXT || '').trim();
const customStatusEmoji = (process.env.CUSTOM_STATUS_EMOJI || '').trim();
const heartbeatMinutes = Math.max(0, Number(process.env.HEARTBEAT_MINUTES ?? 30) || 0);
const voiceChannelId = (process.env.VOICE_CHANNEL_ID || '').trim();
const webPort = Number(process.env.WEB_PORT || 3450);
const webHost = (process.env.WEB_HOST || '0.0.0.0').trim();
const authPassword = (process.env.WEB_PASSWORD || '').trim();

function log(message) {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${message}`);
}

function logError(message, err) {
  const timestamp = new Date().toISOString();
  if (err) {
    console.error(`[${timestamp}] ${message}`, err);
  } else {
    console.error(`[${timestamp}] ${message}`);
  }
}

if (!token) {
  logError('DISCORD_TOKEN belum diisi. Silakan isi DISCORD_TOKEN di file .env terlebih dahulu.');
  process.exit(1);
}

if (!VALID_STATUSES.includes(requestedStatus)) {
  log(`DISCORD_STATUS "${requestedStatus}" tidak valid. Menggunakan default "online".`);
}

const client = new Client();

let voiceConnection = null;
let heartbeatTimer = null;
let isShuttingDown = false;
const startedAt = Date.now();

let voiceState = {
  connected: false,
  channelId: null,
  channelName: null,
  selfDeaf: false,
  selfMute: false,
};

function formatUptime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${days}d ${hours}h ${minutes}m ${seconds}s`;
}

function applyPresence() {
  if (!client.user) return;

  if (customStatusText || customStatusEmoji) {
    const custom = new CustomStatus(client);
    if (customStatusText) custom.setState(customStatusText);
    if (customStatusEmoji) custom.setEmoji(customStatusEmoji);

    client.user.setPresence({
      status,
      activities: [custom],
    });
    log(
      `Presence diterapkan -> status: ${status}, custom: "${customStatusEmoji ? `${customStatusEmoji} ` : ''}${customStatusText}"`
    );
  } else {
    client.user.setStatus(status);
    log(`Status diterapkan -> ${status}`);
  }
}

function broadcastVoiceState() {
  const io = global.io;
  if (io) io.emit('voice:state', voiceState);
}

async function joinVoiceChannel(channelId, retries = 3) {
  if (!channelId) {
    log('VOICE_CHANNEL_ID tidak diatur. Melewati auto join voice channel.');
    return;
  }

  const channel = client.channels.cache.get(channelId);
  if (!channel) {
    logError(`Voice channel ${channelId} tidak ditemukan di cache.`);
    return;
  }

  if (!channel.joinable) {
    logError(`Tidak dapat join voice channel ${channelId} (tidak joinable).`);
    return;
  }

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      voiceConnection = await client.voice.joinChannel(channel, {
        selfMute: true,
        selfDeaf: true,
      });

      voiceState = {
        connected: true,
        channelId: channel.id,
        channelName: channel.name || channel.id,
        selfDeaf: true,
        selfMute: true,
      };
      log(`Berhasil join voice channel: ${voiceState.channelName} (self-deaf & self-mute aktif)`);
      broadcastVoiceState();
      return;
    } catch (err) {
      logError(`Gagal join voice channel ${channelId} (percobaan ${attempt}/${retries}):`, err.message || err);
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    }
  }

  logError(`Gagal join voice channel ${channelId} setelah ${retries} percobaan.`);
}

async function leaveVoiceChannel() {
  if (voiceConnection) {
    try {
      voiceConnection.disconnect();
    } catch (err) {
      logError('Gagal leave voice channel:', err);
    }
    voiceConnection = null;
  }

  voiceState = {
    connected: false,
    channelId: null,
    channelName: null,
    selfDeaf: false,
    selfMute: false,
  };
  log('Voice channel ditinggalkan.');
  broadcastVoiceState();
}

async function rejoinVoiceChannel() {
  await leaveVoiceChannel();
  await joinVoiceChannel(voiceChannelId);
}

client.on('ready', () => {
  log(`Login berhasil sebagai ${client.user.tag} (ID: ${client.user.id})`);
  log('Sudah login ke Discord');
  applyPresence();

  if (voiceChannelId) {
    joinVoiceChannel(voiceChannelId);
  }

  if (heartbeatMinutes > 0) {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(() => {
      const uptime = formatUptime(Date.now() - startedAt);
      const ping = Math.round(client.ws.ping);
      log(`Aktif | Uptime: ${uptime} | WS Ping: ${ping}ms | Status: ${status} | Voice: ${voiceState.connected ? voiceState.channelName : '-'}`);
    }, heartbeatMinutes * 60 * 1000);
  }
});

client.on('shardReconnecting', (id) => {
  log(`Shard #${id} sedang menyambung ulang ke Discord Gateway...`);
});

client.on('shardResume', (id, replayedEvents) => {
  log(`Shard #${id} tersambung kembali (${replayedEvents} event diputar ulang).`);
  applyPresence();
});

client.on('shardDisconnect', (event, id) => {
  log(`Shard #${id} terputus (code: ${event.code}).`);
});

client.on('shardError', (error, id) => {
  logError(`Shard #${id} mengalami error:`, error.message || error);
});

client.on('error', (error) => {
  logError('Client error:', error.message || error);
});

client.on('warn', (info) => {
  log(`Warning: ${info}`);
});

function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  log(`Menerima sinyal ${signal}. Menutup koneksi Discord...`);

  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }

  if (voiceConnection) {
    try {
      voiceConnection.disconnect();
    } catch (err) {
      logError('Gagal leave voice channel saat shutdown:', err);
    }
    voiceConnection = null;
  }

  try {
    client.destroy();
  } catch (err) {
    logError('Gagal menutup client dengan bersih:', err);
  }

  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logError('Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (error) => {
  logError('Uncaught Exception:', error);
});

log('Menghubungkan ke Discord...');
client.login(token).catch((err) => {
  logError('Gagal login ke Discord. Pastikan DISCORD_TOKEN valid.', err.message || err);
  process.exit(1);
});

// ---------- Web server ----------

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const sessionSecret = process.env.SESSION_SECRET || 'discordstayer-default-secret-change-me';
app.use(
  session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, secure: false, maxAge: 24 * 60 * 60 * 1000 },
  }),
);

function requireAuth(req, res, next) {
  if (authPassword && !req.session.authenticated) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// Auth
app.post('/api/login', (req, res) => {
  if (!authPassword) {
    req.session.authenticated = true;
    return res.json({ ok: true });
  }
  if (req.body.password === authPassword) {
    req.session.authenticated = true;
    return res.json({ ok: true });
  }
  res.status(401).json({ error: 'Password salah' });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    res.json({ ok: true });
  });
});

app.get('/api/auth-status', (req, res) => {
  res.json({ authenticated: authPassword ? !!req.session.authenticated : true, passwordSet: !!authPassword });
});

// Voice state
app.get('/api/voice/state', requireAuth, (req, res) => {
  res.json(voiceState);
});

app.post('/api/voice/leave', requireAuth, async (req, res) => {
  await leaveVoiceChannel();
  res.json({ ok: true });
});

app.post('/api/voice/rejoin', requireAuth, async (req, res) => {
  await rejoinVoiceChannel();
  res.json({ ok: true });
});

const server = app.listen(webPort, webHost, () => {
  log(`Web interface berjalan di http://${webHost}:${webPort} (semua interface)`);
  log('Web interface sudah run');
});

const io = new Server(server, {
  cors: { origin: '*' },
});
global.io = io;

io.on('connection', (socket) => {
  socket.emit('voice:state', voiceState);

  socket.on('voice:leave', async () => {
    await leaveVoiceChannel();
  });

  socket.on('voice:rejoin', async () => {
    await rejoinVoiceChannel();
  });
});
