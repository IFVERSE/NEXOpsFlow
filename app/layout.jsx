import './platform.css';
import { PRODUCT_NAME } from '../platform/catalog';

export const metadata = {
  title: { default: PRODUCT_NAME, template: `%s | ${PRODUCT_NAME}` },
  description: 'AI-assisted digital operations, workflow automation, and growth management.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
