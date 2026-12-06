'use client';

import { useEffect, useRef, useState } from 'react';

const markers = [
  { x: 48, y: 28, label: 'Search results', note: 'Students discover a useful page when it answers their query.' },
  { x: 48, y: 49, label: 'Public pages', note: 'Make approved samples and practice links readable before sign-in.' },
  { x: 48, y: 70, label: 'Content catalog', note: 'Verified exams, subjects and questions feed every published page.' },
];

function Tile({ y, top, front, side }) {
  return <g transform={`translate(0 ${y})`}>
    <path d="M108 114 258 36 415 111 265 193Z" fill={top} stroke="#181547" strokeWidth="2"/>
    <path d="M108 114 265 193v23L108 136Z" fill={front} stroke="#181547" strokeWidth="2"/>
    <path d="M265 193 415 111v23L265 216Z" fill={side} stroke="#181547" strokeWidth="2"/>
    <path d="m129 114 132-67 132 64-130 70Z" fill="none" stroke="#fff" opacity=".35"/>
    <path d="m276 202 39-21m-149-29 36 18" fill="none" stroke="#fff" opacity=".45" strokeWidth="2"/>
  </g>;
}

export function Blueprint() {
  const scene = useRef(null);
  const canvas = useRef(null);
  const cursor = useRef({ x: 48, y: 49 });
  const renderer = useRef(null);
  const frame = useRef(null);
  const [enabled, setEnabled] = useState(false);
  const [note, setNote] = useState(1);

  function paint() {
    frame.current = null;
    const { x, y } = cursor.current;
    scene.current.style.setProperty('--lens-x', x + '%');
    scene.current.style.setProperty('--lens-y', y + '%');
    renderer.current?.draw(x / 100, y / 100);
  }

  function move(x, y) {
    cursor.current = { x: Math.max(12, Math.min(88, x)), y: Math.max(16, Math.min(84, y)) };
    if (frame.current === null) frame.current = requestAnimationFrame(paint);
  }

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let instance;
    const element = canvas.current;
    const resize = new ResizeObserver(paint);
    resize.observe(element);
    import('./lens').then(({ createLens }) => {
      if (!active) return;
      instance = createLens(element);
      renderer.current = instance;
      paint();
    }).catch(() => {});
    return () => {
      active = false;
      resize.disconnect();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      renderer.current = null;
      instance?.dispose();
    };
  }, [enabled]);

  function selectMarker(index) {
    setNote(index);
    move(markers[index].x, markers[index].y);
  }

  return (
    <figure className="blueprint" id="architecture">
      <div className="blueprint-cap"><span><i/> EXAMTICE SITE MODEL</span><button type="button" aria-pressed={enabled} onClick={() => setEnabled(!enabled)}>{enabled ? 'Close X-ray' : 'Inspect in X-ray'}</button></div>
      <div className="scene" ref={scene} onPointerMove={event => {
        if (!enabled || event.pointerType === 'touch') return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width * 100;
        const y = (event.clientY - bounds.top) / bounds.height * 100;
        move(x, y);
        const nextNote = y < 39 ? 0 : y < 60 ? 1 : 2;
        if (nextNote !== note) setNote(nextNote);
      }}>
        <svg viewBox="0 0 525 380" role="img" aria-label="Three isometric layers representing the content catalog, public pages and search results">
          <defs>
            <pattern id="dot-grid" width="17" height="17" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#aaa4ee" opacity=".42"/></pattern>
            <radialGradient id="blueprint-light"><stop stopColor="#584cb7"/><stop offset="1" stopColor="#201c51"/></radialGradient>
          </defs>
          <rect width="525" height="380" fill="url(#blueprint-light)"/>
          <rect width="525" height="380" fill="url(#dot-grid)"/>
          <ellipse cx="259" cy="320" rx="165" ry="42" fill="#121136" opacity=".65"/>
          <path className="signal" d="M265 97v186m-151-93v79m294-101v78" stroke="#e3ffa3" strokeWidth="1.5" strokeDasharray="4 9" fill="none"/>
          <Tile y={116} top="#a69aff" front="#6755dd" side="#4332a8"/>
          <Tile y={55} top="#edb5ff" front="#bd75db" side="#8e54aa"/>
          <Tile y={-8} top="#e2fa9c" front="#a2c449" side="#6a902d"/>
          <g transform="translate(218 77) skewY(24)">
            <rect width="78" height="37" rx="7" fill="#f2ffd4" stroke="#384715"/>
            <circle cx="29" cy="17" r="7" fill="none" stroke="#384715" strokeWidth="2"/>
            <path d="m34 22 6 6m6-11h18m-18 7h13" stroke="#384715" strokeWidth="2" fill="none"/>
          </g>
          <path d="M415 104h65m-371 71H42m374 60h62" stroke="#dbd3ff" strokeDasharray="3 4" opacity=".8"/>
          <circle cx="481" cy="104" r="4" fill="#d9f888"/><circle cx="42" cy="175" r="4" fill="#f1b5fc"/><circle cx="478" cy="235" r="4" fill="#a99cfd"/>
        </svg>
        {enabled && <div className="optical-lens"><canvas ref={canvas} aria-hidden="true"/></div>}
      </div>
      <figcaption className="blueprint-caption">
        <a className="blueprint-handoff" href="#handoff">Deployment handoff <span aria-hidden="true">↓</span></a>
        <div className="layer-picker" aria-label="Inspect a layer">
          {markers.map((marker, index) => (
            <button key={marker.label} type="button" aria-pressed={index === note} onClick={() => selectMarker(index)}>{marker.label}</button>
          ))}
        </div>
        <p aria-live="polite">{markers[note].note}</p>
      </figcaption>
    </figure>
  );
}

const steps = [
  ['Audit the public site', 'Baseline verified', 'Check what opens and what Google can read.', 'All 17 URLs returned 200 in the baseline. Canonicals and H1 headings were absent from the initial HTML received by the audit.', 'Review crawl restrictions, redirects, errors, and Google’s rendered copy.'],
  ['Map the catalog', 'Access needed', 'List the exams, subjects, topics and questions that can become public pages.', 'The starter inventory has 109 routes. Catalog-backed coverage and question rights still need verification.', 'Reconcile each record with the actual catalog and approved public samples.'],
  ['Build reusable pages', 'Helpers prepared', 'Use the same page template for exam hubs, subject pages and articles.', 'Next.js helpers cover metadata, breadcrumbs and gated redirects. Production integration is pending.', 'Serve useful content, headings, links and canonicals in signed-out HTML.'],
  ['Draft and verify', 'Proposed', 'Let AI help with outlines and metadata. Have an editor check exam facts and examples.', 'The proposed workflow uses approved sources, duplicate checks and editorial review.', 'Require sources for deadlines, eligibility and subject combinations.'],
  ['Answer student questions', 'Proposed', 'Put clear explanations and worked examples where students can find them.', 'Planned markup includes breadcrumbs, article details and website information.', 'Validate markup against the visible page and test supported results.'],
  ['Publish and submit', 'Static baseline verified', 'Add eligible pages to the production sitemap as they go live.', 'The live XML matched the 17 starter URLs. Catalog-driven generation is planned.', 'Check the production sitemap and inspect representative URLs in Search Console.'],
  ['Improve speed and navigation', 'Lab baseline recorded', 'Keep mobile pages responsive and link students directly to the next useful step.', 'The exam directory recorded 8.01 s LCP in one mobile lab run. Field status remains unverified.', 'Retest loading and practice interactions in staging, then review field data.'],
  ['Measure reach and use', 'Proposed', 'See what students search for and whether they start practice after arriving.', 'The proposed dashboard brings together search visibility and product outcomes.', 'Track impressions, clicks, registrations and readiness starts against a verified baseline.'],
];

export function Roadmap() {
  const [index, select] = useState(0);
  const [name, status, summary, evidence, check] = steps[index];
  return (
    <div className="roadmap">
      <ol className="step-list" aria-label="Roadmap phases">
        {steps.map(([title], position) => <li key={title}><button type="button" aria-pressed={index === position} onClick={() => select(position)}><span>{String(position + 1).padStart(2, '0')}</span>{title}</button></li>)}
      </ol>
      <div className="step-card" aria-live="polite">
        <span className="badge">{status}</span>
        <h3>{name}</h3><p className="step-lead">{summary}</p>
        <dl><div><dt>Current evidence</dt><dd>{evidence}</dd></div><div><dt>How we verify it</dt><dd>{check}</dd></div></dl>
      </div>
    </div>
  );
}

const exams = {
  'jamb-utme': ['JAMB UTME', '/exams/6a03134b46e9a202c00bd461'],
  waec: ['WAEC', '/exams/6a03134b46e9a202c00bd463'],
  neco: ['NECO', '/exams/6a03134b46e9a202c00bd460'],
};

export function RouteExplorer() {
  const [exam, setExam] = useState('jamb-utme');
  const [selected, setSelected] = useState(1);
  const [name, current] = exams[exam];
  const hub = '/exams/' + exam;
  const routes = [
    ['Directory', '/exams', 'Exams', 'Browse exams and past questions', 'In starter sitemap'],
    ['Exam hub', hub, 'Exams › ' + name, name + ' past questions and practice', 'Proposed'],
    ['Subject', hub + '/chemistry', 'Exams › ' + name + ' › Chemistry', 'Practise ' + name + ' Chemistry', 'Proposed'],
    ['Topic', hub + '/chemistry/topic/mole-concept', 'Exams › ' + name + ' › Chemistry › Mole concept', 'Solve mole concept questions', 'Illustrative'],
    ['Practice', '/practice', 'Practice', 'Start exam practice', 'In starter sitemap'],
  ];
  const [label, path, trail, anchor, state] = routes[selected];
  return (
    <div className="route-card">
      <div className="route-tree">
        <label htmlFor="exam-select">Choose an exam</label>
        <select id="exam-select" value={exam} onChange={event => setExam(event.target.value)}>{Object.entries(exams).map(([slug, [title]]) => <option value={slug} key={slug}>{title}</option>)}</select>
        <ol aria-label="Page types">{routes.map(([title], i) => <li key={title}><button type="button" aria-pressed={selected === i} onClick={() => setSelected(i)}>{title}</button></li>)}</ol>
      </div>
      <div className="route-readout" aria-live="polite">
        <span className="badge">{state}</span><h3>{label}</h3>
        <code>{path}</code>
        <dl><div><dt>Breadcrumb</dt><dd>{trail}</dd></div><div><dt>Suggested link text</dt><dd>{anchor}</dd></div></dl>
        {selected === 1 && <p className="migration">Current exam URL <code>{current}</code>. Redirect it after the equivalent hub is verified in staging.</p>}
      </div>
    </div>
  );
}
