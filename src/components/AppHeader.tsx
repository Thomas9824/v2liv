import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  MoreHorizontal,
  PanelLeft,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import { Button } from './ui/button';
import { LogoMark } from './ui/logo';

interface AppHeaderProps {
  title: string;
  email: string;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onOpenSearch: () => void;
  onOpenImport: () => void;
  onOpenSettings: () => void;
  hideAmounts: boolean;
  onToggleHide: () => void;
  onRefresh: () => void;
  onExport: () => void;
  refreshing: boolean;
  canExport: boolean;
}

export function AppHeader({
  title,
  email,
  sidebarCollapsed,
  onToggleSidebar,
  onOpenSearch,
  onOpenImport,
  onOpenSettings,
  hideAmounts,
  onToggleHide,
  onRefresh,
  onExport,
  refreshing,
  canExport,
}: AppHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDetailsElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !menuRef.current?.contains(event.target)
      ) {
        setMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };

    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuOpen]);

  return (
      <header className="app-topbar sticky top-0 z-20 flex items-center justify-between gap-2 px-3 sm:px-5 md:static md:shrink-0">
        <div className="flex min-w-0 items-center gap-2.5 md:gap-3">
          <LogoMark className="md:hidden" />
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleSidebar}
            aria-label={sidebarCollapsed ? 'Déplier le menu' : 'Réduire le menu'}
            aria-expanded={!sidebarCollapsed}
            title={sidebarCollapsed ? 'Déplier le menu (⌘B)' : 'Réduire le menu (⌘B)'}
            className="hidden md:inline-flex"
          >
            <PanelLeft size={15} strokeWidth={1.7} />
          </Button>
          <h1 className="truncate text-base font-semibold min-[360px]:text-lg tracking-tight text-[var(--ink)] md:text-[15px]">
            {title}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 md:gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={onOpenSearch}
            aria-label="Rechercher"
            className="h-11 w-11 md:hidden"
          >
            <Search size={19} strokeWidth={1.7} />
          </Button>
          <Button
            size="icon"
            onClick={onOpenImport}
            aria-label="Importer les courses depuis des images"
            className="h-10 w-10 md:hidden"
          >
            <Upload size={17} strokeWidth={1.7} />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleHide}
            aria-pressed={hideAmounts}
            title={hideAmounts ? 'Afficher les montants' : 'Masquer les montants'}
            aria-label={hideAmounts ? 'Afficher les montants' : 'Masquer les montants'}
            className="hidden md:inline-flex"
          >
            {hideAmounts ? (
              <EyeOff size={15} strokeWidth={1.7} />
            ) : (
              <Eye size={15} strokeWidth={1.7} />
            )}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onRefresh}
            disabled={refreshing}
            title="Actualiser"
            aria-label="Actualiser les données"
            className="hidden md:inline-flex"
          >
            <RefreshCw
              size={15}
              strokeWidth={1.7}
              className={refreshing ? 'animate-spin' : ''}
            />
          </Button>
          <Button
            variant="ghost"
            onClick={onExport}
            disabled={!canExport}
            title="Exporter les livraisons en CSV"
            className="hidden md:inline-flex"
          >
            <Download size={15} strokeWidth={1.7} />
            Exporter CSV
          </Button>
          <button
            type="button"
            onClick={onOpenSettings}
            title={email}
            aria-label={`Compte ${email}, ouvrir les paramètres`}
            className="hidden h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--accent)] text-xs font-semibold uppercase text-[var(--accent-ink)] md:flex"
          >
            {email.charAt(0) || '?'}
          </button>

          <details
            ref={menuRef}
            open={menuOpen}
            onToggle={(event) => setMenuOpen(event.currentTarget.open)}
            className="mobile-actions relative md:hidden"
          >
            <summary
              className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-full"
              aria-label="Autres actions"
              aria-expanded={menuOpen}
              aria-controls="mobile-actions-menu"
            >
              <MoreHorizontal size={19} strokeWidth={1.7} aria-hidden="true" />
            </summary>
            <div
              id="mobile-actions-menu"
              className="menu-surface absolute right-0 top-full z-30 mt-2 w-60 p-1.5"
            >
              <button
                type="button"
                onClick={() => {
                  onToggleHide();
                  setMenuOpen(false);
                }}
                className="mobile-more-link flex min-h-12 w-full items-center gap-3 px-3 text-left text-sm"
              >
                {hideAmounts ? (
                  <Eye size={17} strokeWidth={1.7} aria-hidden="true" />
                ) : (
                  <EyeOff size={17} strokeWidth={1.7} aria-hidden="true" />
                )}
                {hideAmounts ? 'Afficher les montants' : 'Masquer les montants'}
              </button>
              <button
                type="button"
                disabled={refreshing}
                onClick={() => {
                  onRefresh();
                  setMenuOpen(false);
                }}
                className="mobile-more-link flex min-h-12 w-full items-center gap-3 px-3 text-left text-sm disabled:opacity-50"
              >
                <RefreshCw size={17} strokeWidth={1.7} aria-hidden="true" />
                Actualiser
              </button>
              <button
                type="button"
                disabled={!canExport}
                onClick={() => {
                  onExport();
                  setMenuOpen(false);
                }}
                className="mobile-more-link flex min-h-12 w-full items-center gap-3 px-3 text-left text-sm disabled:opacity-50"
              >
                <Download size={17} strokeWidth={1.7} aria-hidden="true" />
                Exporter CSV
              </button>
            </div>
          </details>
        </div>
      </header>
  );
}
