'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';

const steps = [
  { id: 'analyze', label: 'Analyze', title: 'Gather evidence and rank opportunities', icon: 'travel_explore' },
  { id: 'review', label: 'Review', title: 'Inspect the proposed changes', icon: 'fact_check' },
  { id: 'verify', label: 'Verify', title: 'Check the outcome after deployment', icon: 'verified' },
] as const;

export function WorkflowPreview() {
  const [step, setStep] = useState(0);
  const [approved, setApproved] = useState(false);
  const selected = steps[step];

  return <section className="public-flow" aria-label="Illustrative workflow preview">
    <div className="public-flow-top"><div><span className="public-flow-dot" /> WORKFLOW PREVIEW</div><Link href="/sign-up" aria-label="Create a workspace">&nearr;</Link></div>
    <div className="public-run"><div className="public-run-icon"><span className="material-symbols-outlined">travel_explore</span></div><div><small>EXAMPLE REQUEST</small><strong>Improve organic visibility</strong><span>Illustrative website audit</span></div><span className="public-state">Preview</span></div>
    <div className="preview-tabs" role="tablist" aria-label="Preview steps">
      {steps.map((item, index) => <button type="button" role="tab" aria-selected={step === index} aria-controls="preview-step" key={item.id} onClick={() => setStep(index)} disabled={index === 2 && !approved}>
        {step === index && <motion.span className="preview-tab-pill" layoutId="preview-step-tab" transition={{ type: 'spring', stiffness: 450, damping: 32, mass: 0.8 }} />}
        <span aria-hidden="true">0{index + 1}</span>{item.label}
      </button>)}
    </div>
    <div className="preview-step-content" id="preview-step" role="tabpanel" aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={selected.id} className="preview-step-panel" initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -14 }} transition={{ duration: 0.16 }}>
          <span className="material-symbols-outlined" aria-hidden="true">{selected.icon}</span><div><strong>{selected.label}</strong><p>{selected.title}</p></div>
        </motion.div>
      </AnimatePresence>
    </div>
    <button className="preview-approve" type="button" onClick={() => { setApproved(true); setStep(2); }} disabled={approved}>
      <motion.span className="preview-approve-fill" initial={false} animate={{ scaleX: approved ? 1 : 0 }} transition={{ type: 'spring', stiffness: 450, damping: 32, mass: 0.8 }} />
      <motion.span whileTap={{ scale: 0.97 }} className="preview-approve-label">{approved ? 'Preview approval simulated' : 'Simulate approval'}</motion.span>
    </button>
    <p className="preview-disclaimer">Preview only; no request or live change is created.</p>
    <div className="public-flow-foot"><span>YOUR TEAM DECIDES</span><motion.span animate={approved ? { scale: [1, 1.03, 1] } : { scale: 1 }} transition={{ duration: 0.24 }}>No external change without approval</motion.span></div>
    <div className="public-glow" aria-hidden="true" />
  </section>;
}
