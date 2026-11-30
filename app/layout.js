import './globals.css';

export const metadata = {
  title: 'Baddie Planner',
  description: 'Baddie Planner: the client work planner built for VAs',
  robots: { index: false, follow: false },
};

export const viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Urbanist:wght@600;700&display=swap" rel="stylesheet" />
        <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23102544'/%3E%3Cpath d='M14 44 L18 20 L28 32 L32 16 L36 32 L46 20 L50 44 Z' fill='%23F2D2B8' stroke='%23fff' stroke-width='2'/%3E%3Crect x='14' y='47' width='36' height='4' fill='%23B68A42'/%3E%3C/svg%3E" />
      </head>
      <body>{children}</body>
    </html>
  );
}
