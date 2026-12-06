import { useCallback, useEffect, useState } from 'react';

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface LockableOrientation {
  lock?: (orientation: string) => Promise<void>;
}

function readIsFullscreen(): boolean {
  const doc = document as WebkitDocument;
  return Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
}

function readIsPortrait(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth;
}

export function useDisplayControls() {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => readIsFullscreen());
  const [isPortrait, setIsPortrait] = useState<boolean>(() => readIsPortrait());
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);

  const tryLockLandscape = useCallback(async () => {
    try {
      const orientation = screen.orientation as unknown as LockableOrientation | undefined;
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Orientation lock requires fullscreen on mobile or is unsupported on desktop; safe to ignore
    }
  }, []);

  useEffect(() => {
    const syncState = () => {
      const fs = readIsFullscreen();
      setIsFullscreen(fs);
      setIsPortrait(readIsPortrait());
      if (fs) {
        void tryLockLandscape();
      }
    };

    syncState();
    void tryLockLandscape();

    window.addEventListener('resize', syncState);
    window.addEventListener('orientationchange', syncState);
    document.addEventListener('fullscreenchange', syncState);
    document.addEventListener('webkitfullscreenchange', syncState);
    screen.orientation?.addEventListener?.('change', syncState);

    return () => {
      window.removeEventListener('resize', syncState);
      window.removeEventListener('orientationchange', syncState);
      document.removeEventListener('fullscreenchange', syncState);
      document.removeEventListener('webkitfullscreenchange', syncState);
      screen.orientation?.removeEventListener?.('change', syncState);
    };
  }, [tryLockLandscape]);

  const enterFullscreenAndLock = useCallback(async () => {
    setFullscreenError(null);
    const root = document.documentElement as WebkitElement;
    try {
      if (!readIsFullscreen()) {
        if (typeof root.requestFullscreen === 'function') {
          await root.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
        } else if (typeof root.webkitRequestFullscreen === 'function') {
          await root.webkitRequestFullscreen();
        } else {
          setFullscreenError('Fullscreen is not supported in this browser.');
          return;
        }
      }
      await tryLockLandscape();
      setIsFullscreen(readIsFullscreen());
      setIsPortrait(readIsPortrait());
    } catch {
      setFullscreenError('Fullscreen blocked by browser or frame permissions. Try opening in a full tab.');
    }
  }, [tryLockLandscape]);

  const exitFullscreen = useCallback(async () => {
    setFullscreenError(null);
    const doc = document as WebkitDocument;
    try {
      if (typeof document.exitFullscreen === 'function' && document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (typeof doc.webkitExitFullscreen === 'function' && doc.webkitFullscreenElement) {
        await doc.webkitExitFullscreen();
      }
      setIsFullscreen(readIsFullscreen());
    } catch {
      // ignore exit failure
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (readIsFullscreen()) {
      await exitFullscreen();
    } else {
      await enterFullscreenAndLock();
    }
  }, [enterFullscreenAndLock, exitFullscreen]);

  const clearFullscreenError = useCallback(() => setFullscreenError(null), []);

  return {
    isFullscreen,
    isPortrait,
    fullscreenError,
    enterFullscreenAndLock,
    exitFullscreen,
    toggleFullscreen,
    clearFullscreenError,
  };
}
