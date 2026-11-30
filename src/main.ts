import './style.css';
import { Choreographer } from './animation/choreo';
import { payTablesFor } from './engine/paytables';
import { GameDirector } from './game/director';
import { detectLocale, getLocale, onLocaleChange, setLocale, t } from './i18n/i18n';
import { AutoQuality } from './scene/auto-quality';
import { defaultQualityFor, type QualityLevel } from './scene/quality';
import { Stage } from './scene/stage';
import { loadBankroll } from './storage/bankroll';
import { loadSettings, saveSettings, type Settings } from './storage/settings';
import { BET_KEYS, mountActionBar } from './ui/actionbar';
import { Banner } from './ui/banner';
import { ensureFonts } from './ui/fonts';
import { SettingsPanel } from './ui/settings-panel';
import { AudioEngine } from './audio/engine';
import { emitSound } from './audio/soundbank';
import { showSplash } from './ui/splash';
import { mountTopBar } from './ui/topbar';
import { Coach } from './game/coach';
import { EquityClient } from './strategy/equity-client';
import { mountCoachPanel } from './ui/coach-panel';
import { StatsPanel } from './ui/stats-panel';

async function boot(): Promise<void> {
  const app = document.querySelector<HTMLDivElement>('#app');
  if (!app) return;

  let settings: Settings = loadSettings();
  const save = (patch: Partial<Settings>) => {
    settings = { ...settings, ...patch };
    saveSettings(settings);
  };

  setLocale(settings.locale ?? detectLocale());
  const syncDocumentLanguage = () => {
    document.documentElement.lang = getLocale() === 'zh-Hant' ? 'zh-Hant-HK' : 'en';
    document.title = t('app.title');
  };
  syncDocumentLanguage();

  const nav = navigator as Navigator & { deviceMemory?: number };
  let quality: QualityLevel =
    settings.quality ??
    defaultQualityFor({
      coarsePointer: matchMedia('(pointer: coarse)').matches,
      deviceMemoryGb: nav.deviceMemory,
      hardwareConcurrency: nav.hardwareConcurrency,
    });

  await ensureFonts(getLocale()); // the felt is painted with these fonts

  const systemReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const reducedMotion = () => (settings.motion === 'system' ? systemReducedMotion.matches : settings.motion === 'on');

  // Audio first, so the "Tap to take your seat" splash can unlock it while the table loads behind.
  const audio = new AudioEngine(settings.audio);
  void showSplash(app, () => audio.unlock());

  const stageRoot = document.createElement('div');
  stageRoot.className = 'stage';
  app.appendChild(stageRoot);

  const stage = await Stage.create(stageRoot, {
    quality,
    tripsPreset: settings.tripsPaytable,
    fourColourDeck: settings.fourColourDeck,
    reducedMotion: reducedMotion(),
    label: t('scene.label'),
  });

  const choreo = new Choreographer(stage, new Banner(app), { speed: settings.speed, reducedMotion: reducedMotion() });
  const applyMotion = () => {
    stage.setReducedMotion(reducedMotion());
    choreo.profile = { ...choreo.profile, reducedMotion: reducedMotion() };
  };
  systemReducedMotion.addEventListener('change', applyMotion);

  const director = new GameDirector(stage, choreo, loadBankroll());
  // Coach: follows every decision via the director's observer hook.
  // The bankroll line starts from the player's actual credits, not the default.
  const credits = () => director.view().bankroll + director.view().wager.ante * 2 + director.view().wager.trips;
  const coach = new Coach(new EquityClient(), settings.mode, { raisePocketDeuces: settings.raiseDeuces }, credits());
  director.observer = coach;
  director.setPayTables(payTablesFor(settings.tripsPaytable));

  /** Applies a settings change everywhere it matters, then persists it. */
  const applySettings = (patch: Partial<Settings>) => {
    save(patch);
    if (patch.quality) {
      quality = patch.quality;
      stage.setQuality(patch.quality);
    }
    if (patch.speed) choreo.profile = { ...choreo.profile, speed: patch.speed };
    if (patch.motion) applyMotion();
    if (patch.tripsPaytable) {
      stage.table.repaint({ tripsPreset: patch.tripsPaytable });
      director.setPayTables(payTablesFor(patch.tripsPaytable)); // from the next deal
    }
    if (patch.fourColourDeck !== undefined) stage.cards.setFourColour(patch.fourColourDeck);
    if (patch.locale) setLocale(patch.locale);
    if (patch.raiseDeuces !== undefined) coach.setAdvisorOptions({ raisePocketDeuces: patch.raiseDeuces });
    if (patch.audio) {
      audio.setLevels(patch.audio);
      audio.setMusicOn(patch.audio.musicOn);
    }
  };

  const panel = new SettingsPanel(app, { get: () => ({ ...settings, effectiveQuality: quality }), onChange: applySettings });
  const topbar = mountTopBar(app, {
    onLocale: (locale) => applySettings({ locale }),
    onOpenSettings: () => panel.toggle(topbar.settingsButton),
    onOpenStats: () => statsPanel.toggle(topbar.statsButton),
    onMode: (mode) => {
      save({ mode });
      coach.setMode(mode);
      topbar.render();
    },
    getMode: () => settings.mode,
  });
  topbar.settingsButton.setAttribute('aria-controls', 'settings-panel');
  // Bottom HUD: the coach panel docked above the action bar; the camera frames above both.
  const bottomHud = document.createElement('div');
  bottomHud.className = 'hud-bottom';
  app.appendChild(bottomHud);
  const actionbar = mountActionBar(bottomHud, director);
  const coachPanel = mountCoachPanel(bottomHud, coach);
  const statsPanel = new StatsPanel(app, coach, credits);

  // Keep the table framed clear of the top bar and action bar at every window shape.
  const syncSafeArea = () => {
    const top = topbar.element.getBoundingClientRect();
    const bottom = bottomHud.getBoundingClientRect();
    stage.setSafeArea(top.bottom + 6, app.clientHeight - bottom.top + 6);
  };
  const hudObserver = new ResizeObserver(syncSafeArea);
  hudObserver.observe(app);
  hudObserver.observe(topbar.element);
  hudObserver.observe(actionbar);
  hudObserver.observe(bottomHud);
  hudObserver.observe(coachPanel.element);
  syncSafeArea();

  // Language switch: UI, felt and banner update instantly.
  onLocaleChange(() => {
    syncDocumentLanguage();
    stage.table.repaint();
    void ensureFonts(getLocale()).then(() => stage.table.repaint());
    stage.renderer.domElement.setAttribute('aria-label', t('scene.label'));
  });

  // Click a betting circle to put the selected chip on it (Blind mirrors Ante).
  const canvas = stage.renderer.domElement;
  let down: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    down = null;
    const spot = stage.pickSpot(e.clientX, e.clientY);
    if (spot === 'ante' || spot === 'blind') void director.addChip('ante');
    else if (spot === 'trips') void director.addChip('trips');
  });
  canvas.addEventListener('pointermove', (e) => {
    const spot = director.view().betting ? stage.pickSpot(e.clientX, e.clientY) : null;
    canvas.style.cursor = spot && spot !== 'play' ? 'pointer' : '';
  });

  // Keyboard: Space deal, 4/3/2/1 play, C check, F fold, L language;
  // betting: A add to Ante, T add to Trips, X clear, R re-bet.
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return; // the button handles it
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (panel.isOpen && e.key !== 'Escape') return;
    if (statsPanel.isOpen) return; // the stats dialog handles its own keys (Esc)
    if (app.querySelector('.splash')) return; // the splash takes the first key itself
    const key = e.key.toLowerCase();
    if (key === ' ') {
      e.preventDefault();
      void director.deal();
    } else if (key === '4' || key === '3' || key === '2' || key === '1') {
      void director.play(Number(key) as 1 | 2 | 3 | 4);
    } else if (key === 'c') {
      void director.check();
    } else if (key === 'f') {
      void director.fold();
    } else if (key === BET_KEYS.ante.toLowerCase()) {
      void director.addChip('ante');
    } else if (key === BET_KEYS.trips.toLowerCase()) {
      void director.addChip('trips');
    } else if (key === BET_KEYS.clear.toLowerCase()) {
      void director.clearBets();
    } else if (key === BET_KEYS.rebet.toLowerCase()) {
      void director.rebet();
    } else if (key === 'h') {
      coachPanel.toggle();
    } else if (key === 'm') {
      const muted = audio.toggleMute();
      save({ audio: { ...settings.audio, muted } });
    } else if (key === 'l') {
      applySettings({ locale: getLocale() === 'en' ? 'zh-Hant' : 'en' });
    } else if (key === 'escape' && panel.isOpen) {
      panel.close();
    }
  });

  // Interface sounds: a soft click on press, a faint tick on hover (UI bus).
  document.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest?.('button:not(:disabled), input[type=range]')) emitSound({ event: 'ui.press' });
  });
  document.addEventListener('pointerover', (e) => {
    const b = (e.target as Element).closest?.('button:not(:disabled)');
    if (b && !b.contains(e.relatedTarget as Node | null)) emitSound({ event: 'ui.hover' });
  });

  // Until the player picks a quality, step down if this device can't keep the table smooth.
  // The result isn't saved, so every visit measures again.
  const autoQuality = new AutoQuality();
  document.addEventListener('visibilitychange', () => autoQuality.reset());
  stage.frameListeners.add(() => {
    if (settings.quality !== null) return;
    if (app.querySelector('.splash')) return autoQuality.reset(); // its backdrop blur isn't part of the game
    const next = autoQuality.frame(performance.now(), quality);
    if (!next) return;
    quality = next;
    stage.setQuality(next);
    panel.refresh();
  });

  stage.start();
  if (import.meta.env.DEV) {
    const { installStats } = await import('./dev/stage-tools');
    await installStats(stage);
    const w = window as unknown as { __uth: Stage; __game: GameDirector; __choreo: Choreographer; __panel: SettingsPanel; __audio: AudioEngine; __coach: Coach; __stats: StatsPanel };
    w.__audio = audio;
    w.__coach = coach;
    w.__stats = statsPanel;
    w.__uth = stage; // console access while developing
    w.__game = director;
    w.__choreo = choreo;
    w.__panel = panel;
    const { installCapture, installHudCapture } = await import('./dev/capture');
    installCapture(stage);
    installHudCapture(stage);
    const { installUiCheck } = await import('./dev/ui-check');
    installUiCheck();
    const { installAudition } = await import('./dev/audition');
    installAudition();
    const { installAutoplay } = await import('./dev/autoplay');
    installAutoplay(director, coach, (mode) => {
      save({ mode });
      coach.setMode(mode);
      topbar.render();
    });
  }
}

void boot();
