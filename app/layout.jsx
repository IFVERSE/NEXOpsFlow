import './globals.css';

export const metadata = {
  title: 'Examtice | Search Blueprint',
  description: 'Explore how Examtice content reaches Google Search and review the production handoff.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
