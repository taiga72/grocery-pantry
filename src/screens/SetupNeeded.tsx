export function SetupNeeded() {
  return (
    <main className="center-page">
      <h1>Almost there</h1>
      <p>
        This app isn't connected to its database yet. Add <code>VITE_SUPABASE_URL</code> and{' '}
        <code>VITE_SUPABASE_ANON_KEY</code> to the environment (Vercel → Project → Settings → Environment
        Variables, or a local <code>.env</code> file) and redeploy.
      </p>
      <p>Setup steps are in the README.</p>
    </main>
  );
}
