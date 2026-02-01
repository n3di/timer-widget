'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import styles from './timer-widget.module.css';

type Phase = 'hidden' | 'in' | 'hold' | 'out';

const ANIM_MS = 450; // musi odpowiadać CSS (slideUp/slideDown)

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function parseIntSafe(value: string | null, fallback: number) {
  const n = value ? Number.parseInt(value, 10) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

export default function TimerWidget() {
  const params = useSearchParams();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const timerRef = useRef<number | null>(null);
  const holdRef = useRef<number | null>(null);
  const outRef = useRef<number | null>(null);

  const isPlayingRef = useRef(false);

  const [phase, setPhase] = useState<Phase>('hidden');

  const config = useMemo(() => {
    const interval = clamp(parseIntSafe(params.get('interval'), 60), 5, 3600);
    const jitter = clamp(parseIntSafe(params.get('jitter'), 0), 0, 300);
    const startDelay = clamp(parseIntSafe(params.get('start'), 0), 0, 3600);

    const immediate = (params.get('immediate') ?? '0') === '1';

    // UWAGA: src musi być URL dostępny z przeglądarki (np. z folderu public/)
    const src = params.get('src') ?? '/widgets/eneba.webm';

    // Autoplay zwykle wymaga muted (zwłaszcza w Chromium/OBS)
    const muted = (params.get('muted') ?? '1') !== '0';

    return { interval, jitter, startDelay, immediate, src, muted };
  }, [params]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;

    v.muted = config.muted;
    v.playsInline = true;
    v.preload = 'auto';

    const clearAll = () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (holdRef.current) window.clearTimeout(holdRef.current);
      if (outRef.current) window.clearTimeout(outRef.current);
      timerRef.current = holdRef.current = outRef.current = null;
    };

    const scheduleNext = (baseSec: number) => {
      const extra = config.jitter
        ? Math.floor(Math.random() * (config.jitter + 1))
        : 0;

      clearAll();
      timerRef.current = window.setTimeout(
        () => {
          void triggerPlay();
        },
        (baseSec + extra) * 1000,
      );
    };

    const triggerPlay = async () => {
      if (isPlayingRef.current) return;
      isPlayingRef.current = true;

      try {
        setPhase('in');

        // restart
        try {
          v.pause();
          v.currentTime = 0;
        } catch {
          // ignore
        }

        await v.play();

        // po wejściu -> hold
        holdRef.current = window.setTimeout(() => {
          setPhase('hold');
        }, ANIM_MS + 20);
      } catch {
        // autoplay blokada / błąd
        isPlayingRef.current = false;
        setPhase('hidden');
        scheduleNext(config.interval);
      }
    };

    const finishAndSchedule = () => {
      setPhase('out');

      outRef.current = window.setTimeout(() => {
        setPhase('hidden');
        isPlayingRef.current = false;
        scheduleNext(config.interval);
      }, ANIM_MS + 20);
    };

    const onEnded = () => finishAndSchedule();

    const onError = () => {
      // gdy plik nie wczyta się lub padnie dekoder
      isPlayingRef.current = false;
      setPhase('hidden');
      scheduleNext(config.interval);
    };

    v.addEventListener('ended', onEnded);
    v.addEventListener('error', onError);

    // Start
    if (config.immediate) {
      timerRef.current = window.setTimeout(() => void triggerPlay(), 300);
    } else {
      scheduleNext(config.startDelay);
    }

    return () => {
      clearAll();
      v.removeEventListener('ended', onEnded);
      v.removeEventListener('error', onError);
    };
  }, [
    config.interval,
    config.jitter,
    config.startDelay,
    config.immediate,
    config.muted,
    config.src,
  ]);

  const wrapperClass =
    phase === 'hidden'
      ? styles.wrapper
      : `${styles.wrapper} ${
          phase === 'in'
            ? styles.in
            : phase === 'hold'
              ? styles.hold
              : styles.out
        }`;

  return (
    <div className={styles.stage}>
      <div className={wrapperClass}>
        <video
          ref={videoRef}
          src={config.src}
          className={styles.video}
          style={{ display: phase === 'hidden' ? 'none' : 'block' }}
        />
      </div>
    </div>
  );
}
