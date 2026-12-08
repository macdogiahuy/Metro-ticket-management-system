import type { ReactNode } from 'react';

export type IconName =
  | 'arrow' | 'calendar' | 'card' | 'check' | 'chevron' | 'clock' | 'close'
  | 'compass' | 'facebook' | 'help' | 'instagram' | 'location' | 'mail' | 'map'
  | 'menu' | 'minus' | 'phone' | 'plus' | 'route' | 'search' | 'shield' | 'swap'
  | 'ticket' | 'train' | 'user' | 'wheelchair' | 'youtube';

const paths: Record<IconName, ReactNode> = {
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
  card: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  chevron: <path d="m9 18 6-6-6-6" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
  compass: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" /></>,
  facebook: <path d="M14 8h3V4h-3c-3 0-5 2-5 5v3H6v4h3v6h4v-6h3l1-4h-4V9c0-.6.4-1 1-1Z" />,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.8 9a2.5 2.5 0 1 1 3.2 2.4c-.8.3-1 1-1 1.6M12 17h.01" /></>,
  instagram: <><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M17.5 6.5h.01" /></>,
  location: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z" /><path d="M9 3v15M15 6v15" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  minus: <path d="M5 12h14" />,
  phone: <path d="M8 3H5a2 2 0 0 0-2 2c0 9 7 16 16 16a2 2 0 0 0 2-2v-3l-4-1-2 2c-4-2-6-4-8-8l2-2-1-4Z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  route: <><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h3a3 3 0 0 0 3-3V9a3 3 0 0 1 3-3" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  shield: <path d="M12 3 4 6v5c0 5 3.4 8.5 8 10 4.6-1.5 8-5 8-10V6l-8-3Z" />,
  swap: <path d="m7 7 3-3 3 3M10 4v16m7-3-3 3-3-3M14 20V4" />,
  ticket: <path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4V6Z" />,
  train: <><rect x="5" y="3" width="14" height="16" rx="3" /><path d="M8 22l2-3M16 19l2 3M5 12h14M8 7h8M9 16h.01M15 16h.01" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  wheelchair: <><circle cx="10" cy="5" r="2" /><path d="M10 8v6h5l3 5M8 11a5 5 0 1 0 6 7" /></>,
  youtube: <><rect x="3" y="6" width="18" height="13" rx="4" /><path d="m10 10 5 3-5 3v-6Z" /></>,
};

export function Icon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

/** Exact Lotus Logo from Figma Make (`Vietnam Metro Platform`). */
export function Logo({ inverse = false }: { inverse?: boolean }) {
  return (
    <div className={`logo ${inverse ? 'logo--inverse' : ''}`}>
      <span className="logo-mark" aria-hidden="true">
        <span className="lotus l1" />
        <span className="lotus l2" />
        <span className="lotus l3" />
      </span>
      <span><b>VIETNAM</b><small>METRO</small></span>
    </div>
  );
}

export function ApiState({ loading, error, empty, onRetry }: { loading?: boolean; error?: string; empty?: boolean; onRetry?: () => void }) {
  if (loading) return <div className="api-state loading-state" role="status"><i aria-hidden="true" /><span>Đang đồng bộ dữ liệu Metro...</span></div>;
  if (error) return <div className="api-state error-state" role="alert"><Icon name="help" /><span><b>Không thể tải dữ liệu</b><small>{error}</small></span>{onRetry && <button type="button" onClick={onRetry}>Thử lại</button>}</div>;
  if (empty) return <div className="api-state" role="status"><Icon name="train" /><span><b>Chưa có dữ liệu</b><small>Hệ thống chưa công bố thông tin phù hợp.</small></span></div>;
  return null;
}

export function SectionHead({ eyebrow, title, body, action }: { eyebrow: string; title: string; body?: string; action?: ReactNode }) {
  return <div className="section-head"><div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2>{body && <p>{body}</p>}</div>{action}</div>;
}

export function PageHero({ eyebrow, title, body }: { eyebrow: string; title: string; body: string }) {
  return <section className="page-hero"><div className="drum-pattern" /><div className="container"><span className="eyebrow light">{eyebrow}</span><h1>{title}</h1><p>{body}</p></div></section>;
}
