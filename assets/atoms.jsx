// Shared React UI atoms (design-system primitives).
// Loaded via <script type="text/babel" src="assets/atoms.jsx"> on each page.
// Attaches components to window.QB.Atoms.

const { useState, useEffect, useMemo, useRef } = React;

function Avatar({ name, emoji, color, size = 48, animate = false }) {
  // Accept either a speaker name (uses AVATAR_BY_NAME) OR explicit emoji+color.
  const av = emoji && color ? { emoji, color } : window.QB.avatarFor(name);
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      background: `radial-gradient(circle at 35% 35%, ${av.color}cc, ${av.color}44)`,
      border: `3px solid ${av.color}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.5,
      animation: animate ? 'popIn 0.5s cubic-bezier(.17,.67,.35,1.2) both' : 'none',
      flexShrink: 0,
      boxShadow: `0 0 16px ${av.color}66`,
    }}>
      {av.emoji}
    </div>
  );
}

function Card({ children, style = {}, glow }) {
  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--card-border)',
      borderRadius: 24, padding: 24,
      backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
      boxShadow: glow ? `0 0 40px ${glow}33, 0 8px 32px rgba(0,0,0,0.4)` : '0 8px 32px rgba(0,0,0,0.4)',
      ...style,
    }}>{children}</div>
  );
}

function Btn({ children, onClick, variant = 'primary', size = 'md', style = {}, disabled = false }) {
  const [hover, setHover] = useState(false);
  const configs = {
    primary: { bg: '#FFE135', color: '#1a0a2e', shadow: 'rgba(255,225,53,0.4)' },
    pink:    { bg: '#FF6B9D', color: '#fff',    shadow: 'rgba(255,107,157,0.4)' },
    cyan:    { bg: '#00E5FF', color: '#1a0a2e', shadow: 'rgba(0,229,255,0.4)' },
    green:   { bg: '#39FF14', color: '#1a0a2e', shadow: 'rgba(57,255,20,0.4)' },
    ghost:   { bg: 'rgba(255,255,255,0.08)', color: 'var(--white)', shadow: 'transparent' },
  };
  const c = configs[variant] || configs.primary;
  const sizes = {
    sm: { padding: '8px 20px', fontSize: 14 },
    md: { padding: '14px 32px', fontSize: 17 },
    lg: { padding: '20px 48px', fontSize: 22 },
  };
  const s = sizes[size] || sizes.md;
  return (
    <button onClick={onClick} disabled={disabled}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      style={{
        background: c.bg, color: c.color, border: 'none', borderRadius: 99,
        fontFamily: 'Fredoka One', ...s, cursor: disabled ? 'not-allowed' : 'pointer',
        fontWeight: 400, letterSpacing: 0.5,
        transform: hover && !disabled ? 'translateY(-3px) scale(1.03)' : 'none',
        boxShadow: hover && !disabled ? `0 8px 24px ${c.shadow}` : `0 4px 12px ${c.shadow}`,
        transition: 'all 0.15s ease', opacity: disabled ? 0.5 : 1,
        ...style,
      }}>{children}</button>
  );
}

function Screen({ children, bg, style = {} }) {
  const bgStyle = bg === 'radial'
    ? { background: 'radial-gradient(ellipse at 50% 0%, #2a1060 0%, var(--bg) 70%)' }
    : bg === 'party'
      ? { background: 'linear-gradient(135deg, #1a0a2e 0%, #0d0720 50%, #0a1a2e 100%)' }
      : {};
  return (
    <div style={{
      width: '100%', minHeight: '100vh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', position: 'relative',
      padding: 24, overflow: 'hidden', animation: 'fadeIn 0.3s ease-out',
      ...bgStyle, ...style,
    }}>
      <div style={{
        position: 'absolute', width: 500, height: 500, borderRadius: '50%',
        background: 'radial-gradient(circle, #BF7FFF11 0%, transparent 70%)',
        top: -100, right: -100, animation: 'bgPulse 4s ease-in-out infinite', pointerEvents: 'none',
      }}/>
      <div style={{
        position: 'absolute', width: 400, height: 400, borderRadius: '50%',
        background: 'radial-gradient(circle, #00E5FF0a 0%, transparent 70%)',
        bottom: -80, left: -80, animation: 'bgPulse 5s ease-in-out infinite 1s', pointerEvents: 'none',
      }}/>
      {children}
    </div>
  );
}

function Confetti({ active }) {
  const pieces = useMemo(() => Array.from({ length: 80 }, (_, i) => ({
    id: i,
    x: Math.random() * 100,
    color: ['#FFE135','#FF6B9D','#00E5FF','#39FF14','#BF7FFF','#FF9F43'][Math.floor(Math.random()*6)],
    size: 8 + Math.random() * 10,
    delay: Math.random() * 1.2,
    dur: 2.5 + Math.random() * 2,
    shape: Math.random() > 0.5 ? 'circle' : 'rect',
  })), [active]);
  if (!active) return null;
  return (
    <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 999, overflow: 'hidden' }}>
      {pieces.map(p => (
        <div key={p.id} style={{
          position: 'absolute', left: `${p.x}%`, top: '-20px',
          width: p.size, height: p.size, background: p.color,
          borderRadius: p.shape === 'circle' ? '50%' : '2px',
          animation: `confettiFall ${p.dur}s ${p.delay}s ease-in forwards`,
        }}/>
      ))}
    </div>
  );
}

function FloatingPoints({ points, x, y }) {
  return (
    <div style={{
      position: 'fixed', left: x, top: y, fontSize: 40, fontFamily: 'Fredoka One',
      color: '#FFE135', animation: 'floatUp 1.2s ease-out forwards', pointerEvents: 'none',
      zIndex: 1000, textShadow: '0 0 20px rgba(255,225,53,0.8)',
    }}>+{points}</div>
  );
}

// Timer that derives its remaining time from a wall-clock start timestamp,
// so it stays in sync across host + players even if one loads late.
function TimerBar({ startedAt, duration = 20 }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(i);
  }, []);
  const startMs = startedAt ? new Date(startedAt).getTime() : Date.now();
  const elapsed = Math.max(0, (now - startMs) / 1000);
  const timeLeft = Math.max(0, Math.ceil(duration - elapsed));
  const pct = Math.max(0, Math.min(100, ((duration - elapsed) / duration) * 100));
  const color = pct > 60 ? '#39FF14' : pct > 30 ? '#FFE135' : '#FF6B9D';
  return (
    <div style={{ width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 14, color: 'var(--muted)' }}>
        <span>Time left</span>
        <span style={{ fontFamily: 'Fredoka One', fontSize: 20, color, transition: 'color 0.3s' }}>{timeLeft}s</span>
      </div>
      <div style={{ height: 12, background: 'rgba(255,255,255,0.1)', borderRadius: 99, overflow: 'hidden' }}>
        <div style={{
          height: '100%', width: `${pct}%`, borderRadius: 99,
          background: `linear-gradient(90deg, ${color}, ${color}cc)`,
          transition: 'width 0.25s linear, background 0.3s',
          boxShadow: `0 0 12px ${color}88`,
        }}/>
      </div>
    </div>
  );
}

function Spinner({ size = 24, color = '#FFE135' }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      border: `3px solid ${color}22`, borderTopColor: color,
      animation: 'spin 0.8s linear infinite',
    }}/>
  );
}

function Stat({ big, label, color = '#FFE135' }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{
        fontFamily: 'Fredoka One', fontSize: 44, color,
        textShadow: `0 0 24px ${color}66`, lineHeight: 1,
      }}>{big}</div>
      <div style={{
        fontSize: 11, fontWeight: 800, letterSpacing: 2,
        textTransform: 'uppercase', color: 'var(--muted)', marginTop: 4,
      }}>{label}</div>
    </div>
  );
}

window.QB.Atoms = { Avatar, Card, Btn, Screen, Confetti, FloatingPoints, TimerBar, Spinner, Stat };
