'use client';

import { useEffect, useState } from 'react';
import {
  defaultSoundPreferences,
  playUiSound,
  readSoundPreferences,
  saveSoundPreferences,
  soundCategories,
} from './lib/sound';
import type { SoundCategory, SoundPreferences } from './lib/sound';

const labels: Record<SoundCategory, string> = {
  notification: 'Notifications',
  warning: 'Warnings',
  'execution-started': 'Execution started',
  'execution-completed': 'Execution completed',
  'execution-failed': 'Execution failed',
  'approval-required': 'Approval required',
};

export function SoundSettings() {
  const [preferences, setPreferences] = useState<SoundPreferences>(defaultSoundPreferences);

  useEffect(() => setPreferences(readSoundPreferences()), []);

  function update(next: SoundPreferences) {
    setPreferences(next);
    saveSoundPreferences(next);
  }

  return (
    <section className="card sound-settings" aria-labelledby="sound-heading">
      <div className="section-title">
        <h2 className="md-typescale-title-large" id="sound-heading">Sound feedback</h2>
        <label className="sound-switch">
          <input type="checkbox" checked={preferences.enabled} onChange={(event) => update({ ...preferences, enabled: event.target.checked })} />
          <span>Enable sounds</span>
        </label>
      </div>
      <p className="md-typescale-body-medium muted">Optional, brief tones for workflow changes. Audio starts only after you preview a sound.</p>
      <label className="sound-volume">
        <span className="md-typescale-label-large">Volume</span>
        <input aria-label="Sound volume" type="range" min="0" max="1" step="0.05" value={preferences.volume} onChange={(event) => update({ ...preferences, volume: Number(event.target.value) })} />
        <span className="md-typescale-label-medium muted">{Math.round(preferences.volume * 100)}%</span>
      </label>
      <ul className="sound-categories">
        {soundCategories.map((category) => (
          <li key={category}>
            <label>
              <input
                type="checkbox"
                checked={preferences.categories[category]}
                onChange={(event) => update({ ...preferences, categories: { ...preferences.categories, [category]: event.target.checked } })}
              />
              <span>{labels[category]}</span>
            </label>
            <button type="button" className="sound-preview" onClick={() => playUiSound(category, true)} aria-label={'Preview ' + labels[category] + ' sound'} title={'Preview ' + labels[category]}>
              <md-icon aria-hidden="true">volume_up</md-icon>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
