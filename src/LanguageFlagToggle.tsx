import { useId } from 'react';
import type { Language } from './catalog';
import { playSound } from './soundManager';

export function ThaiFlagCircle() {
  const clipId = useId();
  return (
    <svg viewBox="0 0 36 36" width="32" height="32" aria-hidden="true" className="flag-svg">
      <defs>
        <clipPath id={clipId}>
          <circle cx="18" cy="18" r="17" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="36" height="6" fill="#A51931" />
        <rect x="0" y="6" width="36" height="6" fill="#F4F5F8" />
        <rect x="0" y="12" width="36" height="12" fill="#2D2A4A" />
        <rect x="0" y="24" width="36" height="6" fill="#F4F5F8" />
        <rect x="0" y="30" width="36" height="6" fill="#A51931" />
        <ellipse cx="14" cy="9" rx="11" ry="5" fill="#ffffff" opacity="0.22" />
      </g>
      <circle cx="18" cy="18" r="17" fill="none" stroke="rgba(46,59,43,0.18)" strokeWidth="1.2" />
    </svg>
  );
}

export function UsFlagCircle() {
  const clipId = useId();
  const stripes = Array.from({ length: 13 }, (_, idx) => idx);
  const starPositions: [number, number][] = [
    [3.2, 3.2], [7.2, 3.2], [11.2, 3.2], [15.2, 3.2],
    [5.2, 6.2], [9.2, 6.2], [13.2, 6.2],
    [3.2, 9.2], [7.2, 9.2], [11.2, 9.2], [15.2, 9.2],
    [5.2, 12.2], [9.2, 12.2], [13.2, 12.2],
    [3.2, 15.2], [7.2, 15.2], [11.2, 15.2], [15.2, 15.2],
  ];
  return (
    <svg viewBox="0 0 36 36" width="32" height="32" aria-hidden="true" className="flag-svg">
      <defs>
        <clipPath id={clipId}>
          <circle cx="18" cy="18" r="17" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="36" height="36" fill="#FFFFFF" />
        {stripes.map(idx =>
          idx % 2 === 0 ? (
            <rect key={idx} x="0" y={idx * (36 / 13)} width="36" height={36 / 13 + 0.2} fill="#B22234" />
          ) : null
        )}
        <rect x="0" y="0" width="18" height={7 * (36 / 13)} fill="#3C3B6E" />
        {starPositions.map(([cx, cy], i) => (
          <circle key={i} cx={cx} cy={cy} r="1.05" fill="#FFFFFF" />
        ))}
        <ellipse cx="14" cy="9" rx="11" ry="5" fill="#ffffff" opacity="0.2" />
      </g>
      <circle cx="18" cy="18" r="17" fill="none" stroke="rgba(46,59,43,0.18)" strokeWidth="1.2" />
    </svg>
  );
}

export default function LanguageFlagToggle({
  language,
  onChange,
  disabled = false,
  compact = false,
  showLabel = false,
}: {
  language: Language;
  onChange: (lang: Language) => void;
  disabled?: boolean;
  compact?: boolean;
  showLabel?: boolean;
}) {
  return (
    <div
      className={'lang-flag-toggle' + (compact ? ' compact' : '')}
      role="group"
      aria-label={language === 'th' ? 'เลือกภาษา' : 'Select language'}
      data-testid="language-flag-toggle"
    >
      <button
        type="button"
        className={'flag-btn' + (language === 'th' ? ' active' : '')}
        aria-pressed={language === 'th'}
        aria-label="ภาษาไทย (Thai)"
        title="ภาษาไทย (Thai)"
        disabled={disabled}
        data-testid="lang-btn-th"
        onClick={() => {
          playSound('ui_switch');
          onChange('th');
        }}
      >
        <ThaiFlagCircle />
        {showLabel && <span className="flag-btn-label">ไทย</span>}
      </button>
      <button
        type="button"
        className={'flag-btn' + (language === 'en' ? ' active' : '')}
        aria-pressed={language === 'en'}
        aria-label="English (US)"
        title="English (US)"
        disabled={disabled}
        data-testid="lang-btn-en"
        onClick={() => {
          playSound('ui_switch');
          onChange('en');
        }}
      >
        <UsFlagCircle />
        {showLabel && <span className="flag-btn-label">English</span>}
      </button>
    </div>
  );
}
