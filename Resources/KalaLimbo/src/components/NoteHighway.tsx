import React, { useEffect, useMemo, useRef, useState } from 'react';
import { groupTabNotesIntoChords } from '../domain/notes';
import { getKalimbaPreset, getTineById, midiToNoteName } from '../domain/tuning';
import { KalimbaLayoutId, NotePracticeState, TabNote } from '../domain/types';

export const HIGHWAY_LOOK_AHEAD_SEC = 3.0;
export const HIGHWAY_LOOK_BEHIND_SEC = 0.5;

type NoteHighwayProps = {
  kalimbaLayout?: KalimbaLayoutId;
  tabNotes: readonly TabNote[];
  notePracticeStates: Readonly<Record<string, NotePracticeState>>;
  getSongTimeSec: () => number;
  isPlaying: boolean;
  onActiveTinesChange: (tineIds: ReadonlySet<string>) => void;
};

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return reduced;
}

function getNoteVisualTheme(
  note: TabNote,
  practiceState: NotePracticeState,
  isActiveNow: boolean,
): { fill: string; stroke: string; badge: string } {
  if (note.mappingStatus === 'unplayable') {
    return { fill: '#b45309', stroke: '#fde68a', badge: '⚠' };
  }
  if (practiceState === 'great') {
    return { fill: '#059669', stroke: '#a7f3d0', badge: '✓' };
  }
  if (practiceState === 'good') {
    return { fill: '#0d9488', stroke: '#99f6e4', badge: '✓' };
  }
  if (practiceState === 'missed') {
    return { fill: '#e11d48', stroke: '#fecdd3', badge: '✕' };
  }
  if (isActiveNow) {
    return { fill: '#f59e0b', stroke: '#fef9c3', badge: '●' };
  }
  if (practiceState === 'unscored') {
    return { fill: '#475569', stroke: '#e2e8f0', badge: '◈' };
  }
  if (note.mappingStatus === 'octave') {
    return { fill: '#2563eb', stroke: '#bfdbfe', badge: '↕' };
  }
  if (note.mappingStatus === 'approximate') {
    return { fill: '#7c3aed', stroke: '#ddd6fe', badge: '≈' };
  }
  return { fill: '#1a73e8', stroke: '#bae6fd', badge: '' };
}

function setsEqual(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

export const NoteHighway: React.FC<NoteHighwayProps> = ({
  kalimbaLayout = '17-c-major',
  tabNotes,
  notePracticeStates,
  getSongTimeSec,
  isPlaying,
  onActiveTinesChange,
}) => {
  const osReducedMotion = usePrefersReducedMotion();
  const [manualReducedMotion, setManualReducedMotion] = useState(false);
  const useStaticView = osReducedMotion || manualReducedMotion;

  const preset = getKalimbaPreset(kalimbaLayout);
  const tineCount = preset.tineCount;
  const centerIndex = preset.centerVisualIndex;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const notesRef = useRef<readonly TabNote[]>(tabNotes);
  const statesRef = useRef<Readonly<Record<string, NotePracticeState>>>(notePracticeStates);
  const activeSetRef = useRef<Set<string>>(new Set());

  notesRef.current = tabNotes;
  statesRef.current = notePracticeStates;

  const chordGroups = useMemo(() => groupTabNotesIntoChords(tabNotes), [tabNotes]);
  const chordGroupsRef = useRef(chordGroups);
  chordGroupsRef.current = chordGroups;

  const [staticSongTime, setStaticSongTime] = useState<number>(() => getSongTimeSec());

  useEffect(() => {
    setStaticSongTime(getSongTimeSec());
    if (!useStaticView) return;

    const updateStatic = () => {
      const t = getSongTimeSec();
      setStaticSongTime(t);
      const nextActive = new Set<string>();
      for (const n of notesRef.current) {
        if (
          n.tineId &&
          n.mappingStatus !== 'unplayable' &&
          t >= n.startSec - 0.04 &&
          t <= n.startSec + Math.max(0.12, Math.min(n.durationSec, 0.35))
        ) {
          nextActive.add(n.tineId);
        }
      }
      if (!setsEqual(activeSetRef.current, nextActive)) {
        activeSetRef.current = nextActive;
        onActiveTinesChange(nextActive);
      }
    };

    updateStatic();
    if (!isPlaying) return;
    const id = window.setInterval(updateStatic, 200);
    return () => window.clearInterval(id);
  }, [useStaticView, isPlaying, getSongTimeSec, onActiveTinesChange, tabNotes]);

  useEffect(() => {
    if (useStaticView) return;

    let rafId = 0;

    const renderFrame = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssWidth = canvas.clientWidth || tineCount * 50;
        const cssHeight = canvas.clientHeight || 280;
        const targetW = Math.round(cssWidth * dpr);
        const targetH = Math.round(cssHeight * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          const songTime = getSongTimeSec();
          const totalWindowSec = HIGHWAY_LOOK_AHEAD_SEC + HIGHWAY_LOOK_BEHIND_SEC;
          const pixelsPerSourceSecond = cssHeight / totalWindowSec;
          const hitLineY = HIGHWAY_LOOK_AHEAD_SEC * pixelsPerSourceSecond;

          // All lanes span 100% of cssWidth so they align 1:1 with the physical tines below at every viewport size
          const laneWidth = cssWidth / tineCount;

          // Deep studio stage gradient
          const bgGrad = ctx.createLinearGradient(0, 0, 0, cssHeight);
          bgGrad.addColorStop(0, '#0b1120');
          bgGrad.addColorStop(1, '#131d33');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, cssWidth, cssHeight);

          // Physical tine lanes
          for (let i = 0; i < tineCount; i++) {
            const x = i * laneWidth;
            const laneTine = preset.byVisualIndex.get(i);
            const isLowBass = laneTine ? laneTine.midi < 60 : false;
            const isRootC4On21 = tineCount === 21 && laneTine?.id === 'C4';

            if (i === centerIndex) {
              ctx.fillStyle = 'rgba(251, 191, 36, 0.1)';
              ctx.fillRect(x, 0, laneWidth, cssHeight);
            } else if (isLowBass) {
              ctx.fillStyle = 'rgba(245, 158, 11, 0.045)';
              ctx.fillRect(x, 0, laneWidth, cssHeight);
            } else if (isRootC4On21) {
              ctx.fillStyle = 'rgba(56, 189, 248, 0.055)';
              ctx.fillRect(x, 0, laneWidth, cssHeight);
            } else if (i % 2 === 1) {
              ctx.fillStyle = 'rgba(255, 255, 255, 0.022)';
              ctx.fillRect(x, 0, laneWidth, cssHeight);
            }
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, cssHeight);
            ctx.stroke();
          }

          // Time gridlines every 0.5 source seconds
          const minVisibleSec = Math.max(0, songTime - HIGHWAY_LOOK_BEHIND_SEC);
          const maxVisibleSec = songTime + HIGHWAY_LOOK_AHEAD_SEC;
          const firstGrid = Math.ceil(minVisibleSec * 2) / 2;
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
          ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
          ctx.font = '600 10px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'left';

          for (let g = firstGrid; g <= maxVisibleSec + 1e-6; g += 0.5) {
            const gy = hitLineY - (g - songTime) * pixelsPerSourceSecond;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.lineTo(cssWidth, gy);
            ctx.stroke();
            if (Math.abs(g - Math.round(g)) < 1e-4) {
              ctx.fillText(`${g.toFixed(0)}s`, 6, gy - 4);
            }
          }

          // Hit-line glow halo + crisp laser line
          const glowGrad = ctx.createLinearGradient(0, hitLineY - 12, 0, hitLineY + 12);
          glowGrad.addColorStop(0, 'rgba(251, 191, 36, 0)');
          glowGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.22)');
          glowGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
          ctx.fillStyle = glowGrad;
          ctx.fillRect(0, hitLineY - 12, cssWidth, 24);

          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(0, hitLineY);
          ctx.lineTo(cssWidth, hitLineY);
          ctx.stroke();

          // Chord horizontal connector bars
          for (const group of chordGroupsRef.current) {
            if (!group.isChord) continue;
            if (group.endSec < minVisibleSec || group.startSec > maxVisibleSec) continue;
            const playableLanes: number[] = [];
            for (const n of group.notes) {
              const t = n.tineId ? getTineById(n.tineId, kalimbaLayout) : undefined;
              if (t) playableLanes.push(t.visualIndex);
            }
            if (playableLanes.length >= 2) {
              const minLane = Math.min(...playableLanes);
              const maxLane = Math.max(...playableLanes);
              const cy = hitLineY - (group.startSec - songTime) * pixelsPerSourceSecond;
              ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.moveTo(minLane * laneWidth + laneWidth / 2, cy);
              ctx.lineTo(maxLane * laneWidth + laneWidth / 2, cy);
              ctx.stroke();
            }
          }

          const nextActiveTines = new Set<string>();
          const currentStates = statesRef.current;
          const unplayableCallouts: Array<{ yBottom: number; rawHeight: number; label: string }> = [];

          for (const note of notesRef.current) {
            const noteEnd = note.startSec + note.durationSec;
            if (noteEnd < minVisibleSec - 0.1 || note.startSec > maxVisibleSec + 0.1) {
              continue;
            }

            const isActiveNow =
              songTime >= note.startSec - 0.035 &&
              songTime <= note.startSec + Math.max(0.11, Math.min(note.durationSec, 0.35));

            const tine = note.tineId ? getTineById(note.tineId, kalimbaLayout) : undefined;
            if (isActiveNow && tine && note.mappingStatus !== 'unplayable') {
              nextActiveTines.add(tine.id);
            }

            const yBottom = hitLineY - (note.startSec - songTime) * pixelsPerSourceSecond;
            const rawHeight = Math.max(22, note.durationSec * pixelsPerSourceSecond);
            const yTop = yBottom - rawHeight;

            if (note.mappingStatus === 'unplayable' || !tine) {
              unplayableCallouts.push({
                yBottom,
                rawHeight,
                label: `⚠ ${midiToNoteName(note.originalMidi)}`,
              });
              continue;
            }

            const pState = currentStates[note.id] ?? 'pending';
            const theme = getNoteVisualTheme(note, pState, isActiveNow);

            const padX = Math.max(1.2, laneWidth * 0.08);
            const nx = tine.visualIndex * laneWidth + padX;
            const nw = Math.max(8, laneWidth - padX * 2);
            const radius = Math.min(8, nw / 2);

            ctx.fillStyle = theme.fill;
            ctx.strokeStyle = theme.stroke;
            ctx.lineWidth = isActiveNow ? 2.5 : 1.5;
            ctx.beginPath();
            ctx.roundRect(nx, yTop, nw, rawHeight, radius);
            ctx.fill();
            ctx.stroke();

            const labelText =
              nw < 24 ? tine.tab : theme.badge ? `${theme.badge}${tine.tab}` : tine.tab;
            ctx.fillStyle = '#ffffff';
            ctx.font = `700 ${nw < 24 ? 9 : 11}px system-ui, -apple-system, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(labelText, nx + nw / 2, yBottom - 6);
          }

          // Render unplayable warning callout pills in dedicated floating right-edge badge track
          for (const warn of unplayableCallouts) {
            const pillW = 66;
            const pillH = Math.max(22, warn.rawHeight);
            const wx = cssWidth - pillW - 6;
            const wy = warn.yBottom - pillH;
            ctx.fillStyle = 'rgba(180, 83, 9, 0.94)';
            ctx.strokeStyle = '#fde68a';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(wx, wy, pillW, pillH, 10);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#ffffff';
            ctx.font = '700 10px system-ui, -apple-system, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(warn.label, wx + pillW / 2, warn.yBottom - 6);
          }

          if (!setsEqual(activeSetRef.current, nextActiveTines)) {
            activeSetRef.current = nextActiveTines;
            onActiveTinesChange(nextActiveTines);
          }

          // Top translucent lane header strip
          ctx.fillStyle = 'rgba(11, 17, 32, 0.86)';
          ctx.fillRect(0, 0, cssWidth, 22);
          ctx.font = `700 ${laneWidth < 26 ? 9 : 10}px system-ui, -apple-system, sans-serif`;
          ctx.textAlign = 'center';
          for (const t of preset.tinesLeftToRight) {
            if (t.visualIndex === centerIndex) {
              ctx.fillStyle = '#fbbf24';
            } else if (t.midi < 60) {
              ctx.fillStyle = '#fcd34d';
            } else if (tineCount === 21 && t.id === 'C4') {
              ctx.fillStyle = '#7dd3fc';
            } else {
              ctx.fillStyle = '#94a3b8';
            }
            ctx.fillText(t.tab, t.visualIndex * laneWidth + laneWidth / 2, 15);
          }

          ctx.restore();
        }
      }

      if (isPlaying) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    useStaticView,
    isPlaying,
    getSongTimeSec,
    onActiveTinesChange,
    tabNotes,
    notePracticeStates,
    kalimbaLayout,
    preset,
    tineCount,
    centerIndex,
  ]);

  const upcomingStaticGroups = useMemo(() => {
    if (!useStaticView) return [];
    return chordGroups.filter(
      (g) =>
        g.endSec >= staticSongTime - HIGHWAY_LOOK_BEHIND_SEC &&
        g.startSec <= staticSongTime + HIGHWAY_LOOK_AHEAD_SEC + 2.0,
    );
  }, [useStaticView, chordGroups, staticSongTime]);

  return (
    <div className="highway-wrapper">
      <div className="highway-toolbar">
        <span className="highway-caption">
          <strong>Falling-Note Highway</strong> · {HIGHWAY_LOOK_AHEAD_SEC.toFixed(1)}s look-ahead ·{' '}
          {preset.shortLabel}
        </span>
        <label className="checkbox-label compact-toggle">
          <input
            type="checkbox"
            checked={useStaticView}
            disabled={osReducedMotion}
            onChange={(e) => setManualReducedMotion(e.target.checked)}
          />
          <span>
            Static list {osReducedMotion ? '(system reduced-motion)' : ''}
          </span>
        </label>
      </div>

      {useStaticView ? (
        <div
          className="static-highway-panel"
          data-testid="static-upcoming-notes"
          aria-label="Upcoming notes (reduced motion mode)"
        >
          {upcomingStaticGroups.length === 0 ? (
            <p className="empty-state-text">
              No upcoming notes within the current playback window ({staticSongTime.toFixed(1)} s).
            </p>
          ) : (
            <ul className="static-upcoming-list">
              {upcomingStaticGroups.map((g) => {
                const isNow =
                  staticSongTime >= g.startSec - 0.05 && staticSongTime <= g.endSec + 0.05;
                return (
                  <li
                    key={g.id}
                    className={`static-upcoming-item ${isNow ? 'static-item-now' : ''}`}
                  >
                    <span className="mono-time">{g.startSec.toFixed(2)}s</span>
                    <strong>
                      {g.notes
                        .map((n) => {
                          if (n.mappingStatus === 'unplayable' || !n.tineId) {
                            return `⚠ Unplayable (${midiToNoteName(n.originalMidi)})`;
                          }
                          const t = getTineById(n.tineId, kalimbaLayout);
                          return t ? `${t.tab} (${t.noteName})` : '?';
                        })
                        .join(' + ')}
                    </strong>
                    {isNow && <span className="badge badge-exact">● NOW</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="highway-canvas-container" data-testid="note-highway-canvas-wrap">
          <canvas
            ref={canvasRef}
            className="highway-canvas"
            role="img"
            aria-label={`Animated falling-note highway aligned with the ${tineCount} kalimba tines below`}
          />
        </div>
      )}
    </div>
  );
};
