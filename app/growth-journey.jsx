'use client';

import { useEffect, useState } from 'react';

const stages = [
  { name: 'Google search', headline: '“JAMB Chemistry past questions”', text: 'A student searches for questions they can practise. A descriptive result helps them recognise the right page.', metric: 'Relevant search impressions and clicks', x: 89, y: 191, color: '#c2afff', icon: 'M-13-3a10 10 0 1 0 20 0 10 10 0 1 0-20 0m17 7 12 11' },
  { name: 'Exam page', headline: 'JAMB UTME Chemistry', text: 'The subject page shows approved questions, available years and a clear practice action.', metric: 'Organic sessions landing on the subject page', x: 239, y: 147, color: '#e9b5ff', icon: 'M-14-12h28v24h-28zm0 7h28m-21 6h14m-14 6h9' },
  { name: 'Sample question', headline: 'Try a worked question', text: 'The student can read a question, check the answer and see an explanation before signing in.', metric: 'Organic sessions that engage with a sample', x: 389, y: 190, color: '#97e4f6', icon: 'M-10 12h23m-21-4 2-8 15-15 6 6L0 6Zm14-19 6 6' },
  { name: 'Practice start', headline: 'Start a JAMB practice session', text: 'The student starts real practice or a readiness check. Count the start when the session actually begins.', metric: 'Organic sessions with a practice or readiness start', x: 539, y: 147, color: '#a8f0ce', icon: 'M-14-14h28v28h-28zm11 5 12 9-12 9z' },
  { name: 'Registration', headline: 'Create an account and continue', text: 'The student registers and returns to practice. Count the conversion after account creation succeeds.', metric: 'Organic sessions with a completed registration', x: 689, y: 190, color: '#e4f69b', icon: 'M-15 1h29v13h-29zm4 0v-5a11 11 0 0 1 22 0v5m-14 5 3 3 6-6' },
];

export function GrowthJourney() {
  const [selected, setSelected] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = stages.length - 1;
  const stage = stages[selected];

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      const next = selected + 1;
      setSelected(next);
      if (next === last) setPlaying(false);
    }, 3800);
    return () => window.clearTimeout(timer);
  }, [playing, selected, last]);

  function togglePlayback() {
    if (!playing && selected === last) setSelected(0);
    setPlaying(!playing);
  }

  return (
    <div className="growth-journey">
      <div className="growth-visual">
        <div className="growth-toolbar">
          <span>JAMB UTME · ILLUSTRATIVE JOURNEY</span>
          <button type="button" onClick={togglePlayback}>
            <span aria-hidden="true">{playing ? 'Ⅱ' : '▶'}</span> {playing ? 'Pause journey' : selected === last ? 'Replay journey' : 'Play journey'}
          </button>
        </div>
        <svg className="growth-map" viewBox="0 0 778 276" width="778" height="276" role="img" aria-label={`Isometric journey from Google search to registration. Current step ${selected + 1} of ${stages.length}, ${stage.name}.`}>
          <defs>
            <pattern id="growth-grid" width="25" height="25" patternUnits="userSpaceOnUse">
              <path d="M25 0H0v25" fill="none" stroke="#b6a7f8" strokeOpacity=".12"/>
              <circle r="1.4" fill="#d9d3fd" opacity=".45"/>
            </pattern>
            <radialGradient id="growth-map-light" cx=".52" cy=".55" r=".75">
              <stop stopColor="#3c327c"/><stop offset="1" stopColor="#1b1840"/>
            </radialGradient>
          </defs>
          <rect width="778" height="276" fill="url(#growth-map-light)"/>
          <rect width="778" height="276" fill="url(#growth-grid)"/>
          <path className={`growth-track${playing ? ' is-playing' : ''}`} d="M89 191 239 147 389 190 539 147 689 190"/>
          {stages.map(({ name, x, y, color, icon }, index) => (
            <g transform={`translate(${x} ${y})`} key={name}>
              <ellipse cx="0" cy="22" rx="51" ry="17" fill="#100e2c" opacity=".7"/>
              <g className={index === selected ? 'growth-platform is-current' : 'growth-platform'} style={{ color }}>
                <path d="M-54 0 0 24 54 0 54 13 0 38-54 13Z" fill="currentColor" fillOpacity=".3" stroke="currentColor"/>
                <path d="M-54 0 0-24 54 0 0 24Z" fill="currentColor" fillOpacity=".56" stroke="currentColor"/>
                <path d="M-41 0 0-17 41 0 0 17Z M0-12v-24" fill="none" stroke="currentColor" opacity=".68"/>
                <rect x="-29" y="-91" width="58" height="55" rx="11" fill="#231c50" stroke="currentColor" strokeWidth="2"/>
                <path d={icon} transform="translate(0 -64)" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
              </g>
            </g>
          ))}
          <g className="growth-beacon" style={{ '--stage-x': `${stage.x}px`, '--stage-y': `${stage.y}px` }}>
            <circle cy="-130" r="10" fill="#e4f69b" opacity=".25"/>
            <circle cy="-130" r="4" fill="#e4f69b"/>
            <path d="M0-116v9" stroke="#e4f69b" strokeDasharray="2 2"/>
          </g>
        </svg>
        <ol className="growth-steps" aria-label="JAMB journey steps">
          {stages.map(({ name }, i) => (
            <li key={name}><button type="button" aria-pressed={i === selected} onClick={() => { setPlaying(false); setSelected(i); }}>
              <span aria-hidden="true">{i + 1}</span>{name}
            </button></li>
          ))}
        </ol>
      </div>
      <div className="growth-readout" aria-live="polite">
        <span className="badge">Step {selected + 1} of {stages.length}</span>
        <h3>{stage.headline}</h3>
        <p>{stage.text}</p>
        <dl><dt>What to measure</dt><dd>{stage.metric}</dd></dl>
      </div>
    </div>
  );
}
