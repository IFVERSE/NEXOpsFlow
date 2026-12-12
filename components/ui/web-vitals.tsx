'use client';

import { useReportWebVitals } from 'next/web-vitals';

function report({ name, value, rating }: { name: string; value: number; rating: string }) {
  console.info('[NEXOpsFlow vitals]', { name, value: Math.round(value * 1000) / 1000, rating });
}

export function WebVitals() {
  useReportWebVitals(report);
  return null;
}
