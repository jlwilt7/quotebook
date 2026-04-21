// Shared runtime: Supabase client, avatar map, misc helpers.
// Attached to window.QB so every page uses the same singleton client.

(function () {
  const cfg = window.QB_CONFIG || {};
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) {
    console.warn('[QB] Missing config.js — copy config.example.js and fill in your project details.');
  }

  const { createClient } = window.supabase;
  const client = (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY)
    ? createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
        realtime: { params: { eventsPerSecond: 20 } },
      })
    : null;

  // Avatars that the player can pick on join — index-addressable.
  const AVATARS = [
    { emoji: '🦊', color: '#FF6B9D' },
    { emoji: '🐻', color: '#FF9F43' },
    { emoji: '🐸', color: '#39FF14' },
    { emoji: '🦄', color: '#BF7FFF' },
    { emoji: '🐙', color: '#00E5FF' },
    { emoji: '🐺', color: '#FFE135' },
    { emoji: '🐨', color: '#FFB3D1' },
    { emoji: '🦁', color: '#FFA500' },
    { emoji: '🦋', color: '#87CEEB' },
    { emoji: '🐢', color: '#50C878' },
    { emoji: '🐳', color: '#4A90E2' },
    { emoji: '🐵', color: '#D2691E' },
    { emoji: '🦉', color: '#DEB887' },
    { emoji: '🦌', color: '#CD853F' },
    { emoji: '🦝', color: '#A0522D' },
    { emoji: '🦩', color: '#FF69B4' },
  ];

  // Map of known speaker names → emoji/color, used on the reveal screens.
  const AVATAR_BY_NAME = {
    Ed:      { emoji: '🦊', color: '#FF6B9D' },
    Jon:     { emoji: '🐻', color: '#FF9F43' },
    Dan:     { emoji: '🐸', color: '#39FF14' },
    Jeron:   { emoji: '🦄', color: '#BF7FFF' },
    Max:     { emoji: '🐙', color: '#00E5FF' },
    Jack:    { emoji: '🐺', color: '#FFE135' },
    Caleb:   { emoji: '🐨', color: '#FFB3D1' },
    Corbin:  { emoji: '🦁', color: '#FFA500' },
    Morgan:  { emoji: '🦋', color: '#87CEEB' },
    Shank:   { emoji: '🐢', color: '#50C878' },
    John:    { emoji: '🐳', color: '#4A90E2' },
    Tyler:   { emoji: '🐵', color: '#D2691E' },
    Owen:    { emoji: '🦉', color: '#DEB887' },
    Davis:   { emoji: '🦌', color: '#CD853F' },
    Matt:    { emoji: '🦝', color: '#A0522D' },
    Rory:    { emoji: '🐿️', color: '#DAA520' },
    Van:     { emoji: '🐗', color: '#8B4513' },
    Corban:  { emoji: '🐴', color: '#B8860B' },
    Gibby:   { emoji: '🦨', color: '#9370DB' },
    Erin:    { emoji: '🦩', color: '#FF69B4' },
    David:   { emoji: '🦇', color: '#6A5ACD' },
    Holly:   { emoji: '🐰', color: '#FFC0CB' },
    Jillian: { emoji: '🦢', color: '#FFB6C1' },
    Ruth:    { emoji: '🌷', color: '#DB7093' },
    Nick:    { emoji: '🐬', color: '#20B2AA' },
    Brian:   { emoji: '🐼', color: '#778899' },
    Fish:    { emoji: '🐟', color: '#5F9EA0' },
    Alex:    { emoji: '🦅', color: '#B22222' },
    Johnny:  { emoji: '🦊', color: '#E9967A' },
    Micah:   { emoji: '🦎', color: '#6B8E23' },
    James:   { emoji: '🦕', color: '#40E0D0' },
  };
  const DEFAULT_AVATAR = { emoji: '👤', color: '#888888' };

  window.QB = {
    supabase: client,
    AVATARS,
    AVATAR_BY_NAME,
    DEFAULT_AVATAR,
    avatarFor(name) { return AVATAR_BY_NAME[name] || DEFAULT_AVATAR; },
    playerStorageKey(code) { return 'qb-player:' + code; },
    getSavedPlayer(code) {
      try { return JSON.parse(localStorage.getItem(this.playerStorageKey(code))) || null; }
      catch { return null; }
    },
    savePlayer(code, player) {
      localStorage.setItem(this.playerStorageKey(code), JSON.stringify(player));
    },
    clearPlayer(code) { localStorage.removeItem(this.playerStorageKey(code)); },
    hostStorageKey(code) { return 'qb-host:' + code; },
    getSavedHost(code) {
      try { return JSON.parse(localStorage.getItem(this.hostStorageKey(code))) || null; }
      catch { return null; }
    },
    saveHost(code, data) {
      localStorage.setItem(this.hostStorageKey(code), JSON.stringify(data));
    },
  };
})();
