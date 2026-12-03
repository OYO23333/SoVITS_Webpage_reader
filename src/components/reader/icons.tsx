export function ReadIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path
        d="M6 3h12v18H6z M9 7h6 M9 11h6 M9 15h3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path d="M17 13v5l2-1.5 2 1.5v-5" fill="currentColor" />
    </svg>
  );
}

export function SettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        d="M4 6h9 M17 6h3 M4 12h3 M11 12h9 M4 18h9 M17 18h3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle cx="15" cy="6" r="2" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="9" cy="12" r="2" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="15" cy="18" r="2" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

export function PlayIcon({ playing = false }: { playing?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      {playing ? (
        <path d="M7 5h3v14H7z M14 5h3v14h-3z" fill="currentColor" />
      ) : (
        <path d="m8 5 11 7-11 7z" fill="currentColor" />
      )}
    </svg>
  );
}

export function StopIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
    </svg>
  );
}

export function ArrowIcon({ direction }: { direction: "previous" | "next" }) {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <path
        d={direction === "previous" ? "m16 5-9 7 9 7 M6 5v14" : "m8 5 9 7-9 7 M18 5v14"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        d="m6 6 12 12 M18 6 6 18"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function VolumeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M4 9h4l5-4v14l-5-4H4z M17 8a6 6 0 0 1 0 8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}
