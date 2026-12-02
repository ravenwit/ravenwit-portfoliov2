import React, { useCallback, useEffect, useState } from 'react';
import { getKalimbaPreset, getTineByKeyCode } from '../domain/tuning';
import { KalimbaLayoutId, Tine } from '../domain/types';

type KalimbaSvgProps = {
  kalimbaLayout?: KalimbaLayoutId;
  activeSongTineIds: ReadonlySet<string>;
  onUserTriggerTine: (tine: Tine) => void;
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export const KalimbaSvg: React.FC<KalimbaSvgProps> = ({
  kalimbaLayout = '17-c-major',
  activeSongTineIds,
  onUserTriggerTine,
}) => {
  const [userPressedIds, setUserPressedIds] = useState<Set<string>>(() => new Set());
  const [thumbZoom, setThumbZoom] = useState(false);

  const preset = getKalimbaPreset(kalimbaLayout);
  const tineCount = preset.tineCount;
  const centerIndex = preset.centerVisualIndex;
  const svgWidth = tineCount * 50;

  const flashUserTine = useCallback((tineId: string) => {
    setUserPressedIds((prev) => {
      const next = new Set(prev);
      next.add(tineId);
      return next;
    });
    window.setTimeout(() => {
      setUserPressedIds((prev) => {
        if (!prev.has(tineId)) return prev;
        const next = new Set(prev);
        next.delete(tineId);
        return next;
      });
    }, 180);
  }, []);

  const handleActivateTine = useCallback(
    (tine: Tine) => {
      flashUserTine(tine.id);
      onUserTriggerTine(tine);
    },
    [flashUserTine, onUserTriggerTine],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;

      const tine = getTineByKeyCode(e.code, kalimbaLayout);
      if (!tine) return;

      e.preventDefault();
      handleActivateTine(tine);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handleActivateTine, kalimbaLayout]);

  return (
    <div
      className={`kalimba-instrument-wrap kalimba-count-${tineCount}`}
      style={{ '--tine-count': tineCount } as React.CSSProperties}
      aria-label={`${tineCount}-tine C-major virtual kalimba`}
    >
      <div className="kalimba-legend-bar">
        {tineCount === 21 ? (
          <span>
            <strong>21-Tine C Major</strong> · Center <code>F3 (4.)</code> ·{' '}
            <code>4.–7.</code> F3–B3 · <code>1–7</code> C4–B4 · <code>^1–^7</code> C5–B5 ·{' '}
            <code>^^1–^^3</code> C6–E6 · Keys <code>Z–V, 1–9, Q–I</code>
          </span>
        ) : (
          <span>
            <strong>17-Tine C Major</strong> · Center <code>C4</code> · <code>1–7</code> C4–B4 ·{' '}
            <code>^1–^7</code> C5–B5 · <code>^^1–^^3</code> C6–E6 · Keys <code>1–9, Q–I</code>
          </span>
        )}
        <button
          type="button"
          className={`btn btn-sm mobile-zoom-toggle ${thumbZoom ? 'btn-primary' : 'btn-tonal'}`}
          aria-pressed={thumbZoom}
          onClick={() => setThumbZoom((v) => !v)}
        >
          {thumbZoom ? `⇄ Fit all ${tineCount} tines` : '🔍 Comfort Thumb Zoom'}
        </button>
      </div>

      <div className={`kalimba-board-scroller ${thumbZoom ? 'kalimba-zoom-active' : ''}`}>
        <div className="kalimba-board">
          <svg
            className="kalimba-svg-backdrop"
            viewBox={`0 0 ${svgWidth} 186`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="woodGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#6b3d1c" />
                <stop offset="55%" stopColor="#4c2911" />
                <stop offset="100%" stopColor="#321908" />
              </linearGradient>
              <linearGradient id="bridgeMetal" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#e2e8f0" />
                <stop offset="50%" stopColor="#94a3b8" />
                <stop offset="100%" stopColor="#475569" />
              </linearGradient>
              <linearGradient id="tineMetal" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#cbd5e1" />
                <stop offset="48%" stopColor="#ffffff" />
                <stop offset="100%" stopColor="#94a3b8" />
              </linearGradient>
              <linearGradient id="tineBassMetal" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#fde68a" />
                <stop offset="50%" stopColor="#fffbeb" />
                <stop offset="100%" stopColor="#d4a373" />
              </linearGradient>
              <linearGradient id="tineActive" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="100%" stopColor="#f59e0b" />
              </linearGradient>
              <linearGradient id="tineUser" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#a7f3d0" />
                <stop offset="100%" stopColor="#10b981" />
              </linearGradient>
            </defs>

            {/* Acoustic wood body + warm rim */}
            <rect x="0" y="0" width={svgWidth} height="186" rx="14" fill="url(#woodGrad)" />
            {/* Wooden zither pillow + metallic pressure bar */}
            <rect x="0" y="4" width={svgWidth} height="7" fill="#3a1d09" />
            <rect x="0" y="11" width={svgWidth} height="8" fill="url(#bridgeMetal)" />
            {/* Soundhole rosette */}
            <circle
              cx={svgWidth / 2}
              cy="156"
              r="26"
              fill="#170b03"
              stroke="#9b6637"
              strokeWidth="3.5"
            />
            <circle
              cx={svgWidth / 2}
              cy="156"
              r="31"
              fill="none"
              stroke="#c99563"
              strokeWidth="1"
              opacity="0.55"
            />

            {preset.tinesLeftToRight.map((tine) => {
              const laneWidth = 50;
              const xCenter = tine.visualIndex * laneWidth + laneWidth / 2;
              const distFromCenter = Math.abs(tine.visualIndex - centerIndex);
              const tineHeight = 152 - distFromCenter * (67.2 / centerIndex);
              const isSongHit = activeSongTineIds.has(tine.id);
              const isUserHit = userPressedIds.has(tine.id);
              const isLowBass = tine.midi < 60;
              const fill = isUserHit
                ? 'url(#tineUser)'
                : isSongHit
                  ? 'url(#tineActive)'
                  : isLowBass
                    ? 'url(#tineBassMetal)'
                    : 'url(#tineMetal)';

              return (
                <g key={tine.id}>
                  {/* Subtle drop shadow on wood */}
                  <rect
                    x={xCenter - 12}
                    y={19}
                    width={26}
                    height={tineHeight}
                    rx={9}
                    fill="rgba(0,0,0,0.34)"
                  />
                  {/* Tine blade */}
                  <rect
                    x={xCenter - 13}
                    y={16}
                    width={26}
                    height={tineHeight}
                    rx={9}
                    fill={fill}
                    stroke={isSongHit || isUserHit ? '#ffffff' : isLowBass ? '#b45309' : '#64748b'}
                    strokeWidth={isSongHit || isUserHit ? 2.2 : 1}
                  />
                </g>
              );
            })}
          </svg>

          {/* Accessible interactive tine buttons ordered strictly by visualIndex 0..tineCount-1 */}
          <div className="kalimba-tines-grid" role="group" aria-label="Playable kalimba tines">
            {preset.tinesLeftToRight.map((tine) => {
              const isSongHit = activeSongTineIds.has(tine.id);
              const isUserHit = userPressedIds.has(tine.id);
              const isCenter = tine.visualIndex === centerIndex;
              const isLowBass = tine.midi < 60;
              const isRootC4On21 = tineCount === 21 && tine.id === 'C4';

              return (
                <button
                  key={tine.id}
                  type="button"
                  className={[
                    'tine-btn',
                    isCenter ? 'tine-btn-center' : '',
                    isLowBass && !isCenter ? 'tine-btn-bass' : '',
                    isRootC4On21 ? 'tine-btn-root-c' : '',
                    isSongHit ? 'tine-btn-song-active' : '',
                    isUserHit ? 'tine-btn-user-active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-label={tine.ariaLabel}
                  aria-pressed={isUserHit}
                  data-testid={`tine-btn-${tine.id}`}
                  data-visual-index={tine.visualIndex}
                  onClick={() => handleActivateTine(tine)}
                >
                  <span className="tine-tab-label">{tine.tab}</span>
                  <span className="tine-note-label">{tine.noteName}</span>
                  <kbd className="tine-key-badge" title={`Physical key ${tine.keyCode}`}>
                    {tine.keyLabel}
                  </kbd>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
