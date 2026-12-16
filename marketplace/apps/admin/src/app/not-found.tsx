import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      <p className="text-[13px] font-semibold text-coral-500">404</p>
      <h1 className="mt-1 text-[22px] font-semibold text-navy-900">Page not found</h1>
      <p className="mt-2 text-[13px] text-muted">The page you asked for does not exist in the operations console.</p>
      <Link href="/" className="btn btn-primary mt-6">Go to overview</Link>
    </main>
  );
}
