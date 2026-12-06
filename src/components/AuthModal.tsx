import { FormEvent, useState } from 'react';
import { AccountProfile } from '../game/types';

interface AuthModalProps {
  onAuthenticated: (token: string, profile: AccountProfile) => void;
  onOfflineGuest: (callsign?: string) => void;
}

export function AuthModal({ onAuthenticated, onOfflineGuest }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json()) as { token?: string; profile?: AccountProfile; error?: string };
      if (!res.ok || !data.token || !data.profile) {
        setError(data.error || 'Authentication failed.');
        return;
      }
      onAuthenticated(data.token, data.profile);
    } catch {
      setError('Unable to reach server. Use Play Offline / LAN Guest below if you have no internet.');
    } finally {
      setLoading(false);
    }
  };

  const handleGuestPlay = async () => {
    setError(null);
    setGuestLoading(true);
    const callsign = username.trim() || undefined;
    try {
      const res = await fetch('/api/auth/guest', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: callsign }),
      });
      const data = (await res.json()) as { token?: string; profile?: AccountProfile };
      if (res.ok && data.token && data.profile) {
        onAuthenticated(data.token, data.profile);
        return;
      }
    } catch {
      // Offline without local server: launch pure local guest profile
    } finally {
      setGuestLoading(false);
    }
    onOfflineGuest(callsign);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-md bg-[#12161e]/95 border border-white/18 rounded-2xl px-8 py-6 shadow-2xl max-h-[94vh] overflow-y-auto">
        <div className="text-center mb-5">
          <h1
            className="font-display text-3xl font-bold tracking-wider text-white"
            style={{ textShadow: '0 0 14px rgba(56, 189, 248, 0.85)' }}
          >
            CIVIL WAR
          </h1>
          <div className="text-xs font-bold tracking-wider text-white mt-1">
            {mode === 'login' ? 'ACCOUNT LOGIN' : 'CREATE ACCOUNT'}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username (or Callsign for LAN)"
            autoComplete="username"
            required
            className="w-full px-4 py-2.5 text-sm bg-[#191e27] border border-white/15 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400"
          />

          <div className="relative">
            <input
              type={showPass ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              className="w-full px-4 py-2.5 pr-16 text-sm bg-[#191e27] border border-white/15 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              onClick={() => setShowPass((s) => !s)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
            >
              {showPass ? 'HIDE' : 'SHOW'}
            </button>
          </div>

          {mode === 'register' && (
            <input
              type={showPass ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm Password"
              autoComplete="new-password"
              required
              className="w-full px-4 py-2.5 text-sm bg-[#191e27] border border-white/15 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400"
            />
          )}

          {error && (
            <div className="text-xs text-rose-300 bg-rose-950/70 border border-rose-500/40 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div className="text-right text-xs text-slate-300 pt-0.5">
            {mode === 'login' ? (
              <>
                No account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                >
                  Create here!
                </button>
              </>
            ) : (
              <>
                Have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                >
                  Login
                </button>
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || guestLoading}
            className="w-full py-3 mt-1 rounded-xl bg-[#47b849] hover:bg-[#52c954] disabled:opacity-60 text-white font-display font-bold tracking-wide text-sm transition-colors cursor-pointer"
          >
            {loading ? 'SYNCING...' : mode === 'login' ? 'LOGIN' : 'CREATE ACCOUNT'}
          </button>
        </form>

        <div className="mt-3 pt-3 border-t border-white/12">
          <button
            type="button"
            disabled={loading || guestLoading}
            onClick={() => {
              void handleGuestPlay();
            }}
            className="w-full py-2.5 rounded-xl bg-[#273847] hover:bg-[#31475b] disabled:opacity-60 border border-cyan-400/40 text-cyan-200 font-display font-bold tracking-wide text-xs transition-colors cursor-pointer"
          >
            {guestLoading ? 'STARTING...' : 'PLAY OFFLINE / LAN GUEST (NO PASSWORD)'}
          </button>
        </div>
      </div>
    </div>
  );
}
