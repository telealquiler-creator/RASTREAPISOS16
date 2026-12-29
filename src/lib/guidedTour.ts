export type TourPlanContext = 'guest' | 'freemium' | 'premium';

export interface GuidedTourStep {
  id: string;
  badge: string;
  title: string;
  summary: string;
  howTo: string;
  bullets: string[];
  targetSelector?: string;
  ensureView?: 'buscar' | 'tienda' | 'visitas' | 'verificador';
  openMobileFilters?: boolean;
  scrollAlign?: 'start' | 'center';
  preferPlacement?: 'auto' | 'right' | 'left-gutter' | 'bottom-bar';
  actionLabel?: string;
  actionView?: 'buscar' | 'tienda' | 'visitas' | 'verificador';
}

export function getTourStorageKey(uid: string): string {
  const clean = (uid || 'guest').trim() || 'guest';
  return `rastreapisos_tour_seen_v2:${clean}`;
}

export function hasSeenTour(uid: string): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(getTourStorageKey(uid)) === '1';
  } catch {
    return false;
  }
}

export function markTourSeen(uid: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(getTourStorageKey(uid), '1');
  } catch {
    // ignore storage errors
  }
}

export interface SavedTourState {
  stepIndex: number;
  minimized: boolean;
}

export function getTourStateStorageKey(uid: string): string {
  const clean = (uid || 'guest').trim() || 'guest';
  return `rastreapisos_tour_state_v1:${clean}`;
}

export function parseSavedTourState(
  raw: string | null | undefined
): SavedTourState | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.stepIndex !== 'number' || !Number.isFinite(obj.stepIndex)) {
      return null;
    }
    if (typeof obj.minimized !== 'boolean') return null;
    return {
      stepIndex: Math.max(0, Math.floor(obj.stepIndex)),
      minimized: obj.minimized,
    };
  } catch {
    return null;
  }
}

export function loadSavedTourState(uid: string): SavedTourState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(getTourStateStorageKey(uid));
    return parseSavedTourState(raw);
  } catch {
    return null;
  }
}

export function saveTourState(uid: string, state: SavedTourState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const normalized: SavedTourState = {
      stepIndex: Math.max(0, Math.floor(state.stepIndex)),
      minimized: Boolean(state.minimized),
    };
    window.localStorage.setItem(
      getTourStateStorageKey(uid),
      JSON.stringify(normalized)
    );
  } catch {
    // ignore storage errors
  }
}

export function clearSavedTourState(uid: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(getTourStateStorageKey(uid));
  } catch {
    // ignore storage errors
  }
}

export function getGuidedTourSteps(opts: {
  plan: TourPlanContext;
  canAccessVerifier?: boolean;
  unlockCredits?: number;
  creditsEnabled?: boolean;
}): GuidedTourStep[] {
  const credits = Math.max(0, Math.floor(opts.unlockCredits || 0));
  const showCredits = opts.creditsEnabled !== false;

  const contactSummary =
    opts.plan === 'premium'
      ? 'Como eres Premium, aquí tienes el teléfono completo, llamada directa y WhatsApp sin bloqueo.'
      : opts.plan === 'freemium'
      ? showCredits
        ? 'En Freemium el teléfono aparece oculto hasta desbloquearlo: si tienes créditos verás el botón «Usar 1 crédito» aquí mismo.'
        : 'En Freemium el teléfono aparece oculto hasta desbloquear este contacto o activar un pase de acceso.'
      : 'Desde estos botones llamas o abres WhatsApp con el propietario. Inicia sesión para desbloquear el teléfono.';

  const steps: GuidedTourStep[] = [
    {
      id: 'filtros-btn',
      badge: '1 · Filtrar',
      title: 'Toca aquí para abrir Filtros',
      summary:
        'Desde este botón eliges ciudad, barrio, precio, fecha y el tipo de piso o habitación.',
      howTo: 'En el siguiente paso abrimos los filtros y te enseñamos dónde están los nuevos.',
      bullets: [
        'Combina provincia, localidad y barrio.',
        'Pulsa «Aplicar» para actualizar la lista al momento.',
      ],
      targetSelector: '[data-tour="filters-trigger"]',
      ensureView: 'buscar',
      openMobileFilters: false,
    },
    {
      id: 'filtros-verificacion',
      badge: '2 · Verificación',
      title: 'Nuevos filtros de verificación y contacto',
      summary:
        'Aquí filtras solo los anuncios revisados, los contactables por WhatsApp y donde el propietario ya respondió.',
      howTo: 'Marca una o varias casillas y pulsa «APLICAR FILTROS».',
      bullets: [
        'ANUNCIO VERIFICADO: revisado por nuestro equipo.',
        'CONTACTABLE POR WHATSAPP: propietarios con WhatsApp.',
        'EL PROPIETARIO RESPONDE: dueños que ya contestaron.',
      ],
      targetSelector: '[data-tour="filters-verification"]',
      ensureView: 'buscar',
      openMobileFilters: true,
      scrollAlign: 'center',
      preferPlacement: 'right',
    },
    {
      id: 'anuncio-card',
      badge: '3 · Anuncio',
      title: 'Así ves cada anuncio y sus observaciones',
      summary:
        'Cada tarjeta muestra precio coloreado (verde barato, azul media, naranja alto), ubicación y datos clave.',
      howTo: 'Si está verificado, justo debajo verás «Observaciones del verificador» y «Ver informe» con miniatura.',
      bullets: [
        'Pulsa «Ver Descripción» para leer detalles y observaciones.',
        'Pulsa «Ver informe» para ver la miniatura y WhatsApp.',
      ],
      targetSelector: '[data-tour="listing-card"]',
      ensureView: 'buscar',
      openMobileFilters: false,
      scrollAlign: 'start',
      preferPlacement: 'left-gutter',
    },
    {
      id: 'contacto-creditos',
      badge: '4 · Contactar',
      title: showCredits
        ? 'Contactar, WhatsApp y «Usar 1 crédito»'
        : 'Contactar y WhatsApp directo',
      summary: contactSummary,
      howTo: 'Después marca la casilla (contactado, no contesta, favorito...) para no repetir llamadas.',
      bullets: [
        'CONTACTAR abre el anuncio original del propietario.',
        'CHATEAR abre WhatsApp con un mensaje listo.',
        opts.plan === 'premium'
          ? 'Premium: contactos e informes ilimitados.'
          : showCredits
          ? 'Con créditos desbloqueas solo los que te interesan.'
          : 'Puedes comprar solo un contacto o activar un pase.',
      ],
      targetSelector: '[data-tour="listing-actions"]',
      ensureView: 'buscar',
      openMobileFilters: false,
      scrollAlign: 'center',
      preferPlacement: 'left-gutter',
    },
    {
      id: 'creditos-tienda',
      badge: showCredits ? '5 · Créditos' : '5 · Tienda',
      title: showCredits
        ? `Tienda y créditos (${credits} ${credits === 1 ? 'crédito' : 'créditos'})`
        : 'Tienda y pases sin permanencia',
      summary: showCredits
        ? 'Aquí compras bonos sin suscripción mensual y ves tu saldo exacto en todo momento.'
        : 'Aquí compras contactos sueltos o pases de acceso ilimitado por días sin suscripción mensual.',
      howTo: showCredits
        ? 'Elige Bono 5 (4 €, 0,80 €/ud.) o Bono 15 (9,75 €, 0,65 €/ud.). Al comprar, tu saldo sube arriba.'
        : 'Elige acceso de 1, 7, 15, 30 o 60 días (pago único, sin renovaciones).',
      bullets: showCredits
        ? [
            'Pago único, sin renovaciones.',
            'En cada anuncio sale «Usar 1 crédito».',
          ]
        : [
            'Pago único, sin renovaciones.',
            'Acceso inmediato al terminar el pago.',
          ],
      targetSelector: '[data-tour="store-credits-banner"]',
      ensureView: 'tienda',
      openMobileFilters: false,
      scrollAlign: 'start',
      preferPlacement: 'bottom-bar',
      actionLabel: 'Quedarme en Tienda',
      actionView: 'tienda',
    },
  ];

  if (opts.canAccessVerifier) {
    steps.push({
      id: 'verificador',
      badge: '6 · Verificador',
      title: 'Panel de Verificador',
      summary:
        'Desde aquí verificas anuncios, subes capturas (anuncio y WhatsApp), marcas si responden y añades observaciones.',
      howTo: 'Usa los botones rápidos para añadir fecha de visita, estudiante/trabajador y autónomos.',
      bullets: [
        'Todo se guarda en Firestore y copia local automática.',
        'Las observaciones aparecen en el anuncio y en el informe.',
      ],
      targetSelector: '[data-tour="verifier-nav"]',
      ensureView: 'buscar',
      openMobileFilters: false,
      actionLabel: 'Abrir Verificador',
      actionView: 'verificador',
    });
  }

  return steps;
}
