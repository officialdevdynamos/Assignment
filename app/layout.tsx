import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'RupeeSense — Personal Finance Assistant for Salaried Graduates in India',
  description:
    'Mobile-first AI personal finance assistant for first-job salaried graduates in India — UPI CSV parsing, two-layer categorisation, explainable insights, 50/30/20 budgeting, and India-focused financial literacy chat.',
  openGraph: {
    title: 'RupeeSense — Personal Finance Assistant',
    description:
      'Track UPI & bank statement spends in INR, catch unusual charges, plan a 50/30/20 budget, and learn Indian personal finance basics.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'RupeeSense — Personal Finance Assistant',
    description:
      'Track UPI & bank statement spends in INR, catch unusual charges, plan a 50/30/20 budget, and learn Indian personal finance basics.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#F8FAFC',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="font-sans bg-[#F8FAFC] text-[#0F172A] antialiased selection:bg-teal-100 selection:text-teal-900"
      >
        {children}
      </body>
    </html>
  );
}
