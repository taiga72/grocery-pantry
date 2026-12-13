import { useEffect, useRef } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, type Location } from 'react-router-dom';
import { Panel } from './components/Panel';
import { AppSkeleton } from './components/Skeleton';
import { BottomNav } from './components/BottomNav';
import { Dishes } from './screens/meals/Dishes';
import { Intro } from './lib/intro';
import { SnackbarProvider, useSnackbar } from './components/Snackbar';
import { PullToRefresh } from './components/PullToRefresh';
import { useHousehold } from './data/HouseholdContext';
import { clearAppReminders } from './lib/appReminders';
import { useAppReminders } from './lib/useAppReminders';
import { useShareInbox } from './lib/shareInbox';
import { supabase } from './lib/supabase';
import { Budget } from './screens/Budget';
import { Home } from './screens/Home';
import { ItemDetails } from './screens/ItemDetails';
import { HouseholdSetup } from './screens/HouseholdSetup';
import { Meals } from './screens/Meals';
import { Pantry } from './screens/Pantry';
import { BuyDetails } from './screens/BuyDetails';
import { Reminders } from './screens/Reminders';
import { Scan } from './screens/Scan';
import { ReceiptReview } from './screens/scan/ReceiptReview';
import { TripDetails } from './screens/trips/TripDetails';
import { Trips } from './screens/trips/Trips';
import { CategorySettings, Settings } from './screens/Settings';
import { SetupNeeded } from './screens/SetupNeeded';
import { ShoppingList } from './screens/ShoppingList';
import { SignIn } from './screens/SignIn';

export function App() {
  return (
    <div className="app">
      <SnackbarProvider>{supabase ? <Gate /> : <SetupNeeded />}</SnackbarProvider>
    </div>
  );
}

/** Pages that slide up as a card over the page you opened them from. */
const PANELS: Record<string, { label: string; fallback: string }> = {
  '/pantry': { label: 'Pantry', fallback: '/' },
  '/meals/dishes': { label: 'Your dishes', fallback: '/meals' },
};

function Gate() {
  const { status, error, reload } = useHousehold();
  const location = useLocation();
  const navigate = useNavigate();
  // The page under a panel: the one it was opened from (kept while the panel changes its own URL), or a sensible default.
  const panel = PANELS[location.pathname];
  const under = useRef<Location | null>(null);
  const opener = (location.state as { background?: Location } | null)?.background;
  if (!panel) under.current = null;
  else if (opener) under.current = opener;
  const background = panel ? (under.current ?? { ...location, pathname: panel.fallback, search: '', hash: '', state: null, key: 'panel-under' }) : null;
  const closePanel = () => {
    if (under.current && location.key !== 'default') navigate(-1);
    else navigate(panel?.fallback ?? '/', { replace: true });
  };

  // A signed-out phone keeps no household reminders.
  useEffect(() => {
    if (status === 'signed-out') clearAppReminders().catch(() => undefined);
  }, [status]);

  switch (status) {
    case 'loading':
      return <AppSkeleton />;
    case 'signed-out':
      return <SignIn />;
    case 'no-household':
      return <HouseholdSetup />;
    case 'error':
      return (
        <main className="center-page">
          <h1>Couldn't load your lists</h1>
          <p role="alert">{error}</p>
          <button className="btn filled block" onClick={() => void reload()}>Try again</button>
        </main>
      );
    case 'ready':
      return (
        <>
          <NativeHooks />
          <Routes location={background ?? location}>
            <Route path="/" element={<Intro><Home /></Intro>} />
            <Route path="/list" element={<Intro><ShoppingList /></Intro>} />
            <Route path="/pantry" element={<Intro><Pantry /></Intro>} />
            <Route path="/pantry/buy/:key" element={<Intro><BuyDetails /></Intro>} />
            <Route path="/pantry/item/:id" element={<Intro><ItemDetails /></Intro>} />
            <Route path="/meals" element={<Intro><Meals /></Intro>} />
            <Route path="/meals/dishes" element={<Intro><Dishes /></Intro>} />
            <Route path="/budget" element={<Intro><Budget /></Intro>} />
            <Route path="/scan" element={<Intro><Scan /></Intro>} />
            <Route path="/scan/review" element={<Intro><ReceiptReview /></Intro>} />
            <Route path="/trips" element={<Intro><Trips /></Intro>} />
            <Route path="/trips/:id" element={<Intro><TripDetails /></Intro>} />
            <Route path="/reminders" element={<Intro><Reminders /></Intro>} />
            <Route path="/settings" element={<Intro><Settings /></Intro>} />
            <Route path="/settings/categories" element={<Intro><CategorySettings /></Intro>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          {panel && (
            <Routes>
              <Route path="/pantry" element={<Panel label={panel.label} onClose={closePanel}><Pantry /></Panel>} />
              <Route path="/meals/dishes" element={<Panel label={panel.label} onClose={closePanel}><Dishes /></Panel>} />
            </Routes>
          )}
          <BottomNav />
          <PullToRefresh />
        </>
      );
  }
}

/** The iPhone app's own jobs, signed in only: reminders, and anything shared to Kusina (nothing on the web). */
function NativeHooks() {
  useAppReminders();
  useShareInbox(useSnackbar());
  return null;
}
