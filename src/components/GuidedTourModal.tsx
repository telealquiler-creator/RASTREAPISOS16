import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Compass,
  Minus,
  X,
} from 'lucide-react';
import { AppView } from '../types';
import {
  GuidedTourStep,
  TourPlanContext,
  clearSavedTourState,
  getGuidedTourSteps,
  saveTourState,
} from '../lib/guidedTour';

interface GuidedTourModalProps {
  open: boolean;
  plan: TourPlanContext;
  tourUserId?: string;
  initialStepIndex?: number;
  startMinimized?: boolean;
  canAccessVerifier?: boolean;
  unlockCredits?: number;
  onClose: () => void;
  onNavigate?: (view: AppView) => void;
  onSetMobileFiltersOpen?: (open: boolean) => void;
  onEnsureDesktopFiltersOpen?: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function findVisibleTarget(selector?: string): HTMLElement | null {
  if (!selector || typeof document === 'undefined') return null;
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
  for (const el of nodes) {
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    if (
      rect.width > 0 &&
      rect.height > 0 &&
      style.display !== 'none' &&
      style.visibility !== 'hidden'
    ) {
      return el;
    }
  }
  return null;
}

function getHeaderBottom(): number {
  if (typeof document === 'undefined') return 96;
  const header = document.querySelector('header');
  if (!header) return 96;
  const stickyWrap = header.closest('.sticky') as HTMLElement | null;
  const el = stickyWrap || header;
  const r = el.getBoundingClientRect();
  return Math.max(64, Math.min(180, r.bottom));
}

function findScrollParent(el: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = el.parentElement;
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight + 4
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

export function GuidedTourModal({
  open,
  plan,
  tourUserId = 'guest',
  initialStepIndex = 0,
  startMinimized = false,
  canAccessVerifier = false,
  unlockCredits = 0,
  onClose,
  onNavigate,
  onSetMobileFiltersOpen,
  onEnsureDesktopFiltersOpen,
}: GuidedTourModalProps) {
  const steps: GuidedTourStep[] = getGuidedTourSteps({
    plan,
    canAccessVerifier,
    unlockCredits,
  });
  const [stepIndex, setStepIndex] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState({ width: 1440, height: 900 });
  const [cardSize, setCardSize] = useState({ width: 340, height: 190 });
  const cardRef = useRef<HTMLDivElement | null>(null);

  const safeIndex = Math.min(stepIndex, Math.max(0, steps.length - 1));
  const current = steps[safeIndex];

  const handleClose = useCallback(() => {
    setMinimized(false);
    clearSavedTourState(tourUserId);
    onSetMobileFiltersOpen?.(false);
    onClose();
  }, [onClose, onSetMobileFiltersOpen, tourUserId]);

  const handleMinimize = useCallback(() => {
    setMinimized(true);
    saveTourState(tourUserId, { stepIndex: safeIndex, minimized: true });
    onSetMobileFiltersOpen?.(false);
  }, [onSetMobileFiltersOpen, safeIndex, tourUserId]);

  const handleResume = useCallback(() => {
    setMinimized(false);
    clearSavedTourState(tourUserId);
  }, [tourUserId]);

  // Restore exact initial step and minimized state whenever opened
  useEffect(() => {
    if (open) {
      const clampedStep = Math.max(
        0,
        Math.min(Math.floor(initialStepIndex || 0), Math.max(0, steps.length - 1))
      );
      setStepIndex(clampedStep);
      setMinimized(Boolean(startMinimized));
    }
  }, [open, initialStepIndex, startMinimized, steps.length]);

  // Sync view & filters drawer when step changes (only when expanded)
  useEffect(() => {
    if (!open || minimized || !current) return;
    if (current.ensureView && onNavigate) {
      onNavigate(current.ensureView);
    }
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
    if (current.id === 'filtros-verificacion' && !isMobile) {
      onEnsureDesktopFiltersOpen?.();
    }
    if (onSetMobileFiltersOpen) {
      if (isMobile && current.openMobileFilters) {
        onSetMobileFiltersOpen(true);
      } else {
        onSetMobileFiltersOpen(false);
      }
    }
  }, [open, minimized, safeIndex, current?.id, current?.ensureView, current?.openMobileFilters]);

  // Measure real rendered card dimensions so positioning NEVER clips or overlaps
  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    const measure = () => {
      if (!cardRef.current) return;
      const r = cardRef.current.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setCardSize((prev) =>
          Math.abs(prev.height - r.height) > 2 || Math.abs(prev.width - r.width) > 2
            ? { width: r.width, height: r.height }
            : prev
        );
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(cardRef.current);
    return () => ro.disconnect();
  }, [open, safeIndex, viewport.width]);

  // Add temporary bottom scroll padding so the user can always scroll the very bottom of the page above the bar
  useEffect(() => {
    if (!open || minimized || typeof document === 'undefined') return;
    const prevPadding = document.body.style.paddingBottom;
    document.body.style.paddingBottom = `${Math.max(120, Math.round(cardSize.height + 28))}px`;
    return () => {
      document.body.style.paddingBottom = prevPadding;
    };
  }, [open, minimized, cardSize.height]);

  // Scroll real element into the EXPOSED part of the viewport and track its rect live
  useEffect(() => {
    if (!open || !current) {
      setTargetRect(null);
      return;
    }

    let cancelled = false;
    let rafId = 0;

    const updateRect = () => {
      if (cancelled) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport({ width: vw, height: vh });
      const el = findVisibleTarget(current.targetSelector);
      if (!el) {
        setTargetRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      const headerBottom = getHeaderBottom();
      const measuredH = cardRef.current?.getBoundingClientRect().height || 110;
      const useSlimBar = vw < 1024 || vh < 580;
      const maxH = useSlimBar
        ? Math.max(60, Math.min(r.height, vh - headerBottom - measuredH - 22))
        : Math.min(r.height, vh - headerBottom - 36);
      setTargetRect({
        top: Math.max(4, r.top),
        left: Math.max(4, r.left),
        width: Math.min(r.width, vw - 8),
        height: Math.max(28, maxH),
      });
    };

    const scrollAndMeasure = () => {
      if (cancelled) return;
      const el = findVisibleTarget(current.targetSelector);
      if (el) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const headerBottom = getHeaderBottom();
        const measuredH = cardRef.current?.getBoundingClientRect().height || 110;
        const useSlimBar = vw < 1024 || vh < 580;
        const r = el.getBoundingClientRect();
        const scrollParent = findScrollParent(el);

        // Compute ideal top position so the real element sits cleanly in the visible zone
        const align = current.scrollAlign || 'center';
        const exposedTop = headerBottom + 10;
        const exposedBottom = useSlimBar ? vh - measuredH - 18 : vh - 24;
        const exposedHeight = Math.max(90, exposedBottom - exposedTop);

        let desiredTop = exposedTop;
        if (align === 'center' && r.height < exposedHeight) {
          desiredTop = exposedTop + (exposedHeight - r.height) / 2;
        } else if (align === 'start') {
          desiredTop = exposedTop;
        } else {
          desiredTop = Math.max(exposedTop, exposedTop + (exposedHeight - Math.min(r.height, exposedHeight)) / 2);
        }

        const delta = r.top - desiredTop;
        if (Math.abs(delta) > 10) {
          if (scrollParent) {
            scrollParent.scrollTo({
              top: Math.max(0, scrollParent.scrollTop + delta),
              behavior: 'smooth',
            });
          } else {
            window.scrollTo({
              top: Math.max(0, window.scrollY + delta),
              behavior: 'smooth',
            });
          }
        }
      }
      updateRect();
    };

    const t1 = window.setTimeout(scrollAndMeasure, 160);
    const t2 = window.setTimeout(updateRect, 500);
    const t3 = window.setTimeout(updateRect, 850);

    const onViewportChange = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(updateRect);
    };

    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);

    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, safeIndex, current?.targetSelector, current?.scrollAlign]);

  // Keyboard navigation
  useEffect(() => {
    if (!open || minimized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      } else if (e.key === 'ArrowRight') {
        setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setStepIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, minimized, handleClose, steps.length]);

  // Tap/click directly on the highlighted element to advance smoothly to the next step
  useEffect(() => {
    if (!open || minimized || !current?.targetSelector) return;
    if (safeIndex >= steps.length - 1) return;

    let advanceTimer: number | undefined;

    const handleTargetClick = (e: MouseEvent) => {
      const clickedNode = e.target as Node | null;
      if (!clickedNode) return;
      if (cardRef.current?.contains(clickedNode)) return;
      const targetEl = findVisibleTarget(current.targetSelector);
      if (!targetEl || !targetEl.contains(clickedNode)) return;

      // On Step 1 (Ver/ocultar Filtros), prevent accidentally hiding the desktop panel while advancing
      if (current.id === 'filtros-btn') {
        e.preventDefault();
        e.stopPropagation();
        if (window.innerWidth >= 1024) {
          onEnsureDesktopFiltersOpen?.();
        } else {
          onSetMobileFiltersOpen?.(true);
        }
        setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
        return;
      }

      // Let the real click take effect first (e.g. toggling a checkbox or opening a view), then advance
      window.clearTimeout(advanceTimer);
      advanceTimer = window.setTimeout(() => {
        setStepIndex((prev) =>
          prev === safeIndex ? Math.min(steps.length - 1, prev + 1) : prev
        );
      }, 280);
    };

    document.addEventListener('click', handleTargetClick, true);
    return () => {
      window.clearTimeout(advanceTimer);
      document.removeEventListener('click', handleTargetClick, true);
    };
  }, [
    open,
    minimized,
    safeIndex,
    steps.length,
    current?.id,
    current?.targetSelector,
    onEnsureDesktopFiltersOpen,
    onSetMobileFiltersOpen,
  ]);

  if (!open || !current) return null;

  // Minimized floating resume pill so the user can inspect the full real screen freely
  if (minimized) {
    return (
      <div className="fixed right-3 bottom-3 z-[75] flex items-center gap-1 rounded-full border border-[#1e3a6e] bg-[#06143d] p-1 text-white shadow-2xl">
        <button
          type="button"
          onClick={handleResume}
          className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-extrabold text-white transition-colors hover:bg-white/10"
          aria-label="Retomar recorrido guiado"
        >
          <Compass className="h-3.5 w-3.5 text-[#ff9f93]" aria-hidden="true" />
          <span>
            Retomar guía {safeIndex + 1}/{steps.length}
          </span>
          <span className="rounded-full bg-[#0b7a4b] px-1.5 py-0.5 text-[9.5px] font-bold tracking-tight text-white">
            Paso guardado
          </span>
        </button>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Cerrar recorrido"
          className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const isFirst = safeIndex === 0;
  const isLast = safeIndex === steps.length - 1;
  const isMobileViewport = viewport.width < 768;
  const isShortOrNarrow = viewport.width < 1024 || viewport.height < 580;
  const isWideBottomBar =
    !isMobileViewport &&
    (current.preferPlacement === 'bottom-bar' || isShortOrNarrow);
  const progressPct = Math.round(((safeIndex + 1) / steps.length) * 100);

  const realCardH = Math.min(
    cardSize.height || (isWideBottomBar ? 96 : 165),
    Math.max(88, viewport.height - 24)
  );
  const targetCenterY = targetRect
    ? targetRect.top + targetRect.height / 2
    : viewport.height / 2;

  const pad = 5;
  const pillClearance = 34;
  const screenPad = 12;

  // Choose where the card sits so it mathematically NEVER overlaps the target or its related context
  let placement:
    | 'bottom-bar'
    | 'left-gutter'
    | 'right'
    | 'below'
    | 'above'
    | 'mobile-bottom'
    | 'mobile-top' = 'bottom-bar';
  const standardDesktopWidth = Math.min(340, viewport.width - 24);

  if (isMobileViewport) {
    placement =
      targetRect && targetCenterY > viewport.height * 0.72
        ? 'mobile-top'
        : 'mobile-bottom';
  } else if (isShortOrNarrow) {
    // On split-pane / short desktop viewports (<1024px wide or <580px tall),
    // always dock a sleek ultra-slim bar at the bottom edge so 100% of the top content stays clear.
    placement = 'bottom-bar';
  } else if (current.preferPlacement === 'bottom-bar') {
    placement = 'bottom-bar';
  } else if (
    current.preferPlacement === 'left-gutter' &&
    targetRect &&
    targetRect.left >= 270
  ) {
    placement = 'left-gutter';
  } else if (
    current.preferPlacement === 'right' &&
    targetRect &&
    viewport.width - (targetRect.left + targetRect.width) >= standardDesktopWidth + 40
  ) {
    placement = 'right';
  } else if (targetRect) {
    const spaceBelow = viewport.height - (targetRect.top + targetRect.height);
    const spaceAbove = targetRect.top - getHeaderBottom();
    const spaceRight = viewport.width - (targetRect.left + targetRect.width);
    if (spaceBelow >= realCardH + pillClearance + screenPad) {
      placement = 'below';
    } else if (spaceAbove >= realCardH + pillClearance + screenPad) {
      placement = 'above';
    } else if (spaceRight >= standardDesktopWidth + 32) {
      placement = 'right';
    } else if (targetRect.left >= 270) {
      placement = 'left-gutter';
    } else {
      placement = 'bottom-bar';
    }
  } else {
    placement = 'bottom-bar';
  }

  // Clamp spotlight strictly between the sticky banner (top) and docked tour bar (bottom)
  let displaySpot: SpotlightRect | null = null;
  if (targetRect) {
    let top = targetRect.top;
    let height = targetRect.height;
    const headerFloor =
      placement === 'mobile-top' ? 8 : Math.max(8, getHeaderBottom() + 6);
    if (top < headerFloor && current.targetSelector !== '[data-tour="verifier-nav"]') {
      const diff = headerFloor - top;
      top = headerFloor;
      height = Math.max(36, height - diff);
    }
    if (placement === 'mobile-bottom') {
      const maxSpotBottom = viewport.height - realCardH - 18;
      if (top + height > maxSpotBottom) {
        height = Math.max(36, maxSpotBottom - top);
      }
    } else if (placement === 'bottom-bar') {
      const maxSpotBottom = viewport.height - realCardH - 16;
      if (top + height > maxSpotBottom) {
        height = Math.max(36, maxSpotBottom - top);
      }
    } else if (placement === 'mobile-top') {
      const minSpotTop = realCardH + 18;
      if (top < minSpotTop) {
        const diff = minSpotTop - top;
        top = minSpotTop;
        height = Math.max(36, height - diff);
      }
    }
    displaySpot = { top, left: targetRect.left, width: targetRect.width, height };
  }

  const desktopCardLeft = displaySpot
    ? Math.max(
        screenPad,
        Math.min(
          displaySpot.left + displaySpot.width / 2 - standardDesktopWidth / 2,
          viewport.width - standardDesktopWidth - screenPad
        )
      )
    : (viewport.width - standardDesktopWidth) / 2;

  const leftGutterWidth = displaySpot
    ? Math.max(248, Math.min(320, displaySpot.left - 28))
    : 300;

  let cardPositionStyle: React.CSSProperties;
  if (placement === 'mobile-bottom') {
    cardPositionStyle = { bottom: '0px', left: '0px', right: '0px', borderRadius: '14px 14px 0 0' };
  } else if (placement === 'mobile-top') {
    cardPositionStyle = { top: '0px', left: '0px', right: '0px', borderRadius: '0 0 14px 14px' };
  } else if (placement === 'bottom-bar') {
    cardPositionStyle = {
      bottom: '0px',
      left: '0px',
      right: '0px',
      borderRadius: '14px 14px 0 0',
    };
  } else if (placement === 'left-gutter' && displaySpot) {
    const desiredTop = Math.max(
      getHeaderBottom() + 12,
      Math.min(
        displaySpot.top + 8,
        viewport.height - realCardH - screenPad
      )
    );
    cardPositionStyle = {
      top: `${desiredTop}px`,
      left: `${screenPad}px`,
      width: `${leftGutterWidth}px`,
    };
  } else if (placement === 'right' && displaySpot) {
    const desiredTop = Math.max(
      getHeaderBottom() + 12,
      Math.min(
        displaySpot.top - 12,
        viewport.height - realCardH - screenPad
      )
    );
    cardPositionStyle = {
      top: `${desiredTop}px`,
      left: `${Math.min(
        viewport.width - standardDesktopWidth - screenPad,
        displaySpot.left + displaySpot.width + 20
      )}px`,
      width: `${standardDesktopWidth}px`,
    };
  } else if (placement === 'above' && displaySpot) {
    const topPos = Math.max(
      getHeaderBottom() + 8,
      displaySpot.top - realCardH - pillClearance
    );
    cardPositionStyle = {
      top: `${topPos}px`,
      left: `${desktopCardLeft}px`,
      width: `${standardDesktopWidth}px`,
    };
  } else if (displaySpot) {
    const topPos = Math.min(
      viewport.height - realCardH - screenPad,
      displaySpot.top + displaySpot.height + pillClearance
    );
    cardPositionStyle = {
      top: `${Math.max(screenPad, topPos)}px`,
      left: `${desktopCardLeft}px`,
      width: `${standardDesktopWidth}px`,
    };
  } else {
    cardPositionStyle = {
      bottom: '0px',
      left: '0px',
      right: '0px',
      borderRadius: '14px 14px 0 0',
    };
  }

  // Decide where to show the compact "Mira aquí" pill without ever colliding with the card or sticky banner
  let arrowSide: 'top' | 'bottom' | 'none' = 'none';
  if (displaySpot) {
    const headerBottom = getHeaderBottom();
    const spotBottom = displaySpot.top + displaySpot.height + pad;
    const spotTop = displaySpot.top - pad;
    const roomAbove = spotTop - headerBottom;
    if (placement === 'mobile-bottom' || placement === 'bottom-bar') {
      const cardTop = viewport.height - realCardH;
      if (cardTop - spotBottom >= 34) arrowSide = 'bottom';
      else if (roomAbove >= 32) arrowSide = 'top';
    } else if (placement === 'mobile-top') {
      const cardBottom = realCardH;
      if (spotTop - cardBottom >= 34) arrowSide = 'top';
      else if (viewport.height - spotBottom >= 34) arrowSide = 'bottom';
    } else if (placement === 'below') {
      arrowSide = 'bottom';
    } else if (placement === 'above') {
      arrowSide = roomAbove >= 30 ? 'top' : 'none';
    } else if (placement === 'left-gutter' || placement === 'right') {
      arrowSide = roomAbove >= 32 ? 'top' : viewport.height - spotBottom >= 34 ? 'bottom' : 'none';
    }
  }

  const spotStyle = displaySpot
    ? {
        top: Math.max(2, displaySpot.top - pad),
        left: Math.max(2, displaySpot.left - pad),
        width: Math.min(viewport.width - 4, displaySpot.width + pad * 2),
        height: Math.min(viewport.height - 4, displaySpot.height + pad * 2),
        // Lighter backdrop so related surrounding UI stays readable!
        boxShadow: '0 0 0 9999px rgba(6, 20, 61, 0.42)',
      }
    : undefined;

  return (
    <div
      className="fixed inset-0 z-[70] pointer-events-none"
      role="dialog"
      aria-modal="false"
      aria-labelledby="guided-tour-title"
    >
      {/* Light dim when no live DOM target is mounted */}
      {!displaySpot && (
        <div
          className="fixed inset-0 bg-[#06143d]/40 pointer-events-none"
          aria-hidden="true"
        />
      )}

      {/* Non-blocking real-element spotlight ring */}
      {displaySpot && spotStyle && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-xl border-[3px] border-[#ff4d36] ring-2 ring-white/90 transition-all duration-300 ease-out"
          style={spotStyle}
        >
          {arrowSide !== 'none' && (
            <span
              className={`absolute left-1/2 -translate-x-1/2 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#ff4d36] px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-md ${
                arrowSide === 'bottom' ? '-bottom-7' : '-top-7'
              }`}
            >
              {arrowSide === 'bottom' ? (
                <>
                  <ArrowUp className="h-3 w-3" aria-hidden="true" />
                  <span>Mira aquí</span>
                </>
              ) : (
                <>
                  <span>Mira aquí</span>
                  <ArrowDown className="h-3 w-3" aria-hidden="true" />
                </>
              )}
            </span>
          )}
        </div>
      )}

      {/* Ultra-compact Coach-Mark Card (never blocks the highlighted content or clips buttons) */}
      <div
        ref={cardRef}
        className="pointer-events-auto fixed z-[75] flex flex-col overflow-hidden border border-[#cfd8e3] bg-white shadow-2xl transition-all duration-300"
        style={{
          ...cardPositionStyle,
          borderRadius: cardPositionStyle.borderRadius || '16px',
          maxHeight: `${Math.max(120, viewport.height - 20)}px`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {isWideBottomBar ? (
          /* Ultra-slim bottom strip (~82px tall) so listings, filters, and Store stay completely visible even on short split-pane screens */
          <div className="border-t-2 border-[#06143d]">
            <div className="h-1 w-full bg-[#e6ecf2]">
              <div
                className="h-full bg-[#ff4d36] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <div
                    className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-[#f1f5f9] p-0.5"
                    role="group"
                    aria-label="Saltar a paso del recorrido"
                  >
                    {steps.map((s, idx) => {
                      const active = idx === safeIndex;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setStepIndex(idx)}
                          title={s.title}
                          aria-label={`Ir al paso ${idx + 1}: ${s.title}`}
                          aria-current={active ? 'step' : undefined}
                          className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded px-1 text-[10px] font-extrabold tabular-nums transition-colors ${
                            active
                              ? 'bg-[#ff4d36] text-white shadow-sm'
                              : idx < safeIndex
                              ? 'bg-[#06143d]/10 text-[#06143d] hover:bg-[#06143d]/20'
                              : 'text-[#64748b] hover:bg-white hover:text-[#06143d]'
                          }`}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>
                  <h2
                    id="guided-tour-title"
                    className="truncate font-display text-[13px] font-extrabold text-[#06143d]"
                  >
                    {current.title}
                  </h2>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#334155]">
                  {current.summary}{' '}
                  <span className="font-bold text-[#0c4a6e]">{current.howTo}</span>
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleMinimize}
                  title="Ocultar ayuda un momento"
                  aria-label="Ocultar ayuda"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#dce3ec] bg-white px-2 text-[11px] font-bold text-[#475569] hover:bg-slate-50 hover:text-[#0f2342]"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Ocultar</span>
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Cerrar recorrido"
                  className="px-1.5 py-1 text-[11px] font-bold text-[#64748b] hover:text-[#0f2342]"
                >
                  Salir
                </button>
                {!isFirst && (
                  <button
                    type="button"
                    onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#cfd6df] bg-white px-2.5 text-xs font-bold text-[#0f2342] hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Atrás</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (isLast) {
                      if (current.actionView && onNavigate) {
                        onNavigate(current.actionView);
                      }
                      handleClose();
                    } else {
                      setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
                    }
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#ff4d36] px-3 text-xs font-extrabold text-white hover:bg-[#e63e28]"
                >
                  <span>{isLast ? current.actionLabel || 'Listo' : 'Siguiente'}</span>
                  {!isLast && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Compact stacked card for mobile dock, sidebar gutter, and top/bottom callouts */
          <>
            <div className="bg-gradient-to-r from-[#06143d] to-[#163a6b] px-3.5 py-2 text-white">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1 text-[10px] font-extrabold tracking-wide text-[#93c5fd] uppercase">
                    <Compass className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {current.badge} · {safeIndex + 1}/{steps.length}
                    </span>
                  </p>
                  <h2
                    id="guided-tour-title"
                    className="font-display text-[13px] font-extrabold leading-tight text-white sm:text-sm"
                  >
                    {current.title}
                  </h2>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={handleMinimize}
                    title="Ocultar ayuda un momento"
                    aria-label="Ocultar ayuda"
                    className="rounded-lg bg-white/10 p-1 text-white/85 hover:bg-white/20 hover:text-white"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    aria-label="Cerrar recorrido"
                    className="rounded-lg bg-white/10 p-1 text-white/80 hover:bg-white/20 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <div
                  className="inline-flex items-center gap-0.5 rounded bg-white/10 p-0.5"
                  role="group"
                  aria-label="Saltar a paso del recorrido"
                >
                  {steps.map((s, idx) => {
                    const active = idx === safeIndex;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setStepIndex(idx)}
                        title={s.title}
                        aria-label={`Ir al paso ${idx + 1}: ${s.title}`}
                        aria-current={active ? 'step' : undefined}
                        className={`inline-flex h-4 min-w-[18px] items-center justify-center rounded px-1 text-[9.5px] font-extrabold tabular-nums transition-colors ${
                          active
                            ? 'bg-[#ff4d36] text-white'
                            : idx < safeIndex
                            ? 'bg-white/25 text-white hover:bg-white/35'
                            : 'text-white/75 hover:bg-white/20 hover:text-white'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full rounded-full bg-[#ff4d36] transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3.5 py-2 text-[11px] leading-snug sm:text-xs">
              <p className="text-[#334155]">{current.summary}</p>
              <p className="rounded-md border border-[#bae6fd] bg-[#f0f9ff] px-2 py-1 text-[11px] font-bold text-[#0c4a6e]">
                {current.howTo}
              </p>
              {!isMobileViewport && (
                <ul className="space-y-0.5 pt-0.5">
                  {current.bullets.slice(0, 3).map((bullet) => (
                    <li
                      key={bullet}
                      className="flex items-start gap-1.5 text-[11px] font-semibold leading-snug text-[#0f2342]"
                    >
                      <CheckCircle2
                        className="mt-0.5 h-3 w-3 shrink-0 text-[#0b7a4b]"
                        aria-hidden="true"
                      />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[#e6ecf2] bg-[#f8fafc] px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={handleClose}
                  className="shrink-0 text-[11px] font-bold text-[#64748b] hover:text-[#0f2342]"
                >
                  Salir
                </button>
                {!isLast && (
                  <span className="truncate text-[10px] font-semibold text-[#64748b]">
                    · o toca lo iluminado
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {!isFirst && (
                  <button
                    type="button"
                    onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#cfd6df] bg-white px-2.5 text-[11px] font-bold text-[#0f2342] hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                    <span>Atrás</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (isLast) {
                      if (current.actionView && onNavigate) {
                        onNavigate(current.actionView);
                      }
                      handleClose();
                    } else {
                      setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
                    }
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#ff4d36] px-3 text-[11px] font-extrabold text-white hover:bg-[#e63e28]"
                >
                  <span>{isLast ? current.actionLabel || 'Listo' : 'Siguiente'}</span>
                  {!isLast && <ArrowRight className="h-3 w-3" aria-hidden="true" />}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
