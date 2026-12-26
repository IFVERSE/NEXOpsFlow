import Link from 'next/link';
import { CompareScans } from '@/components/landing/compare-scans';
import './compare.css';

export const metadata = { title: 'Compare two websites | NEXOpsFlow' };

export default function ComparePage() {
  return <main className="compare"><Link href="/">NEXOpsFlow home</Link><CompareScans /></main>;
}
