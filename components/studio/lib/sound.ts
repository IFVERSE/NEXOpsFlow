export const soundCategories = [
  'notification',
  'warning',
  'execution-started',
  'execution-completed',
  'execution-failed',
  'approval-required',
] as const;

export type SoundCategory = (typeof soundCategories)[number];
export type SoundPreferences = {
  enabled: boolean;
  volume: number;
  categories: Record<SoundCategory, boolean>;
};

export const defaultSoundPreferences: SoundPreferences = {
  enabled: false,
  volume: 0.24,
  categories: {
    notification: true,
    warning: true,
    'execution-started': true,
    'execution-completed': true,
    'execution-failed': true,
    'approval-required': true,
  },
};

const preferenceKey = 'nexopsflow-sounds-v1';
const lastPlayed = new Map<SoundCategory, number>();
let audioContext: AudioContext | null = null;

export function readSoundPreferences(): SoundPreferences {
  if (typeof window === 'undefined') return defaultSoundPreferences;
  try {
    const saved = JSON.parse(window.localStorage.getItem(preferenceKey) ?? 'null') as Partial<SoundPreferences> | null;
    if (!saved) return defaultSoundPreferences;
    return {
      enabled: saved.enabled === true,
      volume: typeof saved.volume === 'number' ? Math.min(1, Math.max(0, saved.volume)) : defaultSoundPreferences.volume,
      categories: { ...defaultSoundPreferences.categories, ...(saved.categories ?? {}) },
    };
  } catch {
    return defaultSoundPreferences;
  }
}

export function saveSoundPreferences(preferences: SoundPreferences) {
  try { window.localStorage.setItem(preferenceKey, JSON.stringify(preferences)); } catch {}
}

const tones: Record<SoundCategory, { notes: number[]; length: number }> = {
  notification: { notes: [740], length: 0.11 },
  warning: { notes: [520, 440], length: 0.1 },
  'execution-started': { notes: [440, 620], length: 0.08 },
  'execution-completed': { notes: [660, 880], length: 0.12 },
  'execution-failed': { notes: [330, 247], length: 0.13 },
  'approval-required': { notes: [587, 740], length: 0.1 },
};

export function playUiSound(category: SoundCategory, preview = false) {
  if (typeof window === 'undefined') return;
  const preferences = readSoundPreferences();
  if (!preview && (!preferences.enabled || !preferences.categories[category])) return;
  if (preferences.volume <= 0) return;
  if (!audioContext && !preview) return;

  const now = Date.now();
  if (!preview && now - (lastPlayed.get(category) ?? 0) < 2500) return;
  lastPlayed.set(category, now);

  try {
    audioContext ??= new AudioContext();
    const context = audioContext;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, preferences.volume * 0.1), context.currentTime + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.38);
    gain.connect(context.destination);

    const { notes, length } = tones[category];
    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, context.currentTime);
      oscillator.connect(gain);
      const start = context.currentTime + index * length * 0.82;
      oscillator.start(start);
      oscillator.stop(start + length);
    });
  } catch {
    // Sound is optional; unsupported or blocked audio never affects the workflow.
  }
}
