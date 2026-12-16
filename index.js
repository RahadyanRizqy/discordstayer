'use strict';

require('dotenv').config();
const { Client, CustomStatus } = require('discord.js-selfbot-v13');

const VALID_STATUSES = ['online', 'idle', 'dnd', 'invisible'];

const token = (process.env.DISCORD_TOKEN || '').trim();
const requestedStatus = (process.env.DISCORD_STATUS || 'online').trim().toLowerCase();
const status = VALID_STATUSES.includes(requestedStatus) ? requestedStatus : 'online';
const customStatusText = (process.env.CUSTOM_STATUS_TEXT || '').trim();
const customStatusEmoji = (process.env.CUSTOM_STATUS_EMOJI || '').trim();
const heartbeatMinutes = Math.max(0, Number(process.env.HEARTBEAT_MINUTES ?? 30) || 0);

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

let heartbeatTimer = null;
let isShuttingDown = false;
const startedAt = Date.now();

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

client.on('ready', () => {
  log(`Login berhasil sebagai ${client.user.tag} (ID: ${client.user.id})`);
  applyPresence();

  if (heartbeatMinutes > 0) {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(() => {
      const uptime = formatUptime(Date.now() - startedAt);
      const ping = Math.round(client.ws.ping);
      log(`Aktif | Uptime: ${uptime} | WS Ping: ${ping}ms | Status: ${status}`);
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
