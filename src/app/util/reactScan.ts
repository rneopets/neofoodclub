const REACT_SCAN_ENABLED_KEY = 'nfcReactScanEnabled';

export interface ReactScanRuntimeOptions {
  enabled?: boolean;
  showToolbar?: boolean;
  log?: boolean;
  trackUnnecessaryRenders?: boolean;
  animationSpeed?: 'slow' | 'fast' | 'off';
  dangerouslyForceRunInProduction?: boolean;
}

// react-scan (~400KB with its bippy runtime) must never join the initial page
// load: it is only used when someone explicitly turns it on from the dev
// drawer, so it is loaded on demand with a dynamic import and cached here.
let reactScanModule: typeof import('react-scan') | null = null;

async function loadReactScan(): Promise<typeof import('react-scan')> {
  if (!reactScanModule) {
    reactScanModule = await import('react-scan');
  }
  return reactScanModule;
}

function isReactScanDisabled(): boolean {
  return import.meta.env.DISABLE_REACT_SCAN === 'true';
}

function buildReactScanOptions(enabled: boolean): ReactScanRuntimeOptions {
  const isWebDriver = typeof navigator !== 'undefined' && navigator.webdriver;

  return {
    enabled: enabled && !isWebDriver,
    showToolbar: enabled,
    log: false,
    trackUnnecessaryRenders: true,
    animationSpeed: 'fast',
    dangerouslyForceRunInProduction: true,
  };
}

export function getReactScanEnabled(): boolean {
  if (typeof localStorage === 'undefined') {
    return false;
  }

  if (localStorage.getItem(REACT_SCAN_ENABLED_KEY) === 'true') {
    return true;
  }

  try {
    const legacyOptions = JSON.parse(
      localStorage.getItem('react-scan-options') || '{}',
    ) as ReactScanRuntimeOptions;
    if (legacyOptions.enabled === true) {
      localStorage.setItem(REACT_SCAN_ENABLED_KEY, 'true');
      return true;
    }
  } catch {
    // Ignore malformed legacy options.
  }

  return false;
}

export async function setReactScanEnabled(enabled: boolean): Promise<void> {
  if (isReactScanDisabled()) {
    return;
  }

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(REACT_SCAN_ENABLED_KEY, enabled ? 'true' : 'false');
  }

  const options = buildReactScanOptions(enabled);

  if (enabled) {
    const { scan } = await loadReactScan();
    scan(options);
    return;
  }

  // Disabling only needs the module when it was actually loaded; if it was
  // never loaded there is nothing to turn off.
  if (reactScanModule) {
    reactScanModule.setOptions({ enabled: false, showToolbar: false });
  }

  try {
    const legacyKey = 'react-scan-options';
    const legacyOptions = JSON.parse(
      localStorage.getItem(legacyKey) || '{}',
    ) as ReactScanRuntimeOptions;
    localStorage.setItem(
      legacyKey,
      JSON.stringify({ ...legacyOptions, enabled: false, showToolbar: false }),
    );
  } catch {
    // Ignore malformed legacy options.
  }
}

export function initReactScanIfEnabled(): void {
  if (isReactScanDisabled() || !getReactScanEnabled()) {
    return;
  }

  void loadReactScan().then(({ scan }) => {
    scan(buildReactScanOptions(true));
  });
}
